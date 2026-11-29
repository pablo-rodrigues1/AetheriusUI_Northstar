import { MsgType } from "../../messages";
import { remoteIdToLocalId } from "../../view/worldViewMisc";
import { Sp, CombinedController, ClientListener } from "./clientListener";

// Northstar (27/11): ponte das profissões (docs/PROFISSOES-PONTE.md na Northstar).
// 1. O servidor manda o catálogo da profissão até o grau do jogador em partes (aetheriusProfessionNative).
//    Cada parte vai à AetheriusUIBridge (mod event AetheriusProfessions.Catalog), que monta as receitas do
//    menu de criação nativo. Só após AetheriusProfessions.Ready a estação é ativada de novo.
// 2. A bridge intercepta "Criar" e avisa a escolha (AetheriusProfessions.Selected); aqui ela vira o mesmo
//    aetheriusProfessionOpen que o servidor manda, com recipeId: a oficina CEF abre com a receita escolhida.
// O servidor continua dono de tudo: grau, materiais e entrega são validados no craftingWorkshopBegin.
const CATALOG_EVENT = "AetheriusProfessions.Catalog";
const CATALOG_DONE_EVENT = "AetheriusProfessions.CatalogDone";
const READY_EVENT = "AetheriusProfessions.Ready";
const SELECTED_EVENT = "AetheriusProfessions.Selected";
const MAX_PARTS = 64;
const MAX_PART_BYTES = 32768;
const READY_TIMEOUT_MS = 4000;
const PROFESSIONS = ["blacksmith", "cook", "tanner", "tailor", "artificer"];

type Pending = { target: number; profession: string; total: number; parts: string[]; received: number; pose?: string };
type AwaitingReady = { id: string; target: number; pose?: string; until: number; ready: boolean };

export class ProfessionNativeService extends ClientListener {
  private pending: Pending | null = null;
  private awaitingReady: AwaitingReady | null = null;
  private requestSequence = 0;
  private lastPose: string | undefined;

  constructor(private sp: Sp, private controller: CombinedController) {
    super();
    this.controller.emitter.on("customPacketMessage", (e: any) => this.onCustomPacket(e));
    this.controller.on("modEvent", (e: { eventName: string; strArg: string; numArg: number }) => this.onModEvent(e));
    this.controller.on("update", () => this.flush());
  }

  private onCustomPacket(event: any): void {
    const dump = event?.message?.contentJsonDump;
    if (typeof dump !== "string" || dump.length > MAX_PART_BYTES || !dump.includes("aetheriusProfessionNative")) return;
    let content: Record<string, unknown>;
    try {
      content = JSON.parse(dump);
    } catch {
      return;
    }
    if (content.customPacketType !== "aetheriusProfessionNative") return;
    const { profession, target, seq, total, station, pose } = content;
    if (typeof profession !== "string" || !PROFESSIONS.includes(profession)) return;
    if (typeof station !== "string" || !station) return;
    if (typeof target !== "number" || !Number.isSafeInteger(target)) return;
    if (typeof seq !== "number" || typeof total !== "number" || !Number.isInteger(seq) || !Number.isInteger(total)) return;
    if (total < 1 || total > MAX_PARTS || seq < 0 || seq >= total) return;
    if (!this.pending || this.pending.target !== target || this.pending.profession !== profession || this.pending.total !== total || seq === 0) {
      this.awaitingReady = null;
      this.pending = { target, profession, total, parts: new Array(total).fill(""), received: 0,
        pose: typeof pose === "string" ? pose : undefined };
    }
    if (!this.pending.parts[seq]) {
      this.pending.parts[seq] = dump;
      this.pending.received++;
    }
  }

  // Mod events e ativação só no update (fora dele as funções do jogo podem lançar).
  private flush(): void {
    const p = this.pending;
    if (p && p.received === p.total) {
      this.pending = null;
      const player = this.sp.Game.getPlayer();
      if (!player) return;
      const id = String(++this.requestSequence);
      this.awaitingReady = { id, target: p.target, pose: p.pose, until: Date.now() + READY_TIMEOUT_MS, ready: false };
      p.parts.forEach((part, seq) => player.sendModEvent(CATALOG_EVENT, part, seq));
      player.sendModEvent(CATALOG_DONE_EVENT, id, p.total);
      return;
    }
    const request = this.awaitingReady;
    if (!request) return;
    if (Date.now() >= request.until) {
      this.awaitingReady = null;
      return;
    }
    if (request.ready) {
      this.awaitingReady = null;
      const refr = this.sp.ObjectReference.from(this.sp.Game.getFormEx(remoteIdToLocalId(request.target)));
      const player = this.sp.Game.getPlayer();
      // 2ª ativação: o servidor deixa passar e o jogo abre o Crafting Menu da estação.
      if (refr && player) {
        this.lastPose = request.pose;
        refr.activate(player, false);
      }
    }
  }

  private onModEvent(event: { eventName: string; strArg: string; numArg: number }): void {
    if (event.eventName === READY_EVENT) {
      const request = this.awaitingReady;
      if (request && event.strArg === request.id) request.ready = true;
      return;
    }
    if (event.eventName !== SELECTED_EVENT) return;
    let selected: Record<string, unknown>;
    try {
      selected = JSON.parse(event.strArg);
    } catch {
      return;
    }
    const { profession, recipeId } = selected;
    if (typeof profession !== "string" || !PROFESSIONS.includes(profession)) return;
    if (typeof recipeId !== "string" || !recipeId || recipeId.length > 160) return;
    const content = { customPacketType: "aetheriusProfessionOpen", profession, recipeId, ...(this.lastPose ? { pose: this.lastPose } : {}) };
    this.controller.emitter.emit("customPacketMessage", {
      message: { t: MsgType.CustomPacket, contentJsonDump: JSON.stringify(content) },
    } as any);
  }
}
