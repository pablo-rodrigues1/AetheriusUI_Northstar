# Lentidão ao abrir InventoryMenu e MagicMenu (28/11)

Tarefa `task_482c0e89e302` (Sol, continuada pelo Opus). Perfil: "AETHERIUS - NORTHSTAR TESTE".
Os arquivos de bisseção estão em `C:\modOrganizer\_backup-northstar-inventory-20261128-125421` (veja `INSTRUCOES-BISSECAO.txt`). **Nada foi aplicado ao perfil.**

## Medições nos logs
Os logs SKSE são da sessão de 12:43–12:48, porque a sessão de 12:35–12:38 já foi sobrescrita.

| Evento | Evidência | Tempo |
|---|---|---|
| TAB → "Player requested to open MagicMenu" → SWF carregado | `TweenMenuOverhaul.log` 12:47:45.218, `InfinityUI.log` 12:47:45.331 | **113 ms** |
| Engasgo do quadro em que o SWF é criado | `SPS.log` "[Hitch] … menu opened/closed" em todas as 8 aberturas | 107–136 ms |
| SWF → MenuOpenCloseEvent (bridge) | `AetheriusUIBridge.log` "radial bloqueado…" | +28–69 ms |
| Cliente SkyMP / Skyrim Platform nesses instantes | `skyrim-platform.log` sem nada; `skyinventory-main-logs.txt` com `rawMenu:false` o tempo todo | — |

Conclusão: o SWF fica pronto cerca de 0,1–0,2 s depois do pedido. O "1 s até o SWF" não aparece nos logs. Na prática, o que o dev vê como "carregando" é o menu ainda **sem a lista**: o SkyUI esconde o painel de listas até receber a configuração, e o Norden também esconde a barra inferior nos primeiros 9 quadros.

## Causa (evidência no código)
O `skyui.util.ConfigManager` (idêntico no SkyUI original e no Norden; diff feito com o ffdec) funciona assim:
1. Ao abrir o menu, lê `skyui/config.txt` (`LoadVars`, assíncrono).
2. Depois espera o Papyrus: `SKI_SettingsManager.OnMenuOpen` (registrado para InventoryMenu, MagicMenu, Container, Barter, Gift e Crafting) chama `UI.InvokeStringA(... setExternalOverrideValues)`.
3. Só então dispara `configLoad` → `ItemMenu.onConfigLoad` → `setConfig` (layout das colunas) e `inventoryLists.showPanel`. **Sem `configLoad`, a lista não aparece.**
4. Se o Papyrus não responder, um timeout de **3000 ms** dispara o `configLoad`. Se o Papyrus responder *antes* de o `config.txt` ser lido (`_loadPhase == LOAD_NONE`), a resposta é **descartada** e o menu espera os 3 s inteiros.

Por que isso piora no SkyMP:
- O Skyrim Platform roda o evento JS `update` **dentro de uma chamada Papyrus** (`TESModPlatform.Add`, `PapyrusTESModPlatform.cpp:103`). Todo o JS de `update` do cliente (68 arquivos) consome o orçamento da VM, e o `OnMenuOpen` do SkyUI fica na fila atrás dele.
- O hook Frida em `VM::SendEvent` (`FridaHooks.cpp`) intercepta todo evento Papyrus. Ele **libera** scripts `SKI_` mesmo com `blockPapyrusEvents(true)`, então o evento chega: o problema é a demora, não o bloqueio.

Isso também explica os fatos do dev: o problema já existia antes da Northstar (é do SkyUI), acontece em todas as aberturas, não depende da quantidade de itens e não aparece no inventário vanilla, que não tem esse handshake.

