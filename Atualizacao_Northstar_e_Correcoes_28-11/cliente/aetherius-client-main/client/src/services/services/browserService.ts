
// TODO: send event instead of direct dependency on FormView class
import { FormView } from "../../view/formView";
import { QueryKeyCodeBindings } from "../events/queryKeyCodeBindings";

import { ClientListener, CombinedController, Sp } from "./clientListener";
import { BrowserMessageEvent, DxScanCode, Menu, MenuCloseEvent, MenuOpenEvent } from "skyrimPlatform";
import { keybind, keybindPageScript } from "../../aetherius/keybinds";
import { adminDiagActive, diag } from "./aetheriusDiagnosticsService";

const VISIBILITY_CHECK_MS = 500;
const GAME_TICK_MS = 500;
// Aetherius (06/11): o update do SP para quando o jogo pausa (carregamento, menus que pausam); o tick continua.
const UPDATE_STALL_MS = 250;
const unfocusEventString = `window.dispatchEvent(new CustomEvent('skymp5-client:browserUnfocused', {}))`;
const focusEventString = `window.dispatchEvent(new CustomEvent('skymp5-client:browserFocused', {}))`;

export class BrowserService extends ClientListener {
  private hostForcesVisibility = false;
  private frontPageId?: string;

  private get aetheriusUiFocused() { return this.sp.storage.aetheriusUiFocused === true; }
  constructor(private sp: Sp, private controller: CombinedController) {
    super();

    this.setBrowserVisible(false);

    this.controller.emitter.on("queryKeyCodeBindings", (e) => this.onQueryKeyCodeBindings(e));
    this.controller.emitter.on("aetheriusHostVisibilityChanged", visible => {
      this.hostForcesVisibility = visible;
      this.setBrowserVisible(!this.userHidden && this.badMenusOpen.size === 0 && this.hudOpen);
    });
    this.controller.once("update", () => this.onceUpdate());
    this.controller.on("browserMessage", (e) => this.onBrowserMessage(e));
    this.controller.on("menuOpen", (e) => this.onMenuOpen(e));
    this.controller.on("menuClose", (e) => this.onMenuClose(e));
    // Native browser state remains available while menus suppress update.
    this.controller.on("tick", () => { this.syncFocus(); this.syncHudHidden(); });
    // Aetherius: Input.isKeyPressed não funciona no tick (fora da thread do jogo); o F7 é lido no update.
    this.controller.on("update", () => { this.lastUpdateAt = Date.now(); this.restoreVisibility(); this.pollAdminKey(); this.pulseAdminGame(); });
  }

  // TODO: keycodes should be configurable
  private onQueryKeyCodeBindings(e: QueryKeyCodeBindings) {
    if (this.aetheriusUiFocused || this.sp.browser.isFocused()) return;
    this.domOwnedKeys.forEach(key => {
      if (!e.isDown([key])) this.domOwnedKeys.delete(key);
    });
    const isDown = (key: DxScanCode) => !this.domOwnedKeys.has(key) && e.isDown([key]);
    if (isDown(DxScanCode.F1)) {
      FormView.isDisplayingNicknames = !FormView.isDisplayingNicknames;
    }
    if (isDown(DxScanCode.F2)) this.toggleUserHidden();
    if (this.badMenusOpen.size === 0 && isDown(DxScanCode.F6)) {
      const newState = !this.sp.browser.isFocused();
      this.sp.browser.setFocused(newState);
    }
    // Enter dava foco ao navegador para o chat do SkyMP, que está desligado no
    // index.html desde 27/08: só capturava o foco do navegador e o jogo
    // escondia a HUD. F6 continua dando foco quando for preciso.
  }

