'use strict';
const { randomUUID } = require('node:crypto');
const actionPolicy = require('../core/action-policy');
const LORD_BUTTON = 'supernatural_lord_button';
actionPolicy.registerAction(LORD_BUTTON, ['move', 'combat'], 'Forma de Lorde Vampiro');

const DEFINITIONS = [
  // voice: used from Z (actionVoiceFire), resolved by [file, local] on the client.
  { file: 'Skyrim.esm', local: 0x92c48, effectLocal: 0x92c45, voice: true },
  { file: 'Skyrim.esm', local: 0xf8306, effectLocal: 0x92c45, voice: true },
  { file: 'Dawnguard.esm', local: 0x283b, effectLocal: 0x283c, voice: true },
  { file: 'Dawnguard.esm', local: 0xcd5c, voice: true, revert: true },
  ...require('./powers').SPECS,
];
function permit(ctx) {
  const value = ctx.value; ctx.sp.storage.aetheriusPowerPermit = value || null;
  if (value?.rejected && ctx.state.rejected !== value.rejected.nonce) {
    ctx.state.rejected = value.rejected.nonce;
    try { const spell = ctx.sp.Spell.from(ctx.sp.Game.getFormEx(value.rejected.spell)); if (spell) ctx.sp.Game.getPlayer()?.dispelSpell(spell); } catch {}
  }
}
function input(ctx, definitions) {
  const sp = ctx.sp, generation = (Number(sp.storage.aetheriusPowerGeneration) || 0) + 1;
  sp.storage.aetheriusPowerGeneration = generation;
  const live = () => sp.storage.aetheriusPowerGeneration === generation;
  const powers = definitions.map(d => {
    const f = sp.Game.getFormFromFile(d.local, d.file);
    // The managed vampire specs are self-targeted LesserPower records, also used from Z.
    return { id: f?.getFormID(), voice: !!d.voice || !!d.kind,
      bat: d.kind === 'bat',
      // Only the ids are kept: native objects are pooled per frame (indexInPool) and cannot outlive it.
      effect: d.effectLocal ? [d.effectLocal, d.effectFile || d.file] : null, active: null };
  }).filter(d => d.id);
  const sent = new Map();
  function trace(kind, spell) {
    const now = Date.now();
    if (now - (sent.get(kind) ?? -Infinity) < 1000) return;
    sent.set(kind, now);
    try { ctx.sendEvent(kind, spell); } catch {}
  }
  function activate(spell, via) {
    if (!live()) return;
    const token = sp.storage.aetheriusPowerPermit, at = Date.now();
    if (!powers.some(d => d.id === spell)) return;
    if (!token) { trace('permit_missing', spell); return; }
    // spellCast e actionVoiceFire podem descrever o mesmo uso, até após novo permit.
    // A cadência autoritativa permanece 1 s; isto só evita duplicação local de 250 ms.
    if (at - (sent.get(spell) ?? -Infinity) < 250) return;
    sent.set(spell, at);
    // A use command, not proof that the engine cast: nonce is consumed once by the server.
    const payload = { generation: token.generation, nonce: token.nonce, sequence: token.sequence + 1, spell };
    if (via) payload.via = via; // A hint for the server, which re-checks the voice slot itself.
    ctx.sendEvent('activate', payload);
  }
  sp.on('spellCast', event => {
    if (!live()) return;
    try {
      if (event.caster?.getFormID() !== 0x14) return;
      const spell = event.spell?.getFormID();
      if (!powers.some(d => d.id === spell)) return;
      trace('spell_cast', spell);
      activate(spell);
    } catch {}
  });
  for (const [eventName, kind] of [['actionVoiceFire', 'voice'], ['actionVoiceCast', 'voice_cast'], ['actionSpellFire', 'spell_fire']]) {
    sp.on(eventName, event => {
      if (!live()) return;
      try {
        if (event.actor?.getFormID() !== 0x14) return;
        const spell = event.source?.getFormID() || 0;
        const power = powers.find(d => d.id === spell);
        if (kind === 'spell_fire' && !power) return;
        trace(kind, spell);
        if (kind === 'voice' && power?.voice) activate(spell, 'voice');
      } catch {}
    });
  }
  sp.on('buttonEvent', event => {
    if (!live() || !event.isDown || event.userEventName !== 'Shout') return;
    try {
      if (sp.browser?.isFocused?.() || sp.Utility?.isInMenuMode?.() ||
          ['Main Menu', 'Loading Menu', 'Console', 'Dialogue Menu', 'FavoritesMenu',
            'InventoryMenu', 'MagicMenu'].some(menu => sp.Ui?.isMenuOpen?.(menu)) ||
          sp.storage?.aetheriusUiFocused === true) return;
      const spell = sp.Game.getPlayer()?.getEquippedSpell(2)?.getFormID();
      if (powers.some(power => power.id === spell && power.voice)) activate(spell, 'voice');
    } catch {}
  });
  let at = 0, ready = false;
  sp.on('update', () => {
    if (!live() || Date.now() - at < 100) return;
    at = Date.now();
    const player = sp.Game.getPlayer(); if (!player) return;
    if (!ready) { ready = true; ctx.sendEvent('ready', 1); }
    for (const power of powers) {
      if (!power.effect) continue;
      try {
        const effect = sp.MagicEffect.from(sp.Game.getFormFromFile(power.effect[0], power.effect[1]));
        if (!effect) continue;
        const active = player.hasMagicEffect(effect);
        if (active && power.active === false) {
          ctx.sendEvent('effect', power.id);
          if (power.bat && player.getEquippedSpell?.(2)?.getFormID() === power.id)
            activate(power.id, 'voice');
        }
        power.active = active;
      } catch {}
    }
  });
}
function install(mp, { characterOf, resolver, now = Date.now, interval = true, log = console } = {}) {
  let warnedNoBlood = false, disposed = false;
  // Dev decision, 16/11: Seduction/Reanimation retain their native path WITHOUT
  // blood cost. This pre-cast hook runs before OpenBoundWeaponCast can refuse;
  // it cannot certify completion of an aimed spell and must never charge it.
  const pendingBlood = new Map();
  function withBlood(id, spell, execute, rollback = () => {}, waitForLord = false) {
    const blood = mp.__aetheriusBloodReserve;
    if (!blood || !['reserve','commit','cancel'].every(name => typeof blood[name] === 'function')) {
      if (!warnedNoBlood) { warnedNoBlood = true; log.warn?.('[supernatural-power] Reserva de Sangue ausente: poderes com custo estão bloqueados.'); }
      return false;
    }
    let reservation, executed = false;
    try {
      reservation = blood.reserve(id, 5, 'supernatural:0x' + spell.toString(16));
      if (reservation?.ok !== true || reservation.token == null) return false;
      const accepted = execute() === true; executed = accepted;
      if (!accepted) { blood.cancel(reservation.token); return false; }
      if (waitForLord) {
        pendingBlood.set(id, { blood, token: reservation.token, until: now() + 14000, character: characterOf(id), grantId: mp.__aetheriusSupernatural?.stateOf(id)?.grantId, session: mp.__aetheriusVampireLord?.sessions.get(id), rollback });
        return true; // Commit only after the domain confirms the Lord race/phase.
      }
      if (blood.commit(reservation.token) !== true) { rollback(); blood.cancel(reservation.token); return false; }
      try { mp.__aetheriusVampirePowers?.confirmAppearance?.(id, spell); }
      catch (error) { log.warn?.('[supernatural-power] aparência após custo:', error.message); }
      return true;
    } catch (error) {
      if (executed) { try { rollback(); } catch {} }
      if (reservation?.ok) { try { blood.cancel(reservation.token); } catch {} }
      log.warn?.('[supernatural-power] falha no custo de sangue:', error.message);
      return false;
    }
  }
  const channels = new Map(), native = new Map(), pending = new Map(), lastUse = new Map(), observed = new Map(), refused = new Map();
  // Diagnostic only (18/11): every refusal used to be silent, which hid the Z-voice join failure.
  function refuse(id, reason, spell) {
    const key = id + ':' + reason;
    if (now() - (refused.get(key) ?? -Infinity) < 1000) return;
    refused.set(key, now()); log.info?.(`[supernatural-power] refused actor=0x${id.toString(16)} spell=0x${(spell >>> 0).toString(16)} reason=${reason}.`);
  }
  const get = (id, key) => { try { return mp.get(id, key); } catch { return null; } };
  const online = id => (get(0, 'onlinePlayers') || []).includes(id);
  const recognized = spell => mp.__aetheriusWerewolf?.BEAST_SPELLS.includes(spell) || spell === mp.__aetheriusVampireLord?.POWER || spell === mp.__aetheriusVampireLord?.REVERT || mp.__aetheriusVampirePowers?.definitions.has(spell);
  function publish(id, channel) { mp.set(id, 'aetheriusPowerPermit', channel ? { generation: channel.generation, nonce: channel.nonce, sequence: channel.sequence } : null); }
  function deny(id, spell) {
    const channel = channels.get(id), power = mp.__aetheriusVampirePowers?.definitions.get(spell);
    if (!channel || (power && mp.__aetheriusVampirePowers.active.get(id)?.has(power.kind)) || (spell === mp.__aetheriusVampireLord?.POWER && mp.__aetheriusVampireLord.sessions.has(id))
      || (mp.__aetheriusWerewolf?.BEAST_SPELLS.includes(spell) && mp.__aetheriusWerewolf.sessions.has(id))) return; // late native proposal must not dispel an accepted form
    mp.set(id, 'aetheriusPowerPermit', { generation: channel.generation, nonce: channel.nonce, sequence: channel.sequence, rejected: { spell, nonce: randomUUID() } });
  }
  function refresh(id, force = false) {
    if (disposed || mp.__aetheriusPowerActions !== api) return false;
    const character = characterOf(id), previous = channels.get(id);
    if (!online(id) || !character) return null;
    if (!mp.__aetheriusSupernatural?.stateOf(id)?.curse) {
      if (previous) { channels.delete(id); native.delete(id); pending.delete(id); publish(id, null); }
      return null;
    }
    if (!force && previous?.character === character) return previous;
    pending.delete(id); native.delete(id);
    const channel = { character, generation: randomUUID(), nonce: randomUUID(), sequence: 0 };
    channels.set(id, channel); publish(id, channel); return channel;
  }
  function gate(id, spell, fromButton = false) {
    if (disposed || mp.__aetheriusPowerActions !== api) return false;
    const channel = channels.get(id);
    if (!online(id) || !channel || channel.character !== characterOf(id) || get(id, 'isDead') !== false) return false;
    const death = get(id, 'skyDeath');
    if ((death && death.phase !== 'ALIVE') || get(id, 'skySocialInventoryLocked') === true || get(id, 'aetheriusProfessionInventoryLocked') === true || mp.__skySocial?.isLocked?.(id) || mp.__skySocial?.byTrader?.has(id)) return false;
    const wolf = mp.__aetheriusWerewolf, lord = mp.__aetheriusVampireLord, powers = mp.__aetheriusVampirePowers;
    if (wolf?.sessions.has(id)) return false;
    if (!(get(id, 'knownSpells') || []).includes(spell)) return false;
    if (!fromButton) {
      const eq = get(id, 'equipment');
      if (!eq || ![eq.leftSpell, eq.rightSpell, eq.voiceSpell, eq.instantSpell].includes(spell)) return false;
      if (now() - (lastUse.get(id) ?? -Infinity) < 1000) return false;
    }
    if (spell === lord?.REVERT) return lord.isLord(id);
    if (powers?.mist(id)) return false;
    const state = mp.__aetheriusSupernatural?.stateOf(id);
    if (wolf?.BEAST_SPELLS.includes(spell)) return !lord?.sessions.has(id) && state?.curse === 'werewolf';
    if (spell === lord?.POWER) return !lord.sessions.has(id) && state?.curse === 'vampire' && state.lord?.granted === true;
    const power = powers?.definitions.get(spell);
    if (power) return powers.canUse(id, power);
    return false;
  }
  // Decision 18/11 (Option A): Z never emits spellCast, so a voice-slot power completes on the
  // nonce-bound command alone. Every authority (curse, grant, slot, stage, cooldown, life) stays here.
  const voiceOnly = (id, command) => command?.via === 'voice' && get(id, 'equipment')?.voiceSpell === command.spell;
  function complete(id) {
    const command = pending.get(id), hint = native.get(id);
    if (!command) return false;
    if (voiceOnly(id, command)) native.delete(id);
    else if (!hint || command.spell !== hint.spell || Math.abs(command.at - hint.at) > 750) return false;
    pending.delete(id); native.delete(id); // Never reuse the same native proposal for a second nonce.
    if (channels.get(id)?.generation !== command.generation || !gate(id, command.spell)) { refuse(id, 'gate_at_join', command.spell); return false; }
    const wolf = mp.__aetheriusWerewolf, lord = mp.__aetheriusVampireLord;
    let accepted = false;
    if (wolf?.BEAST_SPELLS.includes(command.spell)) accepted = wolf.start(id, { animate: true, spell: command.spell });
    else if (command.spell === lord?.REVERT) accepted = lord.finish(id).ok === true;
    else {
      const isLord = command.spell === lord?.POWER;
      const rollback = () => isLord ? lord.finish(id) : mp.__aetheriusVampirePowers?.cancel(id, mp.__aetheriusVampirePowers.definitions.get(command.spell)?.kind);
      accepted = withBlood(id, command.spell, () => isLord ? lord.start(id, { confirmed: false }) : mp.__aetheriusVampirePowers?.start(id, command.spell) || false, rollback, isLord);
    }
    if (accepted) lastUse.set(id, now()); else deny(id, command.spell);
    log.info?.(`[supernatural-power] command actor=0x${id.toString(16)} spell=0x${command.spell.toString(16)} accepted=${accepted}.`);
    return accepted;
  }
  function observe(id, kind, value) {
    if (disposed || mp.__aetheriusPowerActions !== api) return false;
    if (kind === 'reached') return online(id) && mp.__aetheriusWerewolf?.reached?.(id, value) === true;
    if (!online(id) || !['cast', 'effect', 'race', 'voice', 'voice_cast', 'spell_fire', 'spell_cast', 'permit_missing'].includes(kind) || !Number.isSafeInteger(value)) return false;
    const key = id + ':' + kind;
    if (now() - (observed.get(key) ?? -Infinity) > 1000) {
      observed.set(key, now()); log.info?.(`[supernatural-power] evidence ${kind} actor=0x${id.toString(16)} value=0x${value.toString(16)} (no transition).`);
    }
    return false;
  }
  function request(id, kind, payload) {
    if (disposed || mp.__aetheriusPowerActions !== api) return false;
    if (!online(id)) return false;
    if (kind === 'ready') { if (!channels.has(id)) log.info?.(`[supernatural-power] reader ready actor=0x${id.toString(16)}.`); return !!refresh(id); }
    if (kind !== 'activate') return observe(id, kind, payload);
    if (!payload || typeof payload !== 'object' || !Number.isSafeInteger(payload.spell)) return false;
    if (!recognized(payload.spell)) { refuse(id, 'unrecognized_spell', payload.spell); return false; }
    const channel = channels.get(id);
    if (!channel || channel.character !== characterOf(id) || payload.generation !== channel.generation || payload.nonce !== channel.nonce || payload.sequence !== channel.sequence + 1) { refuse(id, channel ? 'stale_permit' : 'no_channel', payload.spell); return false; }
    channel.sequence++; channel.nonce = randomUUID(); publish(id, channel);
    if (!gate(id, payload.spell)) { refuse(id, 'gate', payload.spell); deny(id, payload.spell); return false; }
    pending.set(id, { spell: payload.spell, generation: channel.generation, at: now(), via: payload.via === 'voice' ? 'voice' : undefined });
    complete(id); return true; // Queued command, not a claim of a completed cast.
  }
  const oldCast = mp.onSkySocialSpellCast;
  mp.onSkySocialSpellCast = (id, spell, target, interrupt, ...rest) => {
    const result = oldCast ? oldCast(id, spell, target, interrupt, ...rest) : true;
    if (!recognized(spell)) return result;
    if (result === false || interrupt || !gate(id, spell)) { refuse(id, result === false ? 'native_hook' : interrupt ? 'native_interrupt' : 'native_gate', spell); native.delete(id); pending.delete(id); deny(id, spell); return false; }
    native.set(id, { spell, at: now() }); complete(id);
    return false; // Managed powers never replay the original mechanical spell.
  };
  function startLordButton(id, durationMs) {
    const lord = mp.__aetheriusVampireLord;
    if (!lord || !refresh(id) || !gate(id, lord.POWER, true) ||
        !actionPolicy.canPerform(characterOf(id), LORD_BUTTON, { actorId: id }).allowed) return false;
    return withBlood(id, lord.POWER, () => lord.start(id, { durationMs }), () => lord.finish(id), true);
  }
  function tick() {
    if (disposed) return;
    for (const [id, charge] of pendingBlood) {
      const lord = mp.__aetheriusVampireLord;
      const same = characterOf(id) === charge.character && mp.__aetheriusSupernatural?.stateOf(id)?.grantId === charge.grantId;
      try {
        if (!online(id) || !same || now() >= charge.until || lord?.sessions.get(id) !== charge.session) {
          charge.blood.cancel(charge.token);
          if (same && lord?.sessions.get(id) === charge.session) charge.rollback();
          pendingBlood.delete(id);
        } else if (lord.isLord(id)) {
          if (charge.blood.commit(charge.token) !== true) { charge.rollback(); charge.blood.cancel(charge.token); }
          pendingBlood.delete(id);
        }
      } catch { try { charge.blood.cancel(charge.token); if (same) charge.rollback(); } catch {} pendingBlood.delete(id); }
    }
    for (const id of get(0, 'onlinePlayers') || []) refresh(id);
    for (const [id, channel] of channels) if (!online(id) || characterOf(id) !== channel.character) {
      channels.delete(id); pending.delete(id); native.delete(id); publish(id, null);
    }
    for (const map of [pending, native]) for (const [id, command] of map) if (now() - command.at > 750) {
      refuse(id, map === pending ? 'no_native_proposal' : 'no_command', command.spell); map.delete(id);
    }
    for (const [key, at] of refused) if (now() - at > 60000) refused.delete(key);
    for (const [id, at] of lastUse) if (now() - at > 60000 && !online(id)) lastUse.delete(id);
    for (const [key, at] of observed) if (now() - at > 60000) observed.delete(key);
  }
  mp.makeProperty('aetheriusPowerPermit', { isVisibleByOwner: true, isVisibleByNeighbors: false, updateOwner: '(' + permit.toString() + ')(ctx);', updateNeighbor: '' });
  mp.makeEventSource('_aetheriusSupernaturalPower', '(' + input.toString() + ')(ctx,' + JSON.stringify(DEFINITIONS) + ');');
  const oldPowerEvent = mp._aetheriusSupernaturalPower;
  mp._aetheriusSupernaturalPower = request;
  const timer = interval ? setInterval(tick, 250) : null; timer?.unref?.();
  const api = { owns: recognized, startLordButton, request, observe, refresh, gate, tick, dispose() { if (disposed) return; disposed = true; if (timer) clearInterval(timer); for (const charge of pendingBlood.values()) { try { charge.blood.cancel(charge.token); } catch {} } pendingBlood.clear(); mp.onSkySocialSpellCast = oldCast; channels.clear(); native.clear(); pending.clear();
    if (mp._aetheriusSupernaturalPower === request) mp._aetheriusSupernaturalPower = oldPowerEvent;
    if (mp.__aetheriusPowerActions === api) delete mp.__aetheriusPowerActions;
  } };
  mp.__aetheriusPowerActions = api; tick(); return api;
}
module.exports = { install, input, DEFINITIONS };
