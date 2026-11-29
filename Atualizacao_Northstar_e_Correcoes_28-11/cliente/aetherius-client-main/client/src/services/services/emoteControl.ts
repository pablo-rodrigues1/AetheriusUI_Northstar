import type * as Platform from "skyrimPlatform";
import type { UiEnvelope } from "../../../vendor/aetherius-ui-core/shared/protocol";
import { keybind, keyDomCode } from "../../aetherius/keybinds";

// Aetherius: roda de gestos na tecla K (NaoTemJuju/Aetherius_Roda_Animacoes, adaptada ao
// multiplayer). A roda é desenhada pela página do UI CORE (frontend/emotes); este controle
// valida o pedido e toca o evento no grafo de animação do próprio jogador. O SkyMP já
// replica para os vizinhos todo evento aceito pelo grafo do jogador (sync/animation.ts ->
// UpdateAnimation; o servidor guarda o último para quem chegar depois), então os outros
// jogadores veem o gesto sem pacote próprio.

type EmotePlatform = Pick<typeof Platform, "Game" | "Ui" | "Input" | "Debug" | "Utility" | "storage" | "hooks" | "printConsole">;
type Controller = { on: typeof Platform.on };
type Pending = { id: string; notBefore: number; expiresAt: number; sheathing: boolean };

const PLAYER_FORM_ID = 0x14;
const K_SCANCODE = keybind("emotes"); // K por padrão; remapeável no launcher
const COOLDOWN_MS = 750;
// Tempo para a página devolver o foco, a arma ser guardada e o objeto do gesto anterior sair.
const START_TIMEOUT_MS = 6000;
// Prazo para o objeto do gesto sair depois do IdleStop: centro da roda / andar, combate e troca.
const STOP_GRACE_MS = 1500;
const STOP_CUT_MS = 600;
// Posturas de chão entram no estado de "móvel" do grafo: IdleStop não as encerra. A saída é o
// evento do registro *Exit de cada uma (Skyrim.esm), e o padrão só é forçado se ela não andar.
const SEATED_EXIT: Record<string, string> = {
  IdleSitCrossLeggedEnter: "IdleChairExitStart", // IdleSitCrossLeggedExit
  IdleKneelingEnter: "IdleChairExitStart",       // IdleKneelingExit
  IdleLayDown: "IdleChairExitStart",             // IdleLayDownExit
  IdleCowerEnter: "IdleChairExitStart",          // IdleCowerExit
  IdleWounded_02: "IdleChairExitStart",          // IdleWounded02Exit
  IdleWounded_03: "IdleFurnitureExit",           // IdleWounded03Exit
  IdleWarmHandsCrouched: "IdleStop",             // sem registro de saída próprio
};
const SEATED_EXIT_MS = 3500;
const MOVEMENT_CONTROLS = ["Forward", "Back", "Strafe Left", "Strafe Right", "Jump", "Ready Weapon"];
const BLOCKED_MENUS = ["Console", "Main Menu", "Loading Menu", "Dialogue Menu", "RaceSex Menu", "Fader Menu", "InventoryMenu", "MagicMenu", "FavoritesMenu", "ContainerMenu", "BarterMenu", "Crafting Menu", "Book Menu", "Journal Menu", "Sleep/Wait Menu", "TweenMenu", "MapMenu", "Lockpicking Menu", "GiftMenu"];

// Lista permitida, igual à do catalog.h original menos OffsetArmsCrossedStart: com a facção
// do roubo (SkyRobbery-Pose.esp) fixa em todos os jogadores, o OAR troca os braços cruzados
// pela rendição do B.
export const EMOTE_IDS: ReadonlySet<string> = new Set([
  "IdleWave", "IdleCivilWarCheer", "IdleSalute", "IdleSilentBow", "IdleGetAttention", "IdleLookFar", "IdleMT_DoorBang",
  "IdleApplaud2", "IdleApplaud4", "IdleApplaud5", "IdleLaugh", "IdleSurrender", "IdleCowerEnter", "IdleWipeBrow", "IdleWounded_02",
  "IdleLayDown", "IdleWarmHandsStanding", "IdleWarmHandsCrouched", "IdleGrave_01", "IdlePray", "IdleSitCrossLeggedEnter", "IdleKneelingEnter", "IdleWounded_03",
  "IdleGrave_02", "IdleHandsBehindBack", "IdleExamine", "IdleStudy", "IdleDialogueHandOnChinGesture", "IdlePointFar_01",
  "IdleDrink", "IdleEatingStandingStart", "IdleLooseSweepingStart", "IdleHoe", "IdleRitualStart", "IdleNoteRead", "IdleBook_PageTurn",
  "IdleCiceroDance1", "IdleCiceroDance2", "IdleCiceroDance3", "IdleDrumStart", "IdleFluteStart", "IdleLuteStart", "IdleBlowHornImperial", "IdleBlowHornStormcloak",
]);

