import { registerShopCatalog } from "./aetheriusShop";
import { registerAlchemyUiSystem } from "./aetheriusAlchemyUi";
import * as crypto from "crypto";
import * as path from "path";
import * as fs from "fs";
import { createRequire } from "module";
import { Pool } from "pg";
import { NAVIGATION_CATALOG } from "../../vendor/aetherius-ui-core/shared/catalog";
import { validateEnvelope, type UiEnvelope } from "../../vendor/aetherius-ui-core/shared/protocol";
import { UiServerRouter } from "../../vendor/aetherius-ui-core/sdk/server/router";
import { System, Content, SystemContext } from "./system";
import { registerInventoryReadModel } from "./aetheriusInventoryReadModel";
import { AetheriusClassStore, type CharacterRef, type ClassDomain } from "./aetheriusClassStore";
import { AetheriusInventoryService, type InventoryLedger } from "./aetheriusInventoryService";
import { registerCoreClassUi } from "./aetheriusCoreClassUi";

const PACKET_SESSION = "aetherius-ui:v1:session";
const PACKET_REQUEST = "aetherius-ui:v1:request";
const PACKET_MESSAGE = "aetherius-ui:v1:message";
const MAX_REQUESTS_PER_WINDOW = 30;
// Aetherius (perf): páginas seguintes de um snapshot (offset > 0) saem do cache de páginas do
// serviço e têm cota própria; antes cada página gastava a mesma cota das ações, e abrir o
// inventário grande duas ou três vezes em 10 s esbarrava no RATE_LIMITED.
const MAX_PAGE_REQUESTS_PER_WINDOW = 240;
const PAGE_ACTIONS = new Set(["snapshot", "favoritesSnapshot"]);
const PAGE_MODULES = new Set(["inventory", "spells"]);
const WORKSHOP_PAGE_ACTIONS = new Set(["craftingWorkshopSnapshot", "tannerWorkshopSnapshot"]);
const RATE_WINDOW_MS = 10_000;

interface RequestWindow {
  startedAt: number;
  count: number;
  pages: number;
}

export class AetheriusUiSystem implements System {
  readonly systemName = "AetheriusUI";
  private readonly sessions = new Map<number, string>();
  private readonly requestWindows = new Map<number, RequestWindow>();
  private readonly router = new UiServerRouter();
  private readonly externalModules = new Set<string>();
  // Motivo mostrado no radial para uma aba que o servidor deixou de propósito sem módulo.
  private readonly unavailableReasons = new Map<string, string>();
  private readonly demoEnabled = process.env.AETHERIUS_UI_DEMO === "1";
  private domainDispose: (() => void) | undefined;
  private readonly connectedUsers = new Set<number>();
  // Aetherius: CLASSE/GRUPO gravados no PostgreSQL (aetheriusClassStore.ts).
  private classPool: Pool | null = null;
  private classStore: AetheriusClassStore | undefined;
  private readonly userActors = new Map<number, number>();
  private inventoryService: AetheriusInventoryService | undefined;
  private alchemyDisconnectHandler: ((actorId: number) => void) | undefined;
  private alchemyGamemodeLoadedHandler: (() => void) | undefined;

  constructor() {
    this.router.register("core", "snapshot", () => ({ revision: 0, navigation: this.navigationCatalog(), demo: this.demoEnabled }));
    if (this.demoEnabled) {
      this.router.register("core", "echo", (_context, payload) => ({ accepted: true, echo: payload }));
    }
  }

  registerExternalModule(moduleId: string, register: (router: UiServerRouter) => () => void): () => void {
    return this.registerExternalModules([moduleId], register);
  }

  registerExternalModules(moduleIds: readonly string[], register: (router: UiServerRouter) => () => void): () => void {
    if (!moduleIds.length || new Set(moduleIds).size !== moduleIds.length || moduleIds.some(moduleId => !NAVIGATION_CATALOG.some(item => item.id === moduleId) || this.externalModules.has(moduleId))) throw new Error("Invalid or duplicate external module.");
    const dispose = register(this.router);
    if (moduleIds.some(moduleId => !this.router.has(moduleId, "snapshot"))) { dispose(); throw new Error("External module requires snapshot."); }
    moduleIds.forEach(moduleId => this.externalModules.add(moduleId));
    let disposed = false;
    return () => { if (disposed) return; disposed = true; moduleIds.forEach(moduleId => this.externalModules.delete(moduleId)); dispose(); };
  }

