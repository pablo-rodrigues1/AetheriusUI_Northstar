'use strict';
// Northstar (29/11): ciclo do Herbalista com o journal real em PostgreSQL (schema descartável).
// Tempo, estoque, esgotamento, cooldown, cancelamento, dois jogadores no mesmo site, bolsa e pose.
// NORTHSTAR_PG_URL (padrão: servidor local 127.0.0.1:55432) e o pacote `pg` no NODE_PATH.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Pool } = require('pg');
const { createWorld } = require('../../integration/host/world.cjs');
const { createCatalog } = require('../../integration/host/catalog.cjs');

const ROOT = join(__dirname, '../..');
const DEFAULTS = JSON.parse(readFileSync(join(ROOT, 'config/defaults.json'), 'utf8'));
const CANARY = JSON.parse(readFileSync(join(ROOT, 'config/herbalism-local-canary.json'), 'utf8'));
const URL = process.env.NORTHSTAR_PG_URL || 'postgresql://northstar@127.0.0.1:55432/northstar';
const SCHEMA = `northstar_herb_test_${process.pid}`;
const professionApi = process.env.NORTHSTAR_GAMEPLAY_CORE ? require(process.env.NORTHSTAR_GAMEPLAY_CORE).professionApi : null;

const SATCHEL = 'Alchemist Outfit Variations.esp|000861';
const entry = editorId => CANARY.entries.find(e => e.plantEditorId === editorId);
const excluded = editorId => CANARY.excludedEntries.find(e => e.plantEditorId === editorId);
const LAVENDER = entry('TreeFloraLavender01');
const FLOWER = entry('TreeFloraMountainFlower01Blue');
const WHEAT = excluded('TreeFloraWheat01');
const GARLIC = excluded('HangingGarlicBraid');

function buildMp() {
  const keyToId = new Map(), idToRecord = new Map(), descToId = new Map(), idToDesc = new Map();
  let next = 0x01000000;
  const add = (key, type, editorId) => {
    const id = next++, [plugin, hex] = key.split('|');
    const record = { type, editorId, fields: [] };
    keyToId.set(key, id);
    idToRecord.set(id, { record, toGlobalRecordId: x => x });
    const desc = `${parseInt(hex, 16).toString(16)}:${plugin}`;
    descToId.set(desc, id); idToDesc.set(id, desc);
    return id;
  };
  add(SATCHEL, 'ARMO', 'ARMOAlchSatchelLight');
  for (const e of [LAVENDER, FLOWER, WHEAT, GARLIC]) {
    if (!keyToId.has(e.plantFormKey)) add(e.plantFormKey, e.plantType, e.plantEditorId);
    if (!keyToId.has(e.ingredientFormKey)) add(e.ingredientFormKey, 'INGR', e.ingredientEditorId);
  }
  const sessions = new Map(), refs = new Map(), props = new Map(), inventories = new Map(), positions = new Map(), packets = [], notices = [];
  const placeRef = (id, baseKey, pos) => {
    const desc = `${id.toString(16)}:Northstar-Test.esp`;
    refs.set(id, baseKey); descToId.set(desc, id); idToDesc.set(id, desc); positions.set(id, pos);
  };
  const mp = {
    aetheriusOfficialIdentity: { session: actorId => { if (!sessions.has(actorId)) sessions.set(actorId, { actorId, userId: actorId + 100, profile_id: 1 }); return sessions.get(actorId); }, isCurrent: () => true },
    getIdFromDesc: desc => descToId.get(desc) || 0,
    getDescFromId: id => idToDesc.get(id) || '0:Skyrim.esm',
    lookupEspmRecordById: id => idToRecord.get(id) || null,
    makeProperty() {},
    get(id, name) {
      if (name === 'aetheriusProfessionInventory') return inventories.get(id) || { version: 1, entries: [], receipt: null };
      if (name === 'locationalData') return { cellOrWorldDesc: 'Tamriel', pos: positions.get(id) || [0, 0, 0] };
      if (name === 'baseDesc') return refs.has(id) ? idToDesc.get(keyToId.get(refs.get(id))) : undefined;
      return props.get(`${id}:${name}`);
    },
    set(id, name, value) {
      if (name === 'aetheriusProfessionInventory' && value?.after) { inventories.set(id, { version: 1, entries: value.after.entries, receipt: value.receipt }); return; }
      if (name === 'nativeNotice') notices.push({ actor: id, message: value.message });
      props.set(`${id}:${name}`, value);
    },
    sendCustomPacket: (userId, raw) => packets.push({ userId, ...JSON.parse(raw) }),
    onActivate: null, onCraft: null, onTakeItem: null,
  };
  return { mp, keyToId, placeRef, inventories, positions, packets, notices };
}