export class EmoteControl {
  private focused = false;
  private pending: Pending | null = null;
  private active: string | null = null;
  private lastPlay = 0;
  private kDown = false;
  private movementDown = false;
  private recent = new Map<string, UiEnvelope>();
  // Resultado do último evento no grafo do jogador. O gancho chega depois do envio (não
  // dentro dele), então a recusa do gesto é conferida no update seguinte.
  private lastEvent: { name: string; ok: boolean } | null = null;
  // Saída suave (centro da roda): IdleStop agora e IdleForceDefaultState depois, caso o
  // gesto não tenha saída própria.
  private forceDefaultAt = 0;
  private stopAt = 0;
  private exitDoneAt = 0;
  // A saída em andamento é de postura de chão (ver SEATED_EXIT).
  private seatedExit = false;
  // Gesto pedido com a arma na mão: enquanto o grafo ainda sai da animação de guardar, ele
  // recusa o idle. Até este prazo a recusa volta para a fila em vez de virar aviso.
  private retry: { id: string; until: number } | null = null;

  constructor(private sp: EmotePlatform, controller: Controller, private send: (packet: unknown) => void, private session: () => string | null, private connected: () => boolean) {
    controller.on("update", () => this.update());
    this.sp.hooks.sendAnimationEvent.add({
      enter: () => { },
      leave: ctx => { if (ctx.animEventName === this.active) this.lastEvent = { name: ctx.animEventName, ok: ctx.animationSucceeded }; },
    }, PLAYER_FORM_ID, PLAYER_FORM_ID);
  }

  onFocusChanged(focused: boolean): void { this.focused = focused; }

  reset(): void { this.pending = null; this.active = null; this.recent.clear(); }

  handle(request: UiEnvelope): boolean {
    if (request.moduleId !== "emotes") return false;
    if (request.kind !== "request" || request.sessionId !== this.session() || !this.connected()) return true;
    const old = this.recent.get(request.correlationId);
    if (old) { this.send({ type: "envelope", envelope: old }); return true; }
    try {
      const payload = request.payload;
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Pedido de gesto inválido.");
      const fields = Object.keys(payload), id = (payload as { id?: unknown }).id;
      if (request.action === "play") {
        if (fields.length !== 1 || fields[0] !== "id" || typeof id !== "string" || !EMOTE_IDS.has(id)) throw new Error("Gesto desconhecido.");
        const now = Date.now();
        if (now - this.lastPlay < COOLDOWN_MS) throw new Error("Aguarde um instante entre os gestos.");
        const blocked = this.blockedReason(false);
        if (blocked) throw new Error(blocked);
        this.lastPlay = now;
        if (this.active) this.stop();
        this.pending = { id, notBefore: now + 200, expiresAt: now + START_TIMEOUT_MS, sheathing: false };
        this.reply(request, { ok: true, status: "queued" });
      } else if (request.action === "stop") {
        if (fields.length) throw new Error("Pedido de gesto inválido.");
        this.pending = null;
        this.stop(true);
        this.reply(request, { ok: true, status: "stopped" });
      } else throw new Error("Ação de gesto não permitida.");
    } catch (error) { this.reply(request, { ok: false, error: { code: "EMOTE_UNAVAILABLE", message: error instanceof Error ? error.message : "Gesto indisponível." } }); }
    return true;
  }

  private reply(request: UiEnvelope, payload: unknown): void {
    const response: UiEnvelope = { protocolVersion: 1, kind: "response", moduleId: "emotes", action: request.action, sessionId: request.sessionId, messageId: request.messageId, correlationId: request.correlationId, payload };
    this.recent.set(request.correlationId, response);
    while (this.recent.size > 32) this.recent.delete(this.recent.keys().next().value!);
    this.send({ type: "envelope", envelope: response });
  }

