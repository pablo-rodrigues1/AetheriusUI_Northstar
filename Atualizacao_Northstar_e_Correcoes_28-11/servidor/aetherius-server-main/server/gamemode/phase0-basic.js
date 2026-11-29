const path = require('path');
const fs = require('fs');

// Como o SkyMP copia o arquivo de entrada para um diretorio temporario do Windows no boot,
// precisamos resolver o caminho original do gamemode de forma absoluta usando process.cwd().
const gamemodeDir = path.resolve(process.cwd(), './gamemode');

// ─────────────────────────────────────────────────────────────────────────────
// .env — PRECISA vir antes de qualquer outro require deste arquivo.
// ─────────────────────────────────────────────────────────────────────────────
require(path.join(gamemodeDir, 'node_modules', 'dotenv'))
  .config({ path: path.join(gamemodeDir, '.env'), quiet: true });

const db            = require(path.join(gamemodeDir, 'database'));
const whitelist     = require(path.join(gamemodeDir, 'whitelist'));
const commands      = require(path.join(gamemodeDir, 'commands'));
const moduleRegistry = require(path.join(gamemodeDir, 'core', 'module-registry'));
const uiEventRouter  = require(path.join(gamemodeDir, 'core', 'ui-event-router'));
const serverOptions  = require(path.join(gamemodeDir, 'core', 'server-options'));
const governance    = require(path.join(gamemodeDir, 'governance-service'));
const marketStalls  = require(path.join(gamemodeDir, 'market-stalls-service'));
const playerPanel   = require(path.join(gamemodeDir, 'player-panel-service'));
const deathService  = require(path.join(gamemodeDir, 'death-service'));
const voipService   = require(path.join(gamemodeDir, 'voip-service'));
const soulService   = require(path.join(gamemodeDir, 'soul-service'));
const survivalService = require(path.join(gamemodeDir, 'survival-service'));
const skydeathService = require(path.join(gamemodeDir, 'skydeath-service'));
const skysocialService = require(path.join(gamemodeDir, 'skysocial-service'));
const skyinventoryService = require(path.join(gamemodeDir, 'skyinventory-service'));
const refinementService = require(path.join(gamemodeDir, 'refinement-service'));

console.log("[phase0] SkyMP Heavy RP gamemode loaded");

// AETHERIUS_ADMIN_PANEL
// Painel da Staff (F7). Só liga com config/admin-panel.local.json { "enabled": true }.
// Erro de configuração do painel não derruba o gamemode.
try {
  if (typeof mp !== 'undefined') require(path.join(gamemodeDir, 'admin-panel', 'install.cjs')).install({ mp, gamemodeDir });
} catch (err) {
  console.error('[aetherius-admin] painel desativado:', err.message);
}

// ─────────────────────────────────────────────────────────────────────────────
// Registro de módulos
// ─────────────────────────────────────────────────────────────────────────────

// Locais descobertos do mapa: sempre ligado (não depende de variável no .env).
uiEventRouter.register('map', require(path.join(gamemodeDir, 'map-markers-service')).handleUiEvent);

// Olhar sincronizado: todo mundo vê para onde cada jogador olha (a cabeça segue a câmera), sem encarar quem chega perto. OLHAR_SINCRONIZADO=false desliga.
if (typeof mp !== 'undefined') require(path.join(gamemodeDir, 'olhar-service')).install(mp);

// Lobisomem (Beast Form do Manbeast) sincronizado entre jogadores (kit v23): o servidor é dono da forma; plaquinha
// "Lobisomem" para quem está perto; prata tira +50%. Mod AETHERIUS - LOBISOMEM (plugin, sons, animação via Pandora).
if (typeof mp !== 'undefined') require(path.join(gamemodeDir, 'werewolf-service')).install(mp);
// Lua Psicodélica (Sistema Caçadores): colaterais da droga (debilidade, ressaca, olhos, 1% de lobisomem). Depois do lobisomem.
if (typeof mp !== 'undefined') { try { require(path.join(gamemodeDir, 'cacadores', 'lua-psicodelica-service')).install(mp); } catch (err) { console.error('[lua-psicodelica] não iniciou:', err?.message || err); } }
// Habilidades raciais após troca de raça (Bug Search 24/11, M4). AETHERIUS_LIMPEZA_RACIAL_LEGADA=false desliga a migração.
if (typeof mp !== 'undefined') { try { require(path.join(gamemodeDir, 'race-abilities-service')).install(mp); } catch (err) { console.error('[race-abilities] não iniciou:', err?.message || err); } }

// Armadura do servidor = a do jogo (DamageResist do jogador, com teto). ARMADURA_DO_JOGO=false desliga.
if (typeof mp !== 'undefined') require(path.join(gamemodeDir, 'armor-sync-service')).install(mp);

