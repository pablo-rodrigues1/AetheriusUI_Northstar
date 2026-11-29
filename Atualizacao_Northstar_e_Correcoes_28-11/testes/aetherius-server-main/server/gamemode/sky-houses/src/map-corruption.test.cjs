'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { holdAt, install, projection, settings } = require('./map-corruption');

const whiterun = rows => rows.find(row => row.id === 'whiterun');
const hour = 3_600_000;
const config = settings({});
const row = (curse, points, occurred_at = 0) => ({ hold: 'whiterun', curse, points, occurred_at });

test('o servidor resolve células exteriores negativas, interiores e worldspaces com local', () => {
  const references = new Map([[41, ['CELL', 'XLCN', 42]], [42, ['LCTN', 'PNAM', 0x16770]],
    [43, ['WRLD', 'XLCN', 42]], [44, ['LCTN', 'PNAM', 44]]]);
  const mp = {
    get: actor => ({ cellOrWorldDesc: actor, pos: [0, 0, 0] }),
    getIdFromDesc: Number,
    lookupEspmRecordById(id) {
      if (!references.has(id)) return {};
      const [type, field, link] = references.get(id);
      const data = Buffer.alloc(4);
      data.writeUInt32LE(link);
      return { record: { type, fields: [{ type: field, data }] } };
    }
  };
  assert.equal(holdAt(mp, '60'), 'whiterun');
  assert.equal(holdAt(mp, '41'), 'haafingar');
  assert.equal(holdAt(mp, '43'), 'haafingar');
  assert.equal(holdAt(mp, '44'), null);
  mp.get = () => ({ cellOrWorldDesc: '60', pos: [-17 * 4096 + 1, 24 * 4096, 0] });
  assert.equal(holdAt(mp, '60'), 'haafingar');
});

test('soma as métricas por maldição e usa o total para a faixa', () => {
  const cases = [
    [[], null, 0],
    [[row('witch', 1)], 'witch', 1],
    [[row('witch', 1), row('werewolf', 1.1)], 'werewolf', 2],
    [[row('vampire', 3), row('werewolf', 2)], 'vampire', 3],
    [[row('witch', 8)], 'witch', 4]
  ];
  for (const [events, curse, band] of cases)
    assert.deepEqual(whiterun(projection(events, 0, 24 * hour)), { id: 'whiterun', curse, band });
});

test('meia-vida real e desempate estável (vampiro, licantropo, bruxa)', () => {
  const rows = [row('witch', 2), row('werewolf', 2), row('vampire', 2)];
  assert.equal(whiterun(projection(rows, 0, 24 * hour)).band, 3);
  assert.deepEqual(whiterun(projection(rows, 24 * hour, 24 * hour)), { id: 'whiterun', curse: 'vampire', band: 2 });
  assert.equal(whiterun(projection(rows, 24 * 6 * hour, 24 * hour)).band, 0);
  assert.equal(settings({ AETHERIUS_CORRUPTION_HALF_LIFE_HOURS: '12' }).halfLifeMs, 12 * hour);
  assert.throws(() => settings({ AETHERIUS_CORRUPTION_HALF_LIFE_HOURS: '0' }), /HALF_LIFE/);
});

test('persiste as três métricas, deduplica recibos e publica apenas a projeção periódica', async t => {
  const saved = new Map();
  const db = {
    async query(sql, [payload] = []) {
      if (sql.startsWith('INSERT')) {
        for (const entry of JSON.parse(payload)) if (!saved.has(entry.id)) saved.set(entry.id, entry);
      } else if (sql.startsWith('SELECT')) {
        return [...saved.values()];
      }
    }
  };
  const mp = { get: () => ({ cellOrWorldDesc: '3c:Skyrim.esm', pos: [0, 0] }), getIdFromDesc: () => 0x3c };
  const make = (publish, clock) => install(mp, publish, { db, config, clock });
  const firstView = new Promise(resolve => {
    make(() => resolve(mp.__aetheriusMapCorruption.snapshot()), () => 0);
  });
  assert.equal(whiterun(await firstView).band, 0);
  const service = mp.__aetheriusMapCorruption;
  t.after(() => mp.__aetheriusMapCorruption.dispose());
  service.record(99, 'feeding', 'receipt-A');
  service.record(99, 'feeding', 'receipt-A');
  service.record(99, 'transformation', 'receipt-B');
  service.record(99, 'ritual', 'receipt-C');
  service.record(99, 'kill', 'receipt-D');
  assert.equal(whiterun(service.snapshot()).band, 0);
  await service.refresh();
  assert.equal(saved.size, 3);
  assert.deepEqual([...saved.values()].map(entry => entry.event), ['feeding', 'transformation', 'ritual']);
  assert.deepEqual(whiterun(service.snapshot()), { id: 'whiterun', curse: 'vampire', band: 2 });
  const restarted = await new Promise(resolve => {
    make(() => resolve(mp.__aetheriusMapCorruption.snapshot()), () => 48 * hour);
  });
  assert.deepEqual(whiterun(restarted), { id: 'whiterun', curse: 'vampire', band: 1 });
  assert.ok(restarted.every(entry => Object.keys(entry).join(',') === 'id,curse,band'));
  assert.ok(!JSON.stringify(restarted).match(/receipt|points|occurred_at|position|actor/));
});