  initAsync(ctx: SystemContext): Promise<void> {
    // Aetherius: com o banco, INVENTÁRIO/FEITIÇOS executam ações no estado nativo
    // (aetheriusInventoryService.ts); sem banco, o read model original só consulta.
    const host = ctx.svr as unknown as Record<string, any>;
    const pool = this.getClassPool();
    if (pool) {
      const service = new AetheriusInventoryService(pool, host, actorId => this.characterOf(actorId), () => (globalThis as { aetheriusInventoryLedger?: InventoryLedger }).aetheriusInventoryLedger ?? null);
      this.inventoryService = service;
      this.registerExternalModules(["inventory", "spells"], router => service.register(router));
    } else {
      this.registerExternalModules(["inventory", "spells"], router => registerInventoryReadModel(router, host));
    }
    // RESIDENCES_PROPERTIES_V3
    this.registerExternalModule("properties", router => {
      const actions = ["snapshot","public","addMember","setFamily","removeMember","payTax","listSale","cancelSale","status"];
      const disposers = actions.map(action => router.register("properties", action, (context, payload) => {
        const api = (globalThis as any).aetheriusResidencesBridge;
        if (!api?.healthy()) return {ok:false,error:{code:"UNAVAILABLE",message:"Residências temporariamente indisponíveis."}};
        return api.request(context.actorId, action, payload);
      }));
      return () => disposers.forEach(dispose => dispose());
    });
    // AETHERIUS-HOUSES-TAB:BEGIN v1
    this.registerExternalModule("house", router => {
      const registrations: (() => void)[] = [];
      try {
        for (const command of ["snapshot", "snapshotPart", "action"]) {
          registrations.push(router.register("house", command, (context, payload) => {
            const bridge = (globalThis as any).aetheriusHousesCore;
            if (bridge?.contract !== "aetherius-houses-core-v1" || typeof bridge.request !== "function") {
              return { ok: false, error: { code: "UNAVAILABLE", message: "Casas em preparação. Tente novamente em instantes." } };
            }
            return bridge.request(context, command, payload);
          }));
        }
      } catch (error) {
        registrations.reverse().forEach(dispose => dispose());
        throw error;
      }
      return () => registrations.reverse().forEach(dispose => dispose());
    });
    // AETHERIUS-HOUSES-TAB:END
    this.registerExternalModule("map", router => router.register("map", "snapshot", () => ({ schemaVersion: 1, revision: 0, mode: "native", route: "/map", localControl: "Quick Map" })));
    // Aetherius (08/11/2026): a interface de profissões será redesenhada e não foi validada em jogo.
    // Bloqueada por padrão: sem registro, o TAB mostra PROFISSÕES indisponível e o roteador recusa
    // qualquer ação "professions" (inclusive abertura direta de oficina). Liberar somente com
    // AETHERIUS_PROFESSIONS_UI=true, junto com a UI nova. Ver docs/professions-integration.md.
    const professionsUiEnabled = process.env.AETHERIUS_PROFESSIONS_UI === "true";
    if (!professionsUiEnabled) this.unavailableReasons.set("professions", "Profissões em reformulação.");
    if (professionsUiEnabled) this.registerExternalModule("professions", router => {
      const actions = ["snapshot", "select", "change", "staffSetCareerStatus", "staffRefreshProgression", "tannerWorkshopSnapshot", "tannerWorkshopBegin", "tannerWorkshopAdvance", "tannerWorkshopInput", "tannerWorkshopCraft", "craftingWorkshopSnapshot", "craftingWorkshopBegin", "craftingWorkshopAdvance", "craftingWorkshopInput", "craftingWorkshopCraft", "forgeWorkshopAction"];
      const disposers = actions.map(action => router.register("professions", action, (context, payload) => {
        const professions = (globalThis as any).aetheriusProfessionsBridge;
        return professions?.request(context, action, payload) ?? { ok: false, code: "PROFESSIONS_NOT_READY" };
      }));
      return () => disposers.forEach(dispose => dispose());
    });
    // Outbox delivery goes only to the current authenticated character session.
    // An offline character reads persisted state on their next connection.
    (globalThis as any).aetheriusProfessionProjection = { apply: async (event: { characterId: string; revision: number }) => {
      // UI bloqueada: o estado continua persistido; nada é enviado a um módulo inexistente.
      if (!professionsUiEnabled) return;
      for (const [userId, actorId] of this.userActors) {
        const sessionId = this.sessions.get(userId);
        if (!sessionId || !ctx.svr.isConnected(userId) || ctx.svr.getUserActor(userId) !== actorId || this.characterOf(actorId)?.characterId !== event.characterId) continue;
        const professions = (globalThis as any).aetheriusProfessionsBridge;
        const result = await professions?.request({ userId, actorId, sessionId }, "snapshot", {});
        if (!result?.ok || !result.snapshot || result.snapshot.revision < event.revision) throw new Error("Profession projection is not ready");
        if (this.sessions.get(userId) !== sessionId || ctx.svr.getUserActor(userId) !== actorId || this.characterOf(actorId)?.characterId !== event.characterId) continue;
        this.send(ctx, userId, { customPacketType: PACKET_MESSAGE, envelope: {
          protocolVersion: 1, kind: "event", messageId: crypto.randomUUID(), sessionId,
          moduleId: "professions", action: "changed", payload: { revision: result.snapshot.revision, snapshot: result.snapshot },
        } });
      }
    } };
    // Aetherius: tela de refino (gamemode/refinement-service.js, ENABLE_REFINEMENT). Não é destino do
    // radial (os módulos externos precisam estar no catálogo), então registra direto no roteador.
    // Sem o módulo ligado a tela recebe a recusa em vez do erro genérico.
    for (const action of ["snapshot", "start", "align", "keys", "abort"]) {
      if (this.router.has("refine", action)) continue;
      this.router.register("refine", action, (context, payload) => {
        const refinement = (globalThis as { aetheriusRefinement?: { handle(actorId: number, action: string, payload: unknown): Promise<unknown> } }).aetheriusRefinement;
        if (!refinement) return { ok: false, error: { message: "O refino está desligado neste servidor." } };
        return refinement.handle(context.actorId, action, payload);
      });
    }
    // Aetherius (23/11): fundição do Minerador (gamemode/smelter-service.js), no mesmo painel do refino.
    for (const action of ["snapshot", "smelt"]) {
      if (this.router.has("smelter", action)) continue;
      this.router.register("smelter", action, (context, payload) => {
        const smelter = (globalThis as { aetheriusSmelter?: { handle(actorId: number, action: string, payload: unknown): Promise<unknown> } }).aetheriusSmelter;
        if (!smelter) return { ok: false, error: { message: "A fundição está desligada neste servidor." } };
        return smelter.handle(context.actorId, action, payload);
      });
    }
    // Aetherius: a Alquimia (bancada, pesquisa, toxicidade, kit portátil) faz parte das profissões.
    // Sem AETHERIUS_PROFESSIONS_UI=true o servidor segue com a alquimia de antes (AETHERIUS_ALCHEMY=false
    // desliga só a Alquimia com as profissões ligadas).
    if (professionsUiEnabled && process.env.AETHERIUS_ALCHEMY !== "false") {
      const alchemyHooks = registerAlchemyUiSystem(this.router, host, actorId => this.characterOf(actorId));
      this.alchemyDisconnectHandler = alchemyHooks.onDisconnect;
      this.alchemyGamemodeLoadedHandler = alchemyHooks.onGamemodeLoaded;
    }
    this.registerExternalModule("shop", registerShopCatalog);
    // Aetherius: Sobrenatural (gamemode/supernatural-service.js). O estado vem da ponte; a keyword nunca sai do servidor.
    this.registerExternalModule("supernatural", router => {
      const disposers = ["snapshot", "choose", "ritual.status", "ritual.start", "ritual.cancel", "beast.start", "lord.start"].map(action => router.register("supernatural", action, (context, payload) => {
        const bridge = (globalThis as any).aetheriusSupernaturalBridge;
        if (bridge?.contract !== "aetherius-supernatural-v1") return { ok: false, error: { code: "UNAVAILABLE", message: "Sobrenatural indisponível neste servidor." } };
        return bridge.request(context, action, payload);
      }));
      return () => disposers.forEach(dispose => dispose());
    });
    // Push pós-commit: estado completo para a sessão atual do ator.
    (globalThis as any).aetheriusSupernaturalProjection = { apply: (actorId: number) => {
      const bridge = (globalThis as any).aetheriusSupernaturalBridge;
      for (const [userId, userActor] of this.userActors) {
        if (userActor !== actorId) continue;
        const sessionId = this.sessions.get(userId);
        if (!sessionId || !ctx.svr.isConnected(userId) || ctx.svr.getUserActor(userId) !== actorId) continue;
        const result = bridge?.request({ userId, actorId, sessionId }, "snapshot", {});
        if (!result?.ok) continue;
        this.send(ctx, userId, { customPacketType: PACKET_MESSAGE, envelope: {
          protocolVersion: 1, kind: "event", messageId: crypto.randomUUID(), sessionId,
          moduleId: "supernatural", action: "changed", payload: { state: result.state },
        } });
      }
    } };
    this.bootstrapGameplay(ctx);
    ctx.gm.on("gamemodeWillReload", () => {
      this.domainDispose?.(); this.domainDispose = undefined;
      for (const userId of this.connectedUsers) {
        this.send(ctx, userId, { customPacketType: PACKET_MESSAGE, uiDisconnect: true });
        this.clearUser(userId);
      }
    });
    ctx.gm.on("gamemodeLoaded", () => {
      // A carga do gamemode chama server.clear(), apagando properties criadas antes dela.
      this.alchemyGamemodeLoadedHandler?.();
      this.bootstrapGameplay(ctx);
      for (const userId of this.connectedUsers) this.issueSession(userId, ctx);
    });
    ctx.gm.on("spawnAllowed", (userId: number) => this.issueSession(userId, ctx));
    return Promise.resolve();
  }