// Perks de magia, barreira e Preparação de Ocato pelo jogo do jogador (com teto). COMBATE_DO_JOGO=false desliga.
if (typeof mp !== 'undefined') require(path.join(gamemodeDir, 'combat-sync-service')).install(mp);
// Aetherius (19/11): logs de diagnóstico por área (logs/diagnostico/<área>/), antes dos módulos que gravam neles.
if (typeof mp !== 'undefined') { try { require(path.join(gamemodeDir, 'diagnostics-log.cjs')).install(mp, { gamemodeDir }); } catch (err) { console.error('[diagnostico] não iniciou:', err?.message || err); } }
// Missões que começavam sozinhas e não cabem no RP (Garra de Ouro). MISSOES_BLOQUEADAS=false desliga.
if (typeof mp !== 'undefined') require(path.join(gamemodeDir, 'quest-block-service')).install(mp);
if (typeof mp !== 'undefined') { try { require(path.join(gamemodeDir, 'site-status-service')).install(mp); } catch (err) { console.error('[site] status não iniciou:', err?.message || err); } }

// Lugares fixos para teleporte (painel F7 e `coc` pelo servidor): sempre ligado.
if (typeof mp !== 'undefined') require(path.join(gamemodeDir, 'places-service')).install(mp);
if (typeof mp !== 'undefined') require(path.join(gamemodeDir, 'magic-service')).install(mp);

// Carteira de Diademas (cash): sempre ligada, para o painel da Staff, as residências e a loja.
{
  const diademas = require(path.join(gamemodeDir, 'diademas', 'wallet.cjs'));
  diademas.ensureSchema(db)
    .then(() => { globalThis.aetheriusDiademas = diademas.createWallet(db); })
    .catch(error => console.error('[diademas] Tabelas da carteira indisponíveis:', error.message));
}

moduleRegistry.register((() => {
  let gameplayCore = null;
  let stopBridge = null;
  let stopProfessions = null;
  return {
    id: 'gameplay-core',
    enabledBy: 'ENABLE_GAMEPLAY_CORE',
    phase: 'lab',
    dependencies: [],
    commands: [],
    initialize: async () => {
      if (gameplayCore) return;
      if (!process.env.GAMEPLAY_CORE_BUNDLE) {
        throw new Error('Defina GAMEPLAY_CORE_BUNDLE para carregar o Core');
      }
      const bundle = require(path.resolve(process.cwd(), process.env.GAMEPLAY_CORE_BUNDLE));
      if (typeof bundle.createGameplayCore !== 'function') {
        throw new Error('Bundle sem createGameplayCore');
      }
      const core = bundle.createGameplayCore({
        mp: typeof mp === 'undefined' ? undefined : mp,
        pg: require(path.join(gamemodeDir, 'core', 'pg')),
        env: process.env,
        log: console
      });
      for (const method of ['initialize', 'shutdown', 'healthCheck', 'info']) {
        if (!core || typeof core[method] !== 'function') {
          throw new Error(`GameplayCore sem ${method}`);
        }
      }
      try {
        await core.initialize();
        gameplayCore = core;
        // Aetherius: aba CLASSE (aetheriusUiSystem), painel da staff e XP por abates usam esta instância.
        globalThis.aetheriusGameplayCore = core;
        stopProfessions = await require(path.join(gamemodeDir, 'professions', 'install.cjs')).install({
          mp: typeof mp === 'undefined' ? undefined : mp, pg: require(path.join(gamemodeDir, 'core', 'pg')), commands, bundle,
          owners: globalThis.aetheriusProfessionOwners ?? null,
        });
        const stopXp = require(path.join(gamemodeDir, 'gameplay-core-bridge')).start(core);
        // O perfil (DS-4) e o catálogo de combate (DS-5a) o próprio Core publica no host; aqui só o
        // resumo da sombra de dano no log.
        const stopShadow = require(path.join(gamemodeDir, 'combat-shadow-log')).start();
        stopBridge = async () => { await stopProfessions?.(); stopProfessions = null; stopShadow(); stopXp(); };
      } catch (err) {
        await stopProfessions?.(); stopProfessions = null;
        gameplayCore = null;
        if (globalThis.aetheriusGameplayCore === core) delete globalThis.aetheriusGameplayCore;
        await core.shutdown();
        throw err;
      }
    },
    shutdown: async () => {
      if (!gameplayCore) return;
      await stopBridge?.(); stopBridge = null;
      if (globalThis.aetheriusGameplayCore === gameplayCore) delete globalThis.aetheriusGameplayCore;
      await gameplayCore.shutdown();
      gameplayCore = null;
    },
    healthCheck: () => gameplayCore !== null && gameplayCore.healthCheck() === true
  };
})());

// Spawn de inimigos: animais/bandidos do mundo voltam no tempo configurado; masmorras pelo
// EnemySystem do Mercurius (geração, sorteio, reset). Ver enemy-spawns-service.js.
moduleRegistry.register((() => {
  let stop = null;
  return {
    id: 'enemy-spawns',
    enabledBy: 'ENABLE_ENEMY_SPAWNS',
    phase: 'lab',
    dependencies: [],
    commands: [],
    initialize: async () => {
      if (typeof mp === 'undefined' || stop) return;
      stop = await require(path.join(gamemodeDir, 'enemy-spawns-service')).install(mp);
    },
    shutdown: async () => { stop?.(); stop = null; }
  };
})());

