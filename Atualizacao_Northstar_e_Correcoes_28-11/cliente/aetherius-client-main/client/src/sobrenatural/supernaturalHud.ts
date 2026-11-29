import type { ButtonEvent, ThumbstickEvent } from "skyrimPlatform";
import type { CombinedController, Sp } from "../services/services/clientListener";
import type { UiEnvelope } from "../../vendor/aetherius-ui-core/shared/protocol";
import { MsgType } from "../messages";

const RITUAL_STATUS = "aetheriusVeilRitualStatusV1";
const RITUAL_CONTROLS = "aetheriusVeilRitualControlsV1";
const BLOOD_STATE = "aetheriusBloodPresentationV1";
const MOON_STATE = "aetheriusMoonV1";
const VEIL_STATE = "aetheriusVeilPresentationV1";
const MOVEMENT = new Set(["Forward", "Back", "Strafe Left", "Strafe Right", "Move", "Jump", "Auto-Move"]);
const EMOTE_KEY = 0x25;
const RITUAL_TTL = 3500;
const END_MESSAGES: Record<string, string> = {
  completed: "O ritual foi concluído.",
  player: "Você cancelou o ritual.",
  movement: "O ritual foi interrompido pelo movimento.",
  combat: "O ritual foi interrompido pelo combate.",
  disconnect: "O ritual foi interrompido pela desconexão.",
  death: "O ritual foi interrompido pela morte.",
  curseLost: "O ritual foi interrompido porque você perdeu a maldição.",
  invalid: "O ritual terminou sem fortalecer o Vínculo.",
};

type Active = { id: string; durationMs: number; remainingMs: number };
type Status = { v: 1; received: number; active: Active | null; result: { id: string; endReason: string } | null };
type RitualControls = { v: 1; movement: boolean; fighting: boolean; activate: boolean };

/** Owner-only HUD and ritual input, independent of the TAB module lifecycle. */
export class SupernaturalHud {
  private active: Active | null = null;
  private observedId: string | null = null;
  private movementHeld = false;
  private sentCancelAt = -Infinity;
  private sequence = 0;
  private ritualControls: RitualControls | null = null;
  private releaseQueued = false;
  private sentAt = -Infinity;
  private lastPayload = "";
  private blackoutMs: number | null = 0;

  constructor(private sp: Sp, private controller: CombinedController) {
    sp.storage.aetheriusSupernaturalHudNative = true;
    controller.on("buttonEvent", event => this.onButton(event));
    controller.on("thumbstickEvent", event => this.onStick(event));
  }

  private onButton(event: ButtonEvent): void {
    if (event.device === 0 && event.code === EMOTE_KEY) return;
    if ((event.isDown || event.isHeld) && MOVEMENT.has(event.userEventName)) this.queueMovement();
  }

  private onStick(event: ThumbstickEvent): void {
    if (event.isLeft && Math.hypot(event.inputX, event.inputY) > 0.25) this.queueMovement();
  }

  private queueMovement(): void {
    if (this.active) this.movementHeld = !this.movementBlocked();
  }

  private movementBlocked(): boolean {
    try {
      return !!this.sp.browser?.isFocused() || this.sp.Utility.isInMenuMode() ||
        (this.sp.storage.aetheriusUiFocused === true) || this.sp.Ui.isMenuOpen("Console");
    } catch { return true; }
  }

  // Positive values start the nominal CEF timer. Null lets its return fade finish.
  blackout(duration: number | null): void {
    this.blackoutMs = duration;
  }

  // Chamado também no 'tick' (connectionAccepted/Disconnect/Failed/Denied), onde funções do jogo
  // lançam "can't be called in this context" e o erro interrompe os outros ouvintes do evento,
  // inclusive o login (v0.50.0). Aqui só estado JS; a liberação dos controles vai para o 'update'.
  reset(): void {
    this.ritualControls = null; // a cópia em storage continua valendo até a liberação
    if (!this.releaseQueued) {
      this.releaseQueued = true;
      this.controller.once("update", () => {
        this.releaseQueued = false;
        // Um ritual novo já assumiu os controles a partir da cópia em storage: nada a liberar.
        if (this.ritualControls) return;
        try {
          const player = this.sp.Game.getPlayer();
          const death = this.sp.storage.skyDeathInputState as { phase?: string } | undefined;
          const alive = !player?.isDead() && (typeof death !== "object" || !death?.phase || death.phase === "ALIVE");
          this.releaseRitualControls(alive);
        } catch { /* sem jogador: a próxima atualização do HUD libera pela cópia em storage */ }
      });
    }
    this.active = null;
    this.observedId = null;
    this.movementHeld = false;
    this.sentCancelAt = -Infinity;
    this.blackoutMs = 0;
    delete this.sp.storage[RITUAL_STATUS];
    delete this.sp.storage[BLOOD_STATE];
    delete this.sp.storage[MOON_STATE];
  }

