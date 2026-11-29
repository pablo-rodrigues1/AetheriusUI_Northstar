import { BrowserMessageEvent } from "skyrimPlatform";
import { logTrace } from "../../logging";
import { ClientListener, CombinedController, Sp } from "./clientListener";
import { UI_SOUND_SCRIPT } from "./uiSoundScript";

// Aetherius (pedido do Meleky, 19/11/2026): sons nas telas próprias, só com sons do Skyrim.
// As páginas (ui-core/frontend/ui-sounds.js) avisam o clique/hover e o cliente toca o SOUN.
// Só local: nada vai ao servidor.
//  - UI CEF: envelope "presentation/sound" sem sessionId pelo aetheriusUiSend; o
//    AetheriusUiService descarta (sem sessão não repassa) e este serviço toca. Também:
//    abrir/fechar a UI (FocusState) e abrir o inventário (presentation/inventory).
//  - Navegador do SkyMP (chat, login, painel da Staff, residências): o script é injetado aqui
//    e manda browserMessage "aetherius-ui:som".
// Desligar tudo: "aetherius-ui-sounds": false; só o som de passar o mouse:
// "aetherius-ui-sounds-hover": false (ambos em skymp5-client).

// SOUN do Skyrim.esm (editor ID → FormID).
export const UI_SOUND_FORMS: Record<string, number> = {
  ok: 0x137e7, // UIMenuOK
  cancel: 0x137e8, // UIMenuCancel
  tab: 0x137e9, // UIMenuPrevNext
  next: 0x7ea3f, // ITMBookPageTurnForward
  prev: 0x8691e, // ITMBookPageTurnBackward
  gold: 0x334aa, // ITMGoldUp
  confirm: 0x643f5, // UISkillsPerkSelectA
  on: 0x14110, // UIItemGenericUp
  off: 0x14111, // UIItemGenericDown
  focus: 0x6cc5e, // UISkillsFocus
  take: 0x14115, // ITMGenericUp
  place: 0x14114, // ITMGenericDown
  slide: 0x3ad51, // UIInventorySlide
  open: 0x57f94, // UIMenuActive
  close: 0x57f95, // UIMenuInactive
  inventory: 0x3ad50, // UIInventoryOpen
};

// Tipos que a página pode pedir (open/close/inventory vêm do próprio cliente).
const PAGE_KINDS = ["ok", "cancel", "tab", "next", "prev", "gold", "confirm", "on", "off", "focus", "take", "place", "slide"];

const FROM_VIEW = "AetheriusUI.FromView";
const FOCUS_STATE = "AetheriusUI.FocusState";
const BROWSER_MESSAGE = "aetherius-ui:som";
// Aetherius (26/11, FPS dos menus): em vez de recompilar o script inteiro a cada 2 s, uma sonda
// pequena pergunta se ele está instalado; só a página recarregada pede o script de novo.
const INSTALL_MESSAGE = "aetherius-ui:som-instalar";
const PROBE_SCRIPT = "window.__aetheriusUiSounds||(window.skyrimPlatform&&typeof window.skyrimPlatform.sendMessage==='function'&&window.skyrimPlatform.sendMessage('" + INSTALL_MESSAGE + "'))";
// A AetheriusUIBridge toca os sons da UI CEF no motor; ela precisa saber das opções.
const PREFS_EVENT = "AetheriusUI.SoundPrefs";
const PREFS_INTERVAL_MS = 30000;
const MAX_RAW_BYTES = 1024;
const MIN_INTERVAL_MS = 20;
const INJECT_INTERVAL_MS = 2000;
// Fechar pelo "×" ou pelo ESC já tocou o "cancel" da página: o "close" que vem logo atrás fica mudo.
const CLOSE_AFTER_CANCEL_MS = 400;

export function isPageKind(kind: unknown): kind is string {
  return typeof kind === "string" && PAGE_KINDS.indexOf(kind) >= 0;
}