// Durabilidade (DurabilitySystem do Mercurius): cargas de manutenção por material, consumidas pelos
// golpes que o servidor aceita (mp.onAetheriusHit). Ver durability-service.js.
moduleRegistry.register((() => {
  let stop = null;
  return {
    id: 'durability',
    enabledBy: 'ENABLE_DURABILITY',
    phase: 'lab',
    dependencies: [],
    commands: [], // /manutencao é registrado pelo serviço
    initialize: async () => {
      if (typeof mp === 'undefined' || stop) return;
      stop = await require(path.join(gamemodeDir, 'durability-service')).install(mp);
    },
    shutdown: async () => { stop?.(); stop = null; }
  };
})());

moduleRegistry.register({
  id: 'npc-cleaner',
  enabledBy: 'ENABLE_NPC_CLEANER',
  phase: 'core',
  dependencies: [],
  commands: [],
  initialize: async () => {
    // Com o spawn de inimigos, a política do C++ (aetheriusPlacedNpcPolicy) já decide quem nasce;
    // o filtro de facções hostis daqui desativaria inimigos válidos, como os bandidos de acampamento
    // (facção própria do lugar, não BanditFaction).
    if (process.env.ENABLE_ENEMY_SPAWNS === 'true') {
      console.log('[npc-cleaner] Desligado: ENABLE_ENEMY_SPAWNS usa a política de spawn no lugar dele.');
      return;
    }
    require(path.join(gamemodeDir, 'npc-cleaner')).startWorldCleaner();
  }
});

moduleRegistry.register({
  id: 'death',
  enabledBy: 'ENABLE_DEATH_SERVICE',
  phase: 'lab',
  dependencies: [],
  commands: deathService.commandDefs(),
  initialize: async () => {
    deathService.initDeathService();
  }
});

// SkyDeath: ferido, ajuda, saque e espírito (substitui o death-service; ver skydeath-service.js).
moduleRegistry.register({
  id: 'skydeath',
  enabledBy: 'ENABLE_SKYDEATH',
  phase: 'lab',
  dependencies: [],
  commands: [],
  initialize: async () => {
    if (typeof mp === 'undefined') return;
    skydeathService.install(mp);
  },
  shutdown: async () => {
    if (typeof mp !== 'undefined') skydeathService.shutdown(mp);
  }
});

// SkySocial + roubo: grupo (G), interação (X), negociação e revista (B/H). Depois do SkyDeath,
// porque embrulha os handlers que ele deixou (ver skysocial-service.js).
moduleRegistry.register({
  id: 'skysocial',
  enabledBy: 'ENABLE_SKYSOCIAL',
  phase: 'lab',
  dependencies: [],
  commands: [],
  initialize: async () => {
    if (typeof mp === 'undefined') return;
    skysocialService.install(mp);
  },
  shutdown: async () => {
    if (typeof mp !== 'undefined') skysocialService.shutdown(mp);
  }
});

// SkyInventory: ajoelhar com a mochila ao abrir o inventário da UI (não nos favoritos). Depois do
// SkySocial, porque consulta mp.__skyRobbery para não abrir a pose de quem está rendido.
moduleRegistry.register({
  id: 'skyinventory',
  enabledBy: 'ENABLE_SKYINVENTORY',
  phase: 'lab',
  dependencies: [],
  commands: [],
  initialize: async () => {
    if (typeof mp === 'undefined') return;
    skyinventoryService.install(mp);
  },
  shutdown: async () => {
    if (typeof mp !== 'undefined') skyinventoryService.shutdown(mp);
  }
});

// Refino: amolador/bancada abrem a tela de refino (tier no extra health do item). Depois do
// SkyDeath e do SkySocial, que substituem o onActivate sem encadear: o refino fica por fora.
moduleRegistry.register({
  id: 'refinement',
  enabledBy: 'ENABLE_REFINEMENT',
  phase: 'lab',
  dependencies: [],
  commands: [],
  initialize: async () => {
    if (typeof mp === 'undefined') return;
    await refinementService.install(mp);
  },
  shutdown: async () => {
    refinementService.shutdown();
  }
});

// Fundição do Minerador (smelter-service.js, 23/11): a estação CraftingSmelter abre a tela de
// fundição só para o Minerador (3 minérios → 1 lingote). Depende da profissão publicada pelo mundo
// das profissões, por isso liga junto com ele.
moduleRegistry.register({
  id: 'smelter',
  enabledBy: 'AETHERIUS_PROFESSIONS_WORLD',
  phase: 'lab',
  dependencies: [],
  commands: [],
  initialize: async () => {
    if (typeof mp === 'undefined') return;
    require(path.join(gamemodeDir, 'smelter-service')).install(mp);
  },
  shutdown: async () => {
    require(path.join(gamemodeDir, 'smelter-service')).shutdown();
  }
});

