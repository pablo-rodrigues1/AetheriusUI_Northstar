'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  loadItemCatalogRecipes,
  loadHerbalistTiers,
  pickHerbalistBonusIngredient,
} = require('../../integration/host/item-catalog-adapter.cjs');
const { createCatalog } = require('../../integration/host/catalog.cjs');
const { createWorld } = require('../../integration/host/world.cjs');

const ROOT = path.resolve(__dirname, '../..');
const DEFAULTS = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/defaults.json'), 'utf8'));

function parseCraftingTagsFromTs() {
  const ts = fs.readFileSync(path.join(ROOT, 'src/domain/profession-workflows.ts'), 'utf8');
  const match = /const craftingTags = (\{[\s\S]*?\n\}) as const/.exec(ts);
  assert.ok(match, 'craftingTags must exist in profession-workflows.ts');
  // eslint-disable-next-line no-new-func
  return new Function(`return (${match[1]});`)();
}

test('item-catalog-adapter loads enabled recipes with valid policy tags, UI categories and Alfaiate on Tanning Rack', () => {
  const loaded = loadItemCatalogRecipes(ROOT);
  assert.ok(loaded, 'config/catalogo-itens must be present');
  assert.ok(loaded.recipes.length > 2000, `expected >2000 active recipes, got ${loaded.recipes.length}`);
  assert.ok(loaded.stats.disabled > 0);
  assert.ok(loaded.stats.missingInputs > 0);

  const craftingTags = parseCraftingTagsFromTs();
  const ranks = ['novice', 'apprentice', 'adept', 'expert', 'master'];
  const unlockedBy = (profession, rank) => {
    const idx = ranks.indexOf(rank);
    const set = new Set();
    for (let i = 0; i <= idx; i++) {
      for (const tag of craftingTags[profession][ranks[i]]) set.add(tag);
    }
    return set;
  };

  let tailorCount = 0;
  for (const r of loaded.recipes) {
    assert.equal(r.enabled, true);
    assert.ok(r.station?.stableFormKey, `${r.recipeId} must have station`);
    assert.ok(Array.isArray(r.inputs) && r.inputs.length > 0, `${r.recipeId} must have inputs`);
    assert.ok(r.categoryGroup && r.categoryLabel, `${r.recipeId} must have UI category metadata`);
    assert.ok(['small', 'large'].includes(r.craftingProfile), `${r.recipeId} must have craftingProfile`);

    const unlocked = unlockedBy(r.profession, r.requiredRank);
    assert.ok(unlocked.has(r.catalogTag), `${r.recipeId} tag ${r.catalogTag} not unlocked at ${r.profession}/${r.requiredRank}`);
    assert.ok(!['blacksmith.guild-heavy-armor', 'tanner.guild-light-armor', 'tailor.guild-clothes'].includes(r.catalogTag),
      `${r.recipeId} enabled recipe should not require unconfigured guild tag`);

    if (r.profession === 'tailor') {
      tailorCount += 1;
      assert.equal(r.station.stableFormKey, 'Skyrim.esm|07866A', 'Alfaiate must use CraftingTanningRack');
      assert.equal(r.station.editorId, 'CraftingTanningRack');
    }
  }
  assert.ok(tailorCount > 800, `expected >800 tailor recipes on Tanning Rack, got ${tailorCount}`);
});

test('Herbalist tiered pools respect rank ceiling and weighted probabilities', () => {
  const herb = loadHerbalistTiers(ROOT);
  assert.ok(herb);
  assert.equal(herb.tiers.novice.length, 31);
  assert.equal(herb.tiers.apprentice.length, 52);
  assert.equal(herb.tiers.adept.length, 49);
  assert.equal(herb.tiers.expert.length, 29);
  assert.equal(herb.tiers.master.length, 18); // 20 - 2 human remains (ineligible)

  const tierOfKey = new Map();
  for (const [tier, list] of Object.entries(herb.tiers)) {
    for (const item of list) tierOfKey.set(item.stableFormKey, tier);
  }

  assert.equal(pickHerbalistBonusIngredient(herb, 'novice', () => 0.1), null);
  assert.equal(pickHerbalistBonusIngredient(herb, 'apprentice', () => 0.1), null);

  let seed = 1;
  const prng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; };

  for (const [rank, forbidden] of [
    ['adept', new Set(['expert', 'master'])],
    ['expert', new Set(['master'])],
  ]) {
    for (let i = 0; i < 400; i++) {
      const picked = pickHerbalistBonusIngredient(herb, rank, prng);
      assert.ok(picked);
      assert.ok(!forbidden.has(tierOfKey.get(picked)), `${rank} must never draw ${tierOfKey.get(picked)}`);
    }
  }

  const seenMaster = new Set();
  for (let i = 0; i < 400; i++) seenMaster.add(tierOfKey.get(pickHerbalistBonusIngredient(herb, 'master', prng)));
  assert.ok(seenMaster.has('master') && seenMaster.has('novice'), 'master should draw across tiers');
});

