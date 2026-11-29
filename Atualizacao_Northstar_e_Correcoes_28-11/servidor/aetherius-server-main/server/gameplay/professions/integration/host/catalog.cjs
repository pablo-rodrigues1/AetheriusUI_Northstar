'use strict';
const { readFileSync } = require('node:fs');
const { join, resolve: resolvePath } = require('node:path');
const { digest, fail } = require('./journal.cjs');
const { loadItemCatalogRecipes, loadHerbalistTiers } = require('./item-catalog-adapter.cjs');
const { createFarmPools } = require('./farm-pools.cjs');

const ranks = ['novice', 'apprentice', 'adept', 'expert', 'master'];

function stable(key) {
  if (typeof key !== 'string') fail('INVALID_FORM_KEY');
  const match = /^([^|:/\\\x00-\x1f]{1,128})[|:]([0-9a-f]{6})$/i.exec(key);
  if (!match || match[1] !== match[1].trim() || !/.+\.(esm|esp|esl)$/i.test(match[1])) fail('INVALID_FORM_KEY');
  return `${match[1]}|${match[2].toUpperCase()}`;
}

function createCatalog({ mp, root, config, world = {}, namesFile = resolvePath(root, '../../config/item-names-ptbr.json'),
  effectNamesFile = resolvePath(root, '../../config/effect-names-ptbr.json') }) {
  const read = name => JSON.parse(readFileSync(join(root, 'config', name), 'utf8'));
  // Aetherius (25/11): nome que o jogo exibe (PT-BR), gerado por aetherius-local/traducao/nomes_ptbr.py — o mesmo
  // mapa do painel admin. Sem o arquivo, a UI usa os nomes do catálogo (inglês do COBJ).
  let names = null, effectNames = null;
  try { names = JSON.parse(readFileSync(namesFile, 'utf8')); } catch { /* sem mapa */ }
  // Nomes PT-BR dos efeitos mágicos (aetherius-local/traducao/efeitos_ptbr.py), para os efeitos da comida na oficina.
  try { effectNames = JSON.parse(readFileSync(effectNamesFile, 'utf8')); } catch { /* sem mapa */ }
  function lookupName(map, key, fallback) {
    if (!map || typeof key !== 'string') return fallback;
    const m = /^(.+)[|:]([0-9a-f]{1,8})$/i.exec(key);
    const name = m && map[`${parseInt(m[2], 16).toString(16)}:${m[1].toLowerCase()}`];
    return typeof name === 'string' && name.trim() && name.length <= 80 ? name : fallback;
  }
  const displayName = (key, fallback) => lookupName(names, key, fallback);
  /** desc "hex:Plugin" (mp.getDescFromId) do MGEF -> nome PT-BR ou fallback. */
  const effectName = (desc, fallback) => {
    const m = typeof desc === 'string' && /^([0-9a-f]{1,8}):(.+)$/i.exec(desc);
    return m ? lookupName(effectNames, `${m[2]}|${m[1]}`, fallback) : fallback;
  };
  const ids = new Map(), definitions = new Map(), recipes = new Map(), plants = new Map(), farms = new Map(), species = new Map(), issues = [];
  const farmSites = [], farmCrops = new Map();
  const stationKeywords = new Set();

  function resolve(key, editorId, types) {
    key = stable(key);
    let value = ids.get(key);
    if (!value) {
      const [plugin, hex] = key.split('|');
      const id = mp.getIdFromDesc(`${parseInt(hex, 16).toString(16)}:${plugin}`);
      const lookup = id && mp.lookupEspmRecordById(id), record = lookup?.record;
      if (!record) fail('CATALOG_RECORD_MISSING');
      value = { id, key, record, lookup };
      ids.set(key, value);
    }
    if (editorId && value.record.editorId !== editorId) fail('CATALOG_EDITOR_ID_CHANGED');
    if (types && !types.includes(value.record.type)) fail('CATALOG_RECORD_TYPE_CHANGED');
    return value;
  }

  function attempt(label, effect) {
    try { return effect(); }
    catch (error) {
      issues.push({ entry: label, code: error.code || 'CATALOG_RECORD_UNAVAILABLE' });
      return null;
    }
  }

  function definition(profession, rank, category, signature, explicitId = null) {
    const id = explicitId || `world.${profession}.${rank}.${signature.slice(0, 20)}`;
    if (!definitions.has(id)) {
      definitions.set(id, Object.freeze({
        id,
        profession,
        category,
        activityKind: category === 'gathering' ? 'gathering' : 'production',
        requiredRank: rank,
        sourceSystem: category === 'gathering' ? 'gathering-system' : 'crafting-system',
        enabled: true,
        definitionRevision: 'world-1',
        compatibilitySignature: signature,
        baseVigorCost: config.vigor.defaultActionCost,
      }));
    }
    return id;
  }

  // ---- Coleta ----
  const mining = read('mining-local-canary.json');
  const herbalism = read('herbalism-local-canary.json');
  const farming = read('farming-local-canary.json');
  const hunting = read('hunter-local-canary.json');
  const vanilla = id => `Skyrim.esm|${id.toString(16).padStart(6, '0').toUpperCase()}`;

  // Northstar: além dos IDs do Skyrim.esm, aceita "Plugin.esm|ID" (picareta nórdica do Dragonborn).
  const toolKey = id => typeof id === 'string' ? id : vanilla(id);
  const pickaxes = mining.tools.pickaxeFormIds.map(id => attempt(toolKey(id), () => resolve(toolKey(id), null, ['WEAP'])?.id)).filter(Boolean);
  const coal = attempt('mining.coal', () => resolve(vanilla(mining.noviceYield.coalFormId), null, ['MISC']).key);
  const gems = mining.gems.commonFormIds.map(id => attempt(vanilla(id), () => resolve(vanilla(id), null, ['MISC']).key)).filter(Boolean);
  const mines = Object.entries(mining.resources).flatMap(([tier, item]) => {
    const value = attempt(`mine.${tier}`, () => {
      const primary = resolve(vanilla(item.itemFormId), null, ['MISC']).key;
      const signature = digest({ tier, item, policy: mining.mine, primary, coal, gems, pickaxes });
      return {
        tier, primary, coal, gems, pickaxes, prefixes: item.activatorEditorIdPrefixes,
        definitionId: definition('miner', item.requiredRank, 'gathering', signature), policy: mining.mine,
      };
    });
    return value ? [value] : [];
  });

  const satchel = attempt('herbalist.satchel', () => resolve(herbalism.satchel.stableFormKey, herbalism.satchel.editorId, ['ARMO']).id);
  const loadedHerbTiers = loadHerbalistTiers(root);
  let herbalistTiers = null;
  let bonusPool = [];

  if (loadedHerbTiers) {
    const resolvedTiers = {};
    const flatSet = new Set();
    for (const tier of ranks) {
      resolvedTiers[tier] = [];
      for (const item of loadedHerbTiers.tiers[tier] || []) {
        const resolved = attempt(`herbalist.${tier}.${item.editorId || item.stableFormKey}`, () => resolve(item.stableFormKey, item.editorId, ['INGR']));
        if (!resolved) continue;
        resolvedTiers[tier].push({ key: resolved.key, editorId: item.editorId, weight: item.weight });
        flatSet.add(resolved.key);
      }
    }
    bonusPool = [...flatSet];
    if (bonusPool.length) {
      herbalistTiers = { tiers: resolvedTiers, tierWeights: loadedHerbTiers.tierWeights };
    }
  }
  if (!bonusPool.length) {
    bonusPool = (world.herbalistBonusPool || []).map(key => attempt(`bonus.${key}`, () => resolve(key, null, ['INGR']).key)).filter(Boolean);
  }

  // Northstar (29/11): o catálogo cobre todas as plantas botânicas da load order (~100). Uma definição
  // por grau, como nas receitas, mantém o releaseConfig compacto; a assinatura cobre o canário inteiro,
  // então qualquer mudança de planta, ingrediente ou política invalida as definições.
  const herbalistDefinitions = Object.fromEntries(ranks.map(rank => [rank, definition('herbalist', rank, 'gathering', digest({ rank, bonusPool, herbalistTiers, policy: herbalism }))]));
  for (const item of herbalism.entries) attempt(item.plantFormKey, () => {
    const plant = resolve(item.plantFormKey, item.plantEditorId, ['FLOR', 'TREE']);
    const ingredient = resolve(item.ingredientFormKey, item.ingredientEditorId, ['INGR']).key;
    const row = { profession: 'herbalist', ingredient, toolIds: satchel ? [satchel] : [], policy: herbalism, bonusPool, herbalistTiers };
    row.definitions = herbalistDefinitions;
    plants.set(plant.id, row);
  });

  // Aetherius (23/11): a ferramenta do Fazendeiro é o forcado vanilla (Pitchfork001/002); qualquer um serve.
  const farmerTool = attempt('farmer.tool', () => resolve(world.farmerTool?.key || farming.toolFormKey, world.farmerTool?.editorId || farming.toolEditorId, ['MISC']).id);
  const farmerTools = [farmerTool, ...(world.farmerToolAlternates || []).map(alt => attempt(`farmer.tool.${alt.key}`, () => resolve(alt.key, alt.editorId, ['MISC']).id))].filter(Boolean);
  for (const item of farming.entries) attempt(item.interactionReferenceFormKey, () => {
    const ref = resolve(item.interactionReferenceFormKey, null, ['REFR']);
    const crop = resolve(item.cropFormKey, item.cropEditorId, ['TREE', 'FLOR']);
    const pool = item.producePool.flatMap(p => {
      if (!Number.isInteger(p.weight) || p.weight < 1 || p.weight > 100) fail('INVALID_FARM_WEIGHT');
      return Array(p.weight).fill(resolve(p.formKey, p.editorId, ['INGR', 'ALCH']).key);
    });
    const row = { profession: 'farmer', crop: crop.id, pool, siteId: item.farmSiteId, toolIds: farmerTools, policy: farming };
    row.definitions = Object.fromEntries(ranks.map(rank => [rank, definition('farmer', rank, 'gathering', digest({ item, rank, policy: farming, tool: world.farmerTool || farming.toolFormKey, alternates: world.farmerToolAlternates || [] }))]));
    farms.set(ref.id, row);
  });

  // Aetherius (23/11): fazendas inteiras. Cada fazenda autorizada tem um centro (marcador de mapa) e um
  // raio; qualquer planta de cultivo (farmCrops) dentro dele, no mesmo worldspace, é ponto de colheita
  // do Fazendeiro e rende o produto da própria planta. A cota/recarga é por fazenda (siteId).
  for (const crop of farming.farmCrops || []) attempt(crop.cropFormKey, () => {
    const plant = resolve(crop.cropFormKey, crop.cropEditorId, ['TREE', 'FLOR']);
    farmCrops.set(plant.id, { crop: plant.id, pool: [resolve(crop.produceFormKey, crop.produceEditorId, ['INGR', 'ALCH']).key] });
  });
  // Pools do Fazendeiro (farm-pools.json, relido quando muda) e adaptador de posse.
  const farmPools = createFarmPools({ file: join(root, 'config', 'farm-pools.json'), resolveKey: key => resolve(key, null, ['INGR', 'ALCH']).key });
  for (const site of farming.farmSites || []) attempt(site.farmSiteId, () => {
    const worldspace = resolve(site.worldspaceFormKey, null, ['WRLD']);
    if (!Array.isArray(site.center) || site.center.length !== 3 || !site.center.every(Number.isFinite)) fail('INVALID_FARM_SITE');
    const row = {
      profession: 'farmer', siteId: site.farmSiteId, displayName: site.displayName, center: site.center,
      radius: Number(site.radiusUnits) > 0 ? Number(site.radiusUnits) : 4000, worldDesc: mp.getDescFromId(worldspace.id),
      toolIds: farmerTools, policy: farming,
    };
    row.definitions = Object.fromEntries(ranks.map(rank => [rank, definition('farmer', rank, 'gathering', digest({ site, rank, policy: farming, crops: farming.farmCrops, tool: world.farmerTool || farming.toolFormKey, alternates: world.farmerToolAlternates || [] }))]));
    farmSites.push(row);
  });

  for (const item of hunting.species) attempt(item.speciesId, () => {
    const npc = resolve(item.npcFormKey, item.npcEditorId, ['NPC_']);
    resolve(item.deathItemFormKey, item.deathItemEditorId, ['LVLI']);
    const rewards = {};
    for (const kind of ['meat', 'hide', 'ingredient']) {
      if (item[`${kind}ItemFormKey`]) rewards[`${kind}Item`] = resolve(item[`${kind}ItemFormKey`], item[`${kind}ItemEditorId`], ['MISC', 'INGR', 'ALCH']).key;
    }
    const row = { profession: 'hunter', rewards, policy: { ...hunting, capacity: 1, cooldownSeconds: 315360000, maxConcurrentWorkers: 1, activityDurationSeconds: 0, leaseGraceSeconds: 45 }, toolIds: null };
    row.definitions = Object.fromEntries(ranks.map(rank => [rank, definition('hunter', rank, 'gathering', digest({ item, rank }))]));
    species.set(npc.id, row);
  });

  // ---- Artesãos ----
  const itemCatalog = loadItemCatalogRecipes(root);
  let itemCatalogStats = null;

  if (itemCatalog) {
    issues.push(...itemCatalog.skippedIssues);
    itemCatalogStats = itemCatalog.stats;
    const grouped = new Map();

    for (const row of itemCatalog.recipes) {
      attempt(row.recipeId, () => {
        const output = resolve(row.output.stableFormKey, row.output.editorId, ['ARMO', 'WEAP', 'AMMO', 'MISC', 'ALCH', 'LIGH', 'SLGM']);
        const station = resolve(row.station.stableFormKey, row.station.editorId, ['KYWD']);
        const inputs = row.inputs.map(input => {
          if (!input.itemKey) fail('RECIPE_ALTERNATIVES_UNRESOLVED');
          return { ...input, key: resolve(input.itemKey, input.editorId, ['MISC', 'INGR', 'ALCH', 'SLGM', 'ARMO', 'WEAP', 'AMMO']).key };
        });
        const alternatives = (row.inputAlternatives || []).map(group => {
          if (!Array.isArray(group.allowed) || !group.allowed.length) fail('RECIPE_ALTERNATIVES_UNRESOLVED');
          const allowed = group.allowed.map(item => attempt(`${row.recipeId}.${item.stableFormKey}`, () => ({ ...item, key: resolve(item.stableFormKey, item.editorId, ['MISC']).key }))).filter(Boolean);
          if (!allowed.length) fail('RECIPE_ALTERNATIVES_UNRESOLVED');
          return { ...group, allowed };
        });
        const recipe = {
          ...row,
          profession: row.profession,
          output: { key: output.key, editorId: row.output.editorId, count: row.output.count || 1 },
          stationKey: station.key,
          stationId: station.id,
          inputs,
          alternatives,
        };
        stationKeywords.add(station.id);
        recipes.set(row.recipeId, recipe);
        const groupKey = `${row.profession}|${row.requiredRank}`;
        if (!grouped.has(groupKey)) grouped.set(groupKey, []);
        grouped.get(groupKey).push(recipe);
      });
    }

    // Coarse definitions keep releaseConfig compact (~25 crafting definitions) while invalidating
    // any group whose recipes change.
    for (const [groupKey, groupRecipes] of grouped) {
      const [profession, rank] = groupKey.split('|');
      const signature = digest({
        groupKey,
        recipes: groupRecipes
          .map(r => ({ id: r.recipeId, out: r.output, st: r.stationKey, in: r.inputs.map(i => [i.key, i.count, i.preservationEligible]), tag: r.catalogTag, ctag: r.contentTag || null }))
          .sort((a, b) => a.id.localeCompare(b.id)),
      });
      const defId = definition(profession, rank, 'crafting', signature, `world.${profession}.${rank}.crafting.${signature.slice(0, 16)}`);
      for (const r of groupRecipes) r.definitionId = defId;
    }
  } else {
    for (const profession of ['blacksmith', 'tanner', 'tailor', 'cook']) {
      const catalog = read(`${profession}-recipe-catalog.json`);
      for (const row of catalog.recipes) if (row.status === 'ready_for_owner_integration' && !row.disabled) attempt(row.recipeId, () => {
        const output = resolve(row.output.stableFormKey, row.output.editorId, ['ARMO', 'WEAP', 'AMMO', 'MISC', 'ALCH', 'LIGH', 'SLGM']);
        const station = resolve(row.station.stableFormKey, row.station.editorId, ['KYWD']);
        const inputs = row.inputs.map(input => {
          if (!input.itemKey) fail('RECIPE_ALTERNATIVES_UNRESOLVED');
          return { ...input, key: resolve(input.itemKey, input.editorId, ['MISC', 'INGR', 'ALCH', 'SLGM', 'ARMO', 'WEAP', 'AMMO']).key };
        });
        const alternatives = (row.inputAlternatives || []).map(group => {
          if (group.allowedItemsSource !== 'mappedAnimalHideInputs' || !Array.isArray(catalog.mappedAnimalHideInputs)) fail('RECIPE_ALTERNATIVES_UNRESOLVED');
          const allowed = catalog.mappedAnimalHideInputs.map(item => attempt(`${row.recipeId}.${item.stableFormKey}`, () => ({ ...item, key: resolve(item.stableFormKey, item.editorId, ['MISC']).key }))).filter(Boolean);
          if (!allowed.length) fail('RECIPE_ALTERNATIVES_UNRESOLVED');
          return { ...group, allowed };
        });
        const recipe = { ...row, profession, output: { key: output.key, editorId: row.output.editorId, count: row.output.count }, stationKey: station.key, stationId: station.id, inputs, alternatives };
        recipe.definitionId = definition(profession, row.requiredRank, 'crafting', digest({ revision: catalog.revision, row, alternatives }));
        stationKeywords.add(station.id);
        recipes.set(row.recipeId, recipe);
      });
    }
    for (const row of read('crafting-local-canary.json').recipes.filter(r => r.profession === 'artificer')) attempt(row.recipeEditorId, () => {
      resolve(row.recipeFormKey, row.recipeEditorId, ['COBJ']);
      const output = resolve(row.outputFormKey, row.outputEditorId, ['MISC', 'ARMO', 'LIGH', 'SLGM']);
      const station = resolve(row.workbenchKeywordFormKey, row.workbenchKeywordEditorId, ['KYWD']);
      const recipe = {
        recipeId: `artificer.${row.recipeEditorId.toLowerCase().replace(/[^a-z0-9.-]/g, '-')}`,
        profession: 'artificer', displayName: row.displayName,
        requiredRank: row.requiredRank, catalogTag: row.catalogTag,
        output: { key: output.key, editorId: row.outputEditorId, count: row.outputCount },
        stationKey: station.key, stationId: station.id,
        inputs: row.inputs.map(i => ({ ...i, key: resolve(i.formKey, i.editorId, ['MISC', 'INGR', 'ALCH', 'SLGM', 'ARMO']).key })),
      };
      recipe.definitionId = definition('artificer', row.requiredRank, 'crafting', digest(recipe));
      stationKeywords.add(station.id);
      recipes.set(recipe.recipeId, recipe);
    });
  }

  // Register Alchemist career production definitions so Governor availability and active-mode validation unlock Alchemist.
  for (const rank of ranks) {
    const signature = digest({ profession: 'alchemist', rank, system: 'alchemy-system' });
    definition('alchemist', rank, 'crafting', signature, `world.alchemist.${rank}.crafting.${signature.slice(0, 16)}`);
  }

  const revision = digest({ definitions: [...definitions.values()], dependencies: [...ids.keys()].sort(), farmerToolReady: !!farmerTool, settings: world });
  return {
    resolve, displayName, effectName, definitions, recipes, plants, farms, farmSites, farmCrops, farmPools, species, mines, issues, revision, stationKeywords, itemCatalogStats,
    config: {
      ...config,
      professionEnabled: { ...config.professionEnabled, farmer: !!farmerTool && config.professionEnabled.farmer },
      configVersion: `${config.configVersion}-world-${revision.slice(0, 12)}`,
      definitions: [...definitions.values()],
    },
    port: { ready: definitions.size > 0, revision, async resolve(id) { return definitions.get(id) || null; } },
  };
}

module.exports = { createCatalog, stable, ranks };