## Ranking de suspeitos
1. **SkyUI ConfigManager (handshake Papyrus + timeout de 3 s)**: causa provável, provada no código. Teste: rodada 1.
2. **Skyrim Souls RE**: faz hook em `InventoryMenu`/`MagicMenu` (vtable slot 4), `ItemMenuUpdater` e `PapyrusHook`, e mantém o mundo renderizando com o menu aberto. O log mostra 37 hooks de vtable, vários sobrescritos por SkyParkour, FixToggleWalkRun e po3_Tweaks. Não há evidência direta de atraso. Rodada 2.
3. **ShowPlayerInMenus, LoreBox, ScaleformTranslationPP e wheeler**: os logs ficam vazios nas aberturas. Rodada 3.
4. **ReLight + Emberveil**: o ReLight está na cadeia do `InventoryMenu::ProcessMessage` (log do Souls RE: `original= Relight.dll`) e faz hook em `Load3D` e no update do jogador. O custo cabe nos ~110 ms do engasgo. Rodada 4.
5. **Mudanças do Norden no SWF**: um `SendModEvent` do Frostfall por item destacado (blocos de 5) e a barra inferior escondida por 9 quadros (~150 ms). São pequenas e não mudam o `ConfigManager`.

Descartados com evidência: cliente e gamemode SkyMP (o `skyinventory` só reage a `aetheriusInventoryOpen`, que vem do CEF; `rawMenu:false` nos logs); `AHZmoreHUDInventory` (o SWF está no pacote, mas sem DLL não carrega); I4/InventoryInjector (sem DLL); Infinity UI (0 patches para Inventory e Magic); KID e SPID.

## Correção proposta (ainda não aplicada ao mod único)
Patch de 1 constante em `inventorymenu.swf` e `magicmenu.swf`: `ConfigManager.TIMEOUT` 3000 → 100. É seguro porque as preferências do MCM que chegarem depois são aplicadas pelo `configUpdate` (`InventoryLists.onConfigUpdate`). Os SWFs estão prontos no mod de teste da rodada 1. Se a rodada 1 confirmar, eles passam a vencer no mod único (os SWFs atuais são cópias exatas do Norden UI).

## Atualização (28/11, sessão das 13:21–13:24): a rodada 1 foi inconclusiva
Fatos novos do dev: o menu **inteiro** demora ~4 s para aparecer, e LoreBox, ShowPlayerInMenus, ScaleformTranslation++, Wheeler e ReLight/Emberveil estão descartados (o problema existia antes deles).

O que os logs novos mostram, em 7 aberturas (6 de inventário e 1 de magia, todas pelo TAB):
- "Player requested to open InventoryMenu" (TWM) → SWF criado (InfinityUI): sempre **100–110 ms**. Ex.: 13:21:39.157 → 39.269; 13:22:06.042 → 06.144.
- Engasgo de 108–118 ms no SPS e depois nenhum outro (o jogo segue a ~60 FPS). MenuOpenCloseEvent no bridge +25–35 ms.
- O dev reabre o TAB ~4,5 s após cada abertura: o menu já existe no motor, mas fica invisível por ~3 s.
- O Skyrim Platform oficial só agenda o evento JS `menuOpen` (`EventHandler.cpp:1815`), sem bloquear. O bridge só fecha o inventário na forma de besta.

**Por que a rodada 1 não provou nada:** `inventorymenu.swf` e `magicmenu.swf` importam `skyui/itemcard.swf` e `skyui/inventorylists.swf` (`ImportAssets2`, tags 5 e 7, **antes** das `DoInitAction` do menu). Os dois importados trazem a **própria cópia** de `skyui.util.ConfigManager`, e a classe AS2 só é definida se ainda não existir (`if(!_global.skyui.util.ConfigManager)`). Assim a cópia do `itemcard.swf`, com TIMEOUT 3000, define a classe primeiro, e a do menu, com o patch, é ignorada. O teste não mudou o timeout efetivo.

A conta fecha: ~1 s do clique até o pedido (inclui o fechamento do Tween) + 0,1 s até o SWF + **3,0 s do timeout do SkyUI** ≈ 4 s. Até o `configLoad`, o SkyUI deixa o painel de listas escondido (`ItemMenu.onConfigLoad` → `setConfig` + `showPanel`), e no Norden a barra inferior também fica escondida. Por isso o menu "inteiro" aparece de uma vez. Um atraso constante igual ao timeout indica que, no SkyMP, a resposta Papyrus do `SKI_SettingsManager` não chega em 3 s ou chega cedo demais e é descartada (`_loadPhase == LOAD_NONE`). Sem SkyUI (inventário vanilla) não existe essa espera.

