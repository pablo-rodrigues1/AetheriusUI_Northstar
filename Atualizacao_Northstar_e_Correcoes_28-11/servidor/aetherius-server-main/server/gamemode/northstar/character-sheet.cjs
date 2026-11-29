'use strict';
// Northstar (27/11): ficha do Character Menu nativo (Character Menu SE). Ver docs/CHARACTER-MENU.md.
//
// O cliente pede { type: 'charactersheet:request' } quando o menu abre; o servidor monta a ficha com os
// ADAPTADORES e responde com o customPacket aetheriusCharacterSheet. A AetheriusUIBridge escreve a ficha
// por cima do que o mod calculou. Só exibição: nada aqui muda estado de jogo.
//
// Cada sistema contribui com um adaptador:
//   globalThis.aetheriusCharacterSheet.register({ id, order, collect })
//   collect(actorId) devolve (ou promete) um pedaço da ficha, ou null:
//     { class?: { name, specialization, description },
//       condition?: 'vampire' | 'werewolf' | 'werebear' | '',   // ícone sobre a raça
//       factions?: [{ name, rank, rankOnly?, icon? }] }         // aba Facções, na ordem dos adaptadores
// Adaptadores ligados/desligados em northstar/character-sheet.json (sem recompilar; reinício do servidor).
// Um adaptador que falha ou passa de ADAPTER_TIMEOUT_MS fica de fora; o resto da ficha sai.
const fs = require('fs');
const path = require('path');

const ADAPTER_TIMEOUT_MS = 1500;
const MIN_INTERVAL_MS = 1000;
const MAX_FACTIONS = 16;
const RANK_LABELS = { novice: 'Novato', apprentice: 'Aprendiz', adept: 'Adepto', expert: 'Especialista', master: 'Mestre' };
const CURSE_LABELS = { vampire: 'Vampiro', werewolf: 'Lobisomem', witch: 'Bruxa' };
const CURSE_CONDITION = { vampire: 'vampire', werewolf: 'werewolf' };

const text = (value, max) => (typeof value === 'string' ? value : '').slice(0, max);
const title = value => text(value, 80).toLowerCase().replace(/(^|\s|-)\p{L}/gu, m => m.toUpperCase());

function loadConfig(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) { console.warn(`[character-sheet] configuração ${file} indisponível (${error.message}); todos os adaptadores prontos ligados`); return {}; }
}

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('TIMEOUT')), ms); })])
    .finally(() => clearTimeout(timer));
}

// ---- Adaptadores prontos -------------------------------------------------------------------

// Classe escolhida pelo jogador (GameplayCore, tabela gc_character_class); nome e descrição do
// classes-config.json do class-system do Core.
function classAdapter({ db, schema, classesFile }) {
  let classes = null;
  return {
    id: 'classe', order: 10,
    async collect(actorId) {
      const lookup = globalThis.aetheriusGameplayCore?.identity?.lookup?.({ actorId });
      if (lookup?.status !== 'SUPPORTED') return null;
      const rows = await db.query(`SELECT class_id FROM "${schema}".gc_character_class WHERE character_key = ?`, [lookup.value.characterKey]);
      const classId = rows[0]?.class_id;
      if (!classId) return { class: { name: 'Sem classe', specialization: '', description: 'Escolha uma classe no menu CLASSE do TAB.', level: 1, progressPercent: 0, currentXp: 0, nextLevelXp: 200 } };
      const progressRows = await db.query(`SELECT character_level, progress FROM "${schema}".gc_leveling_progress WHERE character_key = ?`, [lookup.value.characterKey]);
      const row = progressRows[0] || {};
      const state = row.progress || {};
      const level = Number.isInteger(row.character_level) && row.character_level >= 1 && row.character_level <= 40 ? row.character_level : 1;
      const current = Number(state.currentXp ?? 0), next = Number(state.nextLevelXp ?? 200);
      const progressPercent = level === 40 ? 100 : Number.isFinite(current) && Number.isFinite(next) && next > 0 ? Math.max(0, Math.min(100, current / next * 100)) : 0;
      classes ||= JSON.parse(fs.readFileSync(classesFile, 'utf8'));
      const def = classes[classId];
      return { class: { name: title(def?.fullName || def?.name || classId), specialization: title(def?.archetype), description: text(def?.description, 1200), level, progressPercent, currentXp: Number.isFinite(current) && current >= 0 ? current : 0, nextLevelXp: Number.isFinite(next) && next >= 0 ? next : 200 } };
    },
  };
}

// Estado sobrenatural do próprio jogador. Só a maldição e o estágio; a keyword interna
// (supernatural-service: "Nunca enviar ao cliente") não sai daqui.
function supernaturalAdapter({ mp, stageOf }) {
  return {
    id: 'sobrenatural', order: 20,
    collect(actorId) {
      const state = mp.__aetheriusSupernatural?.stateOf?.(actorId);
      if (!state?.curse) return { condition: '' };
      const label = CURSE_LABELS[state.curse] || title(state.curse);
      return { condition: CURSE_CONDITION[state.curse] || '', factions: [{ name: label, rank: `Estágio ${stageOf(state.xpTotal || 0) + 1}`, icon: state.curse }] };
    },
  };
}

// Profissão e grau (professions/world.cjs → aetheriusProfessionView).
function professionAdapter() {
  return {
    id: 'profissao', order: 30,
    async collect(actorId) {
      const view = await globalThis.aetheriusProfessionView?.(actorId);
      if (!view?.profession) return null;
      return { factions: [{ name: view.label, rank: RANK_LABELS[view.rank] || title(view.rank), icon: view.profession }] };
    },
  };
}

