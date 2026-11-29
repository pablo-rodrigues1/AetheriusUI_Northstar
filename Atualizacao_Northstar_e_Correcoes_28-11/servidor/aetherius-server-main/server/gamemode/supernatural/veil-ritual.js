'use strict';
const { randomUUID } = require('node:crypto');
const { CATEGORIES, catalog, inspect, reserveRecipe, createConsumer } = require('./veil-materials');
const { monotonicMs, MAX_BOND } = require('./veil-bond');

const DURATION_MS = 300000;
const MOVE_UNITS = 12;
const COMBAT_MS = 10000;
const END_REASON = {
  cancelled: 'player', moved: 'movement', combat: 'combat',
  disconnected: 'disconnect', died: 'death', curseLost: 'curseLost',
  materialsChanged: 'invalid', uncertain: 'invalid'
};
const MESSAGES = {
  NOT_WITCH: 'O Ritual exige a maldição Bruxa.',
  INVALID_REQUEST: 'Escolha um modo e três categorias diferentes.',
  MODE_UNAVAILABLE: 'Este modo de Ritual está indisponível para o Vínculo atual.',
  MISSING_MATERIALS: 'Faltam ingredientes para as categorias escolhidas.',
  RITUAL_ACTIVE: 'Já há um Ritual em andamento.',
  RITUAL_NOT_ACTIVE: 'Este Ritual já terminou.',
  UNSAFE_STATE: 'Afaste-se do combate para iniciar o Ritual.',
  RITUAL_UNAVAILABLE: 'O Ritual está indisponível neste momento.'
};
const fail = (code, ritual) => ({ ok: false, error: { code, message: MESSAGES[code] }, ...(ritual ? { ritual } : {}) });
const validPosition = point => Array.isArray(point) && point.length === 3 && point.every(Number.isFinite);
const hasCategories = value => Array.isArray(value) && value.length === 3 &&
  new Set(value).size === 3 && value.every(category => CATEGORIES.includes(category));