  // Aetherius: um módulo de gameplay que falha ao carregar não pode derrubar o
  // servidor nem as outras interfaces; CLASSE/GRUPO só ficam indisponíveis.
  private bootstrapGameplay(ctx: SystemContext): void {
    try {
      this.bootstrapGameplayUnsafe(ctx);
    } catch (e) {
      this.domainDispose = undefined;
      console.error("[AetheriusUI] GameplayCore class/party indisponível:", (e as Error)?.message || e);
    }
  }

  // Aetherius: caminho relativo resolvido na pasta do servidor; sem a setting,
  // usa gameplay/class-system se o build o tiver copiado para lá.
  private resolveGameplayRoot(setting: unknown): string | null {
    if (setting === false) return null;
    if (setting !== undefined && setting !== null && setting !== "") {
      if (typeof setting !== "string") throw new Error("aetheriusUiGameplayRoot must be a path.");
      return path.resolve(process.cwd(), setting);
    }
    const fallback = path.resolve(process.cwd(), "gameplay", "class-system");
    return fs.existsSync(path.join(fallback, "integrations", "register-class.cjs")) ? fallback : null;
  }

  private bootstrapGameplayUnsafe(ctx: SystemContext): void {
    const host = ctx.svr as unknown as Record<string, any>;
    const settings = host.getServerSettings();
    const root = this.resolveGameplayRoot(settings.aetheriusUiGameplayRoot);
    if (!root) { console.info("[AetheriusUI] GameplayCore não configurado; CLASSE/GRUPO indisponíveis."); return; }
    const runtime: Record<string, unknown> = {};
    for (const method of ["get", "set", "getServerSettings", "makeProperty"]) {
      if (typeof host[method] !== "function") throw new Error(`Gameplay host lacks ${method}`);
      runtime[method] = host[method].bind(host);
    }
    const hostRequire = createRequire(path.join(process.cwd(), "aetherius-host.cjs"));
    const register = hostRequire(path.join(root, "integrations", "register-class.cjs"));
    // Aetherius: com o banco, CLASSE/GRUPO aceitam alterações e cada uma é uma
    // transação no PostgreSQL. Sem banco, só consulta (como no UI Core original).
    const pool = this.getClassPool();
    const store = pool && typeof register.domain === "function"
      ? new AetheriusClassStore(pool, register.domain() as ClassDomain, actorId => this.characterOf(actorId), actorId => host.get(actorId, "playerClassData"))
      : undefined;
    const policy = store ? {} : { readOnlyReason: "Consulta disponível. Alterações de classe e grupo exigem o banco de dados do servidor." };
    // Aetherius: com o GameplayCore ligado, ele é a autoridade de classe/XP/atributos e serve a
    // aba CLASSE (aetheriusCoreClassUi.ts); o class-system antigo fica só com GRUPO.
    const coreClasses = process.env.ENABLE_GAMEPLAY_CORE === "true";
    // Aetherius: com o SkySocial ligado (gamemode/skysocial-service.js), o grupo dele (tecla G)
    // substitui a aba GRUPO; o class-system antigo deixa de registrá-la.
    const socialParty = process.env.ENABLE_SKYSOCIAL === "true";
    if (socialParty) this.unavailableReasons.set("party", "Grupos agora pela tecla G.");
    const legacySkip = new Set([...(coreClasses ? ["class"] : []), ...(socialParty ? ["party"] : [])]);
    const dispose = this.registerExternalModules(socialParty ? ["class"] : ["class", "party"], router => {
      const coreDispose = coreClasses ? registerCoreClassUi(router, this.getClassPool(), actorId => this.characterOf(actorId), this.classNames(root), this.winterholdClasses(root)) : () => {};
      const legacyRouter = { register: (moduleId: string, action: string, handler: any, options?: any) => legacySkip.has(moduleId) ? () => {} : router.register(moduleId, action, handler, options) };
      try {
        const legacyDispose = register(legacyRouter, runtime, policy, store);
        return () => { legacyDispose(); coreDispose(); };
      } catch (error) { coreDispose(); throw error; }
    });
    this.classStore = store;
    this.domainDispose = () => { store?.dispose(); if (this.classStore === store) this.classStore = undefined; dispose(); };
    store?.start().catch(err => { if (!store.isDisposed) console.error("[AetheriusUI] Classes/grupos não carregaram do PostgreSQL:", (err as Error)?.message || err); });
    console.info(`[AetheriusUI] ${coreClasses ? "CLASSE pelo GameplayCore" : "CLASSE do class-system"}; ${socialParty ? "GRUPO pelo SkySocial (aba desligada)" : "GRUPO do class-system"} registered from ${root} (${store ? "PostgreSQL" : "read-only"}).`);
  }

