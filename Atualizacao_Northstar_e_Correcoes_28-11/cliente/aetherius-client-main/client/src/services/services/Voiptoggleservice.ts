import { Sp, CombinedController, ClientListener } from "./clientListener";
import { BridgeService } from "./BridgeService";
import { keybind } from "../../aetherius/keybinds";

// Scan code DirectInput da tecla de voz (V por padrão; remapeável no launcher).
const VOIP_SHORTCUT_KEY = keybind("voice");

// Segurar-pra-falar: fala enquanto V estiver pressionada. Só as bordas
// (apertou/soltou) viram mensagem. O serviço de teclado emite quando muda
// a quantidade de teclas; foco precisa ser observado independentemente.
export class VoipToggleService extends ClientListener {
    constructor(private sp: Sp, private controller: CombinedController) {
        super();

        // Aetherius: a UI Core é outra view do CEF; com ela aberta
        // sp.browser.isFocused() é false (o browserService tira o foco do chat),
        // então o foco dela precisa ser acompanhado à parte.
        this.controller.emitter.on("aetheriusUiFocusChanged", (focused: boolean) => {
            this.coreFocused = focused;
            if (focused && this.wasDown) {
                this.controller.lookupListener(BridgeService).setPushToTalk(false);
                this.wasDown = false;
            }
        });
        this.controller.emitter.on("queryKeyCodeBindings", (e: any) => {
            // A focused CEF view owns text input. Typing V must not open
            // the microphone; acquiring focus releases an ongoing PTT press.
            const isDown: boolean = !this.coreFocused && !this.sp.browser.isFocused() && e.isDown([VOIP_SHORTCUT_KEY]);

            if (isDown !== this.wasDown) {
                this.controller.lookupListener(BridgeService).setPushToTalk(isDown);
            }
            this.wasDown = isDown;
        });
        this.controller.on("tick", () => {
            if (this.wasDown && this.sp.browser.isFocused()) {
                this.controller.lookupListener(BridgeService).setPushToTalk(false);
                this.wasDown = false;
            }
        });
    }

    private wasDown = false;
    private coreFocused = false;
}
