import { ActivateEvent, ButtonEvent, MenuCloseEvent, MenuOpenEvent, ObjectLoadedEvent, SpellCastEvent, writeLogs } from "skyrimPlatform";
import { ClientListener, CombinedController, Sp } from "./clientListener";
import { sendCustomPacket } from "./customPacketUtil";
import { setActorDisposalTraceListener } from "../../view/actorDisposal";

// Aetherius (19/11): diagnóstico dos bugs do beta que precisam de dados de jogo. Cada área observa só a
// situação do bug e manda os eventos ao servidor (customPacket 'aetheriusDiag'), que grava em
// logs/diagnostico/<área>/AAAA-MM-DD.jsonl (gamemode/diagnostics-log.cjs). Uma cópia vai para o log
// local do SkyrimPlatform (Data/Platform/Logs, plugin "aetherius-diagnostico").
//   conjuracao   magia de Conjuração do jogador: cópia local, descarte, estado da invocação do servidor
//   missive      ativou um quadro de Missives: menus, controles e postura por 2 min
//   reviver      cada troca de fase do Sistema de Morte e o estado da câmera/controles depois de reviver
//   painel-adm   editor de aparência (abrir/cancelar/fechar), reconexão e cada F7 nos 15 min seguintes
//   bau          abrir/fechar de baú, TAB, queda para o menu do TAB e quadros lentos com o baú aberto
//   constelacao  menu de habilidades (StatsMenu) aberto: teclas dos 1,5 s anteriores e o evento do controlmap
//                de cada uma ("Quick Stats" no 0x35 = controlmap do mod não carregado; vazio = outro plugin)
// O acampamento é registrado inteiro no servidor (skytents/src/index.js).
// Nada aqui muda o jogo: só lê estado.

type Area = "conjuracao" | "missive" | "reviver" | "painel-adm" | "bau" | "constelacao";
interface DiagEvent { area: Area; event: string; t: number; data: Record<string, unknown> }

const FLUSH_MS = 5000;
const MAX_PER_PACKET = 40;
const MAX_QUEUE = 400;
const CONJURATION_WATCH_MS = 45 * 1000;
const MISSIVE_WATCH_MS = 2 * 60 * 1000;
const ADMIN_WATCH_MS = 15 * 60 * 1000;
const REVIVE_SNAPSHOTS_MS = [500, 2000, 5000, 15000];
const REVIVE_CAMERA_WATCH_MS = 60 * 1000;
const CONTAINER_MENUS = ["ContainerMenu", "BarterMenu", "GiftMenu"];
const WATCHED_MENUS = new Set([...CONTAINER_MENUS, "InventoryMenu", "TweenMenu", "RaceSex Menu", "MessageBoxMenu", "Dialogue Menu", "Book Menu", "Journal Menu", "Loading Menu", "Console", "Sleep/Wait Menu", "Lockpicking Menu", "MagicMenu", "FavoritesMenu"]);
const TAB = 15;

const queue: DiagEvent[] = [];
let dropped = 0;

/** Registra um evento de diagnóstico (seguro em qualquer contexto: não chama função do jogo). */
export function diag(area: Area, event: string, data: Record<string, unknown> = {}): void {
  const entry: DiagEvent = { area, event, t: Date.now(), data };
  if (queue.length >= MAX_QUEUE) { dropped++; return; }
  queue.push(entry);
  try { writeLogs("aetherius-diagnostico", `${new Date(entry.t).toISOString()} [${area}] ${event} ${JSON.stringify(data)}`); } catch { /* sem log local */ }
}

let adminWatchUntil = 0;
/** Janela de 15 min depois do editor de aparência, quando cada F7 vai para o diagnóstico. */
export function adminDiagActive(): boolean { return Date.now() < adminWatchUntil; }

const hex = (n: unknown) => typeof n === "number" && Number.isFinite(n) ? (n >>> 0).toString(16) : null;
const round = (n: number) => Math.round(n * 10) / 10;

