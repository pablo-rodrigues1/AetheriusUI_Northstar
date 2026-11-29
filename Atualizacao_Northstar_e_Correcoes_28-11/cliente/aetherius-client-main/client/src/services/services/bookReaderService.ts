import {
  ActivateEvent,
  ContainerChangedEvent,
  FormType,
  Menu,
  MenuCloseEvent,
} from "skyrimPlatform";
import { formType } from "../../aetherius/socialTents";
import { logTrace } from "../../logging";
import { MsgType } from "../../messages";
import { CustomPacketMessage } from "../messages/customPacketMessage";
import { ClientListener, CombinedController, Sp } from "./clientListener";
import { NetworkingService } from "./networkingService";

const PLAYER_FORM_ID = 0x14;
const OPEN_MOD_EVENT = "AetheriusBookReader.Open";
const CHUNK_MOD_EVENT = "AetheriusBookReader.Chunk";
const CHUNK_CHAR_LIMIT = 8000;
const MAX_BOOK_TEXT_CHARS = 256 * 1024;
const INVENTORY_CLOSE_KEY = "aetheriusInventoryCloseRequest";
const OPEN_TIMEOUT_MS = 5000;
const WORLD_CLOSE_GRACE_MS = 450;
const WORLD_SESSION_MAX_MS = 180000;

const BLOCKING_MENUS: readonly string[] = [
  "Console",
  "Main Menu",
  "Loading Menu",
  "RaceSex Menu",
  "Fader Menu",
  "Book Menu",
  "InventoryMenu",
  "MagicMenu",
  "ContainerMenu",
  "BarterMenu",
  "GiftMenu",
  "Crafting Menu",
  "Journal Menu",
  "MapMenu",
  "TweenMenu",
];

interface PendingBookOpen {
  baseId: number;
  refId: number;
  customText?: string;
  requestedAt: number;
  releaseFocusSent: boolean;
}

interface PendingWorldBook {
  localRefId: number;
  remoteTargetId: number;
  remoteCasterId: number;
  baseId: number;
  openedAt: number;
  takenSent: boolean;
}

export class BookReaderService extends ClientListener {
  private pendingOpen: PendingBookOpen | null = null;
  private pendingWorldBook: PendingWorldBook | null = null;
  private worldBookClosingUntil = 0;
  private incomingChunks = new Map<
    string,
    { parts: string[]; total: number; createdAt: number }
  >();
  private modChunkSeq = 0;

  constructor(
    private sp: Sp,
    private controller: CombinedController,
  ) {
    super();
    this.controller.on("update", () => this.onUpdate());
    this.controller.on("menuClose", (e) => this.onMenuClose(e));
    this.controller.on("containerChanged", (e) => this.onContainerChanged(e));
    this.controller.emitter.on("customPacketMessage", (event) =>
      this.onCustomPacket(event.message),
    );
    this.controller.emitter.on("connectionDisconnect", () => this.reset());
    this.controller.emitter.on("connectionFailed", () => this.reset());
    this.controller.emitter.on("connectionDenied", () => this.reset());
  }

  private reset(): void {
    this.pendingOpen = null;
    this.pendingWorldBook = null;
    this.worldBookClosingUntil = 0;
    this.incomingChunks.clear();
  }

  private isDisabled(): boolean {
    try {
      const settings = this.sp.settings["skymp5-client"];
      if (settings && settings["aetherius-book-reader"] === false) {
        return true;
      }
    } catch {
      /* ignore */
    }
    return false;
  }

  private isBlockedByDeathState(): boolean {
    try {
      const phase = (
        this.sp.storage["skyDeathInputState"] as { phase?: string } | undefined
      )?.phase;
      return phase === "DOWNED" || phase === "GHOST";
    } catch {
      return false;
    }
  }

  private isConnected(): boolean {
    try {
      return this.controller.lookupListener(NetworkingService).isConnected();
    } catch {
      return false;
    }
  }