// Reservados: o espaço já existe na ficha; ligar em character-sheet.json quando o sistema existir e
// trocar o collect pelo acesso real (mesmo formato: { factions: [{ name, rank, icon }] }).
const reserved = (id, order) => ({ id, order, reserved: true, collect: () => null });

// ---- Montador --------------------------------------------------------------------------------

function install(mp, {
  router = require('../core/ui-event-router'),
  db = require('../database'),
  schema = process.env.GAMEPLAY_CORE_DATABASE_SCHEMA || 'public',
  configFile = path.join(__dirname, 'character-sheet.json'),
  classesFile = path.resolve(process.cwd(), 'gameplay', 'core', 'modules', 'class-system', 'config', 'classes-config.json'),
  stageOf = require('../supernatural-service').stageOf,
  now = Date.now,
} = {}) {
  if (typeof schema !== 'string' || !/^[a-z_][a-z0-9_]*$/.test(schema)) throw new TypeError('schema inválido');
  const config = loadConfig(configFile);
  const enabled = id => config.adapters?.[id] !== false;
  const adapters = new Map();
  const lastRequest = new Map();
  const lastIdentityRequest = new Map();

  function register(adapter) {
    if (!adapter || typeof adapter.id !== 'string' || typeof adapter.collect !== 'function') throw new TypeError('adaptador inválido');
    adapters.set(adapter.id, { order: 100, ...adapter });
  }

  async function build(actorId) {
    const sheet = { class: null, condition: null, factions: [] };
    const active = [...adapters.values()]
      .filter(a => enabled(a.id) && !(a.reserved && config.adapters?.[a.id] !== true))
      .sort((a, b) => a.order - b.order);
    const parts = await Promise.allSettled(active.map(a => withTimeout(Promise.resolve().then(() => a.collect(actorId)), ADAPTER_TIMEOUT_MS)));
    parts.forEach((part, i) => {
      if (part.status === 'rejected') return void console.warn(`[character-sheet] adaptador ${active[i].id} falhou: ${part.reason?.message || part.reason}`);
      const value = part.value;
      if (!value) return;
      if (value.class && !sheet.class) sheet.class = {
        name: text(value.class.name, 80), specialization: text(value.class.specialization, 80), description: text(value.class.description, 1200),
        level: Number.isInteger(value.class.level) && value.class.level >= 1 && value.class.level <= 40 ? value.class.level : 1,
        progressPercent: Number.isFinite(value.class.progressPercent) ? Math.max(0, Math.min(100, value.class.progressPercent)) : 0,
        currentXp: Number.isFinite(value.class.currentXp) ? Math.max(0, value.class.currentXp) : 0,
        nextLevelXp: Number.isFinite(value.class.nextLevelXp) ? Math.max(0, value.class.nextLevelXp) : 200,
      };
      if (typeof value.condition === 'string' && sheet.condition === null) sheet.condition = text(value.condition, 16);
      for (const f of value.factions || []) {
        if (sheet.factions.length >= MAX_FACTIONS || typeof f?.name !== 'string') continue;
        sheet.factions.push({ name: text(f.name, 80), rank: text(f.rank, 80), rankOnly: f.rankOnly === true, icon: text(f.icon, 40) });
      }
    });
    return sheet;
  }

  router.register('charactersheet', async (actorId, uiEvent) => {
    if (uiEvent?.type === 'charactersheet:wheelerIdentity') {
      const request = uiEvent.request;
      if (typeof request !== 'string' || !/^[0-9a-f]{1,64}$/.test(request)) return true;
      const userId = mp.getUserByActor?.(actorId);
      if (!Number.isInteger(userId) || userId < 0) return true;
      const time = now();
      for (const [actor, at] of lastIdentityRequest) if (time - at >= MIN_INTERVAL_MS) lastIdentityRequest.delete(actor);
      if (lastIdentityRequest.has(actorId)) return true;
      lastIdentityRequest.set(actorId, time);
      const lookup = globalThis.aetheriusGameplayCore?.identity?.lookup?.({ actorId });
      const characterKey = lookup?.status === 'SUPPORTED' ? lookup.value.characterKey : null;
      mp.sendCustomPacket(userId, JSON.stringify({
        customPacketType: 'aetheriusWheelerIdentity', request, actorId, characterKey,
      }));
      return true;
    }
    if (uiEvent?.type !== 'charactersheet:request') return false;
    const t = now();
    for (const [actor, at] of lastRequest) if (t - at >= MIN_INTERVAL_MS) lastRequest.delete(actor);
    if (t - (lastRequest.get(actorId) || 0) < MIN_INTERVAL_MS) return true;
    lastRequest.set(actorId, t);
    const userId = mp.getUserByActor?.(actorId);
    if (!Number.isInteger(userId) || userId < 0) return true;
    const sheet = await build(actorId);
    if (mp.getUserByActor?.(actorId) !== userId) return true;
    mp.sendCustomPacket(userId, JSON.stringify({ customPacketType: 'aetheriusCharacterSheet', ...sheet }));
    return true;
  });

  register(classAdapter({ db, schema, classesFile }));
  register(supernaturalAdapter({ mp, stageOf }));
  register(professionAdapter());
  register(reserved('guilda', 40));
  register(reserved('casa', 50));
  register(reserved('grupo', 60));
  register(reserved('staff', 70));

  const api = {
    register, build,
    characterLeft(actorId) { lastRequest.delete(actorId); lastIdentityRequest.delete(actorId); },
    stop() { lastRequest.clear(); lastIdentityRequest.clear(); },
  };
  globalThis.aetheriusCharacterSheet = api;
  return api;
}

module.exports = { install, RANK_LABELS };
