import { BrowserMessageEvent } from "skyrimPlatform";
import { logTrace } from "../../logging";
import { ClientListener, CombinedController, Sp } from "./clientListener";

import { RemoteServer } from "./remoteServer";
import { parseCustomPacket, sendCustomPacket } from "./customPacketUtil";

type IpcMessage = { sourceSystemName: string; message: ArrayBuffer };
type View = { id: number; visible: boolean; focused: boolean };
type HostMessage = { op: string; view: string; id: number; value?: boolean };

export class AetheriusHostService extends ClientListener {
  private readonly encoder = new TextEncoder();
  private readonly decoder = new TextDecoder();
  private readonly views = new Map<string, View>();
  private pageLoaded = false;
  private browserFocusOwner?: { view: string; id: number };
  private focusTicket = 0;
  private pendingFocusRelease?: number;
  private forcesVisibility = false;
  private isolationWarning = false;

  private actorId = 0;
  private characterKey = "";
  private identityRequest = "";
  private retryAt = 0;
  private lastWheelerState = "";
  private heartbeatAt = 0;

  constructor(private sp: Sp, private controller: CombinedController) {
    super();
    this.sp.storage.aetheriusUiFocused = false;
    (sp as unknown as { on(event: "ipcMessage", handler: (e: IpcMessage) => void): void })
      .on("ipcMessage", event => this.onIpc(event));
    controller.on("update", () => this.updateWheeler());
    for (const event of ["connectionAccepted", "connectionDisconnect", "connectionDenied", "connectionFailed"] as const) {
      controller.emitter.on(event, () => this.setWheelerActor(0));
    }
    controller.emitter.on("customPacketMessage", event => {
      if (!this.identityRequest || !event.message.contentJsonDump.includes("aetheriusWheelerIdentity")) return;
      const packet = parseCustomPacket(event);
      if (packet?.customPacketType !== "aetheriusWheelerIdentity" ||
          packet.request !== this.identityRequest || packet.actorId !== (this.actorId >>> 0)) return;
      this.identityRequest = "";
      const id = packet.characterKey;
      if (typeof id === "string" && /^(?:profile|character):[A-Za-z0-9_-]{1,64}$/.test(id)) this.characterKey = id;
    });
    controller.on("browserMessage", event => this.onBrowserMessage(event));
    controller.emitter.on("browserWindowLoaded", () => {
      this.views.clear();
      this.pendingFocusRelease = undefined;
      this.browserFocusOwner = undefined;
      this.isolationWarning = false;
      this.syncBrowser();
      this.pageLoaded = true;
      this.toNative({ op: "reset" });
    });
  }

  private setWheelerActor(actorId: number) {
    this.actorId = actorId;
    this.characterKey = "";
    this.identityRequest = "";
    this.retryAt = 0;
    this.publishWheelerState(true);
  }

  private updateWheeler() {
    const actorId = this.controller.lookupListener(RemoteServer).getWorldModel().playerCharacterRefrId;
    if (actorId !== this.actorId) this.setWheelerActor(actorId);
    const now = Date.now();
    if (actorId && !this.characterKey && now >= this.retryAt) {
      this.identityRequest = now.toString(16) + Math.random().toString(16).slice(2);
      this.retryAt = now + 3000;
      sendCustomPacket(this.controller, { type: "charactersheet:wheelerIdentity", customPacketType: "aetherius-ui:wheeler", request: this.identityRequest });
    }
    this.publishWheelerState(this.sp.storage.aetheriusUiFocused === true || this.sp.browser.isFocused());
  }

  private publishWheelerState(blocked: boolean) {
    const message = { op: "wheeler", characterKey: this.characterKey, blocked };
    const state = JSON.stringify(message);
    const now = Date.now();
    if (state === this.lastWheelerState && now < this.heartbeatAt) return;
    if (this.toNative(message)) {
      this.lastWheelerState = state;
      this.heartbeatAt = now + 500;
    }
  }