  handleWorldActivate(
    e: ActivateEvent,
    remoteCasterId: number,
    remoteTargetId: number,
  ): boolean {
    if (this.isDisabled() || this.isBlockedByDeathState()) return false;
    if (!e.caster || e.caster.getFormID() !== PLAYER_FORM_ID || !e.target) {
      return false;
    }

    const base = e.target.getBaseObject();
    if (!base || formType(base) !== FormType.Book) {
      return false;
    }

    // Tomos de magia no mundo seguem o fluxo normal (vão para o inventário ao pegar).
    try {
      const book = this.sp.Book.from(base);
      if (book && book.getSpell()) {
        return false;
      }
    } catch {
      /* ignore */
    }

    const localRefId = e.target.getFormID();
    const now = Date.now();

    // Segundo Activate vindo de "Pegar" dentro do Book Menu já aberto: deixa ir para o servidor.
    if (
      this.pendingWorldBook &&
      this.pendingWorldBook.localRefId === localRefId &&
      (this.sp.Ui.isMenuOpen("Book Menu" as Menu) ||
        now <= this.worldBookClosingUntil)
    ) {
      this.pendingWorldBook.takenSent = true;
      this.pendingWorldBook = null;
      this.worldBookClosingUntil = 0;
      return false;
    }

    if (
      this.sp.Ui.isMenuOpen("Book Menu" as Menu) ||
      this.sp.storage.aetheriusUiFocused === true ||
      this.sp.Utility.isInMenuMode()
    ) {
      return true;
    }

    const baseId = base.getFormID();
    this.pendingWorldBook = {
      localRefId,
      remoteTargetId,
      remoteCasterId,
      baseId,
      openedAt: now,
      takenSent: false,
    };
    this.worldBookClosingUntil = 0;
    this.pendingOpen = {
      baseId,
      refId: localRefId,
      requestedAt: now,
      releaseFocusSent: false,
    };
    logTrace(
      this,
      "Abrindo livro do mundo:",
      baseId.toString(16),
      "ref:",
      localRefId.toString(16),
    );
    return true;
  }

  private onCustomPacket(message: CustomPacketMessage): void {
    if (typeof message.contentJsonDump !== "string") return;
    if (message.contentJsonDump.length > 24576) return;

    let content: Record<string, unknown>;
    try {
      content = JSON.parse(message.contentJsonDump);
    } catch {
      return;
    }

    if (!content || typeof content !== "object") return;

    if (content.customPacketType === "aetheriusOpenBookChunk") {
      if (this.isDisabled() || this.isBlockedByDeathState()) return;
      const token = content.token;
      const index = content.index;
      const total = content.total;
      const chunk = content.chunk;
      if (
        typeof token !== "string" ||
        !token ||
        typeof index !== "number" ||
        typeof total !== "number" ||
        !Number.isInteger(index) ||
        !Number.isInteger(total) ||
        total < 1 ||
        total > 64 ||
        index < 0 ||
        index >= total ||
        typeof chunk !== "string"
      ) {
        return;
      }
      if (this.incomingChunks.size > 8 && !this.incomingChunks.has(token)) {
        this.incomingChunks.clear();
      }
      let entry = this.incomingChunks.get(token);
      if (!entry || entry.total !== total) {
        entry = {
          parts: new Array<string>(total).fill(""),
          total,
          createdAt: Date.now(),
        };
        this.incomingChunks.set(token, entry);
      }
      entry.parts[index] = chunk;
      return;
    }

    if (content.customPacketType !== "aetheriusOpenBook") {
      return;
    }
    if (this.isDisabled() || this.isBlockedByDeathState()) return;

    const baseId = content.baseId;
    if (
      typeof baseId !== "number" ||
      !Number.isSafeInteger(baseId) ||
      baseId <= 0
    ) {
      return;
    }

    let customText: string | undefined;
    if (typeof content.token === "string" && content.token) {
      const entry = this.incomingChunks.get(content.token);
      this.incomingChunks.delete(content.token);
      if (entry && entry.parts.every((p) => p.length > 0)) {
        customText = entry.parts.join("").slice(0, MAX_BOOK_TEXT_CHARS);
      } else {
        return;
      }
    } else if (typeof content.text === "string" && content.text.length > 0) {
      customText = content.text.slice(0, MAX_BOOK_TEXT_CHARS);
    }

    this.pendingWorldBook = null;
    this.worldBookClosingUntil = 0;
    this.pendingOpen = {
      baseId,
      refId: 0,
      customText,
      requestedAt: Date.now(),
      releaseFocusSent: false,
    };
    this.sp.storage[INVENTORY_CLOSE_KEY] = true;
  }