async function until(cond, label) {
  for (let i = 0; i < 200000; i++) { if (cond()) return; await new Promise(r => setImmediate(r)); }
  assert.fail(`tempo esgotado esperando: ${label}`);
}

test('catálogo do Herbalista: plantas botânicas governadas, excluídas ficam vanilla, uma definição por grau', () => {
  const { mp, keyToId } = buildMp();
  const catalog = createCatalog({ mp, root: ROOT, config: DEFAULTS });
  assert.ok(CANARY.entries.length >= 100, `esperava ~100 plantas, há ${CANARY.entries.length}`);
  assert.equal(CANARY.activityDurationSeconds, 60);
  assert.equal(CANARY.cooldownSeconds, 259200);
  assert.equal(CANARY.satchel.editorId, 'ARMOAlchSatchelLight');
  assert.ok(catalog.plants.has(keyToId.get(LAVENDER.plantFormKey)));
  assert.ok(catalog.plants.has(keyToId.get(FLOWER.plantFormKey)));
  assert.ok(!catalog.plants.has(keyToId.get(WHEAT.plantFormKey)));
  assert.ok(!catalog.plants.has(keyToId.get(GARLIC.plantFormKey)));
  const herbDefs = [...catalog.definitions.values()].filter(d => d.profession === 'herbalist');
  assert.equal(herbDefs.length, 5);
  assert.equal(catalog.plants.get(keyToId.get(LAVENDER.plantFormKey)).toolIds[0], keyToId.get(SATCHEL));
});

