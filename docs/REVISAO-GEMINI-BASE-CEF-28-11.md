# Revisão da base CEF — Gemini (28/11)

Revisão de `antigravity` (dispatch `ctx_feaa29e30c14`). Os 11 achados foram corrigidos no overlay. A validação em jogo está pendente.

Confirmado:
- (a) Não restou dependência do Meridian/Prisma em runtime (DLL, cliente TS, frontend, gamemode, `SkyrimPlatform.ini`, perfis Qualidade/Performance). Só o `server/config/security-manifest.json` precisará ser regenerado na release.
- (e) `meridian/*.test`: 183/190, com as mesmas 7 falhas do oficial puro (Teleport2 e 6 de `services.test.cjs` por `../../aetherius/keybinds`).

## Alto
1. **`aetherius-host.js:51` — sandbox do iframe.** `allow-scripts allow-same-origin` sem `allow-forms` quebra o convite de grupo (`party-module.js:24,42`). A combinação também não isola: o iframe alcança `window.parent.skyrimPlatform.sendMessage` e contorna a allowlist `commands[view]`.
2. **`aetherius-host.js:7-10` + `ui-sounds.js:121-127` — chargen mudo.** Todos os bridges são expostos a todos os iframes. No chargen, os sons saem por `aetheriusUiSend`, que é descartado por `commands.chargen` (`aetherius-host.js:30,90`).
3. **`aetherius-host.js:53` — z-index.** Os iframes (2147483510..2147483540) cobrem `#server-down`, `#access-revoked`, admin-panel e residences (`index.html:112,164,305`, `admin.css:7`, `residences/style.css:7`): pop-ups críticos ficam inclicáveis durante o chargen ou o loading.

## Médio
4. **`host.cpp:60-63`** — `Json::parse` de até 128 KiB sem limite de profundidade. Usar `ParseBounded`.
5. **`main.cpp:1289,1301`** — `op=="reset"` chama `Chargen::Close/Open` na game thread. Usar `AddUITask`.
6. **`bootstrap.js:12-17` + `aetheriusHostService.ts:23-28,32`** — `front-loaded` é enviado uma única vez. Se a página carregar antes do `sp.on('browserMessage')`, nenhuma view é criada. Falta handshake de recuperação.
7. **`aetheriusHostService.ts:52-58`** — `setFocused(false)` incondicional pode roubar o foco de outros donos da página. O travamento de movimento depende só de `setFocused(true)`: testar com SkyParkour, DMK, BFCO e gamepad.

## Baixo
8. `uiSoundScript.ts:22,230` vs `ui-sounds.js:20,228` — o texto "UI CEF" vs "UI Core" quebra `ui-sounds.browser.cjs:17`.
9. `professions-module.js:406,419-425` (e a cópia no servidor, `:399,412-418`) — `openPreview()` virou no-op, mas a tecla L continua capturada.
10. `server/gameplay/professions/scripts/build-entrega.mjs:264-266,309-311,336-343` — ainda reinjeta `workshopPreviewToken` e `previewToken`.
11. `host.cpp:128-134` — `Create()` não limpa `focused` (defensivo).

## Correções e evidências

Os caminhos de cliente são relativos a `overlay/aetherius-client-main/client`. Os caminhos de servidor são relativos a `overlay/aetherius-server-main`.