  private adminF7Down = false;
  private adminGamePulseAt = 0;
  private pollAdminKey() {
    let down = false;
    try { down = this.sp.Input.isKeyPressed(keybind("adminPanel")); } catch { return; }
    if (down === this.adminF7Down) return;
    this.adminF7Down = down;
    // Release also reaches the UI when focus or menus changed while held.
    if (!down) { this.sp.browser.executeJavaScript("window.AetheriusAdmin?.handleF7?.(false)"); return; }
    // Aetherius (19/11): diagnóstico do painel ADM sumindo depois do editor de aparência: cada F7 nos
    // 15 min seguintes (e todo F7 ignorado) vai para logs/diagnostico/painel-adm/ com o motivo.
    const ignoredBy = this.aetheriusUiFocused ? "aetherius-ui-focada" : this.badMenusOpen.size !== 0 ? "menu-bloqueando"
      : this.sp.browser.isFocused() ? "navegador-focado" : null;
    if (ignoredBy || adminDiagActive()) {
      try {
        diag("painel-adm", "client.f7", { ignoredBy, badMenus: Array.from(this.badMenusOpen), focused: this.sp.browser.isFocused(), visible: this.sp.browser.isVisible?.() ?? null,
          userHidden: this.userHidden, menusReallyOpen: Array.from(this.badMenusOpen).filter(m => this.sp.Ui.isMenuOpen(m)) });
        // A página responde se o painel existe e em que estado está (browserMessage 'aetherius::diag').
        if (!ignoredBy) this.sp.browser.executeJavaScript("(function(){function send(when){try{var a=window.AetheriusAdmin;window.skyrimPlatform&&window.skyrimPlatform.sendMessage('aetherius::diag','painel-adm',JSON.stringify({when:when,hasAdmin:!!a,hasF7:!!(a&&a.handleF7),state:a&&a.diag?a.diag():null,url:String(location.href).slice(0,120)}))}catch(e){}}send('antes');setTimeout(function(){send('depois')},1500)})()");
      } catch { /* diagnóstico nunca muda o F7 */ }
    }
    if (ignoredBy) return;
    this.sp.browser.executeJavaScript("window.AetheriusAdmin?.handleF7 ? window.AetheriusAdmin.handleF7(true) : window.AetheriusAdmin?.toggle()");
  }
  private pulseAdminGame() {
    const now = Date.now();
    if (now - this.adminGamePulseAt < 500) return;
    this.adminGamePulseAt = now;
    this.sp.browser.executeJavaScript("window.__aetheriusGameTick?.()");
  }

  private onceUpdate() {
    if (!this.aetheriusUiFocused) this.setBrowserVisible(true);
  }

  private onBrowserMessage(e: BrowserMessageEvent) {
    const onFrontLoadedEventKey = "front-loaded";
    if (this.aetheriusUiFocused && e.arguments[0] === "aetherius::browser-shortcut") return;

    if (e.arguments[0] === onFrontLoadedEventKey) {
      const pageId = e.arguments[1];
      const tracked = typeof pageId === "string" && pageId.length <= 64;
      if (!tracked || this.frontPageId !== pageId) {
        this.controller.emitter.emit("browserWindowLoaded", {});
        // A página recarregada não sabe se o navegador está escondido: reenvia o estado.
        if (this.browserHiddenSent !== undefined) this.sp.browser.executeJavaScript(`window.__aetheriusBrowserHidden?.(${this.browserHiddenSent})`);
        // Atalhos remapeados no launcher: dicas do SkySocial e o F7 tratado pela página do painel.
        this.sp.browser.executeJavaScript(keybindPageScript());
      }
      if (tracked) {
        this.frontPageId = pageId;
        this.sp.browser.executeJavaScript(`window.__aetheriusFrontLoadedAck?.(${JSON.stringify(pageId)})`);
      }
    }
    if (e.arguments[0] === "aetherius::browser-shortcut") {
      const key = ({ F1: DxScanCode.F1, F2: DxScanCode.F2, F6: DxScanCode.F6, Escape: DxScanCode.Escape } as Record<string, DxScanCode>)[e.arguments[1] as string];
      if (key !== undefined) this.domOwnedKeys.add(key);
      switch (e.arguments[1]) {
        case "F1": FormView.isDisplayingNicknames = !FormView.isDisplayingNicknames; break;
        case "F2": this.toggleUserHidden(); break;
        case "F6": case "Escape": this.sp.browser.setFocused(false); break;
      }
    }
  }

  private syncFocus() {
    // Aetherius: o painel da Staff (admin-panel/app.js) só conta o prazo dos pedidos enquanto
    // recebe este aviso; o tick para quando o Skyrim pausa no Alt+Tab.
    const now = Date.now();
    if (now - this.lastGameTick >= GAME_TICK_MS) {
      this.lastGameTick = now;
      this.sp.browser.executeJavaScript("window.__aetheriusGameTick?.()");
    }
    const focused = this.sp.browser.isFocused();
    if (focused !== this.lastActualFocus) {
      this.lastActualFocus = focused;
      this.sp.browser.executeJavaScript(focused ? focusEventString : unfocusEventString);
    }
  }
  private lastActualFocus = false;
  private lastGameTick = 0;
  // Keep ownership until a keyboard query observes release, including when
  // the DOM shortcut relinquishes focus before the physical query arrives.
  private domOwnedKeys = new Set<DxScanCode>();