test('ciclo do Herbalista no servidor: tempo, estoque, esgotamento, cooldown, cancelamento e dois jogadores', async t => {
  const admin = new Pool({ connectionString: URL, max: 4 });
  await admin.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
  await admin.query(`CREATE SCHEMA "${SCHEMA}"`);
  for (const table of ['sequences', 'sites', 'leases', 'operations']) {
    await admin.query(`CREATE TABLE "${SCHEMA}".gc_profession_world_${table} (LIKE public.gc_profession_world_${table} INCLUDING ALL)`);
  }
  t.after(async () => { await admin.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await admin.end(); });

  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let clock = 1_800_000_000_000;
  const advance = ms => { clock += ms; t.mock.timers.tick(ms); };

  const mock = buildMp();
  const { mp, keyToId, placeRef, inventories, positions, packets, notices } = mock;
  const satchel = keyToId.get(SATCHEL);
  const A = 7, B = 8;
  const chars = {
    [A]: { characterId: '11111111-1111-4111-8111-111111111111', accountId: '22222222-2222-4222-8222-222222222222', profileId: 1 },
    [B]: { characterId: '33333333-3333-4333-8333-333333333333', accountId: '44444444-4444-4444-8444-444444444444', profileId: 1 },
  };
  for (const actor of [A, B]) { inventories.set(actor, { version: 1, entries: [{ baseId: satchel, count: 1 }], receipt: null }); positions.set(actor, [0, 0, 0]); }
  const lavenderRef = 0xff000100, flowerRef = 0xff000101, wheatRef = 0xff000102;
  placeRef(lavenderRef, LAVENDER.plantFormKey, [100, 0, 0]);
  placeRef(flowerRef, FLOWER.plantFormKey, [0, 100, 0]);
  placeRef(wheatRef, WHEAT.plantFormKey, [0, -100, 0]);

  const runs = [];
  const pool = new Pool({ connectionString: URL, max: 4 });
  t.after(() => pool.end());
  const world = await createWorld({
    mp, pool, schema: SCHEMA,
    commands: {
      getActiveActorByCharacterId: id => Number(Object.keys(chars).find(k => chars[k].characterId === id)) || 0,
      getActiveCharacterData: actor => chars[actor] || null,
    },
    api: professionApi || {
      calculateHerbalistReward: ({ baseIngredient }) => ({ rewards: [{ key: baseIngredient, quantity: 1 }] }),
    },
    root: ROOT, config: DEFAULTS, settings: {}, now: () => clock, eligible: () => true, onDeathHook: () => () => {},
    log: { info() {}, warn() {}, error() {} },
  });
  t.after(() => world.stop());
  world.bind({
    async getServerSnapshot() { return { ok: true, snapshot: { revision: 1, selectedProfession: 'herbalist', rank: 'novice' } }; },
    async runActivity(ctx, req) {
      runs.push({ actor: ctx.actorId, at: clock });
      const pre = await world.executors.gathering.preflight({ operationId: req.operationId, sessionId: ctx.sessionId, definitionId: req.definitionId, targetId: req.targetId });
      if (!pre.allowed) return { ok: false, code: pre.reason };
      const def = world.catalog.definitions.get(req.definitionId);
      const reservation = { operationId: req.operationId, characterId: ctx.characterId, epoch: 'epoch-1', sourceSystem: 'gathering-system', definitionId: def.id, definitionRevision: def.definitionRevision, compatibilitySignature: def.compatibilitySignature, effectiveRank: 'novice' };
      const receipt = await world.executors.gathering.commit({ sessionId: ctx.sessionId, reservation, targetId: req.targetId });
      return { ok: receipt.terminal === 'committed', result: { status: receipt.terminal === 'committed' ? 'settled' : 'cancelled' }, code: receipt.terminal };
    },
  });
  const vanilla = [];
  mp.onActivate = target => { vanilla.push(target); return true; };
  world.attachHooks();

  const count = (actor, key) => (inventories.get(actor)?.entries || []).filter(e => e.baseId === keyToId.get(key)).reduce((n, e) => n + e.count, 0);
  const site = async ref => (await admin.query(`SELECT * FROM "${SCHEMA}".gc_profession_world_sites WHERE site_key=$1`, [`herbalist:${mp.getDescFromId(ref)}`])).rows[0];
  const leases = async () => Number((await admin.query(`SELECT count(*) n FROM "${SCHEMA}".gc_profession_world_leases`)).rows[0].n);
  const lastNotice = actor => notices.filter(n => n.actor === actor).at(-1)?.message;
  const activate = async (ref, actor, expectStart = true) => {
    const before = notices.length;
    assert.equal(mp.onActivate(ref, actor), false, 'planta governada nunca cai no harvest vanilla');
    await until(() => notices.length > before, 'aviso da ativação');
    if (expectStart) assert.equal(lastNotice(actor), 'Coleta iniciada. Permaneça perto do recurso.');
  };

  // Harvest vanilla: a coleta instantânea do Skyrim é recusada para plantas governadas; trigo segue vanilla.
  assert.equal(mp.onTakeItem(lavenderRef, A, keyToId.get(LAVENDER.ingredientFormKey)), false);
  assert.equal(mp.onActivate(wheatRef, A), true, 'trigo fora de fazenda continua vanilla (Fazendeiro)');
  assert.deepEqual(vanilla, [wheatRef]);

  // 1) Tempo: 60 s controlados pelo servidor, com pose de agachar enquanto o ciclo corre.
  await activate(lavenderRef, A);
  const startPose = packets.filter(p => p.customPacketType === 'aetheriusGatherPose').at(-1);
  assert.deepEqual([startPose.userId, startPose.pose, startPose.equip], [A + 100, 'herb', 0]);
  assert.equal(await leases(), 1);
  advance(59_000);
  await new Promise(r => setImmediate(r));
  assert.equal(runs.length, 0, 'nada é entregue antes de 60 s');
  assert.equal(count(A, LAVENDER.ingredientFormKey), 0);

  // 2) Dois jogadores no mesmo site: o segundo recebe "já está sendo trabalhado" (1 trabalhador, estoque 1).
  await activate(lavenderRef, B, false);
  assert.equal(lastNotice(B), 'Este recurso já está sendo trabalhado.');

  advance(1_000);
  await until(() => lastNotice(A) === 'Coleta concluída.', 'conclusão do ciclo');
  await until(() => packets.filter(p => p.customPacketType === 'aetheriusGatherPose').at(-1)?.pose === null, 'fim da pose');
  assert.equal(runs.length, 1);
  assert.equal(count(A, LAVENDER.ingredientFormKey) >= 1, true, 'ingrediente entregue pelo servidor');
  const depleted = await site(lavenderRef);
  assert.equal(Number(depleted.capacity), 1);
  assert.equal(Number(depleted.remaining), 0, 'estoque do site consumido');
  assert.equal(Number(depleted.available_at_ms), clock + 259_200_000, 'cooldown de 72 h persistido como available_at');
  for (let i = 0; i < 50 && await leases() !== 0; i++) await new Promise(r => setImmediate(r));
  assert.equal(await leases(), 0, 'lease liberado após o commit');

  // 3) Esgotamento: ninguém colhe antes do available_at, nem o mesmo jogador nem o outro.
  advance(11_000);
  await activate(lavenderRef, B, false);
  assert.equal(lastNotice(B), 'Este recurso está esgotado e precisa se recuperar.');
  await activate(lavenderRef, A, false);
  assert.equal(lastNotice(A), 'Este recurso está esgotado e precisa se recuperar.');

  // 4) Cancelamento: sair do alcance interrompe, libera o lease, tira a pose e não consome estoque.
  const posesBefore = packets.length;
  await activate(flowerRef, B);
  positions.set(B, [5000, 0, 0]);
  advance(1_000);
  await until(() => lastNotice(B) === 'Coleta interrompida.', 'cancelamento');
  const stopPose = packets.slice(posesBefore).filter(p => p.customPacketType === 'aetheriusGatherPose');
  assert.deepEqual(stopPose.map(p => p.pose), ['herb', null]);
  for (let i = 0; i < 50 && await leases() !== 0; i++) await new Promise(r => setImmediate(r));
  assert.equal(await leases(), 0);
  const flowerSite = await site(flowerRef);
  assert.equal(Number(flowerSite.remaining), 1, 'cancelamento não consome estoque');
  advance(60_000);
  await new Promise(r => setImmediate(r));
  assert.equal(count(B, FLOWER.ingredientFormKey), 0, 'ciclo cancelado não entrega nada depois');
  positions.set(B, [0, 0, 0]);

  // 5) Cooldown: após 72 h o estoque volta (nova geração) e a coleta funciona de novo.
  advance(259_200_000);
  await activate(lavenderRef, B);
  advance(60_000);
  await until(() => lastNotice(B) === 'Coleta concluída.', 'coleta após o cooldown');
  const restored = await site(lavenderRef);
  assert.equal(Number(restored.generation), 1);
  assert.equal(Number(restored.remaining), 0);
  assert.ok(count(B, LAVENDER.ingredientFormKey) >= 1);

  // 6) Bolsa: sem a ARMOAlchSatchelLight no inventário a coleta nem começa.
  inventories.set(A, { version: 1, entries: [], receipt: inventories.get(A).receipt });
  advance(11_000);
  await activate(flowerRef, A, false);
  assert.equal(lastNotice(A), 'A ferramenta deste ofício precisa estar no inventário.');
});
