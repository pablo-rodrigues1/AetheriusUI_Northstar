'use strict';

const { randomUUID } = require('node:crypto');
const holds = require('./territories').map(t => t.id);
const cells = require('./corruption-cells.json');

const events = {
  feeding: 'vampire',
  transformation: 'werewolf',
  ritual: 'witch'
};
const curses = Object.values(events);
const holdIds = new Map([
  [0x16769, 'reach'], [0x1676a, 'eastmarch'], [0x1676b, 'winterhold'],
  [0x1676c, 'rift'], [0x1676d, 'pale'], [0x1676e, 'hjaalmarch'],
  [0x1676f, 'falkreath'], [0x16770, 'haafingar'], [0x16772, 'whiterun']
]);
const minute = 60_000;

function settings(env = process.env) {
  function number(key, fallback, min, max) {
    const value = env[key] === undefined ? fallback : Number(env[key]);
    if (!Number.isFinite(value) || value < min || value > max) throw Error('Configuração inválida: ' + key);
    return value;
  }
  return {
    halfLifeMs: number('AETHERIUS_CORRUPTION_HALF_LIFE_HOURS', 24, 1, 720) * 60 * minute,
    weights: {
      feeding: number('AETHERIUS_CORRUPTION_FEEDING_WEIGHT', 1, 0, 1000),
      transformation: number('AETHERIUS_CORRUPTION_TRANSFORMATION_WEIGHT', 1, 0, 1000),
      ritual: number('AETHERIUS_CORRUPTION_RITUAL_WEIGHT', 1, 0, 1000)
    }
  };
}

function holdAt(mp, actor) {
  const loc = mp.get(actor, 'locationalData');
  if (!loc?.cellOrWorldDesc) return null;
  let id = mp.getIdFromDesc(loc.cellOrWorldDesc);
  if (id === 0x3c) {
    const [x, y] = loc.pos ?? [];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const column = Math.floor(x / 4096);
    return cells[Math.floor(y / 4096)]?.find(([start, end]) => column >= start && column <= end)?.[2] ?? null;
  }
  const visited = new Set();
  while (id && !visited.has(id)) {
    if (holdIds.has(id)) return holdIds.get(id);
    visited.add(id);
    const entry = mp.lookupEspmRecordById(id);
    const record = entry?.record;
    const field = { LCTN: 'PNAM', CELL: 'XLCN', WRLD: 'XLCN' }[record?.type];
    const data = record?.fields?.find(f => f.type === field)?.data;
    if (!data) return null;
    const bytes = ArrayBuffer.isView(data)
      ? Buffer.from(data.buffer, data.byteOffset, data.byteLength)
      : Buffer.from(Array.isArray(data) ? data : Object.values(data));
    if (bytes.length < 4) return null;
    id = bytes.readUInt32LE();
    if (id && entry.toGlobalRecordId) id = entry.toGlobalRecordId(id);
  }
  return null;
}

function projection(rows, now, halfLifeMs) {
  const totals = new Map(holds.map(id => [id, { vampire: 0, werewolf: 0, witch: 0 }]));
  for (const row of rows) {
    const hold = totals.get(row.hold);
    if (!hold || !curses.includes(row.curse)) continue;
    hold[row.curse] += row.points * 2 ** (-Math.max(0, now - row.occurred_at) / halfLifeMs);
  }
  return [...totals].map(([id, points]) => {
    const total = points.vampire + points.werewolf + points.witch;
    const band = total < 0.25 ? 0 : total < 1.5 ? 1 : total < 4 ? 2 : total < 8 ? 3 : 4;
    const dominant = curses.reduce((a, b) => points[b] > points[a] ? b : a);
    return { id, curse: band === 0 ? null : dominant, band };
  });
}

const createTable = [
  'CREATE TABLE IF NOT EXISTS northstar_corruption_events (',
  'id text PRIMARY KEY, hold text NOT NULL, curse text NOT NULL,',
  'event text NOT NULL, points double precision NOT NULL, occurred_at bigint NOT NULL)'
].join(' ');
const writeEvents = [
  'INSERT INTO northstar_corruption_events (id, hold, curse, event, points, occurred_at)',
  'SELECT id, hold, curse, event, points, occurred_at FROM jsonb_to_recordset($1::jsonb)',
  'AS e(id text, hold text, curse text, event text, points double precision, occurred_at bigint)',
  'ON CONFLICT (id) DO NOTHING'
].join(' ');

function install(mp, publish, { db = require('../../core/pg'), config = settings(), clock = Date.now } = {}) {
  mp.__aetheriusMapCorruption?.dispose();
  let view = projection([], clock(), config.halfLifeMs);
  let ready;
  let flushing;
  let active = true;
  const pending = new Map();
  const ensureTable = () => ready ??= db.query(createTable)
    .then(() => db.query('CREATE INDEX IF NOT EXISTS northstar_corruption_time ON northstar_corruption_events (occurred_at)'))
    .catch(error => { ready = undefined; throw error; });
  const reportError = error => console.warn('[corrupção] PostgreSQL:', error.message);
  const flush = () => flushing ??= (async () => {
    await ensureTable();
    while (pending.size) {
      const batch = [...pending.values()];
      await db.query(writeEvents, [JSON.stringify(batch)]);
      for (const row of batch) pending.delete(row.id);
    }
  })().finally(() => { flushing = undefined; });

  function record(actor, event, key = randomUUID()) {
    const curse = Object.hasOwn(events, event) ? events[event] : null;
    if (!active || !curse || !config.weights[event]) return;
    try {
      const hold = holdAt(mp, actor);
      if (!hold) return;
      const id = event + ':' + key;
      if (pending.has(id)) return;
      if (pending.size >= 2048) {
        console.warn('[corrupção] Fila de persistência cheia');
        return;
      }
      pending.set(id, { id, hold, curse, event, points: config.weights[event], occurred_at: clock() });
      void flush().catch(reportError);
    } catch (error) {
      console.warn('[corrupção] Local do evento indisponível:', error.message);
    }
  }

  let refreshing = false;
  async function refresh() {
    if (!active || refreshing) return;
    refreshing = true;
    try {
      await flush();
      const now = clock();
      const rows = await db.query(
        'SELECT hold, curse, points, occurred_at FROM northstar_corruption_events WHERE occurred_at >= $1 AND occurred_at <= $2',
        [Math.floor(now - 40 * config.halfLifeMs), now]);
      if (!active) return;
      view = projection(rows, now, config.halfLifeMs);
      publish();
    } catch (error) { reportError(error); }
    finally { refreshing = false; }
  }

  const timer = setInterval(refresh, minute);
  timer.unref();
  const api = { record, refresh, snapshot: () => view, dispose() { active = false; clearInterval(timer); } };
  mp.__aetheriusMapCorruption = api;
  void refresh();
  return api;
}

module.exports = { settings, holdAt, projection, install };