  private cancelForMovement(sessionId: string, id: string, now: number): void {
    if (now - this.sentCancelAt < 1000) return;
    this.sentCancelAt = now;
    const messageId = "ritual-move-" + now.toString(36) + "-" + (++this.sequence).toString(36);
    const envelope: UiEnvelope = {
      protocolVersion: 1, sessionId, kind: "request", messageId, correlationId: messageId,
      moduleId: "supernatural", action: "ritual.cancel", payload: { ritualId: id, reason: "movement" },
    };
    this.controller.emitter.emit("sendMessage", {
      message: { t: MsgType.CustomPacket, contentJsonDump: JSON.stringify({ customPacketType: "aetherius-ui:v1:request", envelope }) },
      reliability: "reliable",
    });
  }

  private storedRitualControls(): RitualControls | null {
    const raw = this.sp.storage[RITUAL_CONTROLS] as RitualControls | null | undefined;
    return raw && typeof raw === "object" && raw.v === 1 ? raw : null;
  }

  private releaseRitualControls(alive: boolean): void {
    const held = this.ritualControls ?? this.storedRitualControls();
    if (!held) return;
    // SkyDeath assume os controles na morte. Não libera câmera/menu nem locks anteriores.
    if (alive) this.sp.Game.enablePlayerControls(held.movement, held.fighting, false, false, false, false, held.activate, false, 0);
    this.ritualControls = null;
    this.sp.storage[RITUAL_CONTROLS] = null;
  }

  update(sessionId: string | null, focused: boolean, now = Date.now()): void {
    const store = this.sp.storage;
    const status = store[RITUAL_STATUS] as Status | null | undefined;
    const live = !!sessionId && status?.v === 1 && now - status.received <= RITUAL_TTL;
    const player = this.sp.Game.getPlayer();
    if (!player) return;
    const death = store.skyDeathInputState as { phase?: string } | undefined;
    const alive = !player.isDead() && (typeof death !== "object" || !death?.phase || death.phase === "ALIVE");
    const next = live && alive ? status.active : null;
    if (next?.id !== this.active?.id) {
      this.movementHeld = false;
      this.sentCancelAt = -Infinity;
    }
    this.active = next;
    if (next) {
      this.observedId = next.id;
      if (!this.ritualControls) {
        this.ritualControls = this.storedRitualControls() ?? {
          v: 1,
          movement: this.sp.Game.isMovementControlsEnabled(),
          fighting: this.sp.Game.isFightingControlsEnabled(),
          activate: this.sp.Game.isActivateControlsEnabled(),
        };
        store[RITUAL_CONTROLS] = this.ritualControls;
        // Looking e CamSwitch ficam livres; sem SetDontMove nem pose/câmera forçada.
        this.sp.Game.disablePlayerControls(true, true, false, false, false, false, true, false, 0);
      }
      if (this.movementHeld) {
        if (focused || this.movementBlocked()) this.movementHeld = false;
        else if (sessionId) this.cancelForMovement(sessionId, next.id, now);
      }
    } else if (this.ritualControls || this.storedRitualControls()) {
      this.releaseRitualControls(alive);
    }
    if (live && this.observedId && status.result?.id === this.observedId) {
      this.observedId = null;
      const reason = status.result.endReason;
      this.sp.Debug.notification(Object.prototype.hasOwnProperty.call(END_MESSAGES, reason) ? END_MESSAGES[reason] : END_MESSAGES.invalid);
    }

    if (now - this.sentAt < 200 || !player.is3DLoaded()) return;
    const blood = sessionId && alive ? store[BLOOD_STATE] ?? null : null;
    const veil = sessionId && alive ? store[VEIL_STATE] ?? null : null;
    const moon = sessionId && alive ? store[MOON_STATE] ?? null : null;
    const blackoutMs = sessionId && alive ? this.blackoutMs : 0;
    const key = JSON.stringify({ blood, veil, moon, ritual: next, blackoutMs });
    if (key === this.lastPayload && now - this.sentAt < 1000) return;
    const empty = !blood && !veil && !moon && !next && !blackoutMs;
    if (empty && key === this.lastPayload) return;
    const ritual = next && status ? {
      ...next, remainingMs: Math.max(0, next.remainingMs - (now - status.received)),
    } : null;
    // The installed bridge already routes private hud snapshots to hud.html.
    player.sendModEvent("AetheriusUI.ToView", JSON.stringify({
      type: "envelope", envelope: { moduleId: "hud", kind: "event", payload: {
        supernatural: { blood, veil, moon, ritual, blackoutMs },
      } },
    }), 0);
    this.lastPayload = key;
    this.sentAt = now;
  }
}
