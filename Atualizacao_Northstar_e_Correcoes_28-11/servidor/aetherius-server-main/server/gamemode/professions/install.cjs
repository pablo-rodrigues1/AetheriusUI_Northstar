'use strict';
const { readFileSync } = require('node:fs');
const { resolve, join } = require('node:path');
const { createMeridianBridge } = require('../../gameplay/professions/integration/host/meridian-bridge.cjs');

// The package owns progression. World owners must supply their authoritative
// executors/catalog/receipts; a client request can never install those ports.
async function install({ mp, pg, commands, bundle, env = process.env, log = console,
  root = resolve(__dirname, '../../gameplay/professions'), owners = null }) {
  const mode = env.AETHERIUS_PROFESSIONS_MODE || 'audit';
  const handlers = new Map();
  const sessionQueues = new Map();
  function inSession(context,effect) {
    const key=context?.sessionId;
    if(typeof key!=='string')return effect();
    const task=(sessionQueues.get(key)||Promise.resolve()).catch(()=>{}).then(effect),tail=task.catch(()=>{});
    sessionQueues.set(key,tail);void tail.then(()=>{if(sessionQueues.get(key)===tail)sessionQueues.delete(key);});return task;
  }
  let bridge = null, stopped = false, busy = null, timer = null, world = null;
  let rankThresholds = null;
  let reason = mode === 'off' ? 'FEATURE_OFF' : 'PROFESSIONS_NOT_READY';
  const api = Object.freeze({
    ownsCareerState: mode !== 'off',
    healthy: () => !stopped && !!bridge,
    status: () => ({ mode, ready: !stopped && !!bridge, reason, capabilities: bridge?.capabilities ?? null,
      world:world?{revision:world.catalog.revision,recipes:world.catalog.recipes.size,issues:world.catalog.issues}:null }),
    attachHooks: () => world?.attachHooks(),
    request(context, action, payload) {
      if (stopped) return Promise.resolve({ ok: false, code: 'BRIDGE_DISPOSED' });
      const handler = handlers.get(`professions:${action}`);
      if (!handler && world) return world.handle(context, action, payload).catch(error => ({ok:false,code:error.code||'WORLD_REQUEST_FAILED',message:error.publicMessage||'Não foi possível concluir esta atividade agora.'}));
      return handler ? inSession(context,()=>handler(context, payload)) : Promise.resolve({ ok: false, code: reason });
    },
    runActivity: (context, request) => bridge?.runActivity(context, request) ?? Promise.resolve({ ok: false, code: reason }),
    getServerSnapshot: context => inSession(context,()=>bridge?.getServerSnapshot(context) ?? Promise.resolve({ ok: false, code: reason })),
    settleExternalCraft: (actorId, req) => world?.settleExternalCraft?.(actorId, req) ?? Promise.resolve({ ok: false, code: reason }),
    recoverActivity: (context, operationId) => bridge?.recoverActivity(context, operationId) ?? Promise.resolve({ ok: false, code: reason }),
    // Aetherius: painel F7 (aetherius-tools.cjs). Leitura do estado gravado e edição de XP/graduação
    // pelo governador (setProgression: revisão, revalidação da staff e auditoria na mesma transação).
    setAdminProgression: (input, staff, revalidate) => bridge?.setAdminProgression(input, staff, revalidate) ?? Promise.resolve({ ok: false, code: reason }),
    setAdminProfession: (input, staff, revalidate) => bridge?.setAdminProfession(input, staff, revalidate) ?? Promise.resolve({ ok: false, code: reason }),
    async readCharacterState(characterId) {
      if (stopped || !bridge) return { ok: false, code: reason };
      const schema = env.GAMEPLAY_CORE_DATABASE_SCHEMA || 'public';
      if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(schema)) return { ok: false, code: 'INVALID_SCHEMA' };
      const { rows } = await pg.init().query(`SELECT profession_id, career_status, xp_milli, profession_rank, vigor_milli, revision, pending_operation_id
        FROM "${schema}"."gc_profession_state_v2" WHERE character_id = $1::uuid`, [characterId]);
      return { ok: true, mode, rankThresholds, state: rows[0] || null };
    },
  });
  if (globalThis.aetheriusProfessionsBridge) throw new Error('Profession host already installed');
  globalThis.aetheriusProfessionsBridge = api;

  async function work() {
    if (stopped || !bridge || busy) return;
    const current = bridge;
    busy = (async () => {
      await world?.recoverPending();
      if (current.capabilities.gatheringExecutorReady && current.capabilities.craftingExecutorReady)
        await current.recoverPendingBatch(30);
      if (stopped) return;
      await current.dispatchOutboxBatch(30, 'aetherius-professions');
    })().catch(() => log.error('[professions] Falha temporária no worker de recovery/outbox.'));
    try { await busy; } finally { busy = null; }
  }
  try {
    if (!['off', 'audit', 'shadow', 'canary', 'active'].includes(mode)) throw Object.assign(new Error(), { code: 'INVALID_FEATURE_MODE' });
    if (mode !== 'off') {
      const file = env.AETHERIUS_PROFESSIONS_CONFIG ? resolve(env.AETHERIUS_PROFESSIONS_CONFIG) : join(root, 'config/defaults.json');
      let releaseConfig = JSON.parse(readFileSync(file, 'utf8'));
      // Os owners de mundo interceptam bancadas/recursos e dependem da interface de profissões.
      // Com a UI bloqueada (padrão; ver aetheriusUiSystem.ts) eles não são instalados, para não
      // vetar o crafting vanilla sem oferecer a tela substituta.
      const worldRequested = env.AETHERIUS_PROFESSIONS_WORLD === 'true';
      if (worldRequested && env.AETHERIUS_PROFESSIONS_UI !== 'true')
        (log.warn ?? log.info).call(log, '[professions] AETHERIUS_PROFESSIONS_WORLD ignorado: a interface de profissões está bloqueada (AETHERIUS_PROFESSIONS_UI != true).');
      if (!owners && worldRequested && env.AETHERIUS_PROFESSIONS_UI === 'true') {
        const settings = JSON.parse(readFileSync(env.AETHERIUS_PROFESSIONS_WORLD_CONFIG ? resolve(env.AETHERIUS_PROFESSIONS_WORLD_CONFIG) : join(root,'config/world-defaults.json'),'utf8'));
        world = await require('./world.cjs').createWorld({mp,pool:pg.init(),commands,api:bundle.professionApi,root,config:releaseConfig,
          schema:env.GAMEPLAY_CORE_DATABASE_SCHEMA||'public',settings,log,
          eligible:actorId=>mode==='active'||(mode==='canary'&&(env.AETHERIUS_PROFESSIONS_CANARY_CHARACTERS||'').split(',').map(s=>s.trim()).includes(commands.getActiveCharacterData(actorId)?.characterId))});
        owners=world;releaseConfig=world.releaseConfig;
        globalThis.aetheriusProfessionWorld=world;
      }
      rankThresholds = (releaseConfig?.config || releaseConfig)?.rankThresholds || null;
      bridge = await createMeridianBridge({
        api: bundle.professionApi, persistence: bundle.professionPersistence,
        pool: pg.init(), host: mp, commands, root,
        schema: env.GAMEPLAY_CORE_DATABASE_SCHEMA || 'public', mode,
        releaseConfig, legacyWriterDisabled: true,
        canaryCharacterIds: (env.AETHERIUS_PROFESSIONS_CANARY_CHARACTERS || '').split(',').map(id => id.trim()).filter(Boolean),
        executors: owners?.executors,
        receiptVerifier: owners?.receiptVerifier,
        catalogPort: owners?.catalogPort,
        staffAuthority: owners?.staffAuthority ?? (world ? require('./staff.cjs').createStaffAuthority({admin:require('../admin-service')}) : undefined),
        projectionPort: { async apply(event) {
          const projection = globalThis.aetheriusProfessionProjection;
          if (!projection) throw new Error('Profession UI projection is not ready');
          await projection.apply(event);
        } },
      });
      world?.bind(bridge);
      bridge.register({ register(module, action, handler) {
        const key = `${module}:${action}`;
        if (handlers.has(key)) throw new Error('Duplicate profession route');
        handlers.set(key, handler);
        return () => handlers.delete(key);
      } });
      reason = null;
      timer = setInterval(() => { void work(); }, 5000);
      timer.unref?.();
      log.info(`[professions] Governador registrado em modo ${mode}; executores de mundo: ${bridge.capabilities.reason || 'prontos'}.`);
    }
  } catch (error) {
    await world?.stop();
    if (globalThis.aetheriusProfessionWorld === world) delete globalThis.aetheriusProfessionWorld;
    world=null;
    bridge?.dispose(); bridge = null; handlers.clear();
    reason = /^[A-Z][A-Z0-9_]{1,63}$/.test(error?.code) ? error.code : 'PROFESSIONS_INSTALL_INCOMPLETE';
    log.error(`[professions] Indisponível (${reason}); conferir migrations 0013/0014, identidade e ports do host.`);
  }
  return async () => {
    stopped = true;
    if (timer) clearInterval(timer);
    if (busy) await busy;
    await Promise.allSettled([...sessionQueues.values()]);
    await world?.stop();
    if (globalThis.aetheriusProfessionWorld === world) delete globalThis.aetheriusProfessionWorld;
    bridge?.dispose(); bridge = null; handlers.clear();
    if (globalThis.aetheriusProfessionsBridge === api) delete globalThis.aetheriusProfessionsBridge;
  };
}

module.exports = { install };
