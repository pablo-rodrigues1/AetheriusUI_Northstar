# Base CEF da Northstar (sem Meridian e sem Prisma)

Estado em 2026-11-28. A base CEF original (ADR-0037) não existe mais. Esta é a nova base: o `main` oficial (v0.51.0) **mais o `overlay/`**, com o Meridian removido. Os quatro repositórios AetheriusRP não foram tocados. A Sol (Codex) começou a migração e o Opus 5.5 a concluiu (tarefa `task_ec5be1ca9932`).

## Como montar

```sh
node tools/sync-overlay.mjs aplicar aetherius-client-main C:/Code/_deps/northstar-cef/aetherius-client-main
node tools/sync-overlay.mjs aplicar aetherius-server-main C:/Code/_deps/northstar-srv/aetherius-server-main
```

`aplicar` é um comando novo. Ele copia o oficial (sem `node_modules` e `.git`), põe o overlay por cima e apaga os arquivos listados em `overlay/.remover.json`. Ele se recusa a escrever dentro de `C:\Code\Aetherius - OFICIAL`. O `status` agora também lista as remoções.

**DLL** (testes ligados; o ambiente é o mesmo de `C:\Code\_deps\build-bridge.sh`, mudando só o `-S`):
```sh
cmake -S C:/Code/_deps/northstar-cef/aetherius-client-main/client/ui-core/native -B C:/Code/_deps/build-bridge-northstar \
  -G "Visual Studio 18 2026" -A x64 -DCMAKE_TOOLCHAIN_FILE=<vcpkg>/scripts/buildsystems/vcpkg.cmake \
  -DVCPKG_TARGET_TRIPLET=x64-windows-static-md -DCOMMONLIB_SOURCE_DIR=C:/Code/_deps/CommonLibVR -DBUILD_TESTING=ON
cmake --build C:/Code/_deps/build-bridge-northstar --config Release --parallel 8
ctest -C Release --test-dir C:/Code/_deps/build-bridge-northstar
```
**Cliente:** `npx webpack` em `northstar-cef/aetherius-client-main/client`. O ts-loader faz checagem de tipos.
**Pacote:** `node ui-core/scripts/package.cjs --bridge <dll> --cef-renderer <exe.hidden> --allow-unsigned-development` gera `build/dist/ui-core-mod` sem assinatura. O isolamento dos iframes exige o [renderer recompilado com o overlay](REVISAO-GEMINI-BASE-CEF-28-11.md#integração-do-renderer).

## Resultado (28/11)

| Item | Resultado |
|---|---|
| `AetheriusUIBridge.dll` completa (com `professions_native`, `character_sheet`, `political_map`) | ✅ compila sem o SDK do Meridian: `C:\Code\_deps\build-bridge-northstar\dist\Release\Data\SKSE\Plugins\AetheriusUIBridge.dll` (1.059.328 bytes). Log em `C:\Code\_deps\build-bridge-northstar-build.log` |
| ctest da bridge | ✅ 3/3 (CharacterPresentationPolicy, LocalizedPresentation, ColorblindMatrix) |
| `skymp5-client.js` (webpack + checagem de tipos) | ✅ `northstar-cef/aetherius-client-main/build/dist/client/Data/Platform/Plugins/skymp5-client.js` (2,88 MiB) |
| `ui-core-mod` | ✅ 287 arquivos, sem assinatura |
| `client/meridian/*.test.cjs` | 183 passam e 7 falham. **As mesmas 7 falham no oficial puro** (Teleport2, BrowserService/PTT/F6), então não há regressão |
| `client/tests/cef-host.test.cjs` | ✅ 1/1 |
| Profissões (servidor, base + overlay) | unit 38/42 e contrato 24/26. As falhas (`crafting-xp`, `domain`, `profession-workflows`, `world`, `governor`, `meridian-bridge`) são as mesmas do oficial puro (faltam dependências compiladas). `item-catalog-adapter` 4/4 |
| Ficha 6/6, mapa político 8/8, skyinventory lifecycle 15/15 | ✅ |

## O que foi trocado

### Transporte e views (nativo)
| Antes (Meridian) | Agora (CEF do Skyrim Platform) | Onde |
|---|---|---|
| `MeridianUIAPI/{View,Input,KeyboardMovement,RenderLayer,NifView}DllLoader.h`, `IViewAPI`/`ViewHandle` | camada `Aetherius::Host` (views `Main`, `Hud`, `Loading`, `Chargen`) | `ui-core/native/src/host.h`, `host.cpp`; uso em `main.cpp:30`, `main.cpp:1294-1299`, `main.cpp:1359-1361` |
| SDK em `referencias/repositories/MeridianUI` (`MERIDIAN_SOURCE_DIR`) | não existe mais; o alvo compila `host.cpp`, `professions_native.cpp`, `character_sheet.cpp` e `political_map.cpp` | `ui-core/native/CMakeLists.txt:24` |
| — | a bridge fala com o SP pelos exports `SkyrimPlatform_IpcSubscribe`/`SkyrimPlatform_IpcSend` (o `SkyrimPlatform.dll` precisa estar carregado; sem ele, log de erro e telas nativas) | `host.cpp:98-104` (bloco `GetModuleHandleW(L"SkyrimPlatform.dll")`) |
| — | o cliente recebe o evento `ipcMessage`, cria iframes por view e repassa `create/focus/exec/visible` para a página do SP | `src/services/services/aetheriusHostService.ts:19-57`, `client/aetherius-host.js`, `client/bootstrap.js` (`front-loaded` e atalhos Esc/F1/F2/F6) |
| `Data/MeridianUI/aetheriusui` | `Data/Platform/UI/aetheriusui` | `CMakeLists.txt` (staging), `ui-core/scripts/package.cjs` |
| `BackendName=meridian` | `BackendName=tilted` (CEF do próprio SP, igual ao mod `AETHERIUS - SKYRIM PLATFORM CEF`) | `client/meridian/SkyrimPlatform.ini:6`; teste em `client/meridian/config.test.cjs` |

### Cliente TS
- `index.ts`: sai `MeridianDiagnosticsService` (lia `MeridianUI.log`/`.ini`) e `FrontHotReloadService` (era só para a origem remota do Meridian); entram `AetheriusHostService`, `ProfessionNativeService`, `CharacterSheetService` e `PoliticalMapService`.
- Foco: `sp.storage.aetheriusUiFocused` publicado por `aetheriusHostService.ts:54` (substitui `MeridianUI_FocusMenu`, que os gamemodes já leem pelo overlay da Fase 1). `browserService.ts`, `emoteControl.ts`, `uiSoundService.ts`, `uiSoundScript.ts`, `Voiptoggleservice.ts`, `helmetToggleService.ts`, `bookReaderService.ts`, `aetheriusDiagnosticsService.ts`, `events.ts` e `supernaturalHud.ts` trocam as checagens de backend/menu do Meridian por `sp.browser` e pelo flag.
- Frontend: `shell.js`, `native-presentation.js`, `ui-sounds.js`, `chargen.*`, `hud.html`, `loading.html`, `index.html` e `client/index.html` usam `window.skyrimPlatform.sendMessage` e os comandos expostos por `aetherius-host.js`.

### Preview 3D removido (regra do dev, sem substituto)
Itens só têm o preview **vanilla** do jogo.
| O quê | Onde |
|---|---|
| `g_nif`, `g_preview`, `g_previewToken(s)`, surface `inventory-preview`, ações `previewShow/Rect/Camera/Status/Hide/Clear` | `main.cpp`: tudo removido; qualquer ação visual desconhecida responde `unsupported` (`main.cpp:721`) |
| `preview_policy.h`, `tests/native-preview-policy.test.cpp` (e `native-movement.test.cpp`, que dependia do SDK) | `overlay/.remover.json`; alvos tirados do `CMakeLists.txt` |
| `window.AetheriusInventoryPreview` | vira stub inerte, que não envia nenhuma ação (`native-presentation.js:56`). Os módulos CEF de inventário/baú **não foram alterados** (regra do AGENTS); eles já mostram "Modelo não suportado." sem token |
| `previewToken` do baú | `containerControl.ts` (campo e tipo `Item`) |
| `previewToken` do inventário no servidor | `server/ts/systems/aetheriusInventoryService.ts` (`itemDetails` e linha de item) e `aetheriusInventoryReadModel.ts` |
| Botão "Visualizar Item" (tecla L) e `workshopPreviewToken` nas bancadas | `professions-module.js:406` (cliente) e a cópia em `server/gameplay/professions/integration/ui/modules/professions/professions-module.js:399` |
| Ação `workshopPreviewToken` no servidor | `gamemode/professions/world.cjs` e `gameplay/professions/integration/host/world.cjs` (validação, lista `known` em `:819` e handler), `server/ts/systems/aetheriusUiSystem.ts:125`; testes `item-catalog-adapter.test.cjs` (agora espera recusa) e `meridian-ui.test.cjs` (o teste do preview saiu e o da forja verifica que não há botão) |

### Servidor/empacotamento (nomes)
`class-system/package.json` (`package:cef`), `scripts/package-meridian.cjs` (gera para `Platform/UI`, nas duas cópias) e `professions/scripts/build-entrega.mjs` (espelha para `Platform/UI/aetheriusui`). O nome do arquivo `package-meridian.cjs` foi mantido para não quebrar referências.

### Linhas "Northstar" preservadas
`professions_native`, `character_sheet`, `political_map` (compilam dentro da DLL), os serviços TS correspondentes no `index.ts`, `MeridianUI_FocusMenu` → `sp.storage.aetheriusUiFocused` e o roteamento Tween (`AetheriusTween_*`, `main.cpp:1178-1251`, `tweenoptions/*.json`).

### Números uint32 no `skyrimPlatform.sendMessage` (renderer, 28/11)
No CEF 108, `CefV8Value::IsInt()` também é verdadeiro para valores uint32, e `GetIntValue()` os reinterpreta como int32. O `OverlayV8Handler::ConvertValue` oficial testava `IsInt()` primeiro. Por isso, todo número de 2^31 a 2^32-1 vindo do CEF chegava negativo ao cliente. O ator `0xFF000000` virava `-16777216`, e o painel F7 recusava toda ação com alvo ("Selecione novamente o jogador", `protocol.cjs:39`). Em produção o painel ainda usa o Meridian, então o bug só aparece na base CEF. Correção: `overlay/aetherius-server-main/skyrim-platform/src/tilted/ui_process/OverlayV8Handler.cpp`. Agora só inteiros que cabem em int32 vão como `INT`; o resto vai como `DOUBLE`. Sonda em `C:\Code\_deps\northstar-cef\u32probe` (`antes.log`/`depois.log`). Para rodá-la, o `NorthstarU32Probe.exe` precisa estar na pasta `Release` do CEF, junto com o renderer.

## Diferenças de comportamento (testar em jogo)
1. **Sem atalho de controle (LB+Start)** para abrir a UI: era `Meridian Input::RegisterShortcut`. Abertura por TAB/Tween e pelos atalhos de teclado do cliente.
2. **Personagem parado com a UI aberta:** o Meridian `KeyboardMovement` bloqueava andar/pular por baixo do menu. Agora vale o foco do CEF (`sp.browser.setFocused`), que captura o teclado. Confirmar em jogo que SkyParkour, DMK e BFCO não disparam.
3. **Pausa:** o Meridian focava em modo `Unpaused`. O CEF do SP também não pausa o jogo, mas confirmar.
4. **HUD/loading:** viram iframes na página única do SP (camadas hud 10, main 20, chargen 30, loading 40). Não há mais limite de 30 fps por view nem textura compartilhada.
5. **Hot reload remoto** e diagnóstico do Meridian (`aetheriusDiagMeridian`) deixam de existir. O handler em `phase0-basic.js` fica inofensivo.
6. **Preview 3D:** removido (item anterior).

## Menus sem Meridian: fallback / aviso ao dev
- **Prévia 3D de itens** (inventário CEF, baú, bancadas de profissões): **não funciona e não terá substituto**, por decisão do dev. Fica só o preview vanilla.
- Nenhum outro menu depende de recurso exclusivo do Meridian. Todos os menus CEF continuam em CEF, agora no navegador do SP.

## Pendências
- **Teste em jogo**, com `AETHERIUS - SKYRIM PLATFORM CEF` ativo, Meridian/Prisma/`MERIDIAN - COMPATIBILIDADE` desativados e `ui-core-mod` + gamemode do overlay. Ver os itens 1 a 4 acima e a lista "Teste em lote" do `RETOMADA.md`.
- O modpack não foi alterado nesta tarefa (nada exigiu isso).
- Assinatura do pacote (`signtool`/certificado) antes de qualquer distribuição.
- `server/ts` (inventário) não teve a checagem de tipos rodada aqui, porque não há `node_modules` do servidor. A mudança só remove uma propriedade.
- Comentários e nomes legados ("meridian" em `client/meridian/`, `meridian-bridge.cjs`, `meridian-ui.test.cjs`) continuam como estão: são só nomes, sem uso funcional.

### Repetição de teclas após perda de foco (28/11)

O listener do Skyrim Platform registrava teclas em `vkCodeDownDur` somente enquanto o browser tinha foco; se o foco saísse antes do keyup, a posição permanecia registrada e `OnUpdate` continuava a enviar caracteres a cada quadro, inclusive sem foco. Isso explica a repetição de espaço ao voltar para um campo, embora o cenário ainda precise de confirmação em jogo. `BridgeService.ts` apenas repassa `aetherius-admin:focus` a `browser.setFocused`, e o painel ADM corresponde ao oficial.

**Atenção: a tentativa anterior de corrigir e recompilar `SkyrimPlatformImpl.dll` causou crash na inicialização e foi revertida.** O crash reportou `BS::thread_pool<0>::submit_task` na DLL reconstruída; não distribuir o binário `SkyrimPlatformImpl.terra-crash.dll`, nem adicionar essa DLL ao pacote. A alteração nativa anterior foi removida do overlay; houseCARL confirmou que a DLL original do mod `AETHERIUS - SKYRIM PLATFORM CEF` volta a vencer.

A mitigação fica em `aetherius-host.js`, carregado na página principal e nas views isoladas: em campos editáveis, descarta um espaço entregue sem keydown correspondente no mesmo campo desde que recebeu foco; keyup, mudança de campo ou perda de foco limpam o estado. Espaços legítimos e sua repetição mantêm-se quando há keydown. Se um keyup for perdido enquanto o mesmo campo continuar focado, o caso ainda pode persistir.

O arquivo JavaScript é estático, sem webpack ou DLL para esta mudança, e foi instalado no mod `AETHERIUS - NORTHSTAR UI CORE CEF TESTE` (SHA-256 `322BA9CFBC30F5A1779DFBE63B5943041B293F7BBE1B00CFDE44924B1553074A`); backup do anterior em `C:/modOrganizer/_backup-northstar-20261128-adm-space-web/app.js`. A sonda em Chromium verificou caracteres sem keydown, repetição legítima, keyup, troca de campo e letras; CEF 108 e o jogo não foram validados. Retestar a inicialização, F7/Item autorizado e outros campos, espaço e Backspace digitados e segurados, mudança de foco, colagem, chat e demais menus.
