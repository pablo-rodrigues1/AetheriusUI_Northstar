# Correções do oficial a acompanhar

A Northstar é construída sobre o snapshot local com a migração para o CEF do Skyrim Platform (ADR-0037, 26–27/11), que **ainda não está no GitHub**. Enquanto isso, o oficial (`main`, que roda na VPS) recebe correções de bugs. Regra:

- **Correção fora da interface** que toca um arquivo do overlay → trazer para o overlay na hora.
- **Correção fora da interface** em arquivo que não está no overlay → nada a fazer agora; ela entra quando a Northstar for integrada ao oficial. Fica listada abaixo para conferência.
- **Correção de interface** → avaliar à luz do modelo Northstar (nativo + Tween); não copiar o modelo antigo (radial CEF/Meridian).

Como verificar: `node tools/sync-overlay.mjs status` (drift nos arquivos do overlay) e o histórico de commits de `AetheriusRP/aetherius-client` e `aetherius-server`. Depois de revisar um drift: `node tools/sync-overlay.mjs aceitar <arquivo>`.

## Revisão de 27/11 (client e server v0.51.0, commits desde 26/11 12:00)

### Tocam arquivos do overlay
| Commit | Arquivo | Decisão |
|---|---|---|
| `51f19610` Curtidor: retorno visual do couro | `professions-module.css` | Já estava na base do overlay. Nada a fazer. |
| `1d4c5fa6` Forma de fera: bloqueia só inventário e feitiços | `shell.js`, `main.cpp` | **Interface, modelo antigo** (TAB abre o radial CEF). Não copiado. Ver "Adaptar à Northstar". |

Os outros drifts (`theme.css`, `page-theme.css`, `aetheriusHostService.ts` removidos; `modlist.txt`, `shell.js`, `nativeMapControl.ts` alterados) vêm da diferença entre o `main` (Meridian) e a base da migração. Não são correções. Foram aceitos como revisados.

### Correções fora da interface, em arquivos fora do overlay (portar na integração)
| Commit | Repositório | Assunto | Arquivos |
|---|---|---|---|
| `f5e6c837` | client | Vampiro: remove `Actor.ChangeHeadPart` no jogador (crash ao virar vampiro) | `src/sync/appearance.ts` |
| `cdd38774` | client | T-pose ao voltar da 1ª pessoa | `src/view/formView.ts` |
| `7d6cf5fe` | client | Lobisomem/Lorde remoto deslizando (runMode pelo Speed do grafo) | `src/sync/movementGet.ts` |
| `3b6f5bc7` | client | Crash no ritual da bruxa: runa ARTO | `ui-core/native/src/main.cpp` |
| `f0fd47ab` | client | Comida/poções: duração na descrição do efeito | `ui-core/native/src/main.cpp` |
| `38b4d885` | client | Hotfix v0.50.1: login travado (reset do HUD do sobrenatural no tick) | (ver commit) |
| `5dadb949`, `1ce06a11`, `7d975995` | client | Pacotão 26/11 (bridge): runa ARTO, Visualizar Item, filtro das feras, sons no motor | `main.cpp` e outros |
| `578418ec`, `6dde1afc` | server | Forçar transformação (staff) ignora e não grava o cooldown | gamemode |
| `099c593b`, `2b1bfe4b` | server/client | Painel ADM: tier de refino na entrega de itens | admin-panel |
| `594d9b84`, `362cd22f`, `4ac966f1`, `17780022`, `ccb486a4` | server | `security-manifest.json`: novas DLLs da bridge e `steam_api64.dll` | `config/security-manifest.json` |

**Atenção ao `main.cpp`:** a bridge da Northstar (com o host CEF da migração) e a do `main` (Meridian) divergem. As correções nativas acima (runa ARTO, duração da comida, sons no motor, forma de fera) precisam ser **portadas à mão** para a bridge da Northstar na integração, não copiadas.

## Adaptar à Northstar (interface)
- **Forma de fera (`1d4c5fa6`):** a regra de jogo é bloquear só o inventário e os feitiços, deixando TAB, mapa e favoritos livres. Na Northstar esses menus são nativos. Na base da migração, o `MenuSink` fecha o `InventoryMenu` **e o `TweenMenu`** na forma de fera, bloqueando o TAB. A adaptação é fechar `InventoryMenu` e `MagicMenu` e deixar `TweenMenu`, `MapMenu` e `FavoritesMenu` abrirem. Isso exige o `main.cpp` no overlay, e por isso **aguarda o dev** (a diretriz é não mexer em inventário, magias e favoritos).
