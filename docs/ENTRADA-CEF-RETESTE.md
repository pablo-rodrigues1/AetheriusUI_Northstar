# Reteste de entrada CEF · oficinas de precisão e painel administrativo

## Diagnóstico

- A captura 6 mostra a oficina ainda montada e a mensagem de falha de traço. O render substituía o SVG que capturava o ponteiro a cada falha, passada concluída e mudança de etapa. O Skyrim Platform também depende do `CursorMenu` para encaminhar o movimento ao CEF e zera a posição do cursor quando esse menu fecha. A bridge registrou quatro reaberturas do `Crafting Menu` suprimidas durante a sessão do Curtidor. Os logs anteriores não registravam o fechamento do `CursorMenu`, então ainda é preciso confirmar em jogo qual dos caminhos coincidiu com a perda do cursor.
- Em `professions-module.js`, a captura agora pertence ao contêiner que permanece montado. O arrasto guarda seu próprio SVG e ID do ponteiro. A captura é liberada antes de substituir o SVG e encerrada em `pointerup`, `pointercancel`, `lostpointercapture`, blur e desmontagem. Esticar, cortar, traçar molde e polir usam o mesmo ciclo de captura. Nas etapas de precisão, espaço fora de um campo ou controle interativo não rola a oficina e continua acionando o acabamento quando previsto.
- Em `ui-core/native/src/main.cpp`, a bridge recoloca o `CursorMenu` se ele fechar enquanto a oficina estiver ativa e o host CEF tiver foco. A solicitação passa pela fila de menus do jogo e a bridge fecha o cursor que restaurou ao sair. O log registra `AetheriusUI: CursorMenu restaurado para a oficina CEF`.
- A captura 7 corresponde ao `textarea` dinâmico criado pelo `admin-panel/app.js` na página principal, que já carrega `aetherius-host.js`. A guarda anterior deixava passar qualquer quantidade de `CHAR` após um `keydown` até `keyup` ou blur. O Skyrim Platform pode emitir repetição como `CHAR` sem outro `keydown`. O host agora consome uma autorização por pressão de espaço, filtra `keypress` e `beforeinput` e limpa o estado ao trocar de campo ou perder o foco. A mesma guarda é carregada nas views isoladas. O perfil de teste usa a DLL de base do Skyrim Platform com SHA-256 `71e090f1b4222cd50cfd8dd07ffee6df872a85ebbf65504462db5af04304950f`, correspondente ao vencedor anterior salvo no backup `_backup-northstar-20261128-keyboard-focus`.

## Testes executados

- `node --check` nos dois JS alterados retornou código 0. `node tools/test-professions-native-choice.cjs` retornou `tests 5 / pass 5 / fail 0`.
- `node tools/preview/server.mjs 8796` e Orca em `/preview/test-cef-input.html` executaram o painel real com transporte de demonstração e as oficinas com respostas simuladas. Resultado `17 verificações passaram`. Cobertura de CHAR órfão, uma inserção por pressão, repetição, keyup, mudança de campo, blur e perda de foco nativa simulada. Uma digitação pelo navegador usando A, Space e B no modal real devolveu `A B`. O Curtidor passou por traço curto, reinício, ponteiro concorrente e avanço para o molde. Alfaiate e Artífice passaram por falha de validação, novo traço e cancelamento por blur.
- As duas primeiras execuções do teste de oficina falharam por dados incompletos da receita de teste (rank ausente) e por acionar a validação do molde antes da atualização de seu botão. A execução final passou com rank Novato e tempo para rodar a atualização. A captura do ponteiro nos testes é simulada. A reabertura do `CursorMenu` ainda precisa ser exercitada em Skyrim.
- `cmake --build C:/Code/_deps/build-bridge-northstar --config Release --target AetheriusUIBridge` retornou código 0. Antes da instalação, `tasklist` reportou que não havia `SkyrimSE.exe`. A primeira tentativa abortou antes de copiar arquivos porque o hash do host instalado já divergia do manifesto. A segunda confirmou as cópias e atualizou as entradas.

## Instalação no perfil AETHERIUS - NORTHSTAR TESTE

Backup dos dois JS, da DLL e do manifesto anterior em `C:/modOrganizer/_backup-northstar-20261128-225415-entrada-cef`. O houseCARL confirmou o mod `AETHERIUS - NORTHSTAR UI CORE CEF TESTE` como vencedor dos três arquivos. O servidor ficou fora do escopo desta correção de entrada.

| Caminho no mod | Bytes | SHA-256 |
|---|---:|---|
| `Platform/UI/aetherius-host.js` | 10389 | `31bd01f9c2e6fe5cccdebef36e548b9e019c3867d5562ad15a1f1f4503f4672d` |
| `Platform/UI/aetheriusui/modules/professions/professions-module.js` | 157302 | `f3d80d45e81047274d88c8cbcfb4861bdf8306b302d70f9caf8f6bf0372b59f4` |
| `SKSE/Plugins/AetheriusUIBridge.dll` | 1112576 | `c37e4f12271d97eb122421a5ddd663285e40ebde2b02c7e29071bef8862e8eaf` |
| `Platform/UI/admin-panel/app.js` | 196451 | `867aef8ab31d1302553e61599e98c083c9dfdb1cc2e1a8cd3d3cdbf5a11e16ca` |

Os arquivos-fonte estão no overlay do cliente, com a simulação em `tools/preview/test-cef-input.html`. A entrada pré-existente de `admin-panel/app.js` estava desatualizada e foi reconciliada com o JS que já constava no mod e no overlay. O manifesto conferiu **290/290** após a instalação, SHA-256 `dec8013e5e012fc64e321005b18cefbb1595391a8f744b4caca0a1ce4e02118b` antes das próximas entregas.

## Reteste pelo dev

No Curtidor, arrastar da marca INÍCIO até FIM e soltar cedo. Recomeçar, completar as passadas na zona verde e confirmar que o cursor e o traço funcionam no molde. Permanecer na oficina durante uma reabertura suprimida do menu nativo e anotar o horário e a presença da mensagem de recuperação. No Alfaiate e no Artífice, testar falha e repetição de traço. No F7, abrir “Definir profissão”, digitar um motivo com espaços, segurar espaço e alternar o foco antes de soltá-lo. Cada pressão deve inserir um espaço.
