import { Armor, Game, Ui, Utility } from "skyrimPlatform";
import { ClientListener, CombinedController, Sp } from "./clientListener";
import { keybind } from "../../aetherius/keybinds";

// Aetherius (12/11): tecla do elmo (N por padrão, remapeável no launcher). Tira o elmo/capuz e
// põe de volta de verdade (unequip/equip): o SkyMP sincroniza o equipamento, então todos veem e
// o servidor salva. O Helmet Toggle 2 só esconderia na tela de quem aperta.
// Guarda o FormID numérico (objeto do SkyrimPlatform só vale no frame em que foi criado) em
// sp.storage, para sobreviver a recarregar o script.
const HEAD_SLOTS = [0x1, 0x2]; // 30 Head, 31 Hair (capuzes)
const STORAGE_KEY = "aetheriusHelmetToggle";
const COOLDOWN_MS = 600;
const BLOCKING_MENUS = ["Console", "Loading Menu", "Main Menu", "RaceSex Menu"];

export class HelmetToggleService extends ClientListener {
  private keyDown = false;
  private lastToggle = 0;

  constructor(private sp: Sp, private controller: CombinedController) {
    super();
    this.controller.on("update", () => this.onUpdate());
  }

  private onUpdate() {
    let down = false;
    try { down = this.sp.Input.isKeyPressed(keybind("helmet")); } catch { return; }
    const pressed = down && !this.keyDown;
    this.keyDown = down;
    if (!pressed || Date.now() - this.lastToggle < COOLDOWN_MS) return;
    try {
      if (this.sp.storage.aetheriusUiFocused === true || this.sp.browser.isFocused() || Utility.isInMenuMode() || BLOCKING_MENUS.some((menu) => Ui.isMenuOpen(menu))) return;
      const phase = (this.sp.storage["skyDeathInputState"] as { phase?: string } | undefined)?.phase;
      if (phase === "DOWNED" || phase === "GHOST") return;
      const player = Game.getPlayer();
      if (!player || player.isDead() || !player.is3DLoaded()) return;
      this.lastToggle = Date.now();

      const worn = HEAD_SLOTS.map((slot) => Armor.from(player.getWornForm(slot))).find((armor) => !!armor);
      if (worn) {
        this.sp.storage[STORAGE_KEY] = worn.getFormID();
        player.unequipItem(worn, false, true);
        return;
      }
      const remembered = this.sp.storage[STORAGE_KEY];
      if (typeof remembered !== "number") return;
      const armor = Armor.from(Game.getFormEx(remembered));
      if (!armor || player.getItemCount(armor) <= 0) {
        this.sp.storage[STORAGE_KEY] = undefined;
        return;
      }
      player.equipItem(armor, false, true);
    } catch (error) {
      this.sp.printConsole(`[elmo] ${String(error)}`);
    }
  }
}