| # | Status | Arquivo e evidência |
|---|---|---|
| 1 | Corrigido | `aetherius-host.js:78,160,187`, `ui-core/frontend/isolation.html:5` e `skyrim-platform/src/tilted/ui_process/ProcessHandler.cpp:12`. O renderer injeta `skyrimPlatform` apenas no frame principal. O host aceita somente páginas `file:` e só cria as views depois de uma página de teste confirmar o isolamento DOM do pai e a ausência da API nativa no iframe. O Chromium trata os documentos `file:` como origens distintas para acesso ao DOM. O sandbox mantém `allow-same-origin` para carregar recursos locais e libera `allow-forms` apenas na view principal. O canal de mensagens vincula a porta à view e descarta comandos fora de `commands[view]`. O CEF 108 confirmou `SecurityError` na leitura de `parent.skyrimPlatform` e o envio do formulário real de grupo com contexto simulado. |
| 2 | Corrigido | `aetherius-host.js:11,18,23,195`. A view principal tem apenas os três métodos de UI, o chargen tem apenas `aetheriusChargen`, HUD e loading não recebem métodos de chamada. O CEF 108 recebeu `{type:"sound",sound:"confirm"}` pelo IPC do chargen. |
| 3 | Corrigido | `aetherius-host.js:37,162`. As views usam camadas 1010–1040, abaixo dos diálogos da página principal. O CEF 108 clicou nos cinco diálogos com chargen/loading visíveis. |
| 4 | Corrigido | `ui-core/native/src/host.cpp:59,64` e `ui-core/native/src/bounded_json.h:8`. O limite de 128 KiB continua e o parser compartilhado interrompe a leitura acima da profundidade 24. |
| 5 | Corrigido | `ui-core/native/src/main.cpp:1282`. O reset fecha o chargen, recria as views e reabre o chargen na mesma tarefa `AddUITask`. |
| 6 | Corrigido | `bootstrap.js:12` e `src/services/services/browserService.ts:102`. A página repete `front-loaded` até receber confirmação do seu identificador. O cliente confirma repetições e emite `browserWindowLoaded` uma vez por página. O teste perdeu o primeiro envio, recebeu a confirmação da página correta e observou a parada das tentativas. |
| 7 | Corrigido | `src/services/services/aetheriusHostService.ts:51,67,96` e `aetherius-host.js:146`. Só libera o foco adquirido pela view com o ID correspondente. A página precisa confirmar que o iframe ainda tinha o foco DOM quando fechou e que nenhum diálogo crítico está aberto. O cliente também respeita os donos de foco de SkySocial, SkyRobbery e SkyHouses. |
| 8 | Corrigido | `src/services/services/uiSoundScript.ts:22,230`. O texto injetado coincide com `ui-core/frontend/ui-sounds.js`. A comparação literal passou. |
| 9 | Corrigido | `ui-core/modules/professions/professions-module.js:397,1102,1636` e `server/gameplay/professions/integration/ui/modules/professions/professions-module.js:390,1036,1568`. As oficinas deixaram de capturar L e removeram os caminhos mortos do preview. `server/gameplay/professions/tests/contract/meridian-ui.test.cjs:597` cobre L durante um arraste. |
| 10 | Corrigido | `server/gameplay/professions/scripts/build-entrega.mjs:250,305,330`. A geração retira os campos/ação de preview do oficial atual e os modelos legados já geram o resultado sem esses campos. As três rotinas emitiram texto conferido contra os arquivos oficiais. O empacotamento integral parou antes das rotinas por falta de `artifacts/catalogs` no snapshot. |
| 11 | Corrigido | `ui-core/native/src/host.cpp:129`. `Create()` limpa a referência de foco antiga ao substituir a mesma view. |

## Saída dos builds e testes

Logs em `C:/Code/_deps/northstar-cef/review-*.log`.

| Verificação | Resultado |
|---|---|
| Bridge completa, configuração Release | `AetheriusUIBridge.vcxproj -> C:/Code/_deps/build-bridge-northstar/dist/Release/Data/SKSE/Plugins/AetheriusUIBridge.dll` (1.055.744 bytes). |
| CTest da bridge Release | 3/3. CharacterPresentationPolicy, LocalizedPresentation e ColorblindMatrix. |
| Cliente com TypeScript | `webpack 5.94.0 compiled successfully in 7359 ms`. Arquivo `aetherius-client-main/build/dist/client/Data/Platform/Plugins/skymp5-client.js` (2,89 MiB). |
| Renderer CEF 108 x64 | `SkyrimPlatformCEF.vcxproj -> C:/Code/_deps/northstar-cef/renderer-build/Release/SkyrimPlatformCEF.exe.hidden` (430.080 bytes). |
| Pacote local | `aetherius-client-main/build/dist/ui-core-mod`, 289 arquivos, renderer incluído no manifesto, sem assinatura. |
| `meridian/*.test.cjs` | 183/190. Os mesmos sete testes falharam com os mesmos nomes no oficial puro. São Teleport2 e seis testes de BrowserService/PTT/F6 cujo carregamento falha em `../../aetherius/keybinds`. |
| Host CEF | 4/4 em `tests/cef-host.test.cjs`. Smoke externo com CEF 108 e o renderer real confirmou quatro views isoladas, fontes locais, convite, IPC do chargen e cinco diálogos clicáveis. |
| Ficha, mapa, SkyInventory | 6/6, 8/8 e 15/15. |
| Profissões | Build TypeScript concluído após `npm ci`. Unitários 65/65 e contratos 60/60. Checagem das três rotinas de geração de TS do pacote 3/3. |
| `ui-sounds.browser.cjs` | 33/33 em Edge headless. |

