# Matriz de menus — destino na Northstar

Fonte: `client/ui-core/modules.json`, `tweenoptions/*.json` e `ui-core/swf/src` (já existem `class.as`, `supernatural.as` e `kit.as`).
Os botões do TAB disparam eventos Papyrus (`AetheriusTween_*`) definidos em `tweenoptions/*.json`.

Destinos:
- **N** = menu nativo do Skyrim (com os reskins do pacote);
- **S** = SWF próprio Aetherius (pipeline `ui-core/swf`);
- **C** = continua em CEF. Precisa justificativa e aviso ao desenvolvedor.

| Menu (slot) | Hoje | Destino | Base nativa / mod | Botão no TAB | Complexidade | Executor | Observações |
|---|---|---|---|---|---|---|---|
| Inventário + Favoritos (4) | CEF | **N** | InventoryMenu/FavoritesMenu (SkyUI) + Norden + LoreBox + Show Player In Menus | nativo (Itens) | Alta | Sol | Obrigatório. Módulo CEF não é usado nem alterado. Autoridade no servidor (`skyinventory`). Fase 5. |
| Magias (2) | CEF | **N** | MagicMenu (SkyUI) + Norden + LoreBox | nativo (Magia) | Alta | Sol | Obrigatório. Módulo CEF não é usado nem alterado. Categorias de escola em `docs/spell-school-categories.md` (client). Fase 5. |
| Mapa (6) | CEF | **N** | MapMenu + Map Menu Extension + Compass Navigation Overhaul | nativo (Mapa) | Média | Terra | Marcadores de casas/grupo vêm do servidor. |
| Personagem (0) | CEF | **N** | StatsMenu + Character Menu SE | Personagem | Média-alta | Sol | Integração cruzada: classe, sobrenatural, guilda, profissões. |
| Classe (1) | CEF | **S** | `swf/src/class.as` (já existe) | CLASSE | Média | Terra | Também alimenta o Character Menu. |
| Sobrenatural (8) | CEF | **S** (tela de ritual: C?) | `swf/src/supernatural.as` (já existe) | Sobrenatural | Alta | Sol | A tela de ritual (`ritual-screen`) tem animações pesadas e pode ficar em CEF. Avaliar. |
| Grupo (3) | CEF | **S** | novo SWF | Grupo | Média | Terra | Lista + convites; dados do servidor. |
| Loja (11) | CEF | **N** | BarterMenu | Loja | Alta | Sol | Preço e estoque decididos pelo servidor. Se o BarterMenu não comportar o catálogo, usar SWF. |
| Casa (10) | CEF | **S** ou **N** | ContainerMenu para baú; SWF para gestão | Casa | Média | Terra | Divisão: armazenamento nativo, gestão (compra/permissões) em SWF. |
| Profissões (7) | CEF | **C** (provável) | — | Profissões | Alta | Sol | Muitos subpainéis (alquimia, oficina). Candidato a ficar em CEF. Avaliar na Fase 6. |
| HUD | CEF | **N** | SkyHUD + Infinity UI + Compass | — | Média | Terra | Sobrevivência (`survival-hud.js`) vira widget SWF/SkyHUD. |
| Loading | CEF | **N** | LoadingMenu + AETHERIUS - MENU E LOGO | — | Baixa | Luna | |
| Chargen | CEF | **C** | — | — | Alta | — | Interface rica (raças, visuais). Ficará em CEF. **Avisar o desenvolvedor.** |
| Admin-panel | CEF | **C** | — | — | Alta | — | Ferramenta de staff, não precisa de performance nativa. **Avisar o desenvolvedor.** |
| Propriedades | CEF (`frontend/modules/properties`) | a avaliar | — | `aetherius-properties.json` | — | — | Levantar o escopo na Fase 6. |
| Radial (TAB) | CEF | **removido** | Tween Menu Overhaul | — | Média | Sol | Fase 4. |

Menus que permanecem em CEF (lista inicial para aviso): **Chargen, Admin-panel**, e provavelmente **Profissões** e a **tela de ritual sobrenatural**. A lista final fica em `docs/menus-cef-remanescentes.md` (Fase 6).