  // Nomes das 18 classes (os ids são os mesmos no Core e no class-system antigo).
  private classNames(root: string): Record<string, string> {
    try {
      const config = JSON.parse(fs.readFileSync(path.join(root, "config", "classes-config.json"), "utf8"));
      const list: Array<{ id: string; name?: string }> = Array.isArray(config) ? config : Array.isArray(config.classes) ? config.classes : Object.values(config);
      return Object.fromEntries(list.map(item => [item.id, item.name || item.id]));
    } catch { return {}; }
  }

  // Classes que só a staff libera (requiresWinterholdStudent no catálogo).
  private winterholdClasses(root: string): Set<string> {
    try {
      const config = JSON.parse(fs.readFileSync(path.join(root, "config", "classes-config.json"), "utf8"));
      const list: Array<{ id: string; requiresWinterholdStudent?: boolean }> = Array.isArray(config) ? config : Array.isArray(config.classes) ? config.classes : Object.values(config);
      return new Set(list.filter(item => item.requiresWinterholdStudent === true).map(item => item.id));
    } catch { return new Set(); }
  }

  private getClassPool(): Pool | null {
    if (this.classPool) return this.classPool;
    const url = process.env.GAME_DATABASE_URL || process.env.DATABASE_URL;
    if (!url) return null;
    this.classPool = new Pool({ connectionString: url, max: 4 });
    // Sem isto, uma conexão ociosa derrubada pelo banco vira exceção não tratada.
    this.classPool.on("error", err => console.error("[AetheriusUI] Conexão ociosa do PostgreSQL caiu:", err.message));
    return this.classPool;
  }