test('Herbalist canary requires a Satchel and uses catalog stock with a 60-second cycle and 72-hour cooldown', () => {
  const canary = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/herbalism-local-canary.json'), 'utf8'));
  assert.equal(canary.sourceSystem, 'gathering-system');
  assert.equal(canary.activityDurationSeconds, 60);
  assert.equal(canary.cooldownSeconds, 259200);
  assert.equal(canary.capacity, 1);
  assert.ok(canary.satchel?.stableFormKey);
  assert.ok(canary.entries.length > 0);
  assert.equal(new Set(canary.entries.map(entry => entry.plantFormKey)).size, canary.entries.length);

  const { mp } = buildMockMpFromCatalogs();
  const catalog = createCatalog({ mp, root: ROOT, config: DEFAULTS });
  assert.equal(catalog.plants.size, canary.entries.length);
  for (const plant of catalog.plants.values()) {
    assert.equal(plant.profession, 'herbalist');
    assert.equal(plant.policy.activityDurationSeconds, 60);
    assert.equal(plant.policy.capacity, 1, 'Herbalist stock must come from the catalog, never the miner default of 500');
    assert.equal(plant.policy.cooldownSeconds, 259200);
    assert.equal(plant.toolIds.length, 1, 'the server catalog must resolve the Satchel requirement');
  }
});