function install(mp, { commands, interval = true, now = monotonicMs, log = console, rune,
  overloadStart = Number(process.env.AETHERIUS_VEIL_OVERLOAD_START ?? 99),
  consume = createConsumer(mp, require('../database'), require('../core/transaction-service').tx)
} = {}) {
  if (mp.__aetheriusVeilRitual) return mp.__aetheriusVeilRitual;
  if (!Number.isFinite(overloadStart) || overloadStart < 0 || overloadStart > 100) throw Error('Limiar de sobrecarga inválido');
  const sessions = new Map(), combat = new Map();
  const categoryOf = catalog(mp);
  const safe = (fn, fallback = null) => { try { return fn(); } catch { return fallback; } };
  const online = id => safe(() => mp.get(0, 'onlinePlayers').includes(id), false);
  const binding = id => commands.getActiveCharacterData(id);
  const state = id => mp.__aetheriusSupernatural?.stateOf(id);
  const measure = id => mp.__aetheriusVeilBond?.peek(id)?.bond;
  const inventory = id => mp.get(id, 'inventory');
  const inCombat = id => {
    const evidence = combat.get(id);
    return !!evidence && evidence.binding === binding(id) && evidence.until > now();
  };
  const alive = id => {
    const death = mp.__skyDeathSystem ? mp.get(id, 'skyDeath') : null;
    return mp.get(id, 'isDead') === false && (!death || death.phase === 'ALIVE');
  };
  const readPosition = id => ({ pos: mp.getActorPos(id), cell: mp.getActorCellOrWorld(id) });

  function mutableSession(id, grant) {
    const current = binding(id), old = sessions.get(id);
    if (old && old.binding === current && old.grant === grant) return old;
    if (old?.active) finish(id, old, old.active, 'interrupted', 'disconnected');
    const session = { binding: current, grant, active: null, result: null };
    sessions.set(id, session);
    return session;
  }

  function modes(bond) {
    return {
      normal: { eligible: Number.isFinite(bond) && bond < 100, perCategory: 1 },
      overload: { eligible: bond > overloadStart && bond < MAX_BOND, perCategory: 2 }
    };
  }

  function view(id, session, materials = inspect(inventory(id), categoryOf)) {
    return {
      ...projection(session),
      modes: modes(measure(id)),
      categories: Object.fromEntries(CATEGORIES.map(category => [
        category, Math.min(2, [...materials.get(category).values()].reduce((a, b) => a + b, 0))
      ]))
    };
  }

  function projection(session) {
    const active = session.active;
    return {
      v: 1,
      active: active ? {
        id: active.id, mode: active.mode, categories: active.categories, durationMs: DURATION_MS,
        remainingMs: Math.max(0, Math.min(DURATION_MS, active.ends - now()))
      } : null,
      result: session.result
    };
  }

  function publish(id, session) {
    try { rune?.status?.(id, projection(session)); }
    catch (error) { log.warn?.('[veil] atualização privada do Ritual falhou:', error.message); }
  }

  function finish(id, session, active, outcome, reason, gained = 0, endReason = END_REASON[reason]) {
    if (session.active !== active) return;
    session.active = null;
    session.result = { id: active.id, outcome, reason, gained,
      endReason: outcome === 'completed' ? 'completed' : endReason ?? 'invalid' };
    try { rune?.stop(id, active.id, outcome === 'completed'); }
    catch (error) { log.warn?.('[veil] limpeza da runa será reconciliada:', error.message); }
    publish(id, session);
  }

  function interruption(id, session, active) {
    if (binding(id) !== session.binding || !online(id)) return 'disconnected';
    if (state(id)?.curse !== 'witch' || state(id).grantId !== session.grant) return 'curseLost';
    if (!alive(id)) return 'died';
    if (inCombat(id)) return 'combat';
    const { pos, cell } = readPosition(id);
    if (cell !== active.cell || !validPosition(pos) || Math.hypot(...pos.map((v, i) => v - active.pos[i])) > MOVE_UNITS) return 'moved';
    return null;
  }

  async function complete(id, session, active) {
    const stillCurrent = () => session.active === active && !interruption(id, session, active);
    try {
      const receipt = await consume(id, session.binding.characterId, active.id, active.recipe, stillCurrent);
      if (session.active !== active) return;
      if (receipt === 'interrupted') {
        finish(id, session, active, 'interrupted', interruption(id, session, active) || 'cancelled');
        return;
      }
      if (receipt === 'materialsChanged') {
        finish(id, session, active, 'failed', 'materialsChanged');
        return;
      }
      const reason = interruption(id, session, active);
      if (reason) {
        finish(id, session, active, 'interrupted', reason);
        return;
      }
      const gained = receipt === 'confirmed' ? mp.__aetheriusVeilBond?.credit(id, active.mode) : null;
      if (Number.isFinite(gained) && gained > 0) {
        mp.__aetheriusMapCorruption?.record(id, 'ritual', active.id);
        finish(id, session, active, 'completed', null, gained);
        try { mp.__aetheriusVeilBond.tick(); } catch {}
      } else finish(id, session, active, 'failed', 'uncertain');
    } catch (error) {
      log.warn?.('[veil] Ritual sem crédito após falha de confirmação:', active.id, error.message);
      finish(id, session, active, 'failed', 'uncertain');
    }
  }

  function request(id, action, payload) {
    const curse = state(id);
    if (!binding(id) || !online(id) || curse?.curse !== 'witch') return fail('NOT_WITCH');
    const session = mutableSession(id, curse.grantId);
    try {
      if (action === 'ritual.status') return { ok: true, ritual: view(id, session) };
      if (action === 'ritual.cancel') {
        if (typeof payload?.ritualId !== 'string') return fail('INVALID_REQUEST');
        if (session.active?.id !== payload.ritualId) return fail('RITUAL_NOT_ACTIVE', view(id, session));
        finish(id, session, session.active, 'interrupted', 'cancelled', 0,
          payload.reason === 'movement' ? 'movement' : 'player');
        return { ok: true, ritual: view(id, session) };
      }
      const mode = payload?.mode, categories = payload?.categories;
      if (action !== 'ritual.start' || !['normal', 'overload'].includes(mode) || !hasCategories(categories)) return fail('INVALID_REQUEST');
      const materials = inspect(inventory(id), categoryOf);
      const current = view(id, session, materials);
      if (session.active) return fail('RITUAL_ACTIVE', current);
      if (!current.modes[mode].eligible) return fail('MODE_UNAVAILABLE', current);
      if (!rune?.available()) return fail('RITUAL_UNAVAILABLE', current);
      const { pos, cell } = readPosition(id);
      if (inCombat(id) || !alive(id) || mp.__skySocial?.isLocked(id) || !validPosition(pos) || !Number.isSafeInteger(cell))
        return fail('UNSAFE_STATE', current);
      const recipe = reserveRecipe(materials, categories, current.modes[mode].perCategory);
      if (!recipe) return fail('MISSING_MATERIALS', current);
      const started = now();
      const active = { id: randomUUID(), pos: [...pos], cell, recipe, mode, categories: [...categories],
        ends: started + DURATION_MS, nextUpdate: started + 1000 };
      try { rune.start(id, active.id); }
      catch (error) { safe(() => rune.stop(id, active.id)); throw error; }
      session.active = active;
      session.result = null;
      publish(id, session);
      return { ok: true, ritual: view(id, session, materials) };
    } catch (error) {
      log.warn?.('[veil] Ritual indisponível:', error.message);
      return fail('RITUAL_UNAVAILABLE');
    }
  }

  function tick() {
    const time = now();
    for (const [id, session] of sessions) {
      if (binding(id) !== session.binding || !online(id)) { clear(id, 'disconnected'); continue; }
      const active = session.active;
      if (!active) continue;
      const reason = safe(() => interruption(id, session, active), 'uncertain');
      if (reason) finish(id, session, active, reason === 'uncertain' ? 'failed' : 'interrupted', reason);
      else if (time >= active.ends && !active.completing) {
        active.completing = true;
        void complete(id, session, active);
      }
      if (session.active === active && time >= active.nextUpdate) {
        active.nextUpdate = time + 1000;
        publish(id, session);
      }
    }
    for (const [id, evidence] of combat) if (evidence.until <= time || evidence.binding !== binding(id)) combat.delete(id);
  }

  function markCombat(id) {
    const current = binding(id);
    if (!current || state(id)?.curse !== 'witch') return;
    combat.set(id, { binding: current, until: now() + COMBAT_MS });
    const session = sessions.get(id);
    if (session?.active) finish(id, session, session.active, 'interrupted', 'combat');
  }

  function clear(id, reason = 'disconnected') {
    const session = sessions.get(id);
    if (session?.active) finish(id, session, session.active, 'interrupted', reason);
    sessions.delete(id);
    combat.delete(id);
  }

  const priorHit = mp.onAetheriusHit;
  const hit = (attacker, target, ...args) => {
    const accepted = priorHit?.(attacker, target, ...args);
    if (accepted !== false) {
      safe(() => markCombat(attacker));
      safe(() => markCombat(target));
    }
    return accepted;
  };
  mp.onAetheriusHit = hit;
  const api = { request, tick, clear, markCombat, dispose() {
    clearInterval(api.timer);
    for (const id of sessions.keys()) clear(id);
    if (mp.onAetheriusHit === hit) mp.onAetheriusHit = priorHit;
    delete mp.__aetheriusVeilRitual;
  } };
  if (interval) {
    api.timer = setInterval(() => {
      try { tick(); } catch (error) { log.warn?.('[veil] verificação do Ritual falhou:', error.message); }
    }, 250);
    api.timer.unref?.();
  }
  mp.__aetheriusVeilRitual = api;
  return api;
}

module.exports = { install, DURATION_MS };
