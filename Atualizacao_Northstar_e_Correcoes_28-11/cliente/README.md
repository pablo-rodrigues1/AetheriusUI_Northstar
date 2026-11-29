# Cliente (`aetherius-client`)

- `client/src/`: `skymp5-client` em TypeScript. Serviços novos: `aetheriusHostService.ts` (host CEF por IPC), `professionNativeService.ts`, `characterSheetService.ts` e `politicalMapService.ts`. Os serviços existentes trocam o foco do Meridian por `sp.storage.aetheriusUiFocused`. `meridianDiagnosticsService.ts` é removido.
- `client/aetherius-host.js`, `client/bootstrap.js`, `client/index.html`: página do Skyrim Platform, que cria um iframe por view e repassa `create/focus/exec/visible`.
- `client/ui-core/frontend/`: shell, HUD, loading, chargen, tema Norden (`theme.css`, `components.css`, `styles.css`) e `isolation.html`.
- `client/ui-core/modules/`: módulos CEF (Classe, Sobrenatural, Profissões/oficinas, Casas, Grupo, Loja). Inventário, magias e favoritos **não** foram alterados: são nativos (SkyUI/Norden).
- `client/ui-core/tweenoptions/`: botões do TAB (Tween Menu Overhaul) que abrem os módulos CEF (`AetheriusTween_*`).
- `client/ui-core/scripts/`: empacotador `package.cjs` (gera o `ui-core-mod` com bridge e renderer), `sign-release.ps1` e `diagnose-cef.ps1`.
- `client/admin-panel/`: painel F7 (espaço repetido no campo "Motivo" corrigido; visual Norden).
- `client/residences/style.css`, `client/page-theme.css`: visual Norden das telas injetadas pelo servidor.

Lista completa, motivo de cada arquivo e patches: seção `cliente` do [`ARQUIVOS.md`](../ARQUIVOS.md).