// Baús com dono (container-ownership-service.js): a tela de baú da UI mostra "pertence a outra
// pessoa" e o servidor recusa pegar/guardar. Antes das residências, que decidem os baús delas.
moduleRegistry.register({
  id: 'container-ownership',
  enabledBy: 'ENABLE_CONTAINER_OWNERSHIP',
  phase: 'lab',
  dependencies: [],
  commands: [],
  initialize: async () => {
    if (typeof mp === 'undefined') return;
    require(path.join(gamemodeDir, 'container-ownership-service')).install(mp);
  },
  shutdown: async () => {
    require(path.join(gamemodeDir, 'container-ownership-service')).shutdown();
  }
});

// Residências (aetherius-residencias do eksmurf, em residences/): compra com Septims ou
// Diademas, posse no perfil, chave e portas/baús protegidos. Liga com ENABLE_RESIDENCES=true e
// enabled=true em config/residences.json. Por último: os ganchos dele embrulham os anteriores.
// Falha na inicialização deixa portas e baús das casas bloqueados até corrigir e reiniciar.
moduleRegistry.register({
  id: 'residences',
  enabledBy: 'ENABLE_RESIDENCES',
  phase: 'lab',
  dependencies: [],
  commands: [],
  initialize: async () => {
    if (typeof mp === 'undefined') return;
    const api = await require(path.join(gamemodeDir, 'residences', 'install.cjs')).install({ mp, gamemodeDir });
    console.log(api ? '[residences] Ativo: compra de residências, chaves e acesso às casas.' : '[residences] Desligado em config/residences.json.');
  },
  shutdown: async () => {
    if (typeof mp !== 'undefined') await mp.aetheriusResidences?.close();
  }
});

// Loja (TAB → LOJA, eksmurf/aetherius-loja 0.7.0): saldo de Diademas pela carteira oficial,
// recibos e concessões no PostgreSQL (migrações gamemode/shop/migrations 001–003). Sem este módulo o
// TAB mostra só o catálogo. Vendas: gamemode/shop/rules.json (salesEnabled), desligadas por padrão.
let shopRuntime = null;
moduleRegistry.register({
  id: 'shop',
  enabledBy: 'ENABLE_SHOP',
  phase: 'lab',
  dependencies: [],
  commands: [],
  initialize: async () => {
    if (typeof mp === 'undefined') return;
    const shopService = require(path.join(gamemodeDir, 'shop-service'));
    await shopService.migrate();
    shopRuntime = shopService.install(mp);
  },
  shutdown: async () => {
    shopRuntime?.dispose();
    shopRuntime = null;
  }
});

moduleRegistry.register({
  id: 'governance',
  enabledBy: 'ENABLE_GOVERNANCE_SERVICE',
  phase: 'lab',
  dependencies: [],
  commands: governance.commandDefs(),
  initialize: async () => {
    await governance.initGovernanceService();
    uiEventRouter.register('governance', governance.handleUiEvent);
  },
  shutdown: async () => {
    uiEventRouter.unregister('governance');
    governance.shutdownGovernanceService();
  }
});

moduleRegistry.register({
  id: 'market-stalls',
  enabledBy: 'ENABLE_MARKET_STALLS_SERVICE',
  phase: 'lab',
  dependencies: ['governance'],
  commands: marketStalls.commandDefs(),
  initialize: async () => {
    await marketStalls.initMarketStallsService();
  },
  shutdown: async () => {
    marketStalls.shutdownMarketStallsService();
  }
});

moduleRegistry.register({
  id: 'player-panel',
  enabledBy: 'ENABLE_PLAYER_PANEL_SERVICE',
  phase: 'lab',
  dependencies: ['governance'],
  commands: playerPanel.commandDefs(),
  initialize: async () => {
    await playerPanel.initPlayerPanelService();
    uiEventRouter.register('panel', playerPanel.handleUiEvent);
  },
  shutdown: async () => {
    uiEventRouter.unregister('panel');
    playerPanel.shutdownPlayerPanelService();
  }
});

moduleRegistry.register({
  id: 'soul',
  enabledBy: 'ENABLE_SOUL_SERVICE',
  phase: 'lab',
  dependencies: [],
  commands: soulService.commandDefs(),
  initialize: async () => {
    await soulService.initSoulService();
  },
  shutdown: async () => {
    soulService.shutdownSoulService();
  }
});

moduleRegistry.register({
  id: 'survival',
  enabledBy: 'ENABLE_SURVIVAL_SERVICE',
  phase: 'lab',
  dependencies: [],
  commands: survivalService.commandDefs(),
  initialize: async () => {
    await survivalService.initSurvivalService();
  },
  shutdown: async () => {
    await survivalService.shutdownSurvivalService();
  }
});