  private onMenuClose(e: MenuCloseEvent): void {
    if (e.name === "Book Menu" && this.pendingWorldBook) {
      this.worldBookClosingUntil = Date.now() + WORLD_CLOSE_GRACE_MS;
    }
  }

  private onContainerChanged(e: ContainerChangedEvent): void {
    const worldBook = this.pendingWorldBook;
    if (!worldBook || worldBook.takenSent) return;
    if (e.oldContainer !== null && e.oldContainer !== undefined) return;
    if (!e.newContainer || e.newContainer.getFormID() !== PLAYER_FORM_ID) return;
    if (!e.baseObj || e.baseObj.getFormID() !== worldBook.baseId) return;

    const now = Date.now();
    if (
      !this.sp.Ui.isMenuOpen("Book Menu" as Menu) &&
      now > this.worldBookClosingUntil
    ) {
      return;
    }

    worldBook.takenSent = true;
    this.pendingWorldBook = null;
    this.worldBookClosingUntil = 0;

    if (!this.isConnected()) return;

    this.controller.emitter.emit("sendMessage", {
      message: {
        t: MsgType.Activate,
        data: {
          caster: worldBook.remoteCasterId,
          target: worldBook.remoteTargetId,
          isSecondActivation: false,
        },
      },
      reliability: "reliable",
    });
    logTrace(
      this,
      "Livro do mundo coletado via Book Menu:",
      worldBook.remoteTargetId.toString(16),
    );
  }

  private onUpdate(): void {
    const now = Date.now();

    if (this.pendingWorldBook) {
      const bookMenuOpen = this.sp.Ui.isMenuOpen("Book Menu" as Menu);
      if (
        !bookMenuOpen &&
        ((this.worldBookClosingUntil > 0 && now > this.worldBookClosingUntil) ||
          (!this.pendingOpen &&
            now - this.pendingWorldBook.openedAt > WORLD_SESSION_MAX_MS))
      ) {
        this.pendingWorldBook = null;
        this.worldBookClosingUntil = 0;
      }
    }

    const pending = this.pendingOpen;
    if (!pending) return;

    if (!this.isConnected() || this.isDisabled() || this.isBlockedByDeathState()) {
      this.pendingOpen = null;
      return;
    }

    if (now - pending.requestedAt > OPEN_TIMEOUT_MS) {
      this.pendingOpen = null;
      return;
    }

    if (this.sp.Ui.isMenuOpen("Book Menu" as Menu)) {
      this.pendingOpen = null;
      return;
    }

    if (
      this.sp.storage.aetheriusUiFocused === true ||
      this.sp.browser.isFocused()
    ) {
      if (!pending.releaseFocusSent) {
        this.sp.storage[INVENTORY_CLOSE_KEY] = true;
        pending.releaseFocusSent = true;
      }
      return;
    }

    if (BLOCKING_MENUS.some((m) => this.sp.Ui.isMenuOpen(m as Menu))) {
      return;
    }

    const player = this.sp.Game.getPlayer();
    if (!player) return;

    this.pendingOpen = null;

    if (pending.customText && pending.customText.length > CHUNK_CHAR_LIMIT) {
      const modToken = `c${Date.now().toString(36)}${(++this.modChunkSeq).toString(36)}`;
      const total = Math.ceil(pending.customText.length / CHUNK_CHAR_LIMIT);
      for (let i = 0; i < total; i++) {
        const chunk = pending.customText.slice(
          i * CHUNK_CHAR_LIMIT,
          (i + 1) * CHUNK_CHAR_LIMIT,
        );
        player.sendModEvent(
          CHUNK_MOD_EVENT,
          `${modToken}|${i}|${total}|${chunk}`,
          0,
        );
      }
      const refHex = pending.refId > 0 ? pending.refId.toString(16) : "0";
      player.sendModEvent(
        OPEN_MOD_EVENT,
        `${pending.baseId.toString(16)}|${refHex}|@chunk:${modToken}`,
        0,
      );
      return;
    }

    const payload = pending.customText
      ? `${pending.baseId.toString(16)}|${pending.refId > 0 ? pending.refId.toString(16) : "0"}|${pending.customText}`
      : pending.refId > 0
        ? `${pending.baseId.toString(16)}|${pending.refId.toString(16)}`
        : pending.baseId.toString(16);

    player.sendModEvent(OPEN_MOD_EVENT, payload, 0);
  }
}