export class AetheriusDiagnosticsService extends ClientListener {
  private nextFlushAt = 0;
  private failed = new Set<string>();
  // conjuração
  private conjurationUntil = 0;
  // missive
  private missiveUntil = 0;
  private missiveSignature = "";
  private missiveCheckAt = 0;
  // reviver
  private lastPhase: string | null = null;
  private reviveAt = 0;
  private reviveSnapshots: number[] = [];
  private reviveCamera = -1;
  // painel ADM
  private raceMenuOpenedAt = 0;
  // baú
  private lastContainer: Record<string, unknown> | null = null;
  private containerOpenedAt = 0;
  private containerClosedAt = 0;
  private containerTabs = 0;
  private frames = { n: 0, ms: 0, worst: 0, slow: 0, last: 0 };
  private lastTabAt = 0;
  private recentKeys: { code: number; event: string; t: number }[] = [];

  constructor(private sp: Sp, private controller: CombinedController) {
    super();
    this.controller.on("update", () => this.guard("update", () => this.onUpdate()));
    this.controller.on("tick", () => this.guard("tick", () => this.onTick()));
    this.controller.on("spellCast", (e: SpellCastEvent) => this.guard("spellCast", () => this.onSpellCast(e)));
    this.controller.on("activate", (e: ActivateEvent) => this.guard("activate", () => this.onActivate(e)));
    this.controller.on("objectLoaded", (e: ObjectLoadedEvent) => this.guard("objectLoaded", () => this.onObjectLoaded(e)));
    this.controller.on("menuOpen", (e: MenuOpenEvent) => this.guard("menuOpen", () => this.onMenu(e.name, true)));
    this.controller.on("menuClose", (e: MenuCloseEvent) => this.guard("menuClose", () => this.onMenu(e.name, false)));
    this.controller.on("buttonEvent", (e: ButtonEvent) => this.guard("buttonEvent", () => this.onButton(e)));
    this.controller.on("modEvent", (e: { eventName: string }) => this.guard("modEvent", () => {
      if (e.eventName === "AetheriusUI.ChargenCancel") diag("painel-adm", "client.chargen-cancel", { raceMenuOpen: this.sp.Ui.isMenuOpen("RaceSex Menu") });
    }));
    this.controller.on("browserMessage", (e: { arguments: unknown[] }) => this.guard("browserMessage", () => {
      if (e.arguments[0] !== "aetherius::diag") return;
      const area = String(e.arguments[1] ?? ""), raw = String(e.arguments[2] ?? "").slice(0, 2000);
      if (area !== "painel-adm") return;
      let data: Record<string, unknown> = {};
      try { const parsed = JSON.parse(raw); if (parsed && typeof parsed === "object") data = parsed; } catch { data = { raw: raw.slice(0, 200) }; }
      diag("painel-adm", "page.state", data);
    }));
    setActorDisposalTraceListener(message => {
      if (Date.now() < this.conjurationUntil) diag("conjuracao", "client.actor-disposal", { trace: message.slice(0, 300) });
    });
  }

  // Um erro numa área desliga só aquele ponto, com um aviso no log.
  private guard(name: string, fn: () => void) {
    if (this.failed.has(name)) return;
    try { fn(); } catch (e) {
      this.failed.add(name);
      try { writeLogs("aetherius-diagnostico", `[erro] ${name} desligado: ${e}`); } catch { /* sem log */ }
    }
  }

  private flush(now: number) {
    if (now < this.nextFlushAt || (!queue.length && !dropped)) return;
    this.nextFlushAt = now + FLUSH_MS;
    while (queue.length) {
      const events = queue.splice(0, MAX_PER_PACKET);
      if (dropped) { events.push({ area: events[0]?.area ?? "bau", event: "client.dropped", t: now, data: { count: dropped } }); dropped = 0; }
      sendCustomPacket(this.controller, { customPacketType: "aetheriusDiag", version: 1, events });
    }
  }

  // ── jogo rodando ────────────────────────────────────────────────────────────
  private onUpdate() {
    const now = Date.now();
    this.watchRevive(now);
    this.watchMissive(now);
    this.drainGamemodeQueue();
    this.flush(now);
  }

  // Eventos gravados pelos trechos do gamemode (ex.: magic/client.js) em sp.storage.
  private drainGamemodeQueue() {
    const q = this.sp.storage.aetheriusDiagQueue as unknown;
    if (!Array.isArray(q) || !q.length) return;
    for (const e of q.splice(0, 100)) {
      if (!e || typeof e !== "object" || (e as DiagEvent).area !== "conjuracao") continue;
      const { event, data } = e as DiagEvent;
      if (typeof event === "string" && data && typeof data === "object") diag("conjuracao", event.slice(0, 64), data);
    }
  }