  // Aetherius: depois de um carregamento (entrar em interior), o HUD Menu às vezes fecha
  // depois do Loading Menu e o navegador (HUD de sobrevivência, chat) ficava escondido até o
  // próximo menu. No jogo livre, sem menu que o esconda nem F2 do jogador, ele volta.
  private restoreVisibility() {
    const now = Date.now();
    if (now - this.lastVisibilityCheck < VISIBILITY_CHECK_MS) return;
    this.lastVisibilityCheck = now;
    this.badMenusOpen.forEach(menu => { if (!this.sp.Ui.isMenuOpen(menu)) this.badMenusOpen.delete(menu); });
    if (this.aetheriusUiFocused || this.userHidden || this.badMenusOpen.size > 0) return;
    this.hudOpen = this.sp.Ui.isMenuOpen(Menu.HUD);
    if ((!this.browserShown || !this.sp.browser.isVisible()) && this.hudOpen) this.setBrowserVisible(true);
  }
  private hudOpen = false;
  private lastVisibilityCheck = 0;
  private userHidden = false;

  private onMenuOpen(e: MenuOpenEvent) {
    if (this.isBadMenu(e.name)) {
      this.badMenusOpen.add(e.name);
      this.setBrowserVisible(false);
    } else if (e.name === Menu.HUD) {
      this.hudOpen = true;
      // Aetherius (06/11): o HUD Menu abre ainda durante o Loading Menu; mostrar aqui punha o HUD de
      // sobrevivência por cima da tela de carregamento. Só sem menu que esconda o navegador.
      this.badMenusOpen.forEach(menu => { if (!this.sp.Ui.isMenuOpen(menu)) this.badMenusOpen.delete(menu); });
      if (!this.aetheriusUiFocused && !this.userHidden && this.badMenusOpen.size === 0) this.setBrowserVisible(true);
    }
  }

  private onMenuClose(e: MenuCloseEvent) {
    if (this.badMenusOpen.delete(e.name)) {
      if (this.badMenusOpen.size === 0) {
        if (!this.aetheriusUiFocused && !this.userHidden) this.setBrowserVisible(true);
      }
    }

    if (e.name === Menu.HUD) {
      this.hudOpen = false;
      this.setBrowserVisible(false);
    }
  }

  private browserHiddenSent: boolean | undefined;
  private browserShown = false;
  private lastUpdateAt = 0;
  private toggleUserHidden() {
    this.userHidden = !this.userHidden;
    if (this.userHidden) this.setBrowserVisible(false);
    else if (!this.aetheriusUiFocused && this.badMenusOpen.size === 0) this.setBrowserVisible(true);
    else this.syncHudHidden(true);
  }

  private setBrowserVisible(visible: boolean) {
    this.browserShown = visible;
    this.sp.browser.setVisible(visible || this.hostForcesVisibility);
    this.syncHudHidden(true);
  }

  private lastHudPollAt = 0;
  private syncHudHidden(force = false) {
    const now = Date.now();
    if (!force && now - this.lastHudPollAt < 50) return;
    this.lastHudPollAt = now;
    const hidden = !this.browserShown || this.userHidden || this.aetheriusUiFocused || this.badMenusOpen.size > 0
      || now - this.lastUpdateAt > UPDATE_STALL_MS;
    if (this.browserHiddenSent === hidden) return;
    this.browserHiddenSent = hidden;
    this.sp.browser.executeJavaScript(`window.__aetheriusBrowserHidden?.(${hidden})`);
  }

  private isBadMenu(menu: string) {
    return this.badMenus.includes(menu as Menu) || this.extraBadMenus.includes(menu);
  }

  // Aetherius (06/11): outros menus de tela cheia em que o HUD de sobrevivência ficava por cima.
  private readonly extraBadMenus = ["MagicMenu", "FavoritesMenu", "Sleep/Wait Menu", "Dialogue Menu", "Training Menu",
    "Tutorial Menu", "MessageBoxMenu", "LevelUp Menu", "Credits Menu", "Mod Manager Menu", "Creations Menu"];

  private badMenusOpen = new Set<string>();

  private readonly badMenus: Menu[] = [
    Menu.Barter,
    Menu.Book,
    Menu.Container,
    Menu.Crafting,
    Menu.Gift,
    Menu.Inventory,
    Menu.Journal,
    Menu.Lockpicking,
    Menu.Loading,
    Menu.Map,
    Menu.RaceSex,
    Menu.Stats,
    Menu.Tween,
    Menu.Console,
    Menu.Main,
  ];
}