  private onIpc(event: IpcMessage) {
    if (!this.pageLoaded || event.sourceSystemName !== "AetheriusHost") return;
    try {
      const text = this.decoder.decode(event.message);
      const { op, view, id, value } = JSON.parse(text) as HostMessage;
      const entry = this.views.get(view);
      if (op === "clear") this.views.clear();
      else if (op === "create") this.views.set(view, { id, visible: false, focused: false });
      else {
        if (!entry || entry.id !== id) return;
        if (op === "destroy") this.views.delete(view);
        else if (op === "focus") entry.focused = value === true;
        else if (op === "visible") entry.visible = value === true;
      }
      const owner = this.browserFocusOwner;
      const ownedView = owner && this.views.get(owner.view);
      const releaseFocus = owner && (ownedView?.id !== owner.id || !ownedView.focused)
        ? { ...owner, ticket: ++this.focusTicket }
        : null;
      if (releaseFocus) {
        this.browserFocusOwner = undefined;
        this.pendingFocusRelease = releaseFocus.ticket;
      }
      this.sp.browser.executeJavaScript(`window.__aetheriusHost?.handle(${JSON.stringify(text)}, ${JSON.stringify(releaseFocus)})`);
      this.syncBrowser();
    } catch (error) {
      logTrace(this, "IPC da UI CEF falhou", String(error));
    }
  }

  private syncBrowser() {
    const focusedView = Array.from(this.views).find(([, entry]) => entry.focused);
    const focused = focusedView !== undefined;
    this.sp.storage.aetheriusUiFocused = focused;
    if (focused) this.publishWheelerState(true);
    if (focusedView) {
      const [view, entry] = focusedView;
      if (!this.browserFocusOwner && !this.sp.browser.isFocused()) {
        this.pendingFocusRelease = undefined;
        this.browserFocusOwner = { view, id: entry.id };
        this.sp.browser.setFocused(true);
      }
    }

    const visible = this.isolationWarning || focused || ["main", "loading", "chargen"].some(name => this.views.get(name)?.visible);
    if (visible !== this.forcesVisibility) {
      this.forcesVisibility = visible;
      this.controller.emitter.emit("aetheriusHostVisibilityChanged", visible);
    }
  }

  private onBrowserMessage(event: BrowserMessageEvent) {
    const [channel, view, id, op, name, arg] = event.arguments as unknown[];
    if (channel === "aetheriusHostIsolationWarning" && typeof view === "boolean") {
      if (this.isolationWarning !== view) {
        this.isolationWarning = view;
        this.syncBrowser();
      }
      return;
    }
    if (channel === "aetheriusHostReleaseFocus") {
      if (typeof view === "number" && view === this.pendingFocusRelease) {
        this.pendingFocusRelease = undefined;
        if (id === true && this.sp.browser.isFocused() && this.sp.storage.skySocialFocused !== true &&
            this.sp.storage.skyRobberyFocused !== true && this.sp.storage.skyHousesFocused !== true) {
          const next = Array.from(this.views).find(([, entry]) => entry.focused);
          if (next) this.browserFocusOwner = { view: next[0], id: next[1].id };
          else this.sp.browser.setFocused(false);
        }
      }
      return;
    }
    if (channel !== "aetheriusHost" || typeof view !== "string" || !Number.isSafeInteger(id) ||
        this.views.get(view)?.id !== id || (op !== "ready" && op !== "call")) return;
    if (op === "call" && ((view !== "main" && !this.views.get(view)?.focused) || typeof name !== "string" || typeof arg !== "string")) return;
    this.toNative({ view, id, op, name, arg });
  }

  private toNative(message: Record<string, unknown>) {
    try {
      const bytes = this.encoder.encode(JSON.stringify(message));
      (this.sp as unknown as { sendIpcMessage(system: string, buffer: ArrayBuffer): void })
        .sendIpcMessage("AetheriusHostIn", bytes.buffer as ArrayBuffer);
      return true;
    } catch (error) {
      logTrace(this, "IPC para a bridge CEF falhou", String(error));
      return false;
    }
  }
}