  // Também roda com menu aberto (o update para). Sem funções do jogo aqui.
  private onTick() {
    const now = Date.now();
    if (this.containerOpenedAt) {
      const dt = this.frames.last ? now - this.frames.last : 0;
      this.frames.last = now;
      if (dt > 0 && dt < 5000) { this.frames.n++; this.frames.ms += dt; if (dt > 50) this.frames.slow++; if (dt > this.frames.worst) this.frames.worst = dt; }
    }
    this.flush(now);
  }

  private playerSnapshot(): Record<string, unknown> {
    const sp = this.sp, g = sp.Game, p = g.getPlayer();
    if (!p) return { player: null };
    const safe = <T>(fn: () => T): T | null => { try { return fn(); } catch { return null; } };
    const menus: string[] = [];
    WATCHED_MENUS.forEach(m => { if (safe(() => sp.Ui.isMenuOpen(m))) menus.push(m); });
    const death = sp.storage.skyDeathInputState as { phase?: string; cycle?: number } | undefined;
    return {
      camera: safe(() => g.getCameraState()),
      controls: {
        movement: safe(() => g.isMovementControlsEnabled()), fighting: safe(() => g.isFightingControlsEnabled()),
        camSwitch: safe(() => g.isCamSwitchControlsEnabled()), looking: safe(() => g.isLookingControlsEnabled()),
        sneaking: safe(() => g.isSneakingControlsEnabled()), menu: safe(() => g.isMenuControlsEnabled()),
        activate: safe(() => g.isActivateControlsEnabled()), journal: safe(() => g.isJournalControlsEnabled()),
      },
      playerControls: safe(() => p.getPlayerControls()),
      dead: safe(() => p.isDead()), bleedout: safe(() => p.isBleedingOut()),
      health: safe(() => round(p.getActorValue("health"))), sitState: safe(() => p.getSitState()),
      furniture: safe(() => hex(p.getFurnitureReference()?.getFormID())), mounted: safe(() => p.isOnMount()),
      weaponDrawn: safe(() => p.isWeaponDrawn()), sneaking: safe(() => p.isSneaking()),
      anim: {
        animationDriven: safe(() => p.getAnimationVariableBool("bAnimationDriven")),
        inJump: safe(() => p.getAnimationVariableBool("bInJumpState")),
        sitting: safe(() => p.getAnimationVariableInt("iSyncSitState")),
      },
      pos: safe(() => [Math.round(p.getPositionX()), Math.round(p.getPositionY()), Math.round(p.getPositionZ())]),
      angleZ: safe(() => Math.round(p.getAngleZ())),
      cell: safe(() => hex(p.getParentCell()?.getFormID())),
      death: death ? { phase: death.phase ?? null, cycle: death.cycle ?? null } : null,
      menus,
    };
  }

  // ── reviver ─────────────────────────────────────────────────────────────────
  private watchRevive(now: number) {
    const phase = (this.sp.storage.skyDeathInputState as { phase?: string } | undefined)?.phase ?? null;
    if (phase !== this.lastPhase) {
      const from = this.lastPhase;
      this.lastPhase = phase;
      if (from !== null || phase !== "ALIVE") diag("reviver", "client.phase", { from, to: phase, ...this.playerSnapshot() });
      if (phase === "ALIVE" && (from === "DOWNED" || from === "GHOST")) {
        this.reviveAt = now;
        this.reviveSnapshots = [...REVIVE_SNAPSHOTS_MS];
        this.reviveCamera = this.sp.Game.getCameraState();
      }
    }
    if (!this.reviveAt) return;
    const since = now - this.reviveAt;
    if (this.reviveSnapshots.length && since >= this.reviveSnapshots[0]) {
      const at = this.reviveSnapshots.shift();
      diag("reviver", "client.after-revive", { afterMs: at, ...this.playerSnapshot() });
    }
    if (since <= REVIVE_CAMERA_WATCH_MS) {
      const camera = this.sp.Game.getCameraState();
      if (camera !== this.reviveCamera) {
        diag("reviver", "client.camera-change", { afterMs: since, from: this.reviveCamera, to: camera, ...this.playerSnapshot() });
        this.reviveCamera = camera;
      }
    } else if (!this.reviveSnapshots.length) this.reviveAt = 0;
  }

