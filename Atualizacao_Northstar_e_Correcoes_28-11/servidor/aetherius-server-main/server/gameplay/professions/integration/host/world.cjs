'use strict';
const { randomUUID, randomInt } = require('node:crypto');
const { ProfessionJournal, digest, fail } = require('./journal.cjs');
const { createCatalog, ranks, stable } = require('./catalog.cjs');
const { count, planInventory, recipeCosts } = require('./inventory.cjs');
const { pickHerbalistBonusIngredient } = require('./item-catalog-adapter.cjs');
const engine = require('./workshop-engine.cjs');

const SNAPSHOT_BYTE_BUDGET = 12288;
const MAX_REQUEST_BYTES = 16384;
const random = () => randomInt(0, 0x100000000) / 0x100000000;

const RETRYABLE_GAME_ERRORS = new Set([
  'FORGE_NOT_HEATED', 'FORGE_HAMMER_MISSED', 'FORGE_QUENCH_MISSED',
  'SEASON_MISSED', 'DISH_BURNT', 'DISH_NOT_READY', 'INVALID_MOLD_TRACE',
  'LEATHER_STRETCH_MISSED', 'LEATHER_CARVE_MISSED', 'HEM_MISSED', 'POLISH_INCOMPLETE',
]);

async function createWorld({
  mp, pool, commands, api, root, config, schema = 'public', settings = {},
  now = Date.now, log = console, eligible = () => false, onDeathHook = null,
}) {
  if (settings.schemaVersion !== undefined && settings.schemaVersion !== 1) fail('INVALID_WORLD_CONFIG');
  if (settings.forgeStageDurationMs !== undefined && (!Number.isSafeInteger(settings.forgeStageDurationMs) || settings.forgeStageDurationMs < 500 || settings.forgeStageDurationMs > 600000)) fail('INVALID_WORLD_CONFIG');
  for (const field of ['tannerMoldFailureStrips', 'tannerMoldRetryStrips']) {
    if (settings[field] !== undefined && (!Number.isSafeInteger(settings[field]) || settings[field] < 0 || settings[field] > 100)) fail('INVALID_WORLD_CONFIG');
  }

  const onDeath = onDeathHook || require('../core/death-hooks').onDeath;
  const catalog = createCatalog({ mp, root, config, world: settings });
  const jobs = new Map(), stations = new Map(), contexts = new Map(), recoveries = new Map(), undos = [], inflight = new Set();
  function track(task) { inflight.add(task); void task.then(() => inflight.delete(task), () => inflight.delete(task)); return task; }
  let bridge = null, stopped = false;
  const actorOf = id => commands.getActiveActorByCharacterId(id);
  const snapshot = c => bridge.getServerSnapshot({ ...c, sessionId: randomUUID() });

  function context(actorId) {
    const official = mp.aetheriusOfficialIdentity.session(actorId), active = commands.getActiveCharacterData(actorId);
    if (!official || !active || !mp.aetheriusOfficialIdentity.isCurrent(official) || official.profile_id !== active.profileId) fail('IDENTITY_UNAVAILABLE');
    return { actorId, userId: official.userId, sessionId: randomUUID(), official, active, characterId: active.characterId, accountId: active.accountId };
  }

  function current(c) {
    return !stopped && !!c && mp.aetheriusOfficialIdentity.session(c.actorId) === c.official
      && mp.aetheriusOfficialIdentity.isCurrent(c.official)
      && commands.getActiveCharacterData(c.actorId) === c.active
      && c.active.characterId === c.characterId && c.active.accountId === c.accountId;
  }

  const journal = new ProfessionJournal({ pool, mp, schema, actorOf, current, now });
  await journal.ready();
  mp.makeProperty('aetheriusProfessionInventoryLocked', { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' });
  mp.makeProperty('aetheriusProfessionDeath', { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' });

  const locked = id => { try { return recoveries.has(id) || mp.get(id, 'aetheriusProfessionInventoryLocked') === true; } catch { return false; } };
  function notice(actorId, message) { try { mp.set(actorId, 'nativeNotice', { message, sentAt: now() }); } catch {} }

  const explanation = code => ({
    TOOL_REQUIRED: 'A ferramenta deste ofício precisa estar no inventário.',
    SITE_DEPLETED: 'Este recurso está esgotado e precisa se recuperar.',
    SITE_BUSY: 'Este recurso já está sendo trabalhado.',
    RANK_TOO_LOW: 'Seu grau no ofício ainda não permite esta atividade.',
    RESOURCE_NOT_IN_RELEASE: 'Este recurso ainda não está disponível.',
    ACTIVITY_ALREADY_RUNNING: 'Você já está realizando uma atividade.',
    TARGET_OUT_OF_RANGE: 'Aproxime-se do recurso.',
    RESULT_UNKNOWN: 'A confirmação está pendente. Aguarde a recuperação do inventário.',
    MATERIALS_MISSING: 'Faltam materiais comuns no inventário.',
    TAILOR_PREPARATION_MISSING: 'Faltam 2 panos de linho para preparar o molde.',
    ARTIFICER_PREPARATION_MISSING: 'Falta 1 bastão de carvão para preparar o projeto.',
    TANNER_PREPARATION_MISSING: 'Faltam 2 tiras de couro para preparar o molde.',
    CAREER_REQUIRED: 'Sua profissão atual não permite executar esta receita.',
    RECIPE_UNAVAILABLE: 'Esta receita não está disponível nesta bancada.',
    WORKSHOP_SESSION_EXPIRED: 'A sessão da oficina expirou. Interaja novamente com a bancada.',
    WORKSHOP_SESSION_CHANGED: 'A sessão da oficina mudou. Interaja novamente com a bancada.',
    WORKSHOP_ALREADY_RUNNING: 'Já existe um projeto em andamento nesta bancada.',
    WORKSHOP_NOT_FINISHED: 'Conclua todas as etapas antes de confirmar a produção.',
    WORKSHOP_TOO_EARLY: 'Aguarde o tempo da etapa antes de enviar.',
    WORKSHOP_STAGE_CHANGED: 'A etapa da oficina mudou. Atualize a bancada.',
    WORKSHOP_ATTEMPT_STALE: 'Tentativa expirada. Use o desafio atual.',
    INVALID_WORKSHOP_INPUT: 'Entrada inválida para esta etapa.',
    INVALID_MOLD_TRACE: 'Molde inválido. Parte do material foi perdida; tente novamente.',
    FORGE_NOT_HEATED: 'A forja não aqueceu o suficiente. Tente novamente, sem custo.',
    FORGE_HAMMER_MISSED: 'A moldagem falhou. Tente novamente, sem custo.',
    FORGE_QUENCH_MISSED: 'A têmpera falhou. Tente novamente, sem custo.',
    DISH_BURNT: 'O prato queimou. Tente novamente sem gastar ingredientes.',
    DISH_NOT_READY: 'O prato ainda não atingiu o ponto. Tente novamente, sem custo.',
    SEASON_MISSED: 'O tempero ficou fora do ponto. Tente novamente, sem custo.',
    LEATHER_STRETCH_MISSED: 'O estiramento do couro falhou. Tente novamente, sem custo.',
    LEATHER_CARVE_MISSED: 'O acabamento falhou. Tente novamente, sem custo.',
    HEM_MISSED: 'A bainha falhou. Tente novamente, sem custo.',
    POLISH_INCOMPLETE: 'O polimento ficou incompleto. Tente novamente, sem custo.',
  }[code] || 'Não foi possível concluir esta atividade agora.');

  function near(actor, target, max) {
    const a = mp.get(actor, 'locationalData'), b = mp.get(target, 'locationalData');
    if (!a || !b || a.cellOrWorldDesc !== b.cellOrWorldDesc || !Array.isArray(a.pos) || !Array.isArray(b.pos)
      || !a.pos.every(Number.isFinite) || !b.pos.every(Number.isFinite)
      || Math.hypot(...a.pos.map((p, i) => p - b.pos[i])) > max) fail('TARGET_OUT_OF_RANGE');
  }

  const base = id => mp.getIdFromDesc(mp.get(id, 'baseDesc'));

  function valid(job, allowLock = false) {
    if (!current(job.context) || (!allowLock && locked(job.context.actorId))) fail('SESSION_CHANGED');
    if (job.stationBinding && stations.get(job.context.actorId) !== job.stationBinding) fail('WORKSHOP_SESSION_CHANGED');
    if (mp.get(job.context.actorId, 'isDead')) fail('ACTOR_DEAD');
    near(job.context.actorId, job.target, job.range);
    if (job.death && (!mp.get(job.target, 'isDead') || mp.get(job.target, 'aetheriusProfessionDeath') !== job.death)) fail('CORPSE_CHANGED');
    if (job.tools && !job.tools.some(id => count(journal.snapshot(job.context.actorId).inventory, id) > 0)) fail('TOOL_REQUIRED');
    if (job.recipe) {
      const kws = targetKeywords(job.target);
      const family = job.stationBinding?.shared && kws ? sharedPose(kws) : null;
      if (!recipeMatchesStation(job.recipe, kws, family)) fail('WRONG_WORKSTATION');
    }
    if (base(job.target) !== job.baseId) fail('TARGET_CHANGED');
  }

  function targetKeywords(target) {
    const lookup = mp.lookupEspmRecordById(base(target));
    if (lookup?.record.type !== 'FURN' && lookup?.record.type !== 'ACTI') return null;
    const set = new Set();
    for (const f of (lookup.record.fields || [])) {
      if (f.type !== 'KWDA') continue;
      const b = Buffer.from(f.data);
      for (let n = 0; n + 4 <= b.length; n += 4) set.add(lookup.toGlobalRecordId(b.readUInt32LE(n)));
    }
    return set;
  }

  async function recoverCharacter(actorId, characterId) {
    if (recoveries.has(actorId)) return recoveries.get(actorId);
    const c = context(actorId);
    if (c.characterId !== characterId) fail('SESSION_CHANGED');
    mp.set(actorId, 'aetheriusProfessionInventoryLocked', true);
    const run = journal.recoverCharacter(characterId).then(() => {
      if (!current(c)) fail('SESSION_CHANGED');
      mp.set(actorId, 'aetheriusProfessionInventoryLocked', false);
      recoveries.delete(actorId);
    });
    // Failure deliberately leaves input locked. A later login/retry can recover.
    recoveries.set(actorId, run);
    void run.catch(() => { if (recoveries.get(actorId) === run) recoveries.delete(actorId); log.error('[professions] Recuperação pendente; inventário permanece bloqueado.'); });
    return run;
  }

  // Fazenda autorizada mais próxima que contém a planta (mesmo worldspace, dentro do raio).
  function farmSiteOf(target) {
    const at = mp.get(target, 'locationalData');
    if (!at || !Array.isArray(at.pos)) return null;
    let best = null, bestDistance = Infinity;
    for (const site of catalog.farmSites || []) {
      if (site.worldDesc !== at.cellOrWorldDesc) continue;
      const distance = Math.hypot(at.pos[0] - site.center[0], at.pos[1] - site.center[1]);
      if (distance <= site.radius && distance < bestDistance) { best = site; bestDistance = distance; }
    }
    return best;
  }

  function selectGather(target) {
    const id = base(target), record = mp.lookupEspmRecordById(id)?.record;
    if (catalog.farms.has(target)) { const row = catalog.farms.get(target); return id === row.crop ? { ...row, baseId: id } : { blocked: 'TARGET_CATALOG_CHANGED' }; }
    if (catalog.farmCrops?.has(id)) {
      const site = farmSiteOf(target);
      if (site) return { ...site, ...catalog.farmCrops.get(id), baseId: id };
    }
    if (catalog.plants.has(id)) {
      const entry = catalog.plants.get(id);
      // Acervo (coleta.md §2.2): a planta tem identidade de entrada, site e base.
      // O canary atual lista formas-base, mas não lista REFRs de cada posicionamento;
      // portanto cada referência colocada no mundo é um site independente, estável
      // pelo descriptor do REFR, enquanto herbalEntryId/basePlantForm vêm do catálogo.
      const basePlantForm = mp.getDescFromId(id);
      return {
        ...entry,
        baseId: id,
        herbalEntryId: entry.herbalEntryId || basePlantForm,
        herbalSiteId: entry.herbalSiteId || mp.getDescFromId(target),
        basePlantForm: entry.basePlantForm || basePlantForm,
      };
    }
    if (catalog.species.has(id) && mp.get(target, 'isDead')) {
      const death = mp.get(target, 'aetheriusProfessionDeath');
      if (!death) return { blocked: 'CORPSE_GENERATION_UNAVAILABLE' };
      return { ...catalog.species.get(id), baseId: id, death };
    }
    const mine = catalog.mines.find(m => record?.type === 'ACTI' && m.prefixes.some(prefix => record.editorId?.startsWith(prefix)));
    if (mine) return { profession: 'miner', ...mine, tools: mine.pickaxes, baseId: id };
    if (record?.type === 'ACTI' && record.editorId?.startsWith('MineOre')) return { blocked: 'RESOURCE_NOT_IN_RELEASE' };
    return null;
  }

  function siteFor(row, target) {
    const p = row.policy, descriptor = mp.getDescFromId(target);
    const herbalist = row.profession === 'herbalist';
    const configuredCapacity = p.capacity;
    if (herbalist && (!Number.isSafeInteger(configuredCapacity) || configuredCapacity < 1)) fail('INVALID_SITE_CATALOG');
    const capacity = configuredCapacity ?? 500;
    if (!Number.isSafeInteger(capacity) || capacity < 1) fail('INVALID_SITE_CATALOG');
    return {
      key: `${row.profession}:${row.death || row.siteId || (herbalist ? row.herbalSiteId : null) || descriptor}`,
      signature: row.center ? digest({ policy: p, farmSite: row.siteId }) : digest({
        policy: p,
        base: mp.getDescFromId(row.baseId),
        death: row.death,
        ...(herbalist ? { herbalEntryId: row.herbalEntryId, herbalSiteId: row.herbalSiteId, basePlantForm: row.basePlantForm } : {}),
      }),
      capacity,
      maxWorkers: p.maxConcurrentWorkers || 1,
      durationMs: (p.cycleDurationSeconds ?? p.activityDurationSeconds ?? 60) * 1000,
      graceMs: (p.leaseGraceSeconds || 45) * 1000,
      cooldownMs: p.cooldownSeconds * 1000,
    };
  }

  function reward(job, reservation) {
    const row = job.row, rank = reservation.effectiveRank;
    const common = { rank, random, masterAllowed: !config.masterBlockedProfessions.includes(reservation.profession) };
    if (row.profession === 'miner') return api.calculateMiningReward({ ...common, resourceTier: row.tier, primaryItem: row.primary, coalItem: row.coal, commonGemPool: row.gems }).rewards;
    if (row.profession === 'herbalist') {
      let bonusPool = row.bonusPool;
      if (row.herbalistTiers) {
        const picked = pickHerbalistBonusIngredient(row.herbalistTiers, rank, random);
        if (picked) bonusPool = [picked];
      }
      return api.calculateHerbalistReward({ ...common, baseIngredient: row.ingredient, bonusIngredientPool: bonusPool }).rewards;
    }
    // Fazenda autorizada: planta + pools da fazenda, da posse, do ciclo e de importação (farm-pools.cjs).
    if (row.profession === 'farmer') return api.calculateFarmerReward({ ...common, activePool: row.center && catalog.farmPools ? catalog.farmPools.activePool(row.siteId, row.pool) : row.pool }).rewards;
    return api.calculateHunterReward({ ...common, species: row.rewards }).rewards;
  }

  function craftPlan(job, reservation, before) {
    const r = job.recipe, rank = reservation.effectiveRank, masterAllowed = !config.masterBlockedProfessions.includes(r.profession);
    api.assertCraftingRecipeEligible({
      profession: r.profession, rank, requiredRank: r.requiredRank, catalogTags: [r.catalogTag],
      workstationTypeId: r.stationKey, membership: r.requiredMemberships?.length ? 'unknown' : 'not-required',
      contentTag: r.contentTag, legality: r.catalogTag === 'cook.skooma' ? 'unknown' : 'not-applicable', masterAllowed,
    });
    if (job.workflowRequired && job.workflow?.stage !== 'FINAL_COMMIT') fail('WORKSHOP_NOT_FINISHED');
    const fullCosts = recipeCosts(before, r, catalog.resolve);
    const benefit = api.calculateCraftingBenefits({
      profession: r.profession, rank,
      eligibleIngredientKeys: fullCosts.filter(i => i.preservationEligible).map(i => i.key),
      outputQuantity: r.output.count, contentTag: r.contentTag, random, masterAllowed,
    });
    // Possession is checked for the full recipe even when a benefit preserves a unit.
    planInventory(before, fullCosts, [], catalog.resolve);
    let preserved = false;
    const costs = fullCosts.map(i => {
      const keep = !preserved && i.key === benefit.preservedIngredient;
      preserved = preserved || keep;
      return { ...i, count: i.count - (keep ? 1 : 0) };
    });
    return planInventory(before, costs, [{ key: r.output.key, quantity: r.output.count + benefit.extraOutputQuantity }], catalog.resolve);
  }

  function executor(sourceSystem) {
    return {
      sourceSystem,
      async preflight(input) {
        const job = contexts.get(input.operationId);
        try {
          if (!job || job.context.sessionId !== input.sessionId || job.definitionId !== input.definitionId || job.targetId !== input.targetId) fail('INVALID_WORLD_INTENT');
          valid(job);
          if (now() < job.readyAt) fail('ACTIVITY_TOO_EARLY');
          return { allowed: true, reason: null };
        } catch (e) { return { allowed: false, reason: e.code || 'WORLD_PREFLIGHT_DENIED' }; }
      },
      async commit({ sessionId, reservation, targetId }) {
        const job = contexts.get(reservation.operationId);
        let before, plan;
        try {
          if (!job || job.context.sessionId !== sessionId || job.targetId !== targetId || job.context.characterId !== reservation.characterId) fail('INVALID_WORLD_INTENT');
          valid(job);
          before = journal.snapshot(job.context.actorId).inventory;
          if (job.externalNoDelta) {
            plan = { after: before, items: [] };
          } else {
            plan = job.recipe ? craftPlan(job, reservation, before) : planInventory(before, [], reward(job, reservation), catalog.resolve);
            if (!plan.items.some(i => i.quantity > 0)) fail('NO_REWARDS_FOR_RANK');
          }
        } catch (error) { if (error.code) return journal.cancel(reservation); throw error; }
        let receipt;
        job.committing = true;
        mp.set(job.context.actorId, 'aetheriusProfessionInventoryLocked', true);
        try { receipt = await journal.commit({ reservation, context: job.context, before, ...plan, site: job.site, validate: () => valid(job, true) }); return receipt; }
        catch (error) {
          if (typeof error.code === 'string' && /^[A-Z_]+$/.test(error.code) && error.code !== 'RESULT_UNKNOWN') {
            receipt = await journal.cancel(reservation);
            return receipt;
          }
          throw error;
        } finally {
          if (receipt && receipt.terminal !== 'unknown' && current(job.context) && !recoveries.has(job.context.actorId)) {
            mp.set(job.context.actorId, 'aetheriusProfessionInventoryLocked', false);
          }
        }
      },
      async recover(op) {
        const receipt = await journal.recover(op) || (!contexts.has(op) ? await journal.cancelAbandoned(op) : null);
        if (receipt && receipt.terminal !== 'unknown') {
          const actor = actorOf(receipt.characterId);
          if (actor && !recoveries.has(actor)) mp.set(actor, 'aetheriusProfessionInventoryLocked', false);
        }
        return receipt;
      },
    };
  }

  const run = job => track(performRun(job));
  async function performRun(job) {
    valid(job);
    const view = await snapshot(job.context);
    if (!view.ok) fail(view.code);
    valid(job);
    contexts.set(job.operationId, job);
    try { return await bridge.runActivity(job.context, { operationId: job.operationId, definitionId: job.definitionId, expectedRevision: view.snapshot.revision, targetId: job.targetId }); }
    finally { contexts.delete(job.operationId); }
  }

  // Aetherius (23/11): a coleta toca a animação vanilla no personagem (picareta equipada na mineração,
  // agachado no herbalismo, enxada na fazenda) enquanto o ciclo corre; o cliente só executa a pose.
  const GATHER_POSES = { miner: 'mining', herbalist: 'herb', farmer: 'farm' };
  function gatherPose(c, profession, tools, playing) {
    const pose = GATHER_POSES[profession];
    if (!pose) return;
    let equip = 0;
    if (playing && pose === 'mining' && tools?.length) {
      const inventory = journal.snapshot(c.actorId).inventory;
      equip = tools.find(id => count(inventory, id) > 0) || 0;
    }
    try { mp.sendCustomPacket(c.userId, JSON.stringify({ customPacketType: 'aetheriusGatherPose', pose: playing ? pose : null, equip })); } catch {}
  }

  async function gather(actorId, target, row) {
    if (jobs.has(actorId)) fail('ACTIVITY_ALREADY_RUNNING');
    if (row.blocked) fail(row.blocked);
    const c = context(actorId), view = await snapshot(c);
    if (!view.ok) fail(view.code);
    if (!current(c) || jobs.has(actorId)) fail('ACTIVITY_ALREADY_RUNNING');
    const rank = view.snapshot.selectedProfession === row.profession ? view.snapshot.rank : 'novice';
    const site = siteFor(row, target), operationId = randomUUID();
    const job = {
      context: c, target, baseId: row.baseId, row, death: row.death,
      range: row.policy.maxDistanceUnits || 220, tools: row.toolIds ?? row.tools, site, operationId, targetId: operationId,
      definitionId: row.definitionId || row.definitions[rank], readyAt: now() + site.durationMs,
    };
    valid(job);
    jobs.set(actorId, job);
    try {
      await journal.lease({ operationId, characterId: c.characterId, site });
      valid(job);
      job.timer = setTimeout(async () => {
        try { const result = await run(job); notice(actorId, result.ok && result.result?.status === 'settled' ? 'Coleta concluída.' : explanation(result.code)); }
        catch (e) { notice(actorId, explanation(e.code)); }
        finally { gatherPose(c, row.profession, job.tools, false); if (jobs.get(actorId) === job) jobs.delete(actorId); await journal.release(operationId).catch(() => {}); }
      }, Math.max(0, job.readyAt - now()));
      job.timer.unref?.();
      if (site.durationMs) gatherPose(c, row.profession, job.tools, true);
      notice(actorId, site.durationMs ? 'Coleta iniciada. Permaneça perto do recurso.' : 'Preparando coleta.');
    } catch (e) {
      jobs.delete(actorId);
      await journal.release(operationId).catch(() => {});
      throw e;
    }
  }

  // As profissões podem compartilhar estações da mesma família, como forja e Skyforge.
  const SHARED_CRAFTERS = new Set(['blacksmith', 'artificer', 'tailor', 'tanner']);
  const FORGE_STATIONS = new Set(['CraftingSmithingForge', 'CraftingSmithingSkyforge', 'DLC1CraftingDawnguard', 'DLC1LD_CraftingForgeAetherium']);
  const TANNING_STATIONS = new Set(['CraftingTanningRack']);
  const PROFESSION_LABELS = { alchemist: 'Alquimista', blacksmith: 'Ferreiro', cook: 'Cozinheiro', enchanter: 'Encantador', tanner: 'Curtidor', tailor: 'Alfaiate', artificer: 'Artífice', miner: 'Minerador', herbalist: 'Herbalista', farmer: 'Fazendeiro', hunter: 'Caçador' };
  function stationFamily(id) {
    const editorId = mp.lookupEspmRecordById(id)?.record?.editorId;
    if (FORGE_STATIONS.has(editorId)) return 'forge';
    if (TANNING_STATIONS.has(editorId)) return 'tanning';
    return null;
  }

  function sharedPose(kws) {
    for (const id of kws) {
      const family = stationFamily(id);
      if (family) return family;
    }
    return null;
  }

  const recipeStationIds = new Set([...catalog.recipes.values()].map(r => r.stationId));
  const recipeStationFamilies = new Map([...recipeStationIds].map(id => [id, stationFamily(id)]));

  // Aetherius (24/11): a distância é medida até a ORIGEM da referência, não até a malha. Em estações
  // grandes (forja de Riverwood) o lado da entrada fica a mais de 220 da origem mesmo encostado, e a
  // forja só abria pelo outro lado. O alcance de ativação do jogo já limita o resto.
  const STATION_RANGE = 450;
  // Northstar (27/11): lista de receitas no menu de criação NATIVO (docs/PROFISSOES-PONTE.md). Para as
  // profissões em nativeCraftingList (world-defaults.json) ou AETHERIUS_PROFESSIONS_NATIVE_LIST
  // (lista separada por vírgula), a 1ª ativação abre a sessão da estação e manda ao cliente o catálogo
  // da profissão até o grau do jogador; o cliente só reativa a estação após AetheriusProfessions.Ready.
  // Essa 2ª ativação (até NATIVE_ALLOW_MS, mesma estação) passa para o jogo, que abre o Crafting Menu.
  // A escolha no menu vira craftingWorkshopBegin na oficina CEF; o onCraft continua vetando a criação vanilla.
  const NATIVE_LIST = new Set([
    ...(Array.isArray(settings.nativeCraftingList) ? settings.nativeCraftingList : []),
    ...String(process.env.AETHERIUS_PROFESSIONS_NATIVE_LIST || '').split(',').map(s => s.trim()).filter(Boolean),
  ]);
  const NATIVE_ALLOW_MS = 10000;
  const NATIVE_PACKET_BYTES = 24000;
  const nativeAllow = new Map(); // actorId -> { target, until }

  function nativeRecipe(r) {
    let cobj = null;
    if (r.inputsSource === 'vanilla-cobj' && r.source?.recipeFormKey) {
      try { cobj = stable(r.source.recipeFormKey); } catch { cobj = null; }
    }
    return { id: r.recipeId, rank: ranks.indexOf(r.requiredRank), name: r.displayName || r.output.editorId,
      out: [r.output.key, r.output.count || 1], in: r.inputs.map(i => [i.key, i.count]), cobj };
  }

  function recipeMatchesStation(recipe, kws, family) {
    if (!kws) return false;
    if (kws.has(recipe.stationId)) return true;
    return !!family && SHARED_CRAFTERS.has(recipe.profession) && recipeStationFamilies.get(recipe.stationId) === family;
  }

  function stationKeyFor(kws, rows, pose) {
    const exact = rows.find(r => kws.has(r.stationId));
    if (exact) return exact.stationKey;
    if (!pose || !rows.length) return null;
    const id = [...kws].find(keyword => stationFamily(keyword) === pose);
    if (id === undefined) return null;
    try {
      const desc = /^([0-9a-f]{1,6}):(.+\.(?:esm|esp|esl))$/i.exec(mp.getDescFromId(id));
      return desc ? stable(`${desc[2]}|${desc[1].padStart(6, '0')}`) : null;
    } catch {
      return null;
    }
  }

  function sendNativeCatalog(c, profession, rank, rows, target, pose, station) {
    if (!station) return false;
    const rankIndex = Math.max(0, ranks.indexOf(rank));
    const recipes = rows.filter(r => ranks.indexOf(r.requiredRank) <= rankIndex).map(nativeRecipe);
    const header = { customPacketType: 'aetheriusProfessionNative', profession, rank: rankIndex, station, target, ...(pose ? { pose } : {}) };
    const parts = [[]];
    let used = Buffer.byteLength(JSON.stringify({ ...header, seq: 0, total: 0, recipes: [] }));
    for (const entry of recipes) {
      const size = Buffer.byteLength(JSON.stringify(entry)) + 1;
      if (parts[parts.length - 1].length && used + size > NATIVE_PACKET_BYTES) { parts.push([]); used = Buffer.byteLength(JSON.stringify({ ...header, seq: 0, total: 0, recipes: [] })); }
      parts[parts.length - 1].push(entry);
      used += size;
    }
    nativeAllow.set(c.actorId, { target, until: now() + NATIVE_ALLOW_MS });
    parts.forEach((part, seq) => mp.sendCustomPacket(c.userId, JSON.stringify({ ...header, seq, total: parts.length, recipes: part })));
    return true;
  }

  function station(actorId, target) {
    for (const [actor, entry] of nativeAllow) if (entry.until <= now()) nativeAllow.delete(actor);
    const allow = nativeAllow.get(actorId);
    if (allow) {
      nativeAllow.delete(actorId);
      // 2ª ativação do modo nativo: a sessão já existe; o jogo abre o Crafting Menu.
      if (allow.target === target && allow.until > now() && stations.get(actorId)?.target === target) return false;
    }
    const kws = targetKeywords(target);
    if (!kws) return false;
    const pose = sharedPose(kws);
    const owners = [...new Set([...catalog.recipes.values()].filter(r => recipeMatchesStation(r, kws, pose)).map(r => r.profession))];
    if (!owners.length && !pose) return false;
    const c = context(actorId);
    near(actorId, target, STATION_RANGE);
    void snapshot(c).then(view => {
      if (!current(c)) return;
      const mine = view.snapshot?.selectedProfession;
      const shared = !!pose && SHARED_CRAFTERS.has(mine);
      if (!owners.includes(mine)) {
        const names = owners.map(id => PROFESSION_LABELS[id] || id);
        notice(actorId, names.length ? `Apenas ${names.join(', ')} pode usar esta estação.` : 'Nenhuma profissão pode usar esta estação.');
        return;
      }
      stations.set(actorId, {
        context: c, target, baseId: base(target), range: STATION_RANGE, options: [mine], shared, expiresAt: now() + 900000,
        workshopId: randomUUID(), heated: false, workflow: null, rowsByProfession: new Map(),
      });
      if (NATIVE_LIST.has(mine)) {
        const rows = stationRows(stations.get(actorId), mine);
        if (sendNativeCatalog(c, mine, view.snapshot.rank, rows, target, pose, stationKeyFor(kws, rows, pose))) return;
      }
      mp.sendCustomPacket(c.userId, JSON.stringify({ customPacketType: 'aetheriusProfessionOpen', profession: mine, ...(pose ? { pose } : {}) }));
    }).catch(() => {});
    return true;
  }

  // Aetherius (23/11): profissão vista por outras estações. Troca pelo jogador e atribuição da staff
  // invalidam a entrada (globalThis.aetheriusProfessionInvalidate); o TTL cobre o resto.
  const professionCache = new Map();
  const PROFESSION_CACHE_MS = 60000;

  function stationSession(contextArg) {
    const s = stations.get(contextArg.actorId);
    if (!s || !current(s.context) || s.context.userId !== contextArg.userId || s.expiresAt < now()) fail('WORKSHOP_SESSION_EXPIRED');
    valid(s);
    return s;
  }

  async function chargeItems(s, epoch, charges, recipe) {
    if (!charges.length) return;
    const totals = new Map();
    for (const c of charges) {
      if (!c.count) continue;
      totals.set(c.itemKey, (totals.get(c.itemKey) || 0) + c.count);
    }
    if (!totals.size) return;
    const costs = [...totals.entries()].map(([key, qty]) => ({ key, count: qty }));
    const operationId = randomUUID();
    const before = journal.snapshot(s.context.actorId).inventory;
    const plan = planInventory(before, costs, [], catalog.resolve);
    const reservation = {
      operationId, characterId: s.context.characterId, epoch, sourceSystem: 'crafting-system',
      definitionId: recipe.definitionId, definitionRevision: 'world-1',
      compatibilitySignature: catalog.definitions.get(recipe.definitionId).compatibilitySignature,
    };
    contexts.set(operationId, s);
    mp.set(s.context.actorId, 'aetheriusProfessionInventoryLocked', true);
    let receipt;
    try {
      receipt = await journal.commit({
        reservation, context: s.context, before, ...plan,
        items: [...plan.items, ...charges.map(c => ({ event: c.reason, recipeId: recipe.recipeId, count: c.count }))],
        validate: () => valid(s, true),
      });
      if (receipt.terminal !== 'committed') fail(receipt.terminal === 'cancelled' ? 'PRODUCTION_CANCELLED' : 'RESULT_UNKNOWN');
    } finally {
      contexts.delete(operationId);
      if (receipt && receipt.terminal !== 'unknown' && current(s.context)) {
        mp.set(s.context.actorId, 'aetheriusProfessionInventoryLocked', false);
      }
    }
  }

  function plainCountMap(actorId) {
    const inv = journal.snapshot(actorId).inventory;
    const map = new Map();
    for (const entry of inv.entries) {
      if (!Object.keys(entry).every(k => k === 'baseId' || k === 'count')) continue;
      map.set(entry.baseId, (map.get(entry.baseId) || 0) + entry.count);
    }
    return map;
  }

  // Aetherius (25/11): o que a comida faz, mostrado na oficina. Efeitos do ALCH produzido (EFID/EFIT), sem os
  // ocultos (HideInUI) e sem os do Survival Mode/"Comendo" — fome/sede/calor vêm do nosso sobrevivência
  // (aetheriusSurvivalFood, mesma regra do consumo e do inventário).
  const PERCENT_AVS = new Set([27, 28, 29, 30, 40, 41, 42, 43, 44, 45, 155, 156, 157]); // regenerações (e multiplicadores), velocidade, resistências
  const outputEffects = new Map();
  const fmtNumber = v => (Math.round(v * 10) / 10).toLocaleString('pt-BR');
  function fmtDuration(s) {
    if (s < 60) return `${s} s`;
    if (s < 3600) return `${Math.round(s / 60)} min`;
    return `${fmtNumber(s / 3600)} h`;
  }
  function effectLine(effectId, magnitude, duration) {
    const look = mp.lookupEspmRecordById?.(effectId), rec = look?.record;
    if (!rec || rec.type !== 'MGEF' || /^(Survival_|FoodDoNone)/i.test(rec.editorId || '')) return null;
    let flags = 0, av = -1;
    const data = (rec.fields || []).find(f => f.type === 'DATA');
    if (data) {
      const b = Buffer.from(data.data);
      if (b.length >= 4) flags = b.readUInt32LE(0);
      if (b.length >= 72) av = b.readInt32LE(68);
    }
    if (flags & 0x8000) return null; // HideInUI
    const name = catalog.effectName(String(mp.getDescFromId?.(effectId) || ''), null);
    if (!name) return null;
    const parts = [];
    if (!(flags & 0x400) && Number.isFinite(magnitude) && magnitude > 0) parts.push(PERCENT_AVS.has(av) ? `${fmtNumber(magnitude)}%` : fmtNumber(magnitude));
    if (!(flags & 0x200) && Number.isSafeInteger(duration) && duration > 0) parts.push(`por ${fmtDuration(duration)}`);
    return parts.length ? `${name}: ${parts.join(' ')}` : name;
  }
  function foodInfo(r) {
    let effects = outputEffects.get(r.recipeId), id = 0;
    try { id = catalog.resolve(r.output.key).id; } catch { /* saída fora da load order */ }
    if (!effects) {
      effects = [];
      try {
        const { record, lookup } = catalog.resolve(r.output.key);
        if (record?.type === 'ALCH') {
          let effectId = 0;
          for (const f of record.fields || []) {
            const b = Buffer.from(f.data);
            if (f.type === 'EFID' && b.length >= 4) {
              const raw = b.readUInt32LE(0);
              effectId = typeof lookup?.toGlobalRecordId === 'function' ? Number(lookup.toGlobalRecordId(raw)) || raw : raw;
            } else if (f.type === 'EFIT' && b.length >= 12 && effectId) {
              const line = effectLine(effectId, b.readFloatLE(0), b.readUInt32LE(8));
              if (line && !effects.includes(line)) effects.push(line);
              effectId = 0;
            }
          }
        }
      } catch { effects = []; }
      effects = effects.slice(0, 8);
      outputEffects.set(r.recipeId, effects);
    }
    let survival;
    try {
      const values = id ? globalThis.aetheriusSurvivalFood?.(id) : null;
      if (values && typeof values === 'object') {
        for (const need of ['hunger', 'thirst', 'cold']) {
          const v = values[need];
          if (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 1000) (survival ||= {})[need] = Math.round(v * 10) / 10;
        }
      }
    } catch { /* sobrevivência desligada */ }
    return { ...(effects.length ? { effects } : {}), ...(survival ? { survival } : {}) };
  }

  // Só a receita autenticada que produz o mesmo item pode dispensar o preparo.
  function producesTraceMaterial(recipe) {
    const trace = engine.profiles[recipe.profession]?.traceMaterial;
    if (!trace || !recipe.output?.key) return false;
    return catalog.resolve(recipe.output.key).id === catalog.resolve(trace.itemKey).id;
  }

  function uiRecipe(r, ownedById, s) {
    let hasIngredients = true;
    const materials = [];
    for (const i of r.inputs) {
      let owned;
      try {
        const id = catalog.resolve(i.key).id;
        owned = ownedById.get(id) || 0;
        if (owned < i.count) hasIngredients = false;
      } catch { hasIngredients = false; }
      materials.push({
        name: catalog.displayName(i.key, i.sourceDisplayName || i.displayName || i.name || i.editorId),
        count: i.count,
        editorId: i.editorId,
        ...(owned !== undefined ? { owned } : {}),
      });
    }
    for (const g of (r.alternatives || [])) {
      let altOwned = 0;
      for (const item of g.allowed) {
        try { altOwned += ownedById.get(catalog.resolve(item.key).id) || 0; } catch {}
      }
      if (altOwned < g.count) hasIngredients = false;
      materials.push({
        name: g.displayName, count: g.count, owned: altOwned,
        alternatives: g.allowed.map(i => catalog.displayName(i.key, i.displayName || i.editorId)),
      });
    }
    const fuel = !s.heated && engine.profiles[r.profession]?.sessionFuel;
    if (fuel) {
      let owned = 0;
      try { owned = ownedById.get(catalog.resolve(fuel.itemKey).id) || 0; } catch {}
      if (owned < fuel.count) hasIngredients = false;
      materials.push({ name: 'Lenha', editorId: fuel.editorId, count: fuel.count, owned });
    }
    return {
      id: r.recipeId,
      name: catalog.displayName(r.output.key, r.displayName),
      requiredRank: r.requiredRank,
      recipeCategory: r.recipeCategory,
      ...(r.categoryGroup ? { categoryGroup: r.categoryGroup } : {}),
      ...(r.categoryLabel ? { categoryLabel: r.categoryLabel } : {}),
      hasIngredients,
      materials,
      ...(engine.profiles[r.profession]?.traceMaterial ? { preparation: {
        owned: ownedById.get(catalog.resolve(engine.profiles[r.profession].traceMaterial.itemKey).id) || 0,
        count: engine.profiles[r.profession].traceMaterial.start,
        exempt: producesTraceMaterial(r),
      } } : {}),
      output: { name: catalog.displayName(r.output.key, r.displayName), ...(r.output.editorId ? { editorId: r.output.editorId } : {}), count: r.output.count,
        ...(r.profession === 'cook' ? foodInfo(r) : {}) },
    };
  }

  function stationRows(s, profession) {
    if (!s.rowsByProfession.has(profession)) {
      const kws = targetKeywords(s.target);
      const family = s.shared && kws ? sharedPose(kws) : null;
      const list = [...catalog.recipes.values()].filter(r => r.profession === profession && recipeMatchesStation(r, kws, family));
      s.rowsByProfession.set(profession, list);
    }
    return s.rowsByProfession.get(profession);
  }

  function buildSnapshotPage(s, profession, view, offset) {
    const rows = stationRows(s, profession);
    const ownedById = plainCountMap(s.context.actorId);
    const rank = view.snapshot.selectedProfession === profession ? view.snapshot.rank : 'novice';
    const isForge = engine.profiles[profession]?.family === 'forge';
    const kws = targetKeywords(s.target) || new Set();
    const stationKeywordFormKey = stationKeyFor(kws, rows, sharedPose(kws));
    const baseBody = {
      ok: true,
      workshopId: s.workshopId,
      stationKeywordFormKey,
      profession: { rank, xp: view.snapshot.xp },
      ...(profession === 'tanner' ? { equipmentRecipes: [], stages: engine.tannerStages } : {}),
      ...(isForge ? { forge: offset === 0 && s.workflow?.profession === profession ? engine.forgeView(s.workflow, now()) : null }
        : { workflow: offset === 0 && s.workflow?.profession === profession ? s.workflow : null }),
    };

    const baseSize = Buffer.byteLength(JSON.stringify({ ...baseBody, recipes: [], nextOffset: rows.length }));
    const pageRecipes = [];
    let used = baseSize;
    let index = offset;
    while (index < rows.length) {
      const entry = uiRecipe(rows[index], ownedById, s);
      const entrySize = Buffer.byteLength(JSON.stringify(entry)) + (pageRecipes.length ? 1 : 0);
      if (pageRecipes.length > 0 && used + entrySize > SNAPSHOT_BYTE_BUDGET) break;
      pageRecipes.push(entry);
      used += entrySize;
      index += 1;
    }
    const nextOffset = index < rows.length ? index : null;
    return { ...baseBody, recipes: pageRecipes, ...(nextOffset !== null ? { nextOffset } : {}) };
  }

  function validateActionKeys(action, payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) fail('INVALID_REQUEST');
    if (Buffer.byteLength(JSON.stringify(payload)) > MAX_REQUEST_BYTES) fail('INVALID_REQUEST');

    const keys = Object.keys(payload).sort().join(',');
    if (action === 'tannerWorkshopSnapshot') {
      if (!['', 'offset', 'offset,workshopId'].includes(keys)) fail('INVALID_REQUEST');
      if (payload.offset !== undefined && (!Number.isInteger(payload.offset) || payload.offset < 0)) fail('INVALID_REQUEST');
      if (payload.workshopId !== undefined && (typeof payload.workshopId !== 'string' || payload.workshopId.length > 64)) fail('INVALID_REQUEST');
      return;
    }
    if (action === 'craftingWorkshopSnapshot') {
      if (!['profession', 'offset,profession', 'offset,profession,workshopId'].includes(keys)) fail('INVALID_REQUEST');
      if (payload.offset !== undefined && (!Number.isInteger(payload.offset) || payload.offset < 0)) fail('INVALID_REQUEST');
      if (payload.workshopId !== undefined && (typeof payload.workshopId !== 'string' || payload.workshopId.length > 64)) fail('INVALID_REQUEST');
      return;
    }
    if (action === 'tannerWorkshopBegin' || action === 'tannerWorkshopCraft') {
      if (keys !== 'recipeId') fail('INVALID_REQUEST');
      return;
    }
    if (action === 'tannerWorkshopAdvance') { if (keys !== 'expectedStage') fail('INVALID_REQUEST'); return; }
    if (action === 'craftingWorkshopBegin') { if (keys !== 'profession,recipeId') fail('INVALID_REQUEST'); return; }
    if (action === 'craftingWorkshopAdvance') { if (keys !== 'expectedStage,profession') fail('INVALID_REQUEST'); return; }
    if (action === 'craftingWorkshopCraft') {
      if (keys !== 'profession,recipeId' && keys !== 'profession,recipeId,workflowId') fail('INVALID_REQUEST');
      return;
    }
    if (action === 'tannerWorkshopInput') {
      const allowedBySub = {
        mold: 'action,expectedStage,path',
        stretch: 'action,attemptId,expectedStage,strokes',
        carve: 'action,attemptId,expectedStage,strokes',
        stitch: 'action,expectedStage',
        finish: 'action,expectedStage',
      };
      if (!allowedBySub[payload.action] || keys !== allowedBySub[payload.action]) fail('INVALID_REQUEST');
      return;
    }
    if (action === 'craftingWorkshopInput') {
      const allowedBySub = {
        mold: 'action,expectedStage,path,profession',
        polish: 'action,expectedStage,path,profession',
        hem: 'action,clicks,expectedStage,profession',
        stitch: 'action,expectedStage,profession',
        finish: 'action,expectedStage,profession',
      };
      if (!allowedBySub[payload.action] || keys !== allowedBySub[payload.action]) fail('INVALID_REQUEST');
      return;
    }
    if (action === 'forgeWorkshopAction') {
      const allowedBySub = {
        begin: 'action,recipeId,workshopId',
        bellows: 'action,attemptId,elapsedMs,pumps,workshopId',
        strike: 'action,attemptId,workshopId',
        hammer: 'action,attemptId,hits,workshopId',
        quench: 'action,attemptId,dips,workshopId',
        cook: 'action,attemptId,inputs,workshopId',
        season: 'action,attemptId,pinches,workshopId',
        cancel: 'action,workshopId',
        close: 'action,workshopId',
      };
      if (!allowedBySub[payload.action] || keys !== allowedBySub[payload.action]) fail('INVALID_REQUEST');
      return;
    }
    fail('INVALID_REQUEST');
  }

  function engineSettings() {
    return settings.forgeStageDurationMs ? { forgeStageDurationMs: settings.forgeStageDurationMs } : {};
  }

  function assertBeginReady(s, view, recipe) {
    if (ranks.indexOf(view.snapshot.rank) < ranks.indexOf(recipe.requiredRank)) fail('RANK_TOO_LOW');
    if (s.workflow && s.workflow.recipeId !== recipe.recipeId) fail('WORKSHOP_ALREADY_RUNNING');
    const prof = engine.profiles[recipe.profession];
    assertMaterials(s, recipe, !s.workflow);
  }

  function assertMaterials(s, recipe, beginning = false) {
    const before = journal.snapshot(s.context.actorId).inventory;
    const costs = recipeCosts(before, recipe, catalog.resolve);
    const prof = engine.profiles[recipe.profession];
    // Preparação da mesa (traceMaterial.start): checagem própria, como no original. O engine
    // não a consome; somá-la aos custos da receita recusava quem tinha os materiais exatos.
    if (beginning && prof?.traceMaterial?.start > 0 && !producesTraceMaterial(recipe)) {
      try { planInventory(before, [{ key: prof.traceMaterial.itemKey, count: prof.traceMaterial.start }], [], catalog.resolve); }
      catch (error) {
        if (error.code === 'MATERIALS_MISSING') fail(`${recipe.profession.toUpperCase()}_PREPARATION_MISSING`);
        throw error;
      }
    }
    if (!s.heated && prof?.sessionFuel)
      costs.push({ key: prof.sessionFuel.itemKey, count: prof.sessionFuel.count });
    planInventory(before, costs, [], catalog.resolve);
  }

  async function runEngineInput(s, view, inputPayload, recipe, isForge) {
    assertMaterials(s, recipe);
    const next = structuredClone(s.workflow);
    try {
      const result = engine.input(next, inputPayload, now(), engineSettings());
      if (result.charges?.length) {
        await chargeItems(s, view.identityEpoch, result.charges, recipe);
      }
      s.workflow = next;
      if (result.heated) s.heated = true;
      return {
        ok: true,
        workflow: s.workflow,
        ...(isForge ? { forge: engine.forgeView(s.workflow, now()) } : {}),
      };
    } catch (error) {
      if (Array.isArray(error.charges) && error.charges.length) {
        await chargeItems(s, view.identityEpoch, error.charges, recipe);
        s.workflow = next;
        return {
          ok: false,
          code: error.code,
          message: explanation(error.code),
          workflow: s.workflow,
          ...(isForge ? { forge: engine.forgeView(s.workflow, now()) } : {}),
        };
      }
      if (RETRYABLE_GAME_ERRORS.has(error.code)) {
        s.workflow = next;
        return {
          ok: false,
          code: error.code,
          message: error.code === 'INVALID_MOLD_TRACE' && next.traceMaterialExempt ? 'Molde inválido. Tente novamente.' : explanation(error.code),
          workflow: s.workflow,
          ...(isForge ? { forge: engine.forgeView(s.workflow, now()) } : {}),
        };
      }
      throw error;
    }
  }

  async function handle(contextArg, action, payload) {
    const known = new Set([
      'tannerWorkshopSnapshot', 'tannerWorkshopBegin', 'tannerWorkshopAdvance', 'tannerWorkshopInput', 'tannerWorkshopCraft',
      'craftingWorkshopSnapshot', 'craftingWorkshopBegin', 'craftingWorkshopAdvance', 'craftingWorkshopInput', 'craftingWorkshopCraft',
      'forgeWorkshopAction',
    ]);
    if (!known.has(action) || !eligible(contextArg.actorId)) fail('INVALID_REQUEST');
    validateActionKeys(action, payload);

    const s = stationSession(contextArg);
    if (action === 'forgeWorkshopAction') {
      if (payload.workshopId !== s.workshopId) fail('WORKSHOP_SESSION_CHANGED');
      if (payload.action === 'close') {
        stations.delete(s.context.actorId);
        return { ok: true };
      }
      if (payload.action === 'cancel') {
        if (s.busy) fail('ACTIVITY_ALREADY_RUNNING');
        s.workflow = null;
        return { ok: true, forge: null };
      }
      const view = await snapshot(s.context);
      if (!view.ok) fail(view.code);
      if (stationSession(contextArg) !== s) fail('WORKSHOP_SESSION_CHANGED');

      if (payload.action === 'begin') {
        const forgeProfs = s.options.filter(p => engine.profiles[p]?.family === 'forge');
        if (!forgeProfs.length) fail('WRONG_WORKSTATION');
        const candidates = forgeProfs.flatMap(p => stationRows(s, p));
        const recipe = candidates.find(r => r.recipeId === payload.recipeId);
        if (!recipe) fail('RECIPE_UNAVAILABLE');
        if (view.snapshot.selectedProfession !== recipe.profession) fail('CAREER_REQUIRED');
        assertBeginReady(s, view, recipe);
        s.workflow = s.workflow || engine.begin(recipe, now(), s, { ...engineSettings(), traceMaterialExempt: producesTraceMaterial(recipe) });
        return { ok: true, forge: engine.forgeView(s.workflow, now()) };
      }

      if (!s.workflow || engine.profiles[s.workflow.profession]?.family !== 'forge') fail('WRONG_WORKSHOP_PROJECT');
      if (!s.options.includes(s.workflow.profession)) fail('WRONG_WORKSTATION');
      if (view.snapshot.selectedProfession !== s.workflow.profession) fail('CAREER_REQUIRED');
      if (s.busy || view.snapshot.pendingOperationId) fail('ACTIVITY_ALREADY_RUNNING');
      const recipe = catalog.recipes.get(s.workflow.recipeId);
      if (!recipe) fail('RECIPE_UNAVAILABLE');
      s.busy = true;
      try {
        return await runEngineInput(s, view, { ...payload, expectedStage: s.workflow.stage }, recipe, true);
      } finally { s.busy = false; }
    }

    const profession = action.startsWith('tanner') ? 'tanner' : payload.profession;
    if (!s.options.includes(profession)) fail('WRONG_WORKSTATION');
    // workshopId forjado/antigo é recusado antes da leitura do governor: a cota de páginas
    // (aetheriusUiSystem.ts) não valida o id, então o pedido inválido tem de custar quase nada.
    if (action.endsWith('Snapshot') && payload.workshopId !== undefined && payload.workshopId !== s.workshopId) fail('WORKSHOP_SESSION_CHANGED');
    const view = await snapshot(s.context);
    if (!view.ok) fail(view.code);
    if (stationSession(contextArg) !== s) fail('WORKSHOP_SESSION_CHANGED');

    if (action.endsWith('Snapshot')) {
      return buildSnapshotPage(s, profession, view, payload.offset || 0);
    }

    if (view.snapshot.selectedProfession !== profession) fail('CAREER_REQUIRED');

    if (action.endsWith('Advance') || action.endsWith('Input')) {
      if (!s.workflow || catalog.recipes.get(s.workflow.recipeId)?.profession !== profession) fail('WRONG_WORKSHOP_PROJECT');
      if (s.busy || view.snapshot.pendingOperationId) fail('ACTIVITY_ALREADY_RUNNING');
      const recipe = catalog.recipes.get(s.workflow.recipeId);
      s.busy = true;
      try {
        const inputPayload = { ...payload };
        delete inputPayload.profession;
        return await runEngineInput(s, view, inputPayload, recipe, false);
      } finally { s.busy = false; }
    }

    const rows = stationRows(s, profession);
    const recipe = rows.find(r => r.recipeId === payload.recipeId);
    if (!recipe) fail('RECIPE_UNAVAILABLE');

    if (action.endsWith('Begin')) {
      assertBeginReady(s, view, recipe);
      s.workflow = s.workflow || engine.begin(recipe, now(), s, { ...engineSettings(), traceMaterialExempt: producesTraceMaterial(recipe) });
      return { ok: true, workflow: s.workflow };
    }

    // Craft
    const needsWorkflow = engine.needsWorkflow(recipe);
    if (payload.workflowId && s.workflow && s.workflow.workflowId !== payload.workflowId) fail('WORKSHOP_SESSION_CHANGED');
    if (needsWorkflow && (!s.workflow || s.workflow.recipeId !== recipe.recipeId || s.workflow.stage !== 'FINAL_COMMIT')) fail('WORKSHOP_NOT_FINISHED');
    if (s.busy) fail('ACTIVITY_ALREADY_RUNNING');
    s.busy = true;
    const operationId = randomUUID();
    const job = {
      ...s, stationBinding: s, recipe, definitionId: recipe.definitionId,
      workflowRequired: needsWorkflow, operationId, targetId: operationId, readyAt: now(),
    };
    try {
      const result = await run(job);
      if (result.ok) s.workflow = null;
      return result.ok && result.result?.status === 'cancelled'
        ? { ...result, ok: false, code: 'PRODUCTION_CANCELLED', message: 'Produção cancelada. Confira os materiais e as condições da bancada.' }
        : result;
    } finally { s.busy = false; }
  }

  function wrap(name, handler) {
    const old = mp[name], next = handler(old);
    mp[name] = next;
    undos.push(() => { if (mp[name] === next) mp[name] = old; });
  }

  function attachHooks() {
    if (undos.length) return;
    // Aetherius (23/11): outras estações (refino, fundição, encantamento, alquimia) consultam a
    // profissão gravada no servidor por aqui, com a mesma identidade validada das oficinas.
    // O cache síncrono (professionCache, escopo do mundo) serve a quem precisa decidir dentro do próprio
    // onActivate (mesa de encantamento); toda consulta assíncrona o renova. Falha não entra no cache.
    const professionOf = async actorId => {
      const view = await snapshot(context(actorId));
      if (view?.ok === false) { professionCache.delete(actorId); throw Object.assign(new Error(view.code || 'PROFESSIONS_NOT_READY'), { code: view.code }); }
      const profession = view?.snapshot?.selectedProfession || null;
      professionCache.set(actorId, { profession, at: now() });
      return profession;
    };
    const professionCached = actorId => {
      const hit = professionCache.get(actorId);
      return hit && now() - hit.at < PROFESSION_CACHE_MS ? hit.profession : undefined;
    };
    const professionInvalidate = actorId => { professionCache.delete(actorId); };
    // Northstar (27/11): profissão e grau para a ficha do Character Menu (gamemode/northstar/character-sheet.cjs).
    const professionView = async actorId => {
      const view = await snapshot(context(actorId));
      if (view?.ok === false) throw Object.assign(new Error(view.code || 'PROFESSIONS_NOT_READY'), { code: view.code });
      const profession = view?.snapshot?.selectedProfession || null;
      return { profession, label: profession ? PROFESSION_LABELS[profession] || profession : null, rank: profession ? view.snapshot.rank || null : null };
    };
    globalThis.aetheriusProfessionView = professionView;
    undos.push(() => { if (globalThis.aetheriusProfessionView === professionView) delete globalThis.aetheriusProfessionView; });
    globalThis.aetheriusProfessionInvalidate = professionInvalidate;
    undos.push(() => { if (globalThis.aetheriusProfessionInvalidate === professionInvalidate) delete globalThis.aetheriusProfessionInvalidate; });
    globalThis.aetheriusProfessionOf = professionOf;
    // Posse das fazendas: outro sistema registra um provedor (siteId -> hold) para mudar em tempo real.
    if (catalog.farmPools) {
      globalThis.aetheriusFarmOwnership = catalog.farmPools.ownership;
      undos.push(() => { if (globalThis.aetheriusFarmOwnership === catalog.farmPools.ownership) delete globalThis.aetheriusFarmOwnership; });
    }
    globalThis.aetheriusProfessionCached = professionCached;
    undos.push(() => {
      if (globalThis.aetheriusProfessionOf === professionOf) delete globalThis.aetheriusProfessionOf;
      if (globalThis.aetheriusProfessionCached === professionCached) delete globalThis.aetheriusProfessionCached;
    });
    wrap('onActivate', old => (target, actor, ...args) => {
      if (!eligible(actor)) return old ? old(target, actor, ...args) : true;
      try {
        if (locked(actor)) return false;
        try { if (mp.get(actor, 'skySocialInventoryLocked') === true) return false; } catch {}
        const row = selectGather(target);
        if (row) { void gather(actor, target, row).catch(e => notice(actor, explanation(e.code))); return false; }
        if (station(actor, target)) return false;
      } catch (e) { notice(actor, explanation(e.code)); return false; }
      return old ? old(target, actor, ...args) : true;
    });
    // Governed stations cannot fall back to vanilla costs/output and bypass XP,
    // session stages or material budgets through a forged Craft packet.
    wrap('onCraft', old => (actor, ...args) => { if (locked(actor) || eligible(actor)) return false; return old ? old(actor, ...args) : true; });
    wrap('onTakeItem', old => (target, actor, item, ...args) => {
      if (locked(actor)) return false;
      if (!eligible(actor)) return old ? old(target, actor, item, ...args) : true;
      try {
        // Cancel the vanilla flora transfer too: onActivate is the cycle start,
        // while this hook is the final guard against instant harvest/duplication.
        if (catalog.plants.has(base(target))) return false;
        const row = catalog.species.get(base(target));
        if (row && Object.values(row.rewards).some(key => catalog.resolve(key).id === item)) return false;
      } catch {}
      return old ? old(target, actor, item, ...args) : true;
    });
    undos.push(onDeath(mp, actor => { try { if (catalog.species.has(base(actor))) mp.set(actor, 'aetheriusProfessionDeath', randomUUID()); } catch {} }));
  }

  const timer = setInterval(() => {
    for (const [actor, job] of jobs) {
      try { valid(job, job.committing === true); }
      catch { clearTimeout(job.timer); jobs.delete(actor); gatherPose(job.context, job.row?.profession, null, false); void journal.release(job.operationId).catch(() => {}); notice(actor, 'Coleta interrompida.'); }
    }
  }, 1000);
  timer.unref?.();

  return {
    catalog,
    releaseConfig: catalog.config,
    catalogPort: catalog.port,
    receiptVerifier: journal.verifier(),
    executors: { gathering: executor('gathering-system'), crafting: executor('crafting-system') },
    async recoverPending() {
      const rows = (await pool.query(`SELECT operation_id FROM "${schema}".gc_profession_world_operations WHERE status='prepared' ORDER BY created_at_ms LIMIT 30`)).rows;
      for (const row of rows) {
        if (contexts.has(row.operation_id)) continue;
        const receipt = await journal.recover(row.operation_id);
        if (receipt && receipt.terminal !== 'unknown') {
          const actor = actorOf(receipt.characterId);
          if (actor && !recoveries.has(actor)) mp.set(actor, 'aetheriusProfessionInventoryLocked', false);
        }
      }
    },
    bind(value) { bridge = value; },
    attachHooks,
    handle: (...args) => track(handle(...args).catch(error => {
      if (error?.code) error.publicMessage = explanation(error.code);
      throw error;
    })),
    async settleExternalCraft(actorId, { professionId = 'alchemist', requiredRank = 'novice', operationId = randomUUID() } = {}) {
      if (stopped || !bridge || !actorId) return { ok: false, code: 'PROFESSIONS_NOT_READY' };
      const def = [...catalog.definitions.values()].find(d => d.profession === professionId && d.requiredRank === requiredRank && d.enabled)
        || [...catalog.definitions.values()].find(d => d.profession === professionId && d.enabled);
      if (!def) return { ok: false, code: 'DEFINITION_UNAVAILABLE' };
      const c = context(actorId);
      const view = await snapshot(c);
      if (!view?.ok) return view || { ok: false, code: 'SNAPSHOT_UNAVAILABLE' };
      if (view.snapshot?.selectedProfession !== professionId) return { ok: false, code: 'WRONG_PROFESSION' };
      return run({
        context: c,
        targetId: operationId,
        operationId,
        definitionId: def.id,
        externalNoDelta: true,
        readyAt: now(),
      });
    },
    recoverCharacter,
    locked,
    characterLeft(actor) {
      const job = jobs.get(actor);
      if (job) { clearTimeout(job.timer); jobs.delete(actor); void journal.release(job.operationId).catch(() => {}); }
      professionCache.delete(actor);
      stations.delete(actor);
      nativeAllow.delete(actor);
      recoveries.delete(actor);
    },
    async stop() {
      stopped = true;
      clearInterval(timer);
      for (const actor of [...jobs.keys()]) this.characterLeft(actor);
      for (const undo of undos.reverse()) undo();
      await Promise.allSettled([...recoveries.values(), ...inflight]);
      stations.clear();
      nativeAllow.clear();
      professionCache.clear();
      contexts.clear();
    },
  };
}

module.exports = { createWorld };
