'use strict';
// Aetherius (13/11, pedido do Mercurius): lobisomem do Manbeast sincronizado entre jogadores.
//
// Antes: o poder Beast Form só mexia no PC de quem usava (SetRace local). O cliente do SkyMP só manda a
// aparência (onde está a raça) ao sair do editor de personagem, então ninguém via o lobisomem.
//
// Agora o servidor é o dono da forma:
//   1. o cliente avisa "usei o poder" (ou "minha raça mudou", se o script vanilla transformou sozinho);
//   2. o servidor confere (vivo, online, conhece o poder), guarda a aparência original e publica
//      'turning' -> todos tocam brilho e som, o dono toca a animação de transformação;
//   3. no ponto em que a animação dispara "SetRace" (aviso do cliente; limite turnMs) troca a raça da aparência para WerewolfBeastRace e manda para todos: os outros
//      recriam o boneco já lobisomem; o dono troca a raça de verdade (actor.setRace, ver cliente);
//   4. ao fim do tempo, na morte, ao sair do jogo ou quando o próprio PC volta a ser humano, devolve a
//      aparência original ('leaving' toca a animação de volta).
// A aparência original fica salva no personagem (aetheriusBeastOriginal) e é restaurada no próximo
// login se o servidor cair no meio da forma de fera.
const client = require('./werewolf/client');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const path = require('node:path');

const BEAST_RACE = 0xcdd84;               // WerewolfBeastRace (Skyrim.esm)
const BEAST_SPELLS = [0x92c48, 0xf8306];  // WerewolfChange, WerewolfChangeRingOfHircine
const STATE = 'aetheriusBeast', ORIGINAL = 'aetheriusBeastOriginal', EVENT = '_aetheriusBeast';
// Material prata: WeapMaterialSilver (Skyrim.esm), WAF_MaterialSilver e TH_MaterialSilver (Update.esm, WACCF).
const SILVER_KEYWORDS = /^(WeapMaterialSilver|WAF_MaterialSilver|TH_MaterialSilver)$/i;

function numberFromEnv(name, fallback, min, max) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= min && value <= max ? value : fallback;
}

const DEFAULT_NAME = 'Lobisomem';