  // ── conjuração ──────────────────────────────────────────────────────────────
  private onSpellCast(e: SpellCastEvent) {
    if (!e.caster || e.caster.getFormID() !== 0x14 || !e.spell) return;
    const spell = e.spell, spellId = spell.getFormID(), name = spell.getName();
    const effects: { id: string | null; name: string; skill?: string }[] = [];
    const n = Math.min(spell.getNumEffects(), 8);
    const skills: Promise<string>[] = [];
    for (let i = 0; i < n; i++) {
      const effect = spell.getNthEffectMagicEffect(i);
      if (!effect) continue;
      effects.push({ id: hex(effect.getFormID()), name: effect.getName() });
      skills.push(effect.getAssociatedSkill());
    }
    if (!skills.length) return;
    // A escola do efeito vem de uma função latente do jogo.
    Promise.all(skills).then(list => {
      if (!list.some(s => /conjuration/i.test(s))) return;
      list.forEach((s, i) => { if (effects[i]) effects[i].skill = s; });
      this.conjurationUntil = Date.now() + CONJURATION_WATCH_MS;
      diag("conjuracao", "client.cast", { spell: hex(spellId), name, effects, castingType: (() => { try { return spell.getNthEffectMagicEffect(0)?.getCastingType() ?? null; } catch { return null; } })(), ...this.playerSnapshot() });
    }).catch(err => diag("conjuracao", "client.cast-error", { spell: hex(spellId), error: String(err).slice(0, 200) }));
  }

  private onObjectLoaded(e: ObjectLoadedEvent) {
    if (Date.now() >= this.conjurationUntil || !e.object) return;
    const actor = this.sp.Actor.from(e.object);
    if (!actor) return;
    const id = actor.getFormID();
    if (id === 0x14) return;
    let commanded: boolean | null = null;
    try { commanded = actor.isCommandedActor(); } catch { commanded = null; }
    const server = id >= 0xff000000;
    // Invocação local (comandada pelo jogo) ou ator criado em tempo de execução (cópia do servidor).
    if (!commanded && !server) return;
    const base = actor.getBaseObject();
    diag("conjuracao", "client.actor-loaded", {
      id: hex(id), base: hex(base?.getFormID()), name: base?.getName() ?? null, isLoaded: e.isLoaded, commanded, runtime: server,
      disabled: actor.isDisabled(), dead: actor.isDead(), has3D: actor.is3DLoaded(),
      distance: (() => { try { return Math.round(actor.getDistance(this.sp.Game.getPlayer()!)); } catch { return null; } })(),
    });
  }

  // ── Missive Board / baú (ativação) ─────────────────────────────────────────
  private modOf(formId: number): string | null {
    try {
      const idx = formId >>> 24;
      if (idx === 0xff) return "runtime";
      if (idx === 0xfe) return this.sp.Game.getLightModName((formId >>> 12) & 0xfff);
      return this.sp.Game.getModName(idx);
    } catch { return null; }
  }

  private onActivate(e: ActivateEvent) {
    if (!e.caster || e.caster.getFormID() !== 0x14 || !e.target) return;
    const target = e.target, refId = target.getFormID(), base = target.getBaseObject(), baseId = base?.getFormID() ?? 0;
    const refMod = this.modOf(refId), baseMod = baseId ? this.modOf(baseId) : null;
    const info = { ref: hex(refId), base: hex(baseId), name: base?.getName() ?? null, type: base?.getType() ?? null, refMod, baseMod };
    if (/missive/i.test(`${refMod} ${baseMod}`)) {
      this.missiveUntil = Date.now() + MISSIVE_WATCH_MS;
      this.missiveSignature = "";
      diag("missive", "client.activate", { ...info, ...this.playerSnapshot() });
    }
    // 28 = Container
    if (info.type === 28) this.lastContainer = { ...info, at: Date.now(), locked: (() => { try { return target.isLocked(); } catch { return null; } })() };
  }