**Rodada 1b (pronta, não aplicada):** mod "AETHERIUS - NORTHSTAR TESTE SkyUI Timeout v2" com as **4** cópias do `ConfigManager` alteradas (TIMEOUT 3000 → 100): `inventorymenu.swf`, `magicmenu.swf`, `skyui/itemcard.swf` e `skyui/inventorylists.swf`. Cada uma foi conferida por decompilação (só essa linha muda). O `bottombar.swf` não tem `ConfigManager`. Efeito colateral esperado: Container, Barter e Gift, que importam os mesmos dois SWFs, também abrem mais rápido. Arquivo: `modlist-rodada1b-skyui-timeout-v2.txt`.

Se a 1b resolver, os 2 SWFs do `skyui/` (e, por coerência, os 2 menus) entram no mod único, e a causa fica provada. Se não resolver, a próxima bisseção mínima, sem os grupos descartados, é **Skyrim Souls RE** (`modlist-rodada2-sem-soulsre.txt`): é o único hook restante em `InventoryMenu`/`MagicMenu` que já estava no pacote desde o início.

## Rodada 1c (28/11, orquestrador)
A rodada 1b eliminou o atraso do inventário, mas a Magia fechava o jogo (também com o `magicmenu.swf` original). A versão v3 repetiu o resultado em jogo usando um patch binário mínimo nos quatro SWFs do Norden (`push int 3000` → `100`, dois bytes por arquivo). O inventário abriu de imediato e funcionou. Abrir a Magia pelo TAB encerrou o jogo sem crash log. A reprodução no v3 descarta a recompilação do ffdec como explicação suficiente para o CTD. A relação com o momento da inicialização ou com os overrides ausentes ainda é hipótese. O teste v3 foi desativado e a ordem original do perfil foi restaurada.

## Entrega nativa pela AetheriusUIBridge

O `ski_settingsmanager.pex` de `SkyUI_SE.bsa`, decompilado com Champollion, confirma os seguintes passos em `SKI_SettingsManager.OnMenuOpen` (linhas 55–62 do fonte original, recuperadas dos números de depuração).