function beastName() {
  const value = String(process.env.WEREWOLF_NAME || '').normalize('NFC').replace(/[^\p{L}\p{N} \-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 48);
  return value || DEFAULT_NAME;
}

function beastAppearance(original, name = DEFAULT_NAME) {
  // Raça de criatura não usa rosto: sem partes de cabeça, pinturas nem textura de rosto do humano.
  // O nome some junto: quem estiver perto vê só "Lobisomem" (mira, barra de vida e plaquinha do SkySocial).
  return { ...original, name, raceId: BEAST_RACE, headpartIds: [], tints: [], headTextureSetId: 0 };
}

function install(mp, {
  now = Date.now, interval = true, log = console,
  // Qual animação de transformação tocar:
  //   'aeth'    (padrão) a nossa, do mod "AETHERIUS - LOBISOMEM TRANSFORMACAO": 10,5 s, pés plantados, termina
  //             na pose do rugido. Não dispara "SetRace": a troca de raça cai no limite de tempo (10,5 s).
  //   'vanilla' a do jogo (5 s). O PC de quem transforma avisa o instante em que ela dispara "SetRace"
  //             (evento 'reached'); o limite (5,5 s) só vale se o aviso não chegar.
  animation = process.env.WEREWOLF_ANIMATION === 'vanilla' ? 'vanilla' : 'aeth',
  turnMs = numberFromEnv('WEREWOLF_TURN_MS', animation === 'vanilla' ? 5500 : 10500, 0, 20000),
  minTurnMs = 1500,
  burstMs = 3000,
  durationMs = numberFromEnv('WEREWOLF_DURATION_SECONDS', 150, 10, 3600) * 1000,
  leaveMs = 3000,
  cooldownMs = numberFromEnv('WEREWOLF_COOLDOWN_SECONDS', 1800, 0, 86400) * 1000,
  requireKnownSpell = process.env.WEREWOLF_REQUIRE_KNOWN_SPELL !== 'false',
  name = beastName(),
  registryFile = path.resolve('data/aetherius-werewolf.json'),
  transformJournalFile = registryFile ? registryFile + '.transforms.json' : null,
  silverMultiplier = numberFromEnv('WEREWOLF_SILVER_MULT', 1.5, 1, 5),
} = {}) {
  if (mp.__aetheriusWerewolf) return mp.__aetheriusWerewolf;
  const transformJournal = require('./supernatural/werewolf-transform-journal').create(transformJournalFile);
  const transformed = new Set();
  const pendingIntents = new Map(); // Detached cleanup owns every cancelled intent until disk recovers.
  const sessions = new Map(), pending = new Set();
  let seq = 0, disposed = false;
  const get = (id, prop) => { try { return mp.get(id, prop); } catch { return null; } };
  const online = id => (get(0, 'onlinePlayers') || []).includes(id);
  const alive = id => {
    if (get(id, 'isDead') !== false) return false;
    const death = mp.__skyDeathSystem ? get(id, 'skyDeath') : null;
    return !death || death.phase === 'ALIVE';
  };
  const knows = (id, spell) => !requireKnownSpell || (get(id, 'knownSpells') || []).includes(spell);
  const canBecomeBeast = id => BEAST_SPELLS.some(spell => knows(id, spell));

  // Prata contra lobisomem: arma com keyword de material prata (ou arco/besta com munição de prata
  // vestida) tira silverMultiplier × o dano do golpe. O extra nunca é o golpe fatal: no máximo deixa a
  // fera com 1% de vida; quem mata é o golpe normal, pelo caminho de sempre (SkyDeath etc.).
  const silverCache = new Map();
  function record(baseId) {
    try { const lookup = mp.lookupEspmRecordById(baseId); return lookup?.record ? lookup : null; } catch { return null; }
  }
  function isSilver(baseId) {
    if (!Number.isSafeInteger(baseId) || baseId <= 0) return false;
    if (silverCache.has(baseId)) return silverCache.get(baseId);
    let result = false;
    const lookup = record(baseId), rec = lookup?.record;
    if (rec && (rec.type === 'WEAP' || rec.type === 'AMMO')) {
      const kwda = rec.fields?.find(f => f.type === 'KWDA')?.data;
      const raw = kwda ? Buffer.from(kwda) : Buffer.alloc(0);
      for (let o = 0; !result && o + 4 <= raw.length; o += 4) {
        const local = raw.readUInt32LE(o), global = lookup.toGlobalRecordId ? lookup.toGlobalRecordId(local) : local;
        result = SILVER_KEYWORDS.test(record(global >>> 0)?.record?.editorId || '');
      }
    }
    silverCache.set(baseId, result);
    return result;
  }
  function isRanged(baseId) {
    const rec = record(baseId)?.record, dnam = rec?.type === 'WEAP' ? rec.fields?.find(f => f.type === 'DNAM')?.data : null;
    const anim = dnam && dnam.length ? Buffer.from(dnam)[0] : -1;
    return anim === 7 || anim === 9; // arco, besta
  }
  function wornSilverAmmo(aggressor) {
    const entries = get(aggressor, 'equipment')?.inv?.entries || [];
    return entries.some(e => e && e.worn && isSilver(e.baseId) && record(e.baseId)?.record?.type === 'AMMO');
  }
  function silverHit(aggressor, target, source, blocked, bash, damage) {
    if (!(silverMultiplier > 1) || bash || !(damage > 0) || !isBeast(target)) return;
    if (!isSilver(source) && !(isRanged(source) && wornSilverAmmo(aggressor))) return;
    const maximum = get(target, 'aetheriusAttributeBonuses')?.maximum?.health;
    const pct = get(target, 'percentages');
    if (!(maximum > 0) || !pct || !(pct.health > 0)) return;
    const extra = damage * (silverMultiplier - 1);
    const health = Math.max(Math.min(pct.health, 0.01), pct.health - extra / maximum);
    if (health >= pct.health) return;
    mp.set(target, 'percentages', { ...pct, health });
    log.info?.(`[werewolf] prata: ${aggressor.toString(16)} -> ${target.toString(16)} +${extra.toFixed(1)} de dano (golpe ${damage.toFixed(1)}).`);
  }

  // Quem está em forma de fera fica num arquivo. Se o servidor cair, a aparência original volta já no
  // boot, antes de qualquer login (o whitelist grava raça/gênero no site ao entrar).
  function readRegistry() {
    if (!registryFile || !fs.existsSync(registryFile)) return [];
    try { const rows = JSON.parse(fs.readFileSync(registryFile, 'utf8')); return Array.isArray(rows) ? rows.filter(Number.isSafeInteger).slice(0, 10000) : []; }
    catch (e) { log.warn?.('[werewolf] Registro ilegível:', String(e)); return []; }
  }
  function saveRegistry() {
    if (!registryFile) return true;
    try {
      fs.mkdirSync(path.dirname(registryFile), { recursive: true });
      fs.writeFileSync(registryFile + '.tmp', JSON.stringify([...new Set([...sessions.keys(), ...pending])]));
      fs.renameSync(registryFile + '.tmp', registryFile);
      return true;
    } catch (e) { log.warn?.('[werewolf] Falha ao salvar o registro:', String(e)); return false; }
  }
  function publish(id, session) {
    session.seq = ++seq;
    // burst = a troca de raça acabou de acontecer: jorro de sangue, tremor e uivo. Some depois de burstMs,
    // para quem chegar depois não ver o efeito num lobisomem que já estava transformado.
    const value = { form: 'werewolf', phase: session.phase, seq: session.seq };
    if (session.phase === 'beast' && session.burstUntil) value.burst = true;
    if (session.phase === 'turning') { value.anim = animation; value.marker = session.marker; }
    mp.set(id, STATE, value);
  }
  function setAppearance(id, appearance, why, evidence) {
    try {
      mp.set(id, 'appearance', appearance);
      const observed = mp.get(id, 'appearance');
      if (evidence) {
        if (!Number.isSafeInteger(observed?.raceId) || observed.raceId <= 0) evidence.raceUncertain = true;
        else if (observed.raceId === BEAST_RACE) evidence.raceApplied = true;
      }
      return require('node:util').isDeepStrictEqual(observed, appearance);
    } catch (e) {
      if (evidence) evidence.raceUncertain = true;
      log.warn?.(`[werewolf] Falha ao ${why} de ${id.toString(16)}:`, String(e)); return false;
    }
  }
  // force: a Lua Psicodélica (Sistema Caçadores) transforma quem o servidor decidir, sem maldição.
  // Pula SÓ maldição, poder e recarga; ator vivo/online, sessão, diário e raça continuam valendo.
  // ignoreCooldown: só a transformação forçada pela staff (painel, teste). Maldição, poder, vida e forma
  // ativa continuam exigidos; só o cooldown do uso voluntário não barra.
  function canStart(id, { spell = BEAST_SPELLS[0], button = false, force = false, ignoreCooldown = false } = {}) {
    if (disposed || sessions.has(id) || !online(id) || !alive(id)) return false;
    if (button ? pending.has(id) : mp.__aetheriusWerewolfCompulsion?.hasButtonWarning?.(id)) return false;
    if (transformJournal.hasPending(id, globalThis.aetheriusCharacterDirectory?.get(id)?.characterId || null)) return false;
    if (!force && mp.__aetheriusSupernatural && mp.__aetheriusSupernatural.keywordOf(id) !== 'JogadorLobisomem') return false;
    const race = get(id, 'appearance')?.raceId;
    if (race === BEAST_RACE || race === mp.__aetheriusVampireLord?.RACE || mp.__aetheriusVampireLord?.sessions?.has(id)) return false;
    if (!force && !button && !ignoreCooldown && now() < Number(get(id, 'aetheriusBeastCooldownUntil') || 0)) return false;
    if (!force && (spell ? !knows(id, spell) : !canBecomeBeast(id))) return false;
    const original = get(id, ORIGINAL) || get(id, 'appearance');
    return !!original && typeof original === 'object' && original.raceId !== BEAST_RACE;
  }
  function start(id, { animate, spell = BEAST_SPELLS[0], button = null, force = false, durationMs: forcedMs = null, ignoreCooldown = false }) {
    if (!canStart(id, { spell, button: !!button, force, ignoreCooldown })) return false;
    const original = get(id, ORIGINAL) || get(id, 'appearance');
    try {
      mp.set(id, ORIGINAL, original);
      if (!require('node:util').isDeepStrictEqual(get(id, ORIGINAL), original)) return false;
    } catch (error) { log.warn?.('[werewolf] Falha ao guardar recuperação:', error.message); return false; }
    const at = now();
    const ms = button?.durationMs ?? (force && Number.isFinite(forcedMs) && forcedMs >= 10000 && forcedMs <= 3600000 ? forcedMs : durationMs);
    const session = { original, grantId: mp.__aetheriusSupernatural?.stateOf?.(id)?.grantId || null,
      characterId: globalThis.aetheriusCharacterDirectory?.get(id)?.characterId || null,
      marker: randomUUID(), phase: 'turning', startedAt: at, changeAt: at + (animate ? turnMs : 0),
      until: at + (animate ? turnMs : 0) + ms, durationMs: ms, forced: !!force, confirmed: !animate, button };
    sessions.set(id, session);
    if (!saveRegistry()) { sessions.delete(id); pending.add(id); return false; }
    // A transformação forçada pela staff (teste) não gera cooldown: o poder continua livre depois dela.
    if (!button && !force && !ignoreCooldown) {
      try {
        mp.set(id, 'aetheriusBeastCooldownUntil', at + cooldownMs);
        if (get(id, 'aetheriusBeastCooldownUntil') !== at + cooldownMs) throw Error('cooldown readback');
      } catch (error) { sessions.delete(id); pending.add(id); saveRegistry(); return false; }
    }
    if (!animate) becomeBeast(id, session, false); else publish(id, session);
    log.info?.(`[werewolf] ${id.toString(16)} ${animate ? 'começou a transformação' : 'já virou no PC (espelhado)'}.`);
    return true;
  }
  function becomeBeast(id, session, burst = true) {
    if (!sessionCurrent(id, session)) { cancelStale(id, session); return false; }
    try {
      session.transformIntent ||= transformJournal.prepare(id, session.characterId, session.grantId, session.original, !!session.button);
    } catch (error) { log.warn?.('[werewolf] Intenção durável não gravada; raça não alterada:', error.message); return false; }
    const moonNight = mp.__aetheriusWerewolfCompulsion?.moonNightNow?.() ?? null;
    const applied = setAppearance(id, beastAppearance(session.original, name), 'aplicar a forma de fera', session);
    if (session.raceApplied && session.moonNight === undefined) session.moonNight = moonNight;
    if (!applied) {
      // A failed read is not evidence of a no-op. Keep uncertainty sticky, just
      // like a successful race readback: a later mortal appearance cannot undo
      // a transition that might already have reached observers.
      let observed;
      try { observed = mp.get(id, 'appearance'); } catch {}
      if (!Number.isSafeInteger(observed?.raceId) || observed.raceId <= 0) session.raceUncertain = true;
      else if (observed.raceId === BEAST_RACE) session.raceApplied = true;
      if (session.raceApplied && session.moonNight === undefined) session.moonNight = moonNight;
      markButtonFormStart(session);
      if (!session.raceApplied && !session.raceUncertain) {
        try { transformJournal.abort(session.transformIntent); session.transformIntent = null; }
        catch (error) { log.warn?.('[werewolf] Intenção ambígua preservada:', error.message); }
      }
      return false;
    }
    session.raceApplied = true; // Explicit runtime evidence, also retained across a later cancellation.
    markButtonFormStart(session);
    try { transformJournal.confirm(session.transformIntent, session.moonNight); session.intentResolved = true; }
    catch (error) { log.warn?.('[werewolf] Confirmação durável pendente; intenção preservada:', error.message); return false; }
    if (!session.button) {
      session.transformStamp = { grantId: session.grantId, stamp: session.transformIntent.stamp };
      try {
        mp.set(id, 'aetheriusBeastTransformStamp', session.transformStamp);
        if (!require('node:util').isDeepStrictEqual(get(id, 'aetheriusBeastTransformStamp'), session.transformStamp)) throw Error('stamp readback');
      } catch (error) { log.warn?.('[werewolf] Propriedade de stamp indisponível; diário durável permanece autoridade:', error.message); }
    }
    session.phase = 'beast';
    mp.__aetheriusMapCorruption?.record(id, 'transformation', session.transformIntent.stamp);
    // A duração conta a partir da troca de raça (que pode vir antes do limite, pelo aviso do cliente).
    if (!session.button) session.until = now() + (session.durationMs || durationMs);
    session.burstUntil = burst ? now() + burstMs : 0;
    publish(id, session);
    if (!session.button) for (const notify of [...transformed]) { try { notify(id, session.transformStamp); } catch (error) { log.warn?.('[werewolf] Observador de transformação:', error.message); } }
    return true;
  }
  function markButtonFormStart(session) {
    if (!session.button || session.formStarted || !(session.raceApplied || session.raceUncertain)) return;
    session.formStarted = true;
    session.until = now() + session.button.durationMs;
  }
  function finish(id, { animate = false } = {}) {
    const session = sessions.get(id);
    if (!session) return { ok: true, status: 'inactive' };
    if (!setAppearance(id, session.original, 'devolver a aparência')) return { ok: false, status: 'restore_failed' };
    try {
      // Só limpa a recuperação depois de conferir a aparência original no servidor.
      if (animate && session.phase === 'beast') {
        session.phase = 'leaving'; session.clearAt = now() + leaveMs; publish(id, session);
      } else if (session.phase !== 'leaving') mp.set(id, STATE, null);
      mp.set(id, ORIGINAL, null);
    } catch (error) { return { ok: false, status: 'cleanup_failed' }; }
    settleCancelledIntent(session);
    if (session.phase !== 'leaving') sessions.delete(id);
    saveRegistry();
    log.info?.(`[werewolf] ${id.toString(16)} voltou à forma mortal.`);
    return { ok: true, status: 'restored' };
  }
  function settleCancelledIntent(session) {
    if (!session.transformIntent || session.intentResolved) return;
    const work = { intent: session.transformIntent, applied: session.raceApplied === true || session.raceUncertain === true, moonNight: session.moonNight };
    pendingIntents.set(work.intent.stamp, work);
    retryIntent(work);
  }
  function retryIntent(work) {
    try {
      // Preserve observed transitions and ambiguous reads conservatively, as
      // journal boot recovery does. Only a proven no-op may be aborted.
      if (work.applied) transformJournal.confirm(work.intent, work.moonNight); else transformJournal.abort(work.intent);
      pendingIntents.delete(work.intent.stamp);
    } catch (error) {
      if (!work.warned) log.warn?.('[werewolf] Intenção de sessão cancelada aguarda disco:', error.message);
      work.warned = true;
    }
  }
  function recover(id) {
    // Servidor caiu (ou o jogador saiu) no meio da forma de fera: devolve a aparência salva.
    // true = resolvido (restaurado ou nada a fazer); false = ator ainda não carregado, tenta no login.
    let original;
    try { original = mp.get(id, ORIGINAL); } catch { return false; }
    if (!original && get(id, 'appearance')?.raceId === BEAST_RACE) {
      // Actor dynamic fields may have been lost independently of the race save.
      // Only a matching live character/grant may recover from the journal; never
      // restore an old character's face onto a reused slot before identity loads.
      const character = globalThis.aetheriusCharacterDirectory?.get(id)?.characterId;
      const grant = mp.__aetheriusSupernatural?.stateOf?.(id)?.grantId;
      if (character == null || !grant) return false;
      original = transformJournal.recovery(id, character, grant);
      if (!original) return false;
    }
    if (original && typeof original === 'object') {
      if (!setAppearance(id, original, 'restaurar a aparência salva')) return false;
      try { mp.set(id, ORIGINAL, null); mp.set(id, STATE, null); }
      catch (error) { log.warn?.('[werewolf] Limpeza de recuperação pendente:', error.message); return false; }
      log.info?.(`[werewolf] ${id.toString(16)}: aparência mortal restaurada (forma de fera interrompida).`);
    }
    pending.delete(id);
    return true;
  }

  for (const id of new Set([...readRegistry(), ...transformJournal.actors()])) { try { if (!recover(id)) pending.add(id); } catch (e) { pending.add(id); log.warn?.('[werewolf] Restauração no boot:', String(e)); } }
  saveRegistry();
  mp.makeProperty(STATE, { isVisibleByOwner: true, isVisibleByNeighbors: true, updateOwner: client.effects, updateNeighbor: client.effects });
  mp.makeProperty('aetheriusBeastTransformStamp', { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' });
  mp.makeProperty(ORIGINAL, { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' });
  mp.makeProperty('aetheriusBeastCooldownUntil', { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' });
  mp.makeEventSource(EVENT, client.input);
  const oldHit = mp.onAetheriusHit;
  mp.onAetheriusHit = (...args) => {
    const result = oldHit ? oldHit(...args) : true;
    if (!disposed) { try { silverHit(...args); } catch (e) { log.warn?.('[werewolf] prata:', String(e)); } }
    return result;
  };
  const oldEvent = mp[EVENT];
  function reached(id, value) {
    const session = sessions.get(id), at = now();
    if (disposed || animation !== 'vanilla' || !online(id) || !alive(id) || !sessionCurrent(id, session || {})) return false;
    if (session?.phase !== 'turning' || !value || typeof value !== 'object'
      || value.seq !== session.seq || value.marker !== session.marker
      || at - session.startedAt < minTurnMs || at > session.changeAt + 250) return false;
    return becomeBeast(id, session);
  }
  mp[EVENT] = (id, kind, value) => {
    // Entradas de cliente exigem o dispatcher obrigatório, inclusive no boot/falha.
    // APIs start/finish do servidor continuam disponíveis para compulsão e F7.
    const dispatcher = mp.__aetheriusPowerActions;
    if (disposed || typeof dispatcher?.observe !== 'function') return false;
    return dispatcher.observe(id, kind, value);
  };

  const seen = new Set();
  function sessionCurrent(id, session) {
    if (session.button && !session.button.isCurrent()) return false;
    if (mp.__aetheriusSupernatural && (mp.__aetheriusSupernatural.keywordOf(id) !== 'JogadorLobisomem'
      || (session.grantId && mp.__aetheriusSupernatural.stateOf(id)?.grantId !== session.grantId))) return false;
    return !session.characterId || globalThis.aetheriusCharacterDirectory?.get(id)?.characterId === session.characterId;
  }
  function cancelStale(id, session) {
    const active = globalThis.aetheriusCharacterDirectory?.get(id)?.characterId;
    const replaced = session.characterId && active != null && active !== session.characterId;
    if (!replaced) {
      const appearance = mp.get(id, 'appearance');
      if (appearance && (active != null || !session.characterId)) { finish(id); return; }
      if (appearance?.raceId === BEAST_RACE) {
        // Disconnect can remove the binding first. An online actor without a binding may be relogging.
        if (!online(id)) finish(id);
        return;
      }
    }
    // A replacement or a cleared appearance (PD) must never receive the previous character's face.
    settleCancelledIntent(session);
    mp.set(id, STATE, null); mp.set(id, ORIGINAL, null); sessions.delete(id); saveRegistry();
  }
  function tick() {
    if (disposed) return;
    for (const work of pendingIntents.values()) retryIntent(work);
    const players = get(0, 'onlinePlayers') || [];
    for (const id of players) if (!seen.has(id)) {
      seen.add(id);
      if (!sessions.has(id)) { if (recover(id)) { if (pending.size === 0) saveRegistry(); } else pending.add(id); }
    }
    // Identity may arrive after createActor/login. Keep unresolved journal
    // recovery pending instead of requiring another reconnect to retry it.
    for (const id of [...pending]) if (players.includes(id) && !sessions.has(id) && recover(id)) saveRegistry();
    for (const id of seen) if (!players.includes(id)) { seen.delete(id); }
    for (const [id, session] of sessions) {
      try {
        if (session.phase !== 'leaving' && !sessionCurrent(id, session)) { cancelStale(id, session); continue; }
        const here = online(id), living = here && alive(id);
        if (session.phase === 'turning') {
          if (!living || (session.button && now() >= session.until)) { finish(id, { animate: false }); continue; }
          if (now() >= session.changeAt) becomeBeast(id, session);
        } else if (session.phase === 'beast') {
          if (!living) finish(id, { animate: false });
          else if (now() >= session.until) finish(id, { animate: true });
          else if (session.burstUntil && now() >= session.burstUntil) { session.burstUntil = 0; publish(id, session); }
        } else if (session.phase === 'leaving' && now() >= session.clearAt) {
          sessions.delete(id); mp.set(id, STATE, null); saveRegistry();
        }
      } catch (e) { log.warn?.('[werewolf] tick:', String(e)); }
    }
  }
  const timer = interval ? setInterval(tick, 200) : null; timer?.unref?.();
  // A aparência já é de fera (fase beast; na volta 'leaving' a original já foi devolvida).
  const isBeast = id => sessions.get(id)?.phase === 'beast';
  const api = { onTransformed(fn) { transformed.add(fn); return () => transformed.delete(fn); },
    lastTransform(id) { return transformJournal.last(id, globalThis.aetheriusCharacterDirectory?.get(id)?.characterId || null, mp.__aetheriusSupernatural?.stateOf?.(id)?.grantId || null); },
    lastMoonTransform(id) { return transformJournal.lastMoon(id, globalThis.aetheriusCharacterDirectory?.get(id)?.characterId || null, mp.__aetheriusSupernatural?.stateOf?.(id)?.grantId || null); },
    pendingIntentCount: () => pendingIntents.size,
    reached, sessions, tick, start, canStart, finish, isBeast, name, animation, turnMs, now, BEAST_RACE, BEAST_SPELLS, supportsForce: true, dispose() {
    if (disposed) return;
    for (const id of [...sessions.keys()]) finish(id, { animate: false });
    for (const work of pendingIntents.values()) retryIntent(work);
    disposed = true; transformed.clear(); if (timer) clearInterval(timer);
    mp[EVENT] = oldEvent; mp.onAetheriusHit = oldHit;
    if (mp.__aetheriusWerewolf === api) delete mp.__aetheriusWerewolf;
  } };
  mp.__aetheriusWerewolf = api;
  log.info?.(`[werewolf] Lobisomem sincronizado ativo: nome "${name}", animação "${animation}", troca de raça em até ${turnMs / 1000} s, duração ${durationMs / 1000} s, exige o poder: ${requireKnownSpell ? "sim" : "não"}.`);
  return api;
}

module.exports = { install, beastAppearance, BEAST_RACE, BEAST_SPELLS };