// Lê o envelope cru da UI CEF. Devolve o som a tocar ou null.
export function soundFromEnvelope(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > MAX_RAW_BYTES || raw.indexOf('"presentation"') < 0) return null;
  let parsed: any;
  try { parsed = JSON.parse(raw); } catch { return null; }
  if (!parsed || parsed.kind !== "request" || parsed.moduleId !== "presentation") return null;
  if (parsed.action === "sound") return isPageKind(parsed.payload?.sound) ? parsed.payload.sound : null;
  if (parsed.action === "inventory" && parsed.payload?.open === true) return "inventory";
  return null;
}

export class UiSoundService extends ClientListener {
  private lastPlayAt = 0;
  private lastKind = "";
  private lastInjectAt = 0;
  private prefsSentAt = 0;
  private focused = false;
  private readonly hover: boolean;
  private readonly enabled: boolean;

  constructor(private sp: Sp, private controller: CombinedController) {
    super();
    const settings = this.settings();
    this.hover = settings?.["aetherius-ui-sounds-hover"] !== false;
    this.enabled = settings?.["aetherius-ui-sounds"] !== false;
    // As preferências vão à bridge mesmo com os sons desligados (é ela que toca os da UI CEF).
    this.controller.on("update", () => this.onUpdate());
    if (!this.enabled) {
      logTrace(this, "sons das telas desligados (aetherius-ui-sounds = false)");
      return;
    }
    this.controller.on("modEvent", (e) => {
      if (e.eventName === FOCUS_STATE) return this.onFocus(e.strArg === "true");
      if (e.eventName !== FROM_VIEW) return;
      const sound = soundFromEnvelope(e.strArg);
      if (sound) this.play(sound);
    });
    this.controller.on("browserMessage", (e: BrowserMessageEvent) => {
      const args = e.arguments;
      if (args[0] === BROWSER_MESSAGE && isPageKind(args[1])) this.play(args[1]);
      else if (args[0] === INSTALL_MESSAGE) this.install();
    });
  }

  private onUpdate() {
    this.sendPrefs();
    if (this.enabled) this.probe();
  }

  private sendPrefs() {
    const now = Date.now();
    if (this.prefsSentAt && now - this.prefsSentAt < PREFS_INTERVAL_MS) return;
    try {
      const player = this.sp.Game.getPlayer();
      if (!player) return;
      player.sendModEvent(PREFS_EVENT, "", (this.enabled ? 1 : 0) | (this.enabled && this.hover ? 2 : 0));
      this.prefsSentAt = now;
    } catch {
      /* bridge antiga ou jogo carregando: tenta de novo no próximo update */
    }
  }

  private settings(): Record<string, unknown> | undefined {
    try {
      return this.sp.settings["skymp5-client"] as Record<string, unknown> | undefined;
    } catch {
      return undefined;
    }
  }

  // O bridge reenvia o FocusState a cada pedido da página; só a troca de estado toca.
  private onFocus(focused: boolean) {
    const changed = this.focused !== focused;
    this.focused = focused;
    if (changed) this.play(focused ? "open" : "close");
  }

  // O navegador do SkyMP pode recarregar a página: a sonda pede o script quando ele sumiu.
  private probe() {
    const now = Date.now();
    if (now - this.lastInjectAt < INJECT_INTERVAL_MS) return;
    this.lastInjectAt = now;
    try {
      this.sp.browser.executeJavaScript(PROBE_SCRIPT);
    } catch {
      /* navegador ainda não pronto */
    }
  }

  private install() {
    try {
      this.sp.browser.executeJavaScript(UI_SOUND_SCRIPT);
    } catch {
      /* navegador ainda não pronto */
    }
  }

  private play(kind: string) {
    if (kind === "focus" && !this.hover) return;
    const now = Date.now();
    if (kind === "close" && this.lastKind === "cancel" && now - this.lastPlayAt < CLOSE_AFTER_CANCEL_MS) return;
    // O inventário abre logo depois do FocusState: deixa o som dele passar por cima do "open".
    if (now - this.lastPlayAt < MIN_INTERVAL_MS && !(kind === "inventory" && this.lastKind === "open")) return;
    this.lastPlayAt = now;
    this.lastKind = kind;
    try {
      const player = this.sp.Game.getPlayer();
      const sound = this.sp.Sound.from(this.sp.Game.getFormEx(UI_SOUND_FORMS[kind]));
      if (player && sound) sound.play(player);
    } catch {
      /* som é opcional */
    }
  }
}
