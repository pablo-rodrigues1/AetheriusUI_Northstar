import { Sp, CombinedController, ClientListener } from "./clientListener";
import { parseCustomPacket, sendCustomPacket } from "./customPacketUtil";

// Northstar (27/11): ficha do Character Menu nativo (docs/CHARACTER-MENU.md na Northstar).
// A AetheriusUIBridge avisa que o CharacterSheet abriu (AetheriusCharacter.Open); o pedido vai ao
// servidor (charactersheet:request), que responde com a ficha montada pelos adaptadores
// (aetheriusCharacterSheet). A ficha volta à bridge (AetheriusCharacter.Sheet), que escreve no menu.
const OPEN_EVENT = "AetheriusCharacter.Open";
const SHEET_EVENT = "AetheriusCharacter.Sheet";
const MAX_SHEET_BYTES = 16384;

export class CharacterSheetService extends ClientListener {
  private pendingSheet: string | null = null;

  constructor(private sp: Sp, private controller: CombinedController) {
    super();
    this.controller.on("modEvent", (e: { eventName: string }) => {
      if (e.eventName === OPEN_EVENT) sendCustomPacket(this.controller, { type: "charactersheet:request" });
    });
    this.controller.emitter.on("customPacketMessage", (e: any) => this.onCustomPacket(e));
    this.controller.on("update", () => this.flush());
  }

  private onCustomPacket(event: any): void {
    const dump = event?.message?.contentJsonDump;
    if (typeof dump !== "string" || !dump.includes("aetheriusCharacterSheet") || dump.length > MAX_SHEET_BYTES) return;
    const content = parseCustomPacket(event);
    if (content?.customPacketType !== "aetheriusCharacterSheet") return;
    this.pendingSheet = dump;
  }

  // Mod event só no update (fora dele as funções do jogo podem lançar).
  private flush(): void {
    if (this.pendingSheet === null) return;
    const sheet = this.pendingSheet;
    this.pendingSheet = null;
    this.sp.Game.getPlayer()?.sendModEvent(SHEET_EVENT, sheet, 0);
  }
}