moduleRegistry.register({
  id: 'voip',
  enabledBy: 'ENABLE_VOIP_SERVICE',
  phase: 'lab',
  dependencies: [],
  commands: voipService.commandDefs(),
  initialize: async () => {
    voipService.startVoipServer();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Inicialização do servidor
// ─────────────────────────────────────────────────────────────────────────────

let securityModules = null;
async function boot() {
  // Aetherius (19/11): log de atividade suspeita, sempre ligado e antes de qualquer módulo
  // (logs/seguranca/). Ver security-log.cjs.
  try {
    if (typeof mp !== 'undefined') {
      const securityLog = require(path.join(gamemodeDir, 'security-log.cjs')).install(mp, { gamemodeDir });
      // DLLs carregadas no jogo de cada jogador contra o manifesto oficial (security-modules.cjs).
      securityModules = require(path.join(gamemodeDir, 'security-modules.cjs')).install(mp, { gamemodeDir, securityLog });
    }
  } catch (err) { console.error('[seguranca] não foi possível ligar o log:', err.message); }
  try {
    const options = serverOptions.load();
    console.log(`[phase0] server-options: ${options.usedFile ? options.path : 'nenhum arquivo, usando defaults'}`);
    for (const warning of options.warnings) {
      console.warn(`[phase0] server-options: ${warning}`);
    }

    db.init();
    console.log("[phase0] Database pool initialized");

    // Clima e calendário (AetheriusWeatherSystem): o EnvironmentSystem do servidor só fica
    // pronto depois de carregar o estado do PostgreSQL. Falha aqui não derruba os módulos:
    // sem a autoridade pronta o survival volta ao clima próprio.
    try {
      await require(path.join(gamemodeDir, 'environment-runtime.cjs')).installEnvironmentRuntime({ db });
    } catch (err) {
      console.error('[phase0] Clima/calendário indisponíveis:', err.message);
    }

    await moduleRegistry.bootAll();
    // Northstar: authenticated customPacket request for the native political map.
    const politicalMap = require(path.join(gamemodeDir, 'sky-houses', 'src', 'political-map'));
    const politicalRequests = new Map();
    uiEventRouter.register('politicalmap', (actorId, event) => {
      if (event.type !== 'politicalmap:request') return false;
      const houses = mp.__skyHouses;
      if (!houses || !(mp.get(0, 'onlinePlayers') || []).includes(actorId)) return true;
      const now = Date.now();
      for (const [id, at] of politicalRequests) if (now - at >= 500) politicalRequests.delete(id);
      if (politicalRequests.has(actorId)) return true;
      politicalRequests.set(actorId, now);
      politicalMap.send(mp, actorId, politicalMap.packet(houses, mp.__aetheriusMapCorruption?.snapshot()));
      return true;
    });
    // Install after the owners of SkyDeath/SkySocial hooks. Never pre-claim their event names.
    if (typeof mp !== 'undefined') {
      const supernatural = require(path.join(gamemodeDir, 'supernatural-service')).install(mp, {
        commands, registry: require(path.join(gamemodeDir, 'core', 'command-registry')), admin: require(path.join(gamemodeDir, 'admin-service')),
      });
      require(path.join(gamemodeDir, 'supernatural', 'vampire-healing')).install(mp);
      require(path.join(gamemodeDir, 'supernatural', 'blood-reserve')).install(mp, { commands });
      require(path.join(gamemodeDir, 'supernatural', 'vampire-sun')).install(mp);
      require(path.join(gamemodeDir, 'supernatural', 'blood-presentation')).install(mp);
      // Northstar (27/11): ficha do Character Menu nativo (adaptadores de classe, sobrenatural, profissão...).
      try {
        const sheet = require(path.join(gamemodeDir, 'northstar', 'character-sheet.cjs')).install(mp);
        const removeCharacter = commands.removeActiveCharacter;
        const removeWithSheet = function (actorId, ...args) {
          try { return removeCharacter.call(this, actorId, ...args); }
          finally { sheet.characterLeft(actorId); }
        };
        commands.removeActiveCharacter = removeWithSheet;
        const shutdownAll = moduleRegistry.shutdownAll;
        const stopSheet = () => {
          sheet.stop();
          if (commands.removeActiveCharacter === removeWithSheet) commands.removeActiveCharacter = removeCharacter;
          if (moduleRegistry.shutdownAll === shutdownWithSheet) moduleRegistry.shutdownAll = shutdownAll;
          process.removeListener('exit', stopSheet);
        };
        const shutdownWithSheet = async function (...args) {
          try { return await shutdownAll.apply(this, args); }
          finally { stopSheet(); }
        };
        moduleRegistry.shutdownAll = shutdownWithSheet;
        process.once('exit', stopSheet);
      }
      catch (err) { console.error('[northstar] ficha do Character Menu desligada:', err.message); }
      require(path.join(gamemodeDir, 'supernatural', 'blood-effects')).install(mp);
      try {
        require(path.join(gamemodeDir, 'supernatural', 'veil-bond')).install(mp, { commands }).tick();
      } catch (error) { console.error('[veil] Vínculo indisponível:', error.message); }
      try {
        require(path.join(gamemodeDir, 'supernatural', 'veil-terror')).install(mp, { commands });
      } catch (error) { console.error('[veil] Terror indisponível:', error.message); }
      try {
        const rune = require(path.join(gamemodeDir, 'supernatural', 'veil-ritual-fx')).install(mp);
        require(path.join(gamemodeDir, 'supernatural', 'veil-ritual')).install(mp, { commands, rune });
      } catch (error) { console.error('[veil] Ritual indisponível:', error.message); }
      try {
        require(path.join(gamemodeDir, 'supernatural', 'veil-visuals')).install(mp, { commands });
      } catch (error) { console.error('[veil] Aparência indisponível:', error.message); }
      try { require(path.join(gamemodeDir, 'supernatural', 'feeding')).install(mp, { commands }); }
      catch (error) { console.error('[feeding] BLOQUEADO (journal/configuração inválidos; requer conferência):', error.message); }
      try {
        require(path.join(gamemodeDir, 'sky-houses', 'src', 'map-corruption')).install(mp, () => {
          if (mp.__skyHouses) politicalMap.broadcast(mp, mp.__skyHouses);
        });
      } catch (error) { console.error('[corrupção] Configuração inválida:', error.message); }
      try { require(path.join(gamemodeDir, 'supernatural', 'forced-werewolf')).install(mp, { commands }); }
      catch (error) { console.error('[werewolf-forced] Desativado (registro/configuração inválidos):', error.message); }
      for (const id of mp.get(0, 'onlinePlayers') || []) supernatural.onCharacterActive(id);
    }
    globalThis.aetheriusProfessionsBridge?.attachHooks();
    globalThis.aetheriusAlchemyActivateHook?.();

  } catch (err) {
    console.error("[phase0] Fatal: Could not initialize database or services:", err.message);
  }
}

boot();

// ─────────────────────────────────────────────────────────────────────────────
// Runtime SkyMP
// ─────────────────────────────────────────────────────────────────────────────

if (typeof mp !== "undefined") {
  console.log("[phase0] mp API available");

  // Portas com destino quebrado pelo Enhanced Interiors Lite (ver door-fixes.js). Sem env: é correção de dados.
  try { require(path.join(gamemodeDir, 'door-fixes')).install(mp); }
  catch (error) { console.error('[door-fixes] não instalado:', error?.message || error); }

  mp.makeProperty('browserVisible', {
    isVisibleByOwner: true,
    isVisibleByNeighbors: false,
    updateOwner: 'ctx.sp.browser.setVisible(ctx.value);',
    updateNeighbor: ''
  });
  mp.makeProperty('browserFocused', {
    isVisibleByOwner: true,
    isVisibleByNeighbors: false,
    updateOwner: 'ctx.sp.browser.setFocused(ctx.value);',
    updateNeighbor: ''
  });
  mp.makeProperty('browserModal', {
    isVisibleByOwner: true,
    isVisibleByNeighbors: false,
    updateOwner: `
      if (ctx.value && ctx.sp && ctx.sp.browser && ctx.sp.browser.executeJavaScript) {
        const payload = JSON.stringify(ctx.value);
        ctx.sp.browser.executeJavaScript('window.handleServerModal && window.handleServerModal(' + payload + ')');
      }
    `,
    updateNeighbor: ''
  });
  // Aviso nativo do Skyrim (canto superior esquerdo), usado pelo XP do GameplayCore. O
  // updateOwner roda a cada frame: ctx.state guarda o último sentAt para mostrar uma vez só.
  mp.makeProperty('nativeNotice', {
    isVisibleByOwner: true,
    isVisibleByNeighbors: false,
    updateOwner: `
      if (ctx.value && ctx.value.message && ctx.state.lastNoticeAt !== ctx.value.sentAt) {
        ctx.state.lastNoticeAt = ctx.value.sentAt;
        ctx.sp.Debug.notification(String(ctx.value.message));
      }
    `,
    updateNeighbor: ''
  });
  mp.makeProperty('panelData', {
    isVisibleByOwner: true,
    isVisibleByNeighbors: false,
    updateOwner: `
      if (ctx.value && ctx.sp && ctx.sp.browser && ctx.sp.browser.executeJavaScript) {
        const payload = JSON.stringify(ctx.value);
        ctx.sp.browser.executeJavaScript('window.handlePanelData && window.handlePanelData(' + payload + ')');
      }
    `,
    updateNeighbor: ''
  });
  mp.makeProperty('voipTicket', {
    isVisibleByOwner: true,
    isVisibleByNeighbors: false,
    updateOwner: `
      if (ctx.value && ctx.sp && ctx.sp.browser && ctx.sp.browser.executeJavaScript) {
        const payload = JSON.stringify(ctx.value);
        ctx.sp.browser.executeJavaScript('window.handleVoipTicket && window.handleVoipTicket(' + payload + ')');
      }
    `,
    updateNeighbor: ''
  });

  // Aetherius (06/11): grava o diagnóstico F10 (até 20 partes de 12k caracteres, 1 relatório a cada 5 s por ator).
  const diagLastAt = new Map();
  function saveCellDiagnostic(actorId, packet) {
    try {
      const text = typeof packet.text === 'string' ? packet.text.slice(0, 12000) : '';
      const part = Number.isInteger(packet.part) ? packet.part : -1;
      if (!text || part < 0 || part > 19) return;
      if (part === 0) {
        const now = Date.now();
        if (now - (diagLastAt.get(actorId) || 0) < 4000) return;
        diagLastAt.set(actorId, now);
      } else if (!diagLastAt.has(actorId)) return;
      const dir = path.resolve(gamemodeDir, '..', 'logs', 'diag-celula');
      fs.mkdirSync(dir, { recursive: true });
      const day = new Date().toISOString().slice(0, 10);
      let who = actorId.toString(16);
      try { const name = mp.get(actorId, 'appearance')?.name; if (name) who += '-' + String(name).replace(/[^\w\- ]+/g, '').slice(0, 40).trim().replace(/ +/g, '_'); } catch { }
      const file = path.join(dir, `${day}_${who}.txt`);
      fs.appendFileSync(file, part === 0 ? `### ator ${actorId.toString(16)} relatório ${String(packet.id).slice(0, 20)}
${text}` : text);
      if (part === 0) console.log(`[diag-celula] relatório de ${actorId.toString(16)} -> ${file}`);
    } catch (err) {
      console.error('[diag-celula] falha ao gravar:', err.message);
    }
  }



  mp.on('customPacket', (userId, content) => {
    try {
      const actorId = mp.getUserActor(userId);
      if (!actorId) return;

      const uiEvent = JSON.parse(content);
      // Aetherius (06/11): diagnóstico F10 de interiores (client cellDiagnosticsService) -> logs/diag-celula/.
      if (uiEvent?.customPacketType === 'aetheriusDiagCell') { saveCellDiagnostic(actorId, uiEvent); return; }
      if (uiEvent?.customPacketType === 'aetheriusSecModules') { securityModules?.handle(actorId, uiEvent); return; }
      if (uiEvent?.customPacketType === 'aetheriusDiag') { globalThis.aetheriusDiag?.handlePacket(actorId, uiEvent); return; }
      // admin:request/clientResult, enemy:level (a cada troca de mira), os pedidos da UI do TAB e os de clima/hora não vão pro log:
      // encheriam o log (F7, renovação dos modos de staff, inventário, sincronia de 30–60 s).
      if (!['admin:request', 'admin:clientResult', 'enemy:level'].includes(uiEvent?.type) && !String(uiEvent?.customPacketType || '').startsWith('aetherius-ui:') &&
          !['gameTimeRequest', 'environmentSync', 'weatherRequest'].includes(uiEvent?.customPacketType)) {
        console.log(`[phase0] customPacket from actor ${actorId.toString(16)}:`, uiEvent);
      }
      uiEventRouter.dispatch(actorId, uiEvent).catch(err =>
        console.error('[phase0] ui-event-router dispatch failed:', err.message)
      );
      if (uiEvent.type === 'cef::chat:send') {
        const text = uiEvent.data;
        commands.handleChatInput(actorId, text);
      }
      if (uiEvent.type === 'cef::voip:reconnect') {
        voipService.requestListenerReconnect(actorId);
      }
    } catch (err) {
      console.error("[phase0] Error in customPacket handler:", err.message);
    }
  });
} else {
  console.log("[phase0] mp API not available");
}

const activeUsers = new Set();
const userActorMap = new Map();
// userId conectado e ainda sem ator → quando foi visto pela primeira vez.
const pendingSince = new Map();

// Conexões verificadas por volta (o servidor aceita até maxPlayers; antes só
// 1..10 eram vistas e o 11º jogador nunca passava pelo login).
const MAX_USER_ID = 128;
// Conexão sem ator por mais que isto é derrubada (ver abaixo).
const NO_ACTOR_KICK_MS = 15000;

/**
 * profileId do ator, direto da propriedade `profileId` do servidor. Antes era
 * uma varredura de getActorsByProfileId(1..50): quem tinha profile_id acima de
 * 50 (06/10/2026: profile 66) nunca passava pelo login.
 */
function profileIdOf(actorId) {
  try {
    const value = mp.get(actorId, 'profileId');
    const id = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
    return Number.isInteger(id) && id > 0 && id <= 2147483647 ? id : -1;
  } catch {
    return -1;
  }
}

// Polling de Conexões de Rede (2 em 2 segundos)
setInterval(() => {
  if (typeof mp === "undefined") return;

  for (let userId = 0; userId <= MAX_USER_ID; userId++) {
    const connected = mp.isConnected(userId);
    if (!connected) pendingSince.delete(userId);
    if (connected && !activeUsers.has(userId)) {
      try {
        const actorId = mp.getUserActor(userId);

        if (!actorId) {
          // Conexão que chegou antes de o login do servidor subir (o jogo
          // reconectando sozinho quando o servidor abre): o login nunca a viu
          // e ela fica sem ator pra sempre. Avisa uma vez e, passado o prazo,
          // derruba — o jogo reconecta e desta vez o login já está de pé.
          const since = pendingSince.get(userId);
          if (since === undefined) {
            pendingSince.set(userId, Date.now());
            console.log(`[phase0] Connection detected! User ID: ${userId} (ainda sem ator)`);
          } else if (Date.now() - since > NO_ACTOR_KICK_MS) {
            console.warn(`[phase0] User ${userId} conectado ha ${Math.round((Date.now() - since) / 1000)}s sem ator (conexao anterior ao login?). Derrubando para reconectar.`);
            pendingSince.delete(userId);
            try {
              mp.kick(userId);
            } catch (kickErr) {
              console.error(`[phase0] Falha ao derrubar user ${userId}:`, kickErr.message);
            }
          }
          continue;
        }
        pendingSince.delete(userId);
        const foundProfileId = profileIdOf(actorId);
        // O ator pode chegar antes do perfil. O próximo ciclo relê ambos enquanto a conexão existir.
        if (foundProfileId === -1) continue;

        // Reservar antes da consulta assíncrona evita duas validações para a mesma conexão.
        activeUsers.add(userId);
        userActorMap.set(userId, actorId);
        console.log(`[phase0] User ${userId} mapped to profileId: ${foundProfileId}`);
        // Desde 06/10/2026 o login sempre passa pelo banco (whitelist.js):
        // o jogo saiu do MySQL e o PostgreSQL existe em todo ambiente. Antes,
        // ALLOW_LOCAL_AUTOWHITELIST pulava o banco e registrava um personagem
        // falso só na memória (id = profileId, "Local TesterN").

        // Limpa qualquer toast antigo preso na property (ex: de uma
        // tentativa anterior de /voz que falhou antes do personagem estar
        // registrado) — senão o motor re-sincroniza o valor velho e o
        // toast reaparece sozinho, em loop.
        try {
          mp.set(actorId, 'browserModal', null);
        } catch (err) {
          console.error(`[phase0] Failed to clear stale browserModal for actor ${actorId.toString(16)}:`, err.message);
        }

        whitelist.checkWhitelist(userId, foundProfileId, actorId)
          .then((allowed) => {
            if (allowed) {
              console.log(`[phase0] User ${userId} successfully approved by database check.`);
            } else {
              console.log(`[phase0] User ${userId} was rejected and kicked by database check.`);
              activeUsers.delete(userId);
              userActorMap.delete(userId);
              commands.removeActiveCharacter(actorId);
              playerPanel.cleanup(actorId);
              whitelist.forgetActor(actorId);
            }
          })
          .catch((err) => {
            console.error(`[phase0] Error in async checkWhitelist for user ${userId}:`, err.message);
            if (typeof mp !== 'undefined') mp.kick(userId);
            activeUsers.delete(userId);
            userActorMap.delete(userId);
            commands.removeActiveCharacter(actorId);
            playerPanel.cleanup(actorId);
            whitelist.forgetActor(actorId);
          });
      } catch (err) {
        console.error(`[phase0] Error processing connection for user ${userId}:`, err.message);
      }
    } else if (!connected && activeUsers.has(userId)) {
      activeUsers.delete(userId);
      console.log(`[phase0] Disconnection detected! User ID: ${userId}`);

      const actorId = userActorMap.get(userId);
      userActorMap.delete(userId);
      // Aetherius (05/11): conexão antiga que só caiu depois de outra conexão da mesma conta já ter
      // assumido o ator (login.ts libera a conta presa): o ator é do usuário novo, não limpa.
      let ownerNow = -1;
      try { ownerNow = actorId ? mp.getUserByActor(actorId) : -1; } catch { ownerNow = -1; }
      if (actorId && ownerNow >= 0 && ownerNow !== userId) {
        console.log(`[phase0] User ${userId} saiu, mas o ator ${actorId.toString(16)} ja e do user ${ownerNow}: nada a limpar.`);
      } else if (actorId) {
        // Antes de tirar dos ativos: é de lá que vem o id do personagem.
        whitelist.saveCharacterPosition(actorId)
          .catch((err) => console.error(`[phase0] Falha ao gravar a posicao do user ${userId}:`, err.message));
        try {
          commands.removeActiveCharacter(actorId);
          playerPanel.cleanup(actorId);
          whitelist.forgetActor(actorId);
        } catch (err) {
          console.error(`[phase0] Error cleaning up disconnected user ${userId}:`, err.message);
        }
      }
    }
  }
}, 2000);