  // Motivo para não fazer gesto agora, ou null. Menus só contam fora da roda (a própria
  // roda é um menu de foco do CEF enquanto está aberta).
  private blockedReason(checkMenus: boolean): string | null {
    const player = this.sp.Game.getPlayer();
    if (!player || !player.is3DLoaded() || player.isDead()) return "Gestos indisponíveis agora.";
    const phase = (this.sp.storage["skyDeathInputState"] as { phase?: string } | undefined)?.phase;
    if (phase === "DOWNED" || phase === "GHOST") return "Ferido ou espírito não faz gestos.";
    if (this.sp.storage["skyRobberyHandsUp"] === true) return "Abaixe as mãos (B) antes de fazer um gesto.";
    if (player.isOnMount()) return "Desça da montaria para fazer um gesto.";
    if (player.isInCombat()) return "Saia do combate para fazer um gesto.";
    // Sentado pela própria roda (postura de chão) não é móvel: a roda abre para trocar ou parar.
    const seatedByWheel = (!!this.active && !!SEATED_EXIT[this.active]) || this.seatedExit;
    if (player.getSitState() !== 0 && !seatedByWheel) return "Levante-se do móvel para fazer um gesto.";
    if (player.isSwimming()) return "Saia da água para fazer um gesto.";
    if (checkMenus && (this.sp.Utility.isInMenuMode() || this.sp.storage.aetheriusUiFocused === true || BLOCKED_MENUS.some(menu => this.sp.Ui.isMenuOpen(menu)))) return "Feche o menu para fazer um gesto.";
    return null;
  }

  private notify(message: string): void {
    try { this.sp.Debug.notification(message); } catch { /* sem HUD */ }
  }

  private sendEvent(name: string): void {
    const player = this.sp.Game.getPlayer();
    if (!player) return;
    this.lastEvent = null;
    this.sp.Debug.sendAnimationEvent(player, name);
  }

  // Aetherius (09/11): toda interrupção manda IdleStop primeiro. O IdleForceDefaultState direto
  // pulava a saída que tira o objeto do gesto da mão (vassoura, enxada, alaúde...): trocando de
  // gesto os dois objetos ficavam na mão e o grafo travava correr/pular/atacar. O padrão só é
  // forçado quando o objeto saiu (bAnimObjectLoaded falso) ou no prazo, e nunca em morte, queda,
  // combate, montaria, móvel ou com arma na mão. O próximo gesto espera essa saída terminar.
  // Andar e combate usam prazo curto; o centro da roda dá tempo à saída própria do gesto.
  private stop(graceful = false): void {
    const previous = this.active;
    this.active = null;
    this.forceDefaultAt = 0;
    if (!previous) return;
    const player = this.sp.Game.getPlayer();
    if (!player || player.isDead()) return;
    const seatedEvent = SEATED_EXIT[previous];
    this.seatedExit = !!seatedEvent;
    this.sendEvent(seatedEvent || "IdleStop");
    const now = Date.now();
    this.stopAt = now;
    this.forceDefaultAt = now + (seatedEvent ? SEATED_EXIT_MS : graceful ? STOP_GRACE_MS : STOP_CUT_MS);
  }

  // Depois do IdleStop: força o estado padrão quando o objeto saiu da mão ou o prazo venceu.
  private finishStop(): void {
    if (!this.forceDefaultAt) return;
    const now = Date.now();
    const player = this.sp.Game.getPlayer();
    if (!player || player.isDead()) { this.forceDefaultAt = 0; return; }
    const phase = (this.sp.storage["skyDeathInputState"] as { phase?: string } | undefined)?.phase;
    if (this.seatedExit) {
      // A própria postura deixa getSitState() diferente de 0: não é móvel de verdade. Espera a
      // animação de levantar; se o grafo não saiu no prazo, força o padrão (era aqui que travava).
      if (phase === "DOWNED" || phase === "GHOST" || player.isOnMount()) { this.forceDefaultAt = 0; this.seatedExit = false; this.exitDoneAt = now; return; }
      const stoodUp = now - this.stopAt >= 400 && player.getSitState() === 0;
      if (!stoodUp && now < this.forceDefaultAt) return;
      this.forceDefaultAt = 0;
      this.seatedExit = false;
      this.exitDoneAt = now;
      if (!stoodUp && !this.active) this.sendEvent("IdleForceDefaultState");
      return;
    }
    const unsafe = phase === "DOWNED" || phase === "GHOST" || player.isInCombat() || player.isOnMount() || player.getSitState() !== 0 || player.isWeaponDrawn();
    if (unsafe) { this.forceDefaultAt = 0; this.exitDoneAt = now; return; }
    const objectGone = now - this.stopAt >= 200 && !player.getAnimationVariableBool("bAnimObjectLoaded");
    if (!objectGone && now < this.forceDefaultAt) return;
    this.forceDefaultAt = 0;
    this.exitDoneAt = now;
    if (!this.active) this.sendEvent("IdleForceDefaultState");
  }