## Integração do renderer

O isolamento exige o renderer recompilado junto com o pacote. O host impede a criação dos iframes se o executável antigo ainda estiver ativo ou se o Chromium conceder acesso ao DOM do pai. Use a distribuição CEF 108.4.13 x64 do port `overlay_ports/cef-prebuilt` do servidor para manter a compatibilidade binária com o `libcef.dll`.

```powershell
$base = 'C:/Code/_deps/northstar-cef'
node tools/sync-overlay.mjs aplicar aetherius-server-main "$base/aetherius-server-main"
$cef = (Get-ChildItem "$base/cef_binary_108.4.13*" -Directory).FullName
cmake -S tools/cef-renderer -B "$base/renderer-build" -G 'Visual Studio 18 2026' -A x64 "-DCEF_ROOT=$cef" "-DNORTHSTAR_SERVER_SOURCE=$base/aetherius-server-main" "-DCMAKE_POLICY_VERSION_MINIMUM=3.5"
cmake --build "$base/renderer-build" --config Release --parallel 8
# No diretório client da cópia com overlay aplicado
node ui-core/scripts/package.cjs --bridge C:/Code/_deps/build-bridge-northstar/dist/Release/Data/SKSE/Plugins/AetheriusUIBridge.dll --cef-renderer "$base/renderer-build/Release/SkyrimPlatformCEF.exe.hidden" --allow-unsigned-development
```

O pacote leva o renderer para `Data/Platform/Distribution/RuntimeDependencies/SkyrimPlatformCEF.exe.hidden` ao ser aplicado ao jogo. Verificação Authenticode e instalação ficam pendentes.

## Re-revisão do Gemini

A re-revisão confirmou as 11 correções acima e apontou três problemas adicionais. Todos foram corrigidos no overlay. Os caminhos abaixo são relativos a `overlay/aetherius-client-main/client`.

| # | Status | Arquivo e verificação |
|---|---|---|
| 1 | Corrigido | `ui-core/scripts/package.cjs:24,61`. `--cef-renderer` exige um arquivo e é validado antes de recriar a saída. O empacotador saiu com código 1 tanto sem a opção quanto ao receber um diretório. O manifesto preexistente preservou o mesmo hash nos dois casos. |
| 2 | Corrigido | `aetherius-host.js:45,58,78,100,137` e `src/services/services/aetheriusHostService.ts:80,89`. Após 5 s sem resposta, o host troca o iframe de teste e mantém a fila. Um reset antecipa a nova checagem e descarta os comandos anteriores ao reset. A resposta negativa do iframe encerra as tentativas e mantém as views bloqueadas. O aviso orienta a atualizar ou reparar o renderer pelo launcher, força a visibilidade do navegador enquanto aparece e some se a checagem posterior passar. |
| 3 | Corrigido | `ui-core/scripts/diagnose-cef.ps1:6`. O diagnóstico procura em `Platform/Distribution/RuntimeDependencies/SkyrimPlatformCEF.exe.hidden`. Encontrou o executável no pacote e retornou código 2 com `status: missing` no diretório sem o arquivo. |

Logs em `C:/Code/_deps/northstar-cef/rereview-*.log`.

- `node --test tests/cef-host.test.cjs` registrou 6 aprovados e 0 falhas. Os novos testes cobrem timeout, resposta atrasada, recuperação, aviso e reset.
- Edge headless mostrou o aviso no pacote com um renderer antigo simulado e confirmou a remoção do aviso após a recuperação no reset.
- `npx webpack` recompilou o cliente com TypeScript em 5933 ms. O pacote local sem assinatura foi gerado com 289 arquivos e o SHA-256 do renderer confere com o manifesto.

## Validação em jogo

- Verificar no Skyrim o carregamento do renderer e da DLL, incluindo os recursos via VFS, HUD e loading. Confirmar o reload do CEF durante o menu de criação e a restauração do Scaleform ao fechar o chargen.
- Criar e editar personagem, ouvir os sons reais do Skyrim e enviar convite a outro jogador. Testar os pop-ups críticos durante carregamento e chargen com os serviços reais.
- Confirmar aquisição e liberação do foco entre as views, os pop-ups e os menus nativos, incluindo o travamento de movimento com SkyParkour, DMK, BFCO e gamepad.