function buildMockMpFromCatalogs() {
  const records = new Map();
  const keyToId = new Map();
  let nextId = 0x1000;

  const ensure = (key, type, editorId = '', kwIds = []) => {
    if (!key || !/^[^|]+\|[0-9A-Fa-f]{6}$/.test(key)) return null;
    const norm = `${key.split('|')[0]}|${key.split('|')[1].toUpperCase()}`;
    if (!records.has(norm)) {
      const id = nextId++;
      keyToId.set(norm, id);
      const fields = kwIds.length ? [{
        type: 'KWDA',
        data: Buffer.concat(kwIds.map(k => { const b = Buffer.alloc(4); b.writeUInt32LE(k, 0); return b; })),
      }] : [];
      records.set(norm, { id, key: norm, record: { type, editorId, fields }, toGlobalRecordId: x => x });
    }
    return records.get(norm).id;
  };

  // Core stations & tools
  const forgeKw = ensure('Skyrim.esm|088105', 'KYWD', 'CraftingSmithingForge');
  const tanKw = ensure('Skyrim.esm|07866A', 'KYWD', 'CraftingTanningRack');
  const cookKw = ensure('Skyrim.esm|0A5CB3', 'KYWD', 'CraftingCookpot');
  const ovenKw = ensure('HearthFires.esm|0117F7', 'KYWD', 'BYOHCraftingOven');
  const campKw = ensure('Campfire.esm|0422D0', 'KYWD', 'Camping_CampfireCookingShared');
  const millKw = ensure('Skyrim.esm|09C6DE', 'KYWD', 'isGrainMill');
  const churnKw = ensure('ccVSVSSE004-Kagrumez.esl|000001', 'KYWD', '');

  // Preload stations, tools, gathering entries and all catalog items
  const mining = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/mining-local-canary.json'), 'utf8'));
  const pickaxeEditorIds = ['weapPickaxe', 'SSDRocksplinterPickaxe', 'MAG_WeaponNotchedPickaxe', 'DLC2AncientNordPickaxe', 'DLC2RR03NordPickaxe'];
  const toolKey = id => typeof id === 'string' ? id : `Skyrim.esm|${id.toString(16).padStart(6, '0').toUpperCase()}`;
  mining.tools.pickaxeFormIds.forEach((id, i) => ensure(toolKey(id), 'WEAP', pickaxeEditorIds[i]));
  // Decisão do dev (29/11): a picareta nórdica também minera.
  assert.ok(mining.tools.pickaxeFormIds.includes('Dragonborn.esm|0398E6') && mining.tools.pickaxeFormIds.includes('Dragonborn.esm|0206F2'));
  ensure(`Skyrim.esm|${mining.noviceYield.coalFormId.toString(16).padStart(6, '0').toUpperCase()}`, 'MISC');
  for (const id of mining.gems.commonFormIds) ensure(`Skyrim.esm|${id.toString(16).padStart(6, '0').toUpperCase()}`, 'MISC');
  for (const res of Object.values(mining.resources)) ensure(`Skyrim.esm|${res.itemFormId.toString(16).padStart(6, '0').toUpperCase()}`, 'MISC');

  const herbCanary = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/herbalism-local-canary.json'), 'utf8'));
  ensure(herbCanary.satchel.stableFormKey, 'ARMO', herbCanary.satchel.editorId);
  for (const e of herbCanary.entries) {
    ensure(e.plantFormKey, 'FLOR', e.plantEditorId);
    ensure(e.ingredientFormKey, 'INGR', e.ingredientEditorId);
  }
  const farmCanary = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/farming-local-canary.json'), 'utf8'));
  ensure(farmCanary.toolFormKey, 'MISC', farmCanary.toolEditorId);
  for (const e of farmCanary.entries) {
    ensure(e.interactionReferenceFormKey, 'REFR');
    ensure(e.cropFormKey, 'FLOR', e.cropEditorId);
    for (const p of e.producePool) ensure(p.formKey, 'INGR', p.editorId);
  }
  const huntCanary = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/hunter-local-canary.json'), 'utf8'));
  for (const s of huntCanary.species) {
    ensure(s.npcFormKey, 'NPC_', s.npcEditorId);
    ensure(s.deathItemFormKey, 'LVLI', s.deathItemEditorId);
    for (const k of ['meat', 'hide', 'ingredient']) if (s[`${k}ItemFormKey`]) ensure(s[`${k}ItemFormKey`], 'MISC', s[`${k}ItemEditorId`]);
  }

  for (const t of ['Novato', 'Aprendiz', 'Adepto', 'Especialista', 'Mestre']) {
    const hj = JSON.parse(fs.readFileSync(path.join(ROOT, `config/catalogo-itens/Herbalista_${t}.json`), 'utf8'));
    for (const ing of hj.ingredients) ensure(ing.stableFormKey, 'INGR', ing.editorId);
  }

  const typeMap = { Armor: 'ARMO', Weapon: 'WEAP', Ammunition: 'AMMO', Ingestible: 'ALCH', Light: 'LIGH', MiscItem: 'MISC' };
  const loaded = loadItemCatalogRecipes(ROOT);
  for (const r of loaded.recipes) {
    ensure(r.station.stableFormKey, 'KYWD', r.station.editorId);
    ensure(r.output.stableFormKey, typeMap[r.output.type] || 'MISC', r.output.editorId);
    for (const inp of r.inputs) ensure(inp.itemKey, 'MISC', inp.editorId);
  }

  // Station FURN objects in world
  const furnaceFurnId = ensure('Test.esm|F00001', 'FURN', 'TestForge', [forgeKw]);
  const tanFurnId = ensure('Test.esm|F00002', 'FURN', 'TestTanningRack', [tanKw]);
  const cookFurnId = ensure('Test.esm|F00003', 'FURN', 'TestCookpot', [cookKw, ovenKw, campKw, millKw, churnKw].filter(Boolean));
  const ovenFurnId = ensure('Test.esm|F00004', 'FURN', 'TestOven', [ovenKw]);
  const millFurnId = ensure('Test.esm|F00005', 'FURN', 'TestMill', [millKw]);
  const potFurnId = ensure('Test.esm|F00006', 'FURN', 'TestPot', [cookKw]);
  ensure('Skyrim.esm|034CD6', 'MISC', 'RuinsLinenPile01');
  ensure('Skyrim.esm|033760', 'MISC', 'Charcoal');
  ensure('Skyrim.esm|06F993', 'MISC', 'Firewood01');
  ensure('Skyrim.esm|0800E4', 'MISC', 'LeatherStrips');

  const idToEntry = new Map([...records.values()].map(v => [v.id, v]));
  const props = new Map();
  const invMap = new Map();
  const sessions = new Map();

  const mp = {
    aetheriusOfficialIdentity: {
      session: actorId => {
        if (!sessions.has(actorId)) sessions.set(actorId, { actorId, userId: actorId + 100, profile_id: 1 });
        return sessions.get(actorId);
      },
      isCurrent: () => true,
    },
    getIdFromDesc(desc) {
      const [hex, plugin] = String(desc || '').split(':');
      if (!hex || !plugin) return 0;
      const key = `${plugin}|${hex.toUpperCase().padStart(6, '0')}`;
      return keyToId.get(key) || 0;
    },
    getDescFromId(id) {
      const e = idToEntry.get(id);
      if (!e) return '0:Skyrim.esm';
      const [p, h] = e.key.split('|');
      return `${parseInt(h, 16).toString(16)}:${p}`;
    },
    lookupEspmRecordById: id => idToEntry.get(id) || null,
    makeProperty() {},
    get(id, name) {
      if (name === 'aetheriusProfessionInventory') return invMap.get(id) || { version: 1, entries: [], receipt: null };
      if (name === 'locationalData') return { cellOrWorldDesc: 'Skyrim.esm|1', pos: [0, 0, 0] };
      if (name === 'baseDesc') return mp.getDescFromId(id);
      return props.get(`${id}:${name}`);
    },
    set(id, name, val) {
      if (name === 'aetheriusProfessionInventory' && val?.after) {
        invMap.set(id, { version: 1, entries: val.after.entries, receipt: val.receipt });
        return;
      }
      props.set(`${id}:${name}`, val);
    },
    sendCustomPacket() {},
    onActivate: null, onCraft: null, onTakeItem: null,
  };
  return { mp, records, keyToId, furnaceFurnId, tanFurnId, cookFurnId, ovenFurnId, millFurnId, potFurnId, invMap };
}