  private update(): void {
    const k = this.sp.Input.isKeyPressed(K_SCANCODE);
    if (k && !this.kDown) this.openWheel();
    this.kDown = k;

    const moving = MOVEMENT_CONTROLS.some(control => {
      const key = this.sp.Input.getMappedKey(control, 0);
      return Number.isInteger(key) && key > 0 && key < 255 && this.sp.Input.isKeyPressed(key);
    });
    if (moving && !this.movementDown && !this.focused && this.active && !(this.sp.storage.aetheriusUiFocused === true)) this.stop();
    this.movementDown = moving;

    if (this.active) {
      const phase = (this.sp.storage["skyDeathInputState"] as { phase?: string } | undefined)?.phase;
      const player = this.sp.Game.getPlayer();
      // A queda e o combate tocam as próprias animações; o gesto só é esquecido.
      if (!player || player.isDead() || phase === "DOWNED" || phase === "GHOST") this.active = null;
      else if (player.isInCombat()) this.stop();
    }
    if (this.active && this.lastEvent?.name === this.active) {
      if (!this.lastEvent.ok) {
        const now = Date.now();
        if (this.retry?.id === this.active && now < this.retry.until) {
          this.pending = { id: this.active, notBefore: now + 250, expiresAt: this.retry.until, sheathing: true };
        } else this.notify("Este personagem não consegue fazer esse gesto.");
        this.active = null;
      }
      this.lastEvent = null;
    }
    this.finishStop();
    this.startPending();
  }

  private openWheel(): void {
    if (this.focused || !this.session() || !this.connected()) return;
    // Com a roda aberta o K é dela (fecha); o bridge nem sempre avisa o foco da página.
    if ((this.sp.storage.aetheriusUiFocused === true)) return;
    try {
      if ((this.sp as unknown as { browser?: { isFocused(): boolean } }).browser?.isFocused()) return;
      if (this.sp.Utility.isInMenuMode()) return;
    } catch {
      return;
    }
    const blocked = this.blockedReason(true);
    if (blocked) { this.notify(blocked); return; }
    this.send({ type: "emotes", closeCode: keyDomCode(K_SCANCODE) });
  }

  private startPending(): void {
    const pending = this.pending;
    if (!pending) return;
    const now = Date.now();
    if (!this.session() || !this.connected()) { this.pending = null; return; }
    if (now > pending.expiresAt) { this.pending = null; this.notify("Não foi possível começar o gesto. Tente novamente."); return; }
    if (now < pending.notBefore || this.focused) return;
    // A saída do gesto anterior (IdleStop -> objeto fora da mão -> padrão) termina antes do próximo.
    if (this.forceDefaultAt || now - this.exitDoneAt < 200) return;
    const blocked = this.blockedReason(true);
    if (blocked) {
      // O foco do CEF fecha um pouco depois do aviso; só os outros motivos cancelam.
      if ((this.sp.storage.aetheriusUiFocused === true) || this.sp.Utility.isInMenuMode()) return;
      this.pending = null;
      this.notify(blocked);
      return;
    }
    const player = this.sp.Game.getPlayer()!;
    if (player.isWeaponDrawn()) {
      if (!pending.sheathing) { pending.sheathing = true; player.sheatheWeapon(); }
      return;
    }
    if (player.getAnimationVariableBool("bAnimObjectLoaded")) return;
    // isWeaponDrawn já é falso no começo da animação de guardar a arma; o idle só entra depois.
    if (pending.sheathing && (player.getAnimationVariableBool("IsUnequipping") || player.getAnimationVariableBool("IsEquipping"))) return;
    this.pending = null;
    this.retry = pending.sheathing ? { id: pending.id, until: pending.expiresAt } : null;
    this.sp.Game.forceThirdPerson();
    this.sendEvent(pending.id);
    this.active = pending.id;
  }
}
