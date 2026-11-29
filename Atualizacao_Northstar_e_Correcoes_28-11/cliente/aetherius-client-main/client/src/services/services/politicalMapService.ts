import { Sp, CombinedController, ClientListener } from "./clientListener";
import { parseCustomPacket, sendCustomPacket } from "./customPacketUtil";

const EVENT_PREFIX = "AetheriusPoliticalMap.";
const MAX_PACKET = 16384;

export class PoliticalMapService extends ClientListener {
  private snapshot: string | null = null;
  private announcements: string[] = [];
  private revision = -1;
  private nextAnnouncement = 0;
  private resetPending = false;

  constructor(private sp: Sp, private controller: CombinedController) {
    super();
    const reset = () => {
      this.snapshot = null;
      this.announcements.length = 0;
      this.revision = -1;
      this.nextAnnouncement = 0;
      this.resetPending = true;
    };
    controller.emitter.on("connectionDisconnect", reset);
    controller.emitter.on("connectionAccepted", reset);
    controller.emitter.on("connectionFailed", reset);
    controller.emitter.on("connectionDenied", reset);
    controller.on("modEvent", (event: { eventName: string }) => {
      if (event.eventName === EVENT_PREFIX + "Open") {
        sendCustomPacket(controller, { type: "politicalmap:request" });
      }
    });
    controller.emitter.on("customPacketMessage", event => {
      const dump = event?.message?.contentJsonDump;
      if (typeof dump !== "string" || dump.length > MAX_PACKET ||
          (!dump.includes("aetheriusPoliticalMap") && !dump.includes("aetheriusWarAnnouncement"))) return;
      const data = parseCustomPacket(event);
      if (!data) return;
      if (data.customPacketType === "aetheriusPoliticalMap" && typeof data.rev === "number" &&
          Number.isSafeInteger(data.rev) && data.rev >= 0 && data.rev >= this.revision &&
          Array.isArray(data.holds) && data.holds.length === 9 && Array.isArray(data.wars)) {
        this.revision = data.rev;
        this.snapshot = dump;
      } else if (data.customPacketType === "aetheriusWarAnnouncement" && typeof data.text === "string" &&
                 data.text.length > 0 && data.text.length <= 240) {
        this.announcements.push(data.text);
      }
    });
    controller.on("update", () => this.flush());
  }

  private flush(): void {
    if (!this.resetPending && this.snapshot === null && !this.announcements.length) return;
    const player = this.sp.Game.getPlayer();
    if (!player) return;
    if (this.resetPending) {
      this.resetPending = false;
      player.sendModEvent(EVENT_PREFIX + "Clear", "", 0);
    }
    if (this.snapshot !== null) {
      const snapshot = this.snapshot;
      this.snapshot = null;
      player.sendModEvent(EVENT_PREFIX + "Snapshot", snapshot, 0);
    }
    const now = Date.now();
    if (this.announcements.length && now >= this.nextAnnouncement &&
        !this.sp.Utility.isInMenuMode() && !this.sp.Ui.isMenuOpen("Loading Menu")) {
      const announcement = this.announcements.shift()!;
      player.sendModEvent(EVENT_PREFIX + "Announce", announcement, 0);
      this.nextAnnouncement = now + 4000;
    }
  }
}