1. Entra em `LOCKED` e verifica `UI.IsMenuOpen`. Se o menu segue aberto, guarda seu nome em `_currentMenu` para o handler posterior de `SKICO_setConfigOverride`.
2. Chama `UI.InvokeStringA` em `_global.skyui.util.ConfigManager.setExternalOverrideKeys` com `_overrideKeys`, seguido de `setExternalOverrideValues` com `_overrideValues`. São dois arrays paralelos de 128 strings, inicialmente vazias. O MCM e os próprios menus podem popular esses slots. O `InvokeStringA` do SKSE passa as strings como argumentos posicionais do ActionScript. [Implementação do SKSE](https://github.com/ianpatt/skse64/blob/master/skse64/PapyrusUI.cpp)
3. Volta ao estado padrão. Esse handler só faz as duas chamadas de UI. `SKI_Main.OnMenuOpen` verifica versões dos SWFs. Os ajustes 3D de `SKI_ConfigMenu` ocorrem por outro caminho.

A bridge recebe o evento em [main.cpp](../overlay/aetherius-client-main/client/ui-core/native/src/main.cpp) e reproduz as duas chamadas em [skyui_settings.cpp](../overlay/aetherius-client-main/client/ui-core/native/src/skyui_settings.cpp), para Inventory, Magic, Container, Barter, Gift e Crafting. Na thread de jogo, resolve `SKI_SettingsManagerInstance` (`00080A:SkyUI_SE.esp`) e copia os dois arrays do objeto Papyrus vinculado, quando disponíveis. Se a VM ainda não tiver os arrays, usa os slots vazios de `OnInit`, preservando a configuração de `skyui/config.txt`. Assim, preferências que existam somente em uma VM indisponível não entram nesse primeiro carregamento. A bridge não escreve no estado Papyrus, e a persistência de novos overrides continua no handler do SkyUI.

Na thread de UI, via `AddUITask`, verifica se a abertura ainda é a mesma e se o SWF chegou a `LOAD_FILE`. Também exige os marcadores de inicialização da lista e da plataforma. Na Magia do Norden, aguarda `TIMER_A > TIMER_B`, após os nove primeiros quadros, para evitar antecipar a entrega durante a fase de abertura observada no SWF. Esse guarda é baseado no código do menu, e a causa específica do CTD ainda precisa de confirmação. O próprio `setExternalOverrideValues` cancela o timeout e dispara `configLoad`. Se o Papyrus já entregou ou o SWF não fica pronto dentro da janela da bridge, o comportamento do SWF segue seu curso. Os quatro SWFs vencedores têm os mesmos SHA-256 dos originais do Norden e conservam o timeout de 3000 ms.

### Build e instalação

- Build Release da DLL em `C:/Code/_deps/build-bridge-northstar`. Os três testes nativos existentes passaram no CTest. Log em `C:/Code/_deps/build-bridge-northstar-skyui-settings.log`.
- `package.cjs` gerou 289 arquivos em `C:/Code/_deps/northstar-cef/aetherius-client-main/build/dist/ui-core-mod`, com o renderer `C:/Code/_deps/northstar-cef/renderer-build/Release/SkyrimPlatformCEF.exe.hidden` e o `skymp5-client.js` do mod instalado. O pacote local é sem assinatura.
- Os 289 hashes do manifesto foram conferidos no mod `AETHERIUS - NORTHSTAR UI CORE CEF TESTE`. A atualização substituiu a DLL e o manifesto. O bundle instalado manteve o SHA-256 `C0C46F5F1A7670EE7D5A348102747B1FF4803751970BD62D49BC1C88AFB8F908`.
- Backup em `C:/modOrganizer/_backup-northstar-skyui-handshake-20261128-152040`. Para voltar, com o Skyrim fechado, copie do backup a DLL em `SKSE/Plugins/AetheriusUIBridge.dll` e o `ui-core-manifest.json` para o mesmo mod.

### Reteste no perfil AETHERIUS - NORTHSTAR TESTE

1. Feche e reabra o Skyrim via SKSE. Use o perfil com o mod único e `AETHERIUS - NORTHSTAR UI CORE CEF TESTE` ativos e as variantes SkyUI Timeout desativadas.
2. No personagem conectado ao SkyMP, repita TAB → Itens e TAB → Magia, seguidos dos atalhos I e P. Confirme que as listas aparecem sem a pausa de três segundos. Na Magia, alterne categorias, selecione um feitiço e volte ao inventário. Faça aberturas seguidas e feche/reabra o menu rapidamente.
3. Abra um baú e repita na forja. Onde houver acesso, teste comércio e presente. Confira categorias, seleção e navegação.
4. Confira `SkyUI config: <menu> delivered (...; <ms> ms)` em `AetheriusUIBridge.log`. A medição começa no evento de abertura do menu. Se houver CTD, anote o caminho de abertura e guarde o log da bridge antes da próxima partida. Se continuar lento, guarde o log e registre quais menus demoraram.

## CTD às 15:36 e build de isolamento

O CTD se repetiu no perfil de teste com os SWFs originais. O Tween registrou o pedido de abertura às **15:36:41.085**. O Skyrim Souls RE registrou `Creating menu MagicMenu`, e o InfinityUI detectou o filme às **15:36:41.441**, com zero patches. O `skse64.log` confirma o carregamento da bridge, e o log da bridge para no Tween às **15:36:40.168**. A versão anterior só registrava a entrega da configuração depois das chamadas Scaleform, por isso a ausência dessa linha não basta para localizar o ponto da falha.

O Windows registrou a exceção de `SkyrimSE.exe` em `ucrtbase.dll + 0x71208`, código `0xC0000409`, subcódigo `5` (`FAST_FAIL_INVALID_ARG`, conforme o Windows SDK). A mesma assinatura já consta nos relatórios de **13:38, 13:40, 13:43 e 15:14**, antes do build com `skyui_settings`. O WER arquivou o relatório das 15:36 sem um dump disponível nesse diretório. A assinatura indica um encerramento por argumento inválido, mas não identifica quem o passou.

O ponto mais provável é a inicialização nativa do MagicMenu. O ajuste global de prévia 3D é a primeira mudança a isolar, pois entrou após a sessão em que a Magia abria. A decompilação de `SKI_ConfigMenu` (linhas originais 1733–1768 e 1804–1842) revelou um erro concreto na implementação antiga. O SkyUI usa configurações distintas para inventário e magia, calcula X/Z com bases próprias conforme o aspecto e **atribui** a escala escolhida. A bridge somava deslocamentos aos valores do inventário e **multiplicava** a escala por 0,6. Uma escala-base zero continuaria zero. Os logs antigos não registravam os valores lidos, e os nomes distintos reduzem a evidência de um efeito direto na Magia. [Fonte do SkyUI](https://github.com/schlangster/skyui/blob/master/dist/Data/Scripts/Source/SKI_ConfigMenu.psc)

O build de isolamento deixa a prévia nativa nos valores do motor e registra as seis configurações de inventário e o resultado que o cálculo antigo produziria. A transformação antiga ficou disponível para diagnóstico, com validação em bloco de presença, tipo, valores finitos e escalas positivas. O handshake continua ligado por padrão e agora registra o evento de abertura da Magia, a leitura da VM, a primeira tarefa de UI e cada chamada Scaleform **antes** de executá-la. [Configuração e evento](../overlay/aetherius-client-main/client/ui-core/native/src/main.cpp) · [Marcadores do handshake](../overlay/aetherius-client-main/client/ui-core/native/src/skyui_settings.cpp)

### Sequência de isolamento

No perfil de teste, mantenha os SWFs originais e as variantes SkyUI Timeout desativadas. Edite `SKSE/Plugins/AetheriusUIBridge.ini` dentro de `AETHERIUS - NORTHSTAR UI CORE CEF TESTE`, sempre com o Skyrim fechado. Os pares abaixo seguem a ordem `EnableSkyUISettings` / `EnableLegacyNordenItemPreview`.

1. **1 / 0, já instalado.** Abra Magia por P e pelo TAB, depois inventário por I e pelo TAB. Confirme a combinação na linha `Native menus` do log. Se a Magia voltar a funcionar, mantenha a prévia antiga desligada e confira se as listas abrem sem a pausa de três segundos.
2. **0 / 0, se houver CTD na etapa 1.** Repita Magia por P e TAB. A volta da abertura com os dois desligados aponta para o handshake na configuração atual. Se houver CTD sem `MagicMenu: open event received`, ele ocorre antes de o sink da bridge receber a abertura. Registre a última linha dos quatro logs e o horário do evento de aplicativo do Windows. Se o CTD persistir nessa combinação, a bisseção sem Skyrim Souls RE é o próximo isolamento local.
3. **0 / 1, somente para confirmar uma suspeita sobre a prévia.** Compare com 0 / 0 se a Magia tiver aberto com 0 / 0. Um CTD só com a prévia ligada e log `legacy transform applied` isolaria essa alteração. Se a validação rejeitar algum valor, a etapa equivale a 0 / 0. Volte a 1 / 0 após o diagnóstico se a etapa 1 tiver funcionado.

Build Release e CTest 3/3 concluídos. O `package.cjs` gerou o pacote local com 290 arquivos e o renderer CEF indicado. A instalação atualizou DLL, INI e manifesto. Os 290 hashes conferiram, incluindo `skymp5-client.js` e o `admin-panel/app.js` da Terra, ambos preservados.

Backup da instalação anterior, logs das 15:36 e relatório WER em `C:/modOrganizer/_backup-northstar-magic-isolation-20261128-153934`. O reteste em jogo permanece pendente.