  // Personagem ativo no ator, publicado pelo gamemode (gamemode/commands.js).
  private characterOf(actorId: number): (CharacterRef & { creationPending?: boolean }) | null {
    const directory = (globalThis as { aetheriusCharacterDirectory?: { get(actorId: number): (CharacterRef & { creationPending?: boolean }) | null } }).aetheriusCharacterDirectory;
    try {
      const ref = directory?.get(actorId);
      return ref && typeof ref.characterId === "string" && ref.characterId ? { characterId: ref.characterId, name: String(ref.name || ""), creationPending: ref.creationPending === true } : null;
    } catch {
      return null;
    }
  }

  connect(userId: number): void {
    this.connectedUsers.add(userId);
    this.clearUser(userId);
  }

  disconnect(userId: number): void {
    this.connectedUsers.delete(userId);
    this.clearUser(userId);
    const actorId = this.userActors.get(userId);
    this.userActors.delete(userId);
    if (actorId) {
      this.alchemyDisconnectHandler?.(actorId);
      this.classStore?.actorLeft(actorId);
      this.inventoryService?.forget(actorId);
    }
  }

  async updateAsync(ctx: SystemContext): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, 1000));
    // TrueHUD owns health/magicka/stamina presentation in this modlist.
  }

  customPacket(userId: number, type: string, content: Content, ctx: SystemContext): void {
    if (type !== PACKET_REQUEST) return;
    try {
      const serializedContent = JSON.stringify(content);
      if (typeof serializedContent !== "string" || Buffer.byteLength(serializedContent, "utf8") > 18 * 1024) return;
    } catch {
      return;
    }
    const sessionId = this.sessions.get(userId);
    if (!sessionId || !ctx.svr.isConnected(userId) || !ctx.svr.getUserActor(userId)) return;

    let request: UiEnvelope;
    try {
      request = validateEnvelope(content.envelope, { requireSession: true });
    } catch {
      return;
    }
    if (request.kind !== "request" || request.sessionId !== sessionId) return;
    console.info("[AetheriusUI] request", request.moduleId, request.action, request.correlationId);
    // Inventário/feitiços usam revisão; oficinas usam workshopId para vincular a continuação.
    const payload = request.payload as { offset?: unknown; expectedRevision?: unknown; workshopId?: unknown } | null | undefined;
    const validOffset = Number.isSafeInteger(payload?.offset) && Number(payload?.offset) > 0;
    // Continuação de oficina é vinculada à sessão validada pelo world.cjs. Não consome
    // a cota das ações do minigame; a primeira página continua na cota comum.
    const continuation = validOffset && (
      (PAGE_MODULES.has(request.moduleId ?? "") && PAGE_ACTIONS.has(request.action ?? "") && Number.isSafeInteger(payload?.expectedRevision)) ||
      (request.moduleId === "professions" && WORKSHOP_PAGE_ACTIONS.has(request.action ?? "") &&
        typeof payload?.workshopId === "string" && payload.workshopId.length > 0 && payload.workshopId.length <= 64)
    );
    if (!this.allowRequest(userId, continuation)) {
      const error: UiEnvelope = {
        protocolVersion: 1,
        kind: "error",
        messageId: crypto.randomUUID(),
        correlationId: request.correlationId,
        sessionId,
        moduleId: request.moduleId,
        error: { code: "RATE_LIMITED", message: "Muitas solicitações de interface. Aguarde um momento." },
      };
      this.send(ctx, userId, { customPacketType: PACKET_MESSAGE, envelope: error });
      return;
    }

    const actorId = ctx.svr.getUserActor(userId);
    const startedAt = Date.now();
    void this.router.dispatch(request, {
      userId,
      actorId,
      expectedSessionId: sessionId,
    }).then((response) => {
      // Aetherius: pedido lento aparece no log com o tempo (o UI do jogo espera essa resposta).
      const elapsed = Date.now() - startedAt;
      if (elapsed >= 1000) console.info("[AetheriusUI] resposta lenta", request.moduleId, request.action, `${elapsed} ms`, response.kind);
      if (this.sessions.get(userId) !== sessionId || !ctx.svr.isConnected(userId) || ctx.svr.getUserActor(userId) !== actorId) return;
      this.send(ctx, userId, { customPacketType: PACKET_MESSAGE, envelope: response });
      if (response.kind === "response" && request.moduleId === "core" && request.action === "echo") {
        this.send(ctx, userId, {
          customPacketType: PACKET_MESSAGE,
          envelope: this.makeEvent(sessionId, "status", { message: "A solicitação de demonstração foi processada." }),
        });
      }
    }).catch(() => {
      // Falhas internas são convertidas no router; este limite impede rejeições não tratadas no loop do servidor.
    });
  }

  // Aetherius: a sessão espera o personagem do site ser registrado (whitelist.js roda
  // depois do spawnAllowed) para já levar o nome dele — a tela de criação mostra esse
  // nome, que é o que o servidor usa. Sem personagem em 15 s, emite assim mesmo.
  private issueSession(userId: number, ctx: SystemContext, attempt = 0): void {
    if (!ctx.svr.isConnected(userId)) return;
    const actorId = ctx.svr.getUserActor(userId);
    if (!actorId) return;
    const character = this.characterOf(actorId);
    if (!character && attempt < 30) {
      setTimeout(() => {
        if (ctx.svr.isConnected(userId) && ctx.svr.getUserActor(userId) === actorId) this.issueSession(userId, ctx, attempt + 1);
      }, 500);
      return;
    }
    this.clearUser(userId);
    this.userActors.set(userId, actorId);
    const sessionId = crypto.randomUUID();
    this.sessions.set(userId, sessionId);
    console.info("[AetheriusUI] sessão autenticada emitida");
    // Aetherius (05/11): personagem novo (sem aparência = criação) digita o próprio nome; o nome
    // fixo do site só vai para quem já tem aparência (reset de aparência pelo painel muda só a aparência).
    let hasAppearance = false;
    try { hasAppearance = !!(ctx.svr as unknown as { get(id: number, prop: string): unknown }).get(actorId, "appearance"); } catch { hasAppearance = false; }
    this.send(ctx, userId, {
      customPacketType: PACKET_SESSION,
      protocolVersion: 1,
      sessionId,
      ...(character?.name && !character.creationPending && hasAppearance ? { characterName: character.name.slice(0, 80) } : {}),
    });
    const snapshot: UiEnvelope = {
      protocolVersion: 1,
      kind: "snapshot",
      messageId: crypto.randomUUID(),
      correlationId: crypto.randomUUID(),
      sessionId,
      moduleId: "core",
      revision: 0,
      payload: { revision: 0, navigation: this.navigationCatalog(), demo: this.demoEnabled },
    };
    this.send(ctx, userId, { customPacketType: PACKET_MESSAGE, envelope: snapshot });
    this.send(ctx, userId, { customPacketType: PACKET_MESSAGE, envelope: this.makeEvent(sessionId, "status", { message: "Sessão Aetherius UI pronta." }) });
    (globalThis as { aetheriusSyncToxicityHud?: (actorId: number) => void }).aetheriusSyncToxicityHud?.(actorId);
  }

  private makeEvent(sessionId: string, action: string, payload: unknown): UiEnvelope {
    const messageId = crypto.randomUUID();
    return {
      protocolVersion: 1,
      kind: "event",
      messageId,
      correlationId: messageId,
      sessionId,
      moduleId: "core",
      action,
      payload,
    };
  }

  private navigationCatalog() {
    return NAVIGATION_CATALOG.map((item) => ({ ...item, available: this.externalModules.has(item.id), ...(!this.externalModules.has(item.id) ? { reason: this.unavailableReasons.get(item.id) ?? "Módulo externo não registrado." } : {}) }));
  }

  private send(ctx: SystemContext, userId: number, content: Record<string, unknown>): void {
    try {
      const json = JSON.stringify(content);
      if (Buffer.byteLength(json, "utf8") > 18 * 1024) return;
      ctx.svr.sendCustomPacket(userId, json);
    } catch {
      // Não registre payloads de interface nem interrompa a sessão do jogador.
    }
  }

  private allowRequest(userId: number, continuation = false): boolean {
    const now = Date.now();
    let window = this.requestWindows.get(userId);
    if (!window || now - window.startedAt >= RATE_WINDOW_MS) {
      window = { startedAt: now, count: 0, pages: 0 };
      this.requestWindows.set(userId, window);
    }
    if (continuation) {
      if (window.pages >= MAX_PAGE_REQUESTS_PER_WINDOW) return false;
      window.pages += 1;
      return true;
    }
    if (window.count >= MAX_REQUESTS_PER_WINDOW) return false;
    window.count += 1;
    return true;
  }

  private clearUser(userId: number): void {
    const session = this.sessions.get(userId);
    if (session) this.router.forgetSession(session);
    this.sessions.delete(userId);
    this.requestWindows.delete(userId);
  }
}