  private watchMissive(now: number) {
    if (now >= this.missiveUntil || now < this.missiveCheckAt) return;
    this.missiveCheckAt = now + 1000;
    const snap = this.playerSnapshot();
    // Só registra quando algo muda (controles, postura, menus, móvel), não a posição a cada segundo.
    const { pos: _pos, angleZ: _angle, health: _health, ...shape } = snap;
    const signature = JSON.stringify(shape);
    if (signature !== this.missiveSignature) {
      this.missiveSignature = signature;
      diag("missive", "client.state", { leftMs: this.missiveUntil - now, ...snap });
    }
    if (this.missiveUntil - now <= 1000) diag("missive", "client.watch-end", snap);
  }

  // ── menus: baú, editor de aparência, Missive ───────────────────────────────
  private onMenu(name: string, open: boolean) {
    const now = Date.now();
    if (now < this.missiveUntil && WATCHED_MENUS.has(name)) diag("missive", open ? "client.menu-open" : "client.menu-close", { menu: name });

    if (name === "StatsMenu" && open) {
      diag("constelacao", "client.stats-open", {
        keys: this.recentKeys.filter(k => now - k.t <= 1500).map(k => ({ code: hex(k.code), userEvent: k.event, msBefore: now - k.t })),
        tweenOpen: this.sp.Ui.isMenuOpen("TweenMenu"), levelUp: this.sp.Ui.isMenuOpen("LevelUp Menu"),
      });
    }
    if (name === "RaceSex Menu") {
      if (open) { this.raceMenuOpenedAt = now; adminWatchUntil = now + ADMIN_WATCH_MS; diag("painel-adm", "client.race-menu-open", {}); }
      else {
        adminWatchUntil = now + ADMIN_WATCH_MS;
        diag("painel-adm", "client.race-menu-close", { openMs: this.raceMenuOpenedAt ? now - this.raceMenuOpenedAt : null });
      }
    } else if (adminDiagActive() && (name === "Loading Menu" || name === "Console")) {
      diag("painel-adm", open ? "client.menu-open" : "client.menu-close", { menu: name });
    }

    if (CONTAINER_MENUS.includes(name)) {
      if (open) {
        this.containerOpenedAt = now; this.containerTabs = 0;
        this.frames = { n: 0, ms: 0, worst: 0, slow: 0, last: 0 };
        const fresh = this.lastContainer && now - (this.lastContainer.at as number) < 3000 ? this.lastContainer : null;
        diag("bau", "client.open", { menu: name, container: fresh, sinceLastCloseMs: this.containerClosedAt ? now - this.containerClosedAt : null });
      } else if (this.containerOpenedAt) {
        const openMs = now - this.containerOpenedAt, f = this.frames;
        diag("bau", openMs < 700 ? "client.flap" : "client.close", {
          menu: name, openMs, tabsWhileOpen: this.containerTabs, sinceTabMs: this.lastTabAt ? now - this.lastTabAt : null,
          frames: f.n, avgFrameMs: f.n ? round(f.ms / f.n) : null, worstFrameMs: f.worst, slowFrames: f.slow,
        });
        this.containerOpenedAt = 0; this.containerClosedAt = now;
      }
    }
    // Baú fechou e o menu do TAB abriu logo depois sem o jogador apertar TAB.
    if (name === "TweenMenu" && open && this.containerClosedAt && now - this.containerClosedAt < 1000) {
      diag("bau", "client.fell-to-tween", { sinceCloseMs: now - this.containerClosedAt, sinceTabMs: this.lastTabAt ? now - this.lastTabAt : null });
    }
  }

  private onButton(e: ButtonEvent) {
    if (e.device !== 0 || !e.isDown) return;
    const now = Date.now();
    this.recentKeys.push({ code: e.code, event: String(e.userEventName ?? ""), t: now });
    if (this.recentKeys.length > 12) this.recentKeys.shift();
    // O ";" do ABNT2 (0x35): sempre registra a qual evento do controlmap o jogo ligou a tecla.
    if (e.code === 0x35) diag("constelacao", "client.key-0x35", { userEvent: String(e.userEventName ?? "") });
    if (e.code !== TAB) return;
    this.lastTabAt = now;
    if (this.containerOpenedAt) this.containerTabs++;
  }
}