test('createCatalog loads new item catalog with compact definitions and resolves all stations', () => {
  const { mp } = buildMockMpFromCatalogs();
  const cat = createCatalog({ mp, root: ROOT, config: DEFAULTS });

  assert.ok(cat.recipes.size > 2000, `expected >2000 recipes, got ${cat.recipes.size}`);
  const craftingDefs = [...cat.definitions.values()].filter(d => d.category === 'crafting');
  assert.ok(craftingDefs.length <= 30, `coarse crafting definitions should be <=30, got ${craftingDefs.length}`);
  assert.equal(craftingDefs.filter(d => d.profession === 'alchemist').length, 5);
  assert.equal(cat.config.professionEnabled.alchemist, true);
  assert.equal(cat.config.professionEnabled.enchanter, false);
  assert.ok(cat.config.definitions.length === cat.definitions.size);
  assert.ok(cat.stationKeywords.size >= 4);
  assert.ok(cat.plants.size > 0);
  for (const plant of cat.plants.values()) {
    assert.ok(plant.herbalistTiers);
    assert.ok(plant.bonusPool.length >= 170);
  }
});

test('createWorld handles shared Tanning Rack (tanner + tailor), paginated snapshots <= 16 KiB, and forge/precision workflows', async () => {
  const mock = buildMockMpFromCatalogs();
  const { mp, furnaceFurnId, tanFurnId, cookFurnId } = mock;
  const actorId = 7;
  const charId = '11111111-1111-4111-8111-111111111111';
  const accId = '22222222-2222-4222-8222-222222222222';

  // Seed actor inventory with leather strips, linen, charcoal, firewood
  mock.invMap.set(actorId, {
    version: 1,
    entries: [
      { baseId: mock.keyToId.get('Skyrim.esm|0800E4'), count: 10 },
      { baseId: mock.keyToId.get('Skyrim.esm|034CD6'), count: 10 },
      { baseId: mock.keyToId.get('Skyrim.esm|033760'), count: 10 },
      { baseId: mock.keyToId.get('Skyrim.esm|06F993'), count: 10 },
    ],
    receipt: null,
  });

  const ops = new Map();
  let seq = 0;
  const runSql = (sql, params) => {
    if (sql.includes('SELECT * FROM') && sql.includes('operations')) {
      const row = ops.get(params?.[0]);
      return { rows: row ? [row] : [] };
    }
    if (sql.includes('INSERT INTO') && sql.includes('sequences')) return { rows: [{ sequence: ++seq }] };
    if (sql.includes('INSERT INTO') && sql.includes('operations')) {
      const row = {
        operation_id: params[0], character_id: params[1], sequence: params[2], status: 'prepared',
        binding: JSON.parse(params[3]), before_inventory: JSON.parse(params[4]), after_inventory: JSON.parse(params[5]),
        items: JSON.parse(params[6]), native_receipt: JSON.parse(params[7]), receipt: JSON.parse(params[8]),
      };
      ops.set(row.operation_id, row);
      return { rows: [row] };
    }
    if (sql.includes('UPDATE') && sql.includes('operations')) {
      const row = ops.get(params[0]);
      if (row) { row.status = params[1]; row.receipt = JSON.parse(params[2]); }
      return { rows: row ? [row] : [] };
    }
    return { rows: [] };
  };
  const pool = {
    async query(sql, params) { return runSql(sql, params); },
    async connect() { return { async query(sql, params) { return runSql(sql, params); }, release() {} }; },
  };

  let career = 'tailor';
  let rank = 'master';
  let clock = 1_000_000;
  const packets = [];
  mp.sendCustomPacket = (_uid, raw) => packets.push(JSON.parse(raw));
  const activeChar = { characterId: charId, accountId: accId, profileId: 1 };

  const world = await createWorld({
    mp, pool,
    commands: {
      getActiveActorByCharacterId: id => id === charId ? actorId : 0,
      getActiveCharacterData: id => id === actorId ? activeChar : null,
    },
    api: {
      assertCraftingRecipeEligible() {},
      calculateCraftingBenefits() { return { preservedIngredient: null, extraOutputQuantity: 0 }; },
      calculateHerbalistReward() { return { rewards: [] }; },
    },
    root: ROOT,
    config: DEFAULTS,
    settings: { nativeCraftingList: ['blacksmith', 'artificer', 'tanner', 'tailor', 'cook'] },
    now: () => clock,
    eligible: () => true,
    onDeathHook: () => () => {},
  });

  let settleCraft = false;
  world.bind({
    async getServerSnapshot() {
      return {
        ok: true,
        identityEpoch: 'epoch-1',
        snapshot: { revision: 1, selectedProfession: career, rank, xp: 0, pendingOperationId: null },
      };
    },
    async runActivity(_ctx, req) {
      if (settleCraft) {
        const reservation = { operationId: req.operationId, characterId: charId, epoch: 'epoch-1', sourceSystem: 'crafting-system', definitionId: req.definitionId, definitionRevision: 'world-1', compatibilitySignature: world.catalog.definitions.get(req.definitionId).compatibilitySignature, effectiveRank: rank };
        const receipt = await world.executors.crafting.commit({ sessionId: _ctx.sessionId, reservation, targetId: req.targetId });
        return { ok: receipt.terminal === 'committed', result: { status: receipt.terminal === 'committed' ? 'settled' : 'cancelled' } };
      }
      return { ok: true, result: { status: 'settled', operationId: req.operationId } };
    },
  });

  world.attachHooks();

  // Vanilla flora transfers are intercepted too; only the server cycle can award the ingredient.
  const herbPlant = mock.keyToId.get('Skyrim.esm|04D9FF');
  const herbIngredient = mock.keyToId.get('Skyrim.esm|04DA00');
  assert.equal(mp.onTakeItem(herbPlant, actorId, herbIngredient), false);

  // 1. Activating Tanning Rack opens Tailor when career is Tailor, and supports both Tanner & Tailor!
  assert.equal(mp.onActivate(tanFurnId, actorId), false);
  await new Promise(r => setImmediate(r));
  assert.equal(packets.at(-1).profession, 'tailor');

  // Paginated snapshot for tailor (800+ recipes) stays strictly under 16384 bytes per page!
  const ctx = { actorId, userId: actorId + 100, sessionId: 's1' };
  const allTailor = [];
  let offset = undefined;
  let pages = 0;
  do {
    const page = await world.handle(ctx, 'craftingWorkshopSnapshot', offset === undefined ? { profession: 'tailor' } : { profession: 'tailor', offset });
    assert.equal(page.ok, true);
    assert.ok(Buffer.byteLength(JSON.stringify(page)) <= 13000, `page ${pages} exceeded safe router margin`);
    allTailor.push(...page.recipes);
    offset = page.nextOffset ?? null;
    pages += 1;
  } while (offset !== null);
  assert.ok(pages >= 10, `expected multi-page tailor catalog, got ${pages} pages`);
  assert.ok(allTailor.length > 800);

  // Aetherius (23/11): na bancada compartilhada só abre a oficina da profissão do jogador.
  await assert.rejects(world.handle(ctx, 'tannerWorkshopSnapshot', {}), e => e.code === 'WRONG_WORKSTATION');
  career = 'tanner'; clock += 11000;
  assert.equal(mp.onActivate(tanFurnId, actorId), false);
  await new Promise(r => setImmediate(r));
  assert.equal(packets.at(-1).profession, 'tanner');
  assert.equal(packets.at(-1).pose, 'tanning');

  // Paginated snapshot for tanner also stays under 16384 bytes!
  const allTanner = [];
  offset = undefined;
  do {
    const page = await world.handle(ctx, 'tannerWorkshopSnapshot', offset === undefined ? {} : { offset });
    assert.equal(page.ok, true);
    assert.ok(Buffer.byteLength(JSON.stringify(page)) <= 13000);
    allTanner.push(...page.recipes);
    offset = page.nextOffset ?? null;
  } while (offset !== null);
  assert.ok(allTanner.length > 600);

  // Northstar: o compartilhamento exige a mesma família de bancada.
  const packetsBeforeWrongStation = packets.length;
  assert.equal(mp.onActivate(furnaceFurnId, actorId), false);
  await new Promise(r => setImmediate(r));
  assert.equal(packets.length, packetsBeforeWrongStation, 'o Curtidor não abre oficina na forja');

  career = 'blacksmith';
  assert.equal(mp.onActivate(tanFurnId, actorId), false);
  await new Promise(r => setImmediate(r));
  assert.equal(packets.length, packetsBeforeWrongStation, 'o Ferreiro não abre oficina no curtume');

  rank = 'novice'; packets.length = 0;
  // 2. Activating Forge opens Blacksmith and allows forgeWorkshopAction begin + strike/bellows + cancel + close
  assert.equal(mp.onActivate(furnaceFurnId, actorId), false);
  await new Promise(r => setImmediate(r));
  assert.equal(packets.at(-1).profession, 'blacksmith');

  const forgeSnap = await world.handle(ctx, 'craftingWorkshopSnapshot', { profession: 'blacksmith' });
  assert.equal(forgeSnap.ok, true);
  assert.ok(forgeSnap.workshopId);
  let allForge = [...forgeSnap.recipes], pageOffset = forgeSnap.nextOffset;
  while (pageOffset != null) {
    const page = await world.handle(ctx, 'craftingWorkshopSnapshot', {profession:'blacksmith', offset:pageOffset, workshopId:forgeSnap.workshopId});
    allForge.push(...page.recipes); pageOffset = page.nextOffset;
  }
  const native = packets.filter(p => p.customPacketType === 'aetheriusProfessionNative').flatMap(p => p.recipes);
  const cefAvailable = allForge.filter(r => r.requiredRank === 'novice');
  assert.deepEqual(native.map(r => r.id).sort(), cefAvailable.map(r => r.id).sort());
  console.log('PARITY novice native sent=' + native.length + ' cef available=' + cefAvailable.length + ' cef total=' + allForge.length);
  rank = 'master';
  const firstForgeRecipe = forgeSnap.recipes[0];
  await assert.rejects(world.handle(ctx, 'forgeWorkshopAction', {
    workshopId: forgeSnap.workshopId, action: 'begin', recipeId: firstForgeRecipe.id,
  }), e => e.code === 'MATERIALS_MISSING');
  const stockRecipe = id => {
    const recipe = world.catalog.recipes.get(id);
    const keys = [...recipe.inputs.map(x => x.key), ...(recipe.alternatives || []).flatMap(x => x.allowed.map(y => y.key))];
    for (const key of keys) {
      const baseId = world.catalog.resolve(key).id;
      const entries = mock.invMap.get(actorId).entries;
      const entry = entries.find(x => x.baseId === baseId);
      if (entry) entry.count = 100; else entries.push({ baseId, count: 100 });
    }
  };
  stockRecipe(firstForgeRecipe.id);
  const beginForge = await world.handle(ctx, 'forgeWorkshopAction', {
    workshopId: forgeSnap.workshopId, action: 'begin', recipeId: firstForgeRecipe.id,
  });
  assert.equal(beginForge.ok, true);
  assert.equal(beginForge.forge.stage, 'HEAT_FORGE');
  const savedInventory = structuredClone(mock.invMap.get(actorId));
  mock.invMap.get(actorId).entries = [];
  await assert.rejects(world.handle(ctx, 'forgeWorkshopAction', {
    workshopId: forgeSnap.workshopId, action: 'bellows', attemptId: beginForge.forge.attemptId, elapsedMs: 100, pumps: [],
  }), e => e.code === 'MATERIALS_MISSING');
  mock.invMap.set(actorId, savedInventory);

  const cancelForge = await world.handle(ctx, 'forgeWorkshopAction', { workshopId: forgeSnap.workshopId, action: 'cancel' });
  assert.equal(cancelForge.ok, true);
  assert.equal(cancelForge.forge, null);

  // Aetherius (23/11): estação de outra profissão (panela) não abre para o Ferreiro.
  const before = packets.length;
  assert.equal(mp.onActivate(cookFurnId, actorId), false);
  await new Promise(r => setImmediate(r));
  assert.equal(packets.length, before);

  // 3. Cookpot session paginates cleanly (Northstar: workshopPreviewToken removido)
  career = 'cook';
  assert.equal(mp.onActivate(cookFurnId, actorId), false);
  await new Promise(r => setImmediate(r));
  assert.equal(packets.at(-1).profession, 'cook');
  const allCook = [];
  offset = undefined;
  do {
    const page = await world.handle(ctx, 'craftingWorkshopSnapshot', offset === undefined ? { profession: 'cook' } : { profession: 'cook', offset });
    assert.equal(page.ok, true);
    assert.ok(Buffer.byteLength(JSON.stringify(page)) <= 13000);
    allCook.push(...page.recipes);
    offset = page.nextOffset ?? null;
  } while (offset !== null);
  assert.ok(allCook.length >= 60);

  await assert.rejects(() => world.handle(ctx, 'workshopPreviewToken', { profession: 'cook', recipeId: allCook[0].id }));

  // 4. Tailor mold failure charges RuinsLinenPile01 without advancing stage and returns retry workflow
  career = 'tailor';
  assert.equal(mp.onActivate(tanFurnId, actorId), false);
  await new Promise(r => setImmediate(r));
  const tailorSnap = await world.handle(ctx, 'craftingWorkshopSnapshot', { profession: 'tailor' });
  stockRecipe(tailorSnap.recipes[0].id);
  const linenEntry = mock.invMap.get(actorId).entries.find(e => e.baseId === mock.keyToId.get('Skyrim.esm|034CD6'));
  const linenSaved = linenEntry.count; linenEntry.count = 0;
  await assert.rejects(world.handle(ctx, 'craftingWorkshopBegin', { profession: 'tailor', recipeId: tailorSnap.recipes[0].id }), e => e.code === 'TAILOR_PREPARATION_MISSING' && /panos de linho/.test(e.publicMessage));
  linenEntry.count = linenSaved;
  const tailorBegin = await world.handle(ctx, 'craftingWorkshopBegin', { profession: 'tailor', recipeId: tailorSnap.recipes[0].id });
  assert.equal(tailorBegin.ok, true);
  assert.equal(tailorBegin.workflow.stage, 'SPREAD_CLOTH');

  const tailorAdv = await world.handle(ctx, 'craftingWorkshopAdvance', { profession: 'tailor', expectedStage: 'SPREAD_CLOTH' });
  assert.equal(tailorAdv.ok, true);
  assert.equal(tailorAdv.workflow.stage, 'MARK_PATTERN');

  clock += 11000;
  const linenId = mock.keyToId.get('Skyrim.esm|034CD6');
  const linenBefore = mock.invMap.get(actorId).entries.find(e => e.baseId === linenId).count;
  const badMold = await world.handle(ctx, 'craftingWorkshopInput', {
    profession: 'tailor', action: 'mold', expectedStage: 'MARK_PATTERN', path: Array(30).fill({ x: 0.9, y: 0.9, t: 400 }),
  });
  assert.equal(badMold.ok, false);
  assert.equal(badMold.code, 'INVALID_MOLD_TRACE');
  assert.equal(badMold.workflow.stage, 'MARK_PATTERN');
  assert.equal(badMold.workflow.attempt, 2);
  const linenAfter = mock.invMap.get(actorId).entries.find(e => e.baseId === linenId).count;
  assert.equal(linenBefore - linenAfter, 1);

  // A forja compartilhada abre a profissão selecionada; preparo é adicional aos ingredientes.
  career = 'artificer'; clock += 11000;
  assert.equal(mp.onActivate(furnaceFurnId, actorId), false);
  await new Promise(r => setImmediate(r));
  assert.equal(packets.at(-1).profession, 'artificer');
  const artSnap = await world.handle(ctx, 'craftingWorkshopSnapshot', { profession: 'artificer' });
  stockRecipe(artSnap.recipes[0].id);
  const charcoalEntry = mock.invMap.get(actorId).entries.find(e => e.baseId === mock.keyToId.get('Skyrim.esm|033760'));
  const charcoalSaved = charcoalEntry.count; charcoalEntry.count = 0;
  await assert.rejects(world.handle(ctx, 'craftingWorkshopBegin', { profession: 'artificer', recipeId: artSnap.recipes[0].id }), e => e.code === 'ARTIFICER_PREPARATION_MISSING' && /carvão/.test(e.publicMessage));
  charcoalEntry.count = charcoalSaved;
  const artBegin = await world.handle(ctx, 'craftingWorkshopBegin', { profession: 'artificer', recipeId: artSnap.recipes[0].id });
  assert.equal(artBegin.workflow.stage, 'PREPARE_BENCH');
  const artAdvance = await world.handle(ctx, 'craftingWorkshopAdvance', { profession: 'artificer', expectedStage: 'PREPARE_BENCH' });
  assert.equal(artAdvance.workflow.stage, 'ENGRAVE_DESIGN');
  console.log('BEGIN/ADVANCE tailor and artificer: missing preparation rejected; supplied preparation advances');

  // Receita real do catálogo: 1 couro -> 2 ataduras.
  const leatherKey = 'Skyrim.esm|0DB5D2';
  assert.ok(mock.keyToId.has(leatherKey), 'couro disponível no mock');
  const bandage = [...world.catalog.recipes.values()].find(r => r.profession === 'tailor' && r.output.key === 'Skyrim.esm|034CD6');
  assert.ok(bandage); assert.equal(bandage.requiredRank, 'novice'); assert.equal(bandage.output.count, 2);
  assert.deepEqual(bandage.inputs.map(i => [i.key, i.count]), [[leatherKey, 1]]);
  career = 'tailor'; rank = 'novice'; clock += 11000;
  assert.equal(mp.onActivate(tanFurnId, actorId), false);
  await new Promise(r => setImmediate(r));
  const entries = mock.invMap.get(actorId).entries;
  entries.find(e => e.baseId === linenId).count = 0;
  let leather = entries.find(e => e.baseId === mock.keyToId.get(leatherKey));
  if (!leather) { leather = { baseId: mock.keyToId.get(leatherKey), count: 1 }; entries.push(leather); } else leather.count = 1;
  let page = await world.handle(ctx, 'craftingWorkshopSnapshot', { profession: 'tailor' });
  while (!page.recipes.some(r => r.id === bandage.recipeId) && page.nextOffset != null) page = await world.handle(ctx, 'craftingWorkshopSnapshot', { profession: 'tailor', offset: page.nextOffset, workshopId: page.workshopId });
  assert.deepEqual(page.recipes.find(r => r.id === bandage.recipeId).preparation, { owned: 0, count: 2, exempt: true });
  leather.count = 0;
  await assert.rejects(world.handle(ctx, 'craftingWorkshopBegin', { profession: 'tailor', recipeId: bandage.recipeId }), e => e.code === 'MATERIALS_MISSING');
  leather.count = 1;
  let step = await world.handle(ctx, 'craftingWorkshopBegin', { profession: 'tailor', recipeId: bandage.recipeId });
  assert.equal(step.workflow.traceMaterialExempt, true);
  step = await world.handle(ctx, 'craftingWorkshopAdvance', { profession: 'tailor', expectedStage: 'SPREAD_CLOTH' });
  clock += 11000;
  step = await world.handle(ctx, 'craftingWorkshopInput', { profession: 'tailor', expectedStage: 'MARK_PATTERN', action: 'mold', path: [{ x: 0.9, y: 0.9, t: 0 }, { x: 0.9, y: 0.9, t: 500 }] });
  assert.equal(step.code, 'INVALID_MOLD_TRACE'); assert.equal(step.workflow.attempt, 2);
  const contour = step.workflow.challenge.target, path = [];
  for (let i = 0; i < contour.length - 1; i++) for (let j = 0; j < 10; j++) {
    const t = j / 10, a = contour[i], b = contour[i + 1];
    path.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t });
  }
  path.push({ x: contour.at(-1)[0], y: contour.at(-1)[1] });
  path.forEach((point, i) => { point.t = Math.round(i * 12000 / (path.length - 1)); });
  clock += 13000;
  step = await world.handle(ctx, 'craftingWorkshopInput', { profession: 'tailor', expectedStage: 'MARK_PATTERN', action: 'mold', path });
  assert.equal(step.workflow.stage, 'STITCH_SEAMS');
  while (step.workflow.stage === 'STITCH_SEAMS') {
    clock = step.workflow.challenge.windowStartedAt + step.workflow.challenge.targetDelayMs;
    step = await world.handle(ctx, 'craftingWorkshopInput', { profession: 'tailor', expectedStage: 'STITCH_SEAMS', action: 'stitch' });
  }
  const challenge = step.workflow.challenge;
  const clicks = challenge.targets.map((p, i) => ({ x: p.x, y: p.y, t: i * challenge.minGapMs }));
  clock += clicks.at(-1).t + 100;
  step = await world.handle(ctx, 'craftingWorkshopInput', { profession: 'tailor', expectedStage: 'HEM', action: 'hem', clicks });
  assert.equal(step.workflow.stage, 'FINAL_COMMIT');
  settleCraft = true;
  const done = await world.handle(ctx, 'craftingWorkshopCraft', { profession: 'tailor', recipeId: bandage.recipeId, workflowId: step.workflow.workflowId });
  assert.equal(done.ok, true);
  assert.equal(mock.invMap.get(actorId).entries.find(e => e.baseId === linenId).count, 2);
  assert.equal(mock.invMap.get(actorId).entries.find(e => e.baseId === mock.keyToId.get(leatherKey))?.count || 0, 0);
  settleCraft = false;
  console.log('BANDAGE zero linen: retry, full workflow, 1 leather consumed and 2 linen received');

  // Compara IDs nativos com o snapshot da mesma estação e profissão, no grau Novato.
  for (const [prof, target] of [['blacksmith', furnaceFurnId], ['artificer', furnaceFurnId],
    ['tanner', tanFurnId], ['tailor', tanFurnId], ['cook', mock.potFurnId], ['cook', mock.ovenFurnId], ['cook', mock.millFurnId]]) {
    for (const currentRank of ['novice', 'apprentice', 'adept', 'expert', 'master']) {
    career = prof; rank = currentRank; clock += 11000; packets.length = 0;
    assert.equal(mp.onActivate(target, actorId), false);
    await new Promise(r => setImmediate(r));
    const nativePackets = packets.filter(p => p.customPacketType === 'aetheriusProfessionNative');
    assert.ok(nativePackets.length, 'faltou catálogo nativo para ' + prof + ' / ' + target);
    assert.ok(nativePackets.every(p => p.profession === prof));
    const ids = nativePackets.flatMap(p => p.recipes.map(r => r.id)).sort();
    if (prof === 'artificer' || prof === 'blacksmith') {
      const pickaxes = nativePackets.flatMap(p => p.recipes).filter(r => r.out[0] === 'Skyrim.esm|0E3C16');
      assert.equal(pickaxes.length, 1, `${prof} must show one standard pickaxe`);
      assert.equal(pickaxes[0].id, `${prof}.iron.pickaxe`);
    }
    if (prof === 'artificer') {
      for (const id of ['artificer.iron.pickaxe', 'artificer.tool.ssdrocksplinter-pickaxe', 'artificer.tool.pitchfork001', 'artificer.tool.pitchfork002', 'artificer.bag.alchemist-satchel', 'artificer.torch.torch01']) assert.ok(ids.includes(id), id);
      assert.equal(new Set(ids).size, ids.length);
      assert.ok(!ids.includes('blacksmith.iron.pickaxe'));
    }
    if (prof === 'blacksmith') {
      assert.ok(ids.includes('blacksmith.iron.pickaxe'));
      assert.ok(!ids.includes('artificer.iron.pickaxe'));
      assert.equal(new Set(ids).size, ids.length);
    }
    // Decisão do dev (29/11): picareta nórdica só no Ferreiro Mestre.
    const nordPickaxes = ['blacksmith.tool.dlc2-ancient-nord-pickaxe', 'blacksmith.tool.dlc2-rr03-nord-pickaxe'];
    assert.ok(!ids.some(id => id.startsWith('artificer.tool.dlc2-')), `${prof}/${rank}: Artífice sem picareta nórdica`);
    if (prof === 'blacksmith') for (const id of nordPickaxes) assert.equal(ids.includes(id), rank === 'master', `${id} só no Mestre (${rank})`);
    if (prof === 'tailor') assert.ok(ids.includes('tailor.material.ruins-linen-pile'));
    const action = prof === 'tanner' ? 'tannerWorkshopSnapshot' : 'craftingWorkshopSnapshot';
    let off, snapIds = [], ws;
    do {
      const payload = { ...(prof === 'tanner' ? {} : {profession:prof}), ...(off === undefined ? {} : {offset:off,workshopId:ws}) };
      const page = await world.handle(ctx, action, payload); ws = page.workshopId;
      snapIds.push(...page.recipes.filter(r => ['novice', 'apprentice', 'adept', 'expert', 'master'].indexOf(r.requiredRank) <= ['novice', 'apprentice', 'adept', 'expert', 'master'].indexOf(rank)).map(r => r.id)); off = page.nextOffset;
    } while (off != null);
    assert.deepEqual(ids, snapIds.sort());
    console.log('PARITY '+prof+' rank='+rank+' station='+target+' native='+ids.length+' cef='+snapIds.length);
    }
  }

  await world.stop();
});
