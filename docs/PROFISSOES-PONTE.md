# Ponte das profissões: menu de criação nativo → minijogo CEF

Protótipo do Ferreiro implementado: catálogo de receitas sem COBJ (1.766 itens), `ITEM_AND_RECIPE_ENABLED`, servidor, cliente e bridge `professions_native.cpp`. **Aguardando teste da forja antes de estender às demais profissões.**

## Objetivo
Na bancada, o jogador vê a **lista de receitas no menu de criação nativo** (Crafting Menu do SkyUI, com o visual do Norden), filtrada pelo catálogo das profissões e pelo seu grau. Ao escolher uma receita, segue para o **minijogo em CEF** daquela receita. O servidor continua dono de grau, materiais, resultado e entrega.

## Como funciona hoje
1. O jogador ativa a bancada. O servidor (`world.cjs` → `station()`) identifica a profissão pelas keywords da estação e envia `aetheriusProfessionOpen {profession}`.
2. O cliente abre a oficina em CEF, que pede `craftingWorkshopSnapshot`. O servidor devolve as receitas daquela profissão e estação (`stationRows`).
3. A escolha vira `craftingWorkshopBegin {profession, recipeId}`, e depois `Advance`/`Input`/`Craft` (minijogo). O servidor valida e grava via journal. O inventário só fica travado durante o commit e na recuperação.

O ponto de entrega para a ponte é o passo 3: **`craftingWorkshopBegin {profession, recipeId}`**. O menu nativo substitui só os passos 1–2 (a lista).

## Levantamento do catálogo (`config/catalogo-itens`, 5 profissões × 5 graus)

| Profissão | Estação | Itens habilitados | Com receita vanilla (COBJ) | Sem COBJ |
|---|---|---|---|---|
| Ferreiro | Forja (`CraftingSmithingForge`) | 723 | 320 | 403 |
| Artífice | Forja | 191 | 52 | 139 |
| Curtidor | Curtume (`CraftingTanningRack`) | 659 | 287 | 372 |
| Alfaiate | Curtume | 876 | 255 | 621 |
| Cozinheiro | Caldeirão, forno, moinho; 64 sem estação | 129 | 1 | 128 |
| Herbalista | coleta, sem bancada | — | — | — |

- "Sem COBJ" = `suggested-from-reference`, `existing-catalog` ou `pending-no-recipe`. **Esses itens não existem no menu nativo hoje.** São ~1.660 de ~2.580 (64%).
- Estações compartilhadas: a forja serve Ferreiro e Artífice; o curtume, Curtidor e Alfaiate. Nenhum item aparece em mais de uma profissão.
- Os `pending-no-recipe` não têm materiais definidos e ficam fora até ganharem receita.

## Peças da ponte

### 1. Receitas no menu nativo (catálogo → COBJ)
Duas opções para os itens sem COBJ:
- **A. COBJs criados em tempo de execução pela bridge (recomendado).** No `kDataLoaded`, a `AetheriusUIBridge.dll` lê um catálogo de cliente (JSON gerado do catálogo do servidor) e cria em memória um `BGSConstructibleObject` para cada item sem COBJ (saída, materiais, keyword da estação). **Nenhum plugin novo e nenhuma mudança na load order** (nem `plugin-slots.lock.json`, nem perfis). No SkyMP o cliente não salva o jogo, então formas em memória bastam.
- B. Um plugin ESL com os COBJs, gerado pelo houseCARL. Mais simples de ver no xEdit, mas exige nova entrada na load order do servidor e dos clientes.

Nos COBJs vanilla do catálogo, a bridge **remove em memória as condições de perk** (`professionRankReplacesVanillaPerkChecks: true`). O grau passa a ser o único critério.

### 2. Filtro por profissão e grau
- O servidor passa a enviar ao cliente `aetheriusProfessionRank {profession, rank}` no login e a cada mudança de grau. O grau continua no banco de dados; isto é só um **espelho para exibição**.
- Quando o Crafting Menu abre numa estação de profissão, a bridge filtra a lista: mostra só as receitas do catálogo da profissão do jogador com `requiredRank` ≤ grau dele e esconde as demais (as de outras profissões que compartilham a estação e as vanilla fora do catálogo).
- **Segurança:** o filtro é só visual. Um cliente adulterado que mostre receitas a mais não ganha nada, porque o `craftingWorkshopBegin` é validado no servidor (grau, receita, estação, materiais).

### 3. Escolha → minijogo CEF
- O `craftingmenu.swf` do Norden chama `ChooseItem` com o índice da receita. O jogo também registra `CraftButtonPress`.
- A bridge intercepta os dois callbacks no `Accept` do `ConstructibleObjectMenu` e mapeia o índice para o COBJ e o `recipeId` do catálogo aplicado. A primeira escolha reconhecida cancela a criação vanilla, envia `{profession, recipeId}` e fecha o menu.
- O cliente abre a oficina CEF **direto no minijogo** da receita (rota nova do módulo `professions`, por exemplo `/professions/workshop?recipe=<id>`), que chama `craftingWorkshopBegin`. A lista CEF continua existindo como fallback.

### 4. Servidor
- `station()` deixa a ativação abrir o Crafting Menu nativo (em vez de abrir o CEF) e mantém a sessão da estação (`stations`) para o `Begin` validar `WRONG_WORKSTATION` como hoje.
- Envio do espelho de grau (item 2).
- Nada muda no journal, nas recompensas e nas validações.

## Etapas propostas
| Etapa | O quê | Executor |
|---|---|---|
| P1 | Script `export-client-catalog`: gera o catálogo de cliente (recipeId, profissão, grau, saída, materiais, estação, COBJ de origem) a partir de `catalogo-itens` | Luna |
| P2 | Bridge: índice COBJ→recipeId, COBJs em memória para os itens sem COBJ, remoção das condições de perk | Sol |
| P3 | Bridge: filtro da lista no Crafting Menu e interceptação de `ChooseItem` e `CraftButtonPress`. **Protótipo primeiro na forja (Ferreiro)** | Sol |
| P4 | Servidor: `aetheriusProfessionRank` e `station()` no modo nativo, atrás de uma flag (`AETHERIUS_PROFESSIONS_NATIVE_LIST`) | Terra |
| P5 | CEF: rota direta para o minijogo de uma receita | Terra |
| P6 | Testes: grau insuficiente (some da lista e o servidor recusa o `Begin`); profissão errada na estação compartilhada; materiais faltando; menu fechado no meio; cliente forjando `recipeId` | Sol + Gemini |

## Riscos e pontos a confirmar
1. Confirmar no protótipo P3 que `ChooseItem` e `CraftButtonPress` encaminham uma única escolha à oficina CEF antes de qualquer consumo de materiais no cliente.
2. **Cozinheiro:** 64 receitas sem estação e só 1 com COBJ. Pode ser melhor manter a cozinha 100% em CEF até o catálogo dela ter estações. A decidir.
3. **Materiais no menu nativo:** o jogo acinzenta a receita quando faltam materiais (bom), mas a quantidade que vale é a do servidor. Se o cliente estiver dessincronizado, o `Begin` recusa e a Fase 5 corrige a tela.
4. **Dono do sistema:** a ponte mexe no fluxo de abertura das profissões. Alinhar com quem mantém o `gameplay/professions` antes do P4.
5. **Trava de inventário:** fica ligada só no commit e na recuperação. A preocupação da Fase 5 (trava bloqueando baús) é pequena e não afeta a ponte.

## Decisões do dev (27/11)
1. Itens sem COBJ: **A**, COBJ em memória pela bridge. Além disso, **listar todos os itens sem receita nativa** num arquivo que também liga e desliga cada um (`ITEM_AND_RECIPE_ENABLED`), sem recompilar.
2. Cozinheiro: **entra na ponte** (depois do protótipo).
3. Protótipo na forja do Ferreiro: **autorizado**.

## Implementado (27/11, Opus) — protótipo, sem teste em jogo

### Lista e interruptor dos itens sem receita nativa
- `overlay/aetherius-server-main/server/gameplay/professions/config/receitas-sem-cobj.json`: **1.766 itens** (Alfaiate 630, Ferreiro 451, Curtidor 418, Artífice 139, Cozinheiro 128), com nome, item, estação, materiais e origem. Cada item tem `ITEM_AND_RECIPE_ENABLED`. Os 103 já desligados no catálogo vêm com `false` e `desativadoNoCatalogo`. `semReceitaPossivel: true` marca os que não têm estação ou materiais e nunca aparecem.
- **Para tirar um item do jogo:** mudar `ITEM_AND_RECIPE_ENABLED` para `false` e reiniciar o servidor. O servidor deixa de carregar a receita (não aparece no menu nativo nem na oficina, e o `Begin` recusa). Não precisa recompilar nada.
- Regerar a lista (novo catálogo): `node tools/gerar-receitas-sem-cobj.mjs`. Os valores editados são preservados.
- Servidor: `item-catalog-adapter.cjs` lê o arquivo (ausente ou inválido = nada desligado, com aviso no log). Teste existente 4/4; suíte unitária das profissões igual ao oficial (34 ok, 6 falhas que já existiam).

### Servidor (`world.cjs`, nas duas cópias: `gamemode/professions` e a fonte `gameplay/professions/integration/host`)
- `nativeCraftingList` em `world-defaults.json` (overlay: `["blacksmith"]`) ou `AETHERIUS_PROFESSIONS_NATIVE_LIST`.
- Na 1ª ativação, abre a sessão e envia `aetheriusProfessionNative` em partes de até 24 KB, com a keyword da bancada ativada e as receitas da profissão até o grau do jogador. Bancadas compartilhadas só aceitam receitas da mesma família. Se a keyword não puder ser resolvida, a sessão abre diretamente na oficina CEF. Com catálogo válido, a 2ª ativação na mesma bancada pode passar para o jogo em até 10 segundos. O `onCraft` continua vetando a criação vanilla.

### Cliente
- `professionNativeService.ts` junta as partes e as envia à bridge em `AetheriusProfessions.Catalog`. Envia o identificador local da solicitação em `CatalogDone` e só reativa a bancada quando recebe `AetheriusProfessions.Ready` com o mesmo identificador em até 4 segundos. Recebe `AetheriusProfessions.Selected` e a transforma no `aetheriusProfessionOpen` com `recipeId`.
- `aetheriusUiService.ts` → `shell.js` → `professions-module.js`: a oficina CEF abre com a receita escolhida já selecionada (`__aetheriusWorkshopPendingRecipe`).

### Bridge (`ui-core/native/src/professions_native.{h,cpp}`, `Install()` no `kDataLoaded`)
- Sem hook na lista da interface. O jogo só lista numa bancada os COBJs com aquela `benchKeyword`. Ao receber o catálogo, a bridge:
  - dá a keyword da bancada às receitas permitidas (COBJ vanilla sem condições de perk, ou COBJ criado em memória);
  - troca a keyword das outras receitas daquela bancada por uma keyword oculta;
  - emite `AetheriusProfessions.Ready` após aplicar o catálogo e restaura as receitas ao fechar o menu ou se ele não abrir em 5 segundos.
- Ao interceptar `ChooseItem` ou `CraftButtonPress`, o proxy usa o índice numérico do primeiro argumento quando válido e recorre a `currentIndex` nos demais casos. Se a receita pertence ao catálogo, marca a escolha como encaminhada antes de emitir `AetheriusProfessions.Selected` e fechar o menu. Os callbacks de criação adicionais são descartados enquanto o menu fecha.
- Os COBJs em memória entram no array de COBJs do `TESDataHandler` e são reaproveitados entre aberturas.

### Build
- `professions_native.cpp` **compila sem erros nem avisos** (MSVC 14.51, `/W4 /permissive- /Zc:preprocessor`, CommonLibVR `ng` em `C:\Code\_deps\CommonLibVR`, vcpkg de `C:\Code\_deps\build-bridge`).
- A **DLL completa não foi gerada**: o `main.cpp`/`chargen.h` do GitHub `main` incluem o SDK do Meridian (`MeridianUIAPI/*.h`), que não está nesta máquina. Na base da migração para CEF (sem Meridian) isso não acontece. Montar a DLL na integração.

### A conferir no teste em jogo (não verificado)
1. Se `ChooseItem` recebe o índice esperado e `CraftButtonPress` seleciona a receita correta, inclusive quando o proxy recorre a `currentIndex`.
2. Se COBJs criados pelo `IFormFactory` (sem FormID atribuído) aparecem e funcionam no menu.
3. Se a 2ª ativação vinda do cliente (`refr.activate`) passa pelo servidor e abre o Crafting Menu.
4. Itens com materiais alternativos (couros do curtume): o menu nativo mostra só os materiais fixos.

### Atenção à integração
`main.cpp`, `CMakeLists.txt`, `aetheriusUiService.ts`, `index.ts` e `professions-module.js` foram copiados para o overlay a partir do oficial **atual (GitHub `main`)**, não da base da migração para CEF. Na integração da Northstar, essas mudanças precisam ser aplicadas por cima da versão final desses arquivos (são poucas linhas, marcadas com "Northstar").

## Investigação parcial do teste da forja (28/11)

O log `AetheriusUIBridge.log` do teste registrou três aplicações de 29 receitas e zero criadas em memória, com 222 avisos acumulados de saídas não encontradas, incluindo formas de `Skyrim.esm`. A causa identificada é `Lookup<TESForm>`: o overload tipado da CommonLib compara o tipo concreto ao `FORMTYPE` de `TESForm` (`None`), rejeitando formas válidas; `TESBoundObject` também é uma classe base. No overlay, a busca da saída usa o overload não tipado e os ingredientes usam RTTI; o módulo C++ compilou isoladamente, mas ainda precisa de validação em jogo e comparação de contagens do servidor, bridge e menu. Não foi instalada DLL.

O modo de receita única do CEF foi iniciado no overlay: o ID nativo deixa de ser apagado durante o carregamento, a lista é removida nesse modo e o conteúdo usa duas colunas sem painéis, preservando os ícones. O teste `node --test tools/test-professions-native-choice.cjs` passou; falta prévia visual e teste em jogo. A suíte de contrato histórica teve 11 sucessos e duas falhas por arquivos ausentes no overlay parcial (`workshop-engine.cjs` e `alchemy-module.js`).

A sessão da estação tem prazo absoluto de 15 minutos em `world.cjs`, mas isso só é verificado em requisições e não demonstra que causou o fechamento espontâneo relatado; o `Restore` de 5 segundos só atua enquanto o menu nativo não abriu, e `NATIVE_ALLOW_MS` só rege a segunda ativação. A causa do fechamento, a correção de ciclo de vida, a comparação completa do catálogo, os testes C++/Node adicionais e a prévia ainda estão pendentes. Nenhum pacote CEF ou servidor foi instalado.

## Continuação: paridade e transição (28/11)

- Teste de integração com catálogo completo e MP simulado: Ferreiro Novato na forja envia **101 IDs** nativos, exatamente iguais aos **101 IDs Novato** entre as **660** receitas do snapshot CEF paginado (as demais exigem outro grau). É paridade servidor/snapshot simulado; não é uma contagem do menu em jogo, porque a DLL corrigida ainda não foi instalada e o teste real depende da DLL combinada e do dev. O log anterior do jogo registrou 29 receitas aplicadas e 0 geradas em memória antes da correção; não permite inferir a contagem posterior.
- `professions_native.cpp`: escolha agora é emitida após o evento de fechamento do Crafting Menu, evitando pedir foco CEF enquanto ele ainda bloqueia a abertura; evita também perder IDs distintos que apontam ao mesmo COBJ, criando uma cópia adicional. O módulo compilou isoladamente; não foi carregado no jogo.
- O log registra reabertura do Crafting Menu às 20:22:59, 27 s após a seleção; a bridge fecha a UI quando um menu nativo abre, mas o log não identifica quem causou essa reabertura nem demonstra que ela ocorreu sem ação do jogador. O prazo de 15 minutos somente invalida uma requisição; o timer de 5 segundos restaura o catálogo caso o menu nunca abra e NATIVE_ALLOW_MS rege somente a segunda ativação, portanto não há causa comprovada para o relato de fechamento sozinho. A transição adiada evita uma corrida distinta e ainda precisa ser testada; não afirmar que o fechamento relatado foi corrigido.
- Prévia com dados fictícios: `preview-out/profissao-receita-unica.png` (`tools/preview/?module=profissao_receita`), duas colunas, sem lista e sem caixas, com ícones e ação; prévia no Orca, não no CEF 108 ou jogo.
- Instalados somente `professions-module.js`, `professions-module.css` e suas entradas no manifesto no mod `AETHERIUS - NORTHSTAR UI CORE CEF TESTE`; backup em `C:/modOrganizer/_backup-northstar-profissao-20261128-203338`. Hashes da DLL, de `skymp5-client.js` e de `admin-panel/app.js` foram conferidos antes e depois e não mudaram; nenhuma mudança no servidor ou DLL foi instalada.
- Reteste necessário depois da DLL combinada da Sol: comparar contagem e IDs recebidos/aplicados com as linhas `ProfessionsNative` e a lista efetiva no menu; verificar itens ausentes e duplicados, materiais, escolha certa, permanência da oficina por tempo prolongado e comportamento ao afastar/fechar/concluir, registrando horário e ações para diagnosticar nova abertura inesperada do Crafting Menu.

## Reteste da forja e proteção contra reabertura (28/11, 20:51–20:53)

No jogo, a bridge aplicou 103 receitas (74 COBJs em memória) e a receita única foi aprovada pelo dev. Em duas tentativas o `Crafting Menu` abriu 38–41 s depois da escolha, sobrepondo a oficina; o fechamento pelo `MenuSink` é confirmado pelo código e pelo log, e na segunda tentativa também apareceu a confirmação vanilla de criação. A origem da reabertura ainda não está comprovada: a 2ª ativação de `professionNativeService` é executada uma vez antes da seleção, `nativeAllow` é consumido e dura 10 s, e `Restore` só restaura dados; a animação `IdleBlackSmithForgeEnter` é suspeita, mas a telemetria não prova que a causou.

A bridge agora mantém um marcador da oficina iniciada pelo menu nativo até o fechamento da view: ao abrir outro `Crafting Menu` com a oficina focada, pede `kHide` para ele sem fechar o CEF; callbacks `ChooseItem`/`CraftButtonPress` são consumidos enquanto a oficina está ativa ou a seleção inicial está fechando. Enquanto o catálogo estiver ativo, um índice não reconhecido também não cai na criação vanilla. A proteção tem teste de decisão em `tools/test-professions-guard.cpp`, passou em compilação MSVC e não dispensa teste em jogo para confirmar que o motor não abriu outro caminho de confirmação/produção.

DLL completa de validação (não instalada): `C:/Code/_deps/northstar-forge-guard-build/dist/Release/Data/SKSE/Plugins/AetheriusUIBridge.dll`, SHA-256 `FDE139106C1D6A3E29BC159444BCCCE6DE6A296125E83260005A6014223B7E2C`; construída em cópia isolada e vinculada à CommonLib já compilada do ambiente, com 3/3 testes C++ existentes e teste da guarda aprovados. A Sol deve integrar as alterações atuais de `main.cpp`, `professions_native.{cpp,h}`, `professions_guard.h` e `character_sheet.cpp` à sua DLL combinada, sem tomar esta DLL isolada como substituta automática de mudanças paralelas. Retestar duas receitas com e sem materiais até a conclusão, aguardar mais de 45 s em cada etapa, verificar que não surge confirmação vanilla nem produto fora do servidor, e procurar `Crafting Menu suprimido durante oficina CEF`; também testar saída voluntária e abertura normal da forja após sair.

**Instalação (28/11, 21:16):** a DLL combinada da Sol (`C:/Code/_deps/build-bridge-northstar/dist/Release`, 21:04, com as mensagens da guarda) foi instalada no mod `AETHERIUS - NORTHSTAR UI CORE CEF TESTE`, com a entrada no `ui-core-manifest.json` atualizada (SHA-256 `f8cbc354f1e8d53a26f553ba984438d4de37641ac18f06d83e9d4df8b05a7fc2`). A DLL isolada da Terra não foi usada. Backup: `C:/modOrganizer/_backup-northstar-20261128-211602-forja-guard`. Reteste em jogo pendente.

## Expansão para todas as profissões (28/11)

`world-defaults.json` habilita Ferreiro, Artífice, Curtidor, Alfaiate e Cozinheiro. O código das duas cópias de `world.cjs` é idêntico e já escolhe apenas `selectedProfession` do personagem, filtra as receitas por estação e envia somente as de grau suficiente. O modelo expõe uma única profissão selecionada; se passar a suportar duas ao mesmo tempo, será preciso definir como escolher uma delas antes de abrir a bancada. Testes simulados também verificam que Ferreiro não abre curtume e Curtidor não abre forja.

As keywords confirmadas no houseCARL são panela `Skyrim.esm|0A5CB3` (`CraftingCookpot`), forno `HearthFires.esm|0117F7` (`BYOHCraftingOven`) e moinho `Skyrim.esm|09C6DE` (`isGrainMill`); `GrainMill` tem bancada `CreateObject`. O teste antigo atribuía incorretamente outro ID ao moinho. Essas três estações entram no fluxo nativo quando sua keyword e receitas forem resolvidas; a validação efetiva no jogo continua pendente. Se uma sessão reconhecida não tiver keyword utilizável para a ponte, o código tenta abrir a oficina CEF; uma estação não reconhecida não necessariamente abre esse fallback.

As 64 receitas habilitadas de Cozinheiro sem estação continuam indisponíveis, como já estavam: o carregador as descarta e 57 também não têm ingredientes. As 7 com ingredientes e as 57 sem estão listadas em [COZINHEIRO-SEM-ESTACAO.md](COZINHEIRO-SEM-ESTACAO.md); não foram inventados estação ou ingredientes, nem permitida criação gratuita.

O cliente TS já aceita as cinco profissões e encaminha o ID selecionado. As duas famílias do CEF já usam o modo de receita única sem lista. Prévias com dados fictícios: `preview-out/receita_artifice-northstar.png`, `receita_curtidor-northstar.png`, `receita_alfaiate-northstar.png` e `receita_cozinheiro-northstar.png`; a do Ferreiro é `preview-out/profissao-receita-unica.png`. Não há nova animação: forja usa `IdleBlackSmithForgeEnter`, curtume `IdleTanningEnter`; a primeira é suspeita de reabrir o menu, e a segunda também é uma entrada de bancada e requer o mesmo teste, sem causa comprovada para qualquer uma. Cozinha não recebe pose adicional pela oficina CEF.

Testes: paridade de IDs no mundo simulado, Novato: Ferreiro 101, Artífice 17, Curtidor 179, Alfaiate 137, panela 35, forno 4, moinho 1; teste de seleção direta no CEF 5/5. Suíte unitária em cópia temporária completa do runtime local com o teste alterado: 65/65; log `%TEMP%/northstar-profissoes-suite/suite.log`. O contrato no overlay parcial falhou: 11/13 passaram; faltam `integration/host/workshop-engine.cjs` e `integration/ui/modules/professions/alchemy/alchemy-module.js`; saída em `%TEMP%/northstar-profissoes-suite/contract.log`. Uma primeira suíte em cópia incompleta teve 34/40 e seis falhas de caminhos ausentes; não confundir com as seis históricas.

Instalação local: config em runtime e cópia de código SHA-256 `d0f8f7e78b228ab589f9ecab6100ec214c09137b7d1351e1ccceeb994c80a10c`; CEF JS 158716 bytes SHA-256 `720386152e02b06ae06686ecac504be9fbd2e2d7768800c324e5227a8a52dc62`, CSS 92458 bytes SHA-256 `1e715622d04ad2f7fca331b0b724c1e1087fb2dba63defdc3333c90d293c94c2` (já eram iguais); manifesto atualizado. Backups: `C:/modOrganizer/_backup-northstar-20261128-213746-profissoes-todas` e `C:/Code/Aetherius - Servidor Local/_backup-northstar-20261128-213746-profissoes-todas`. Esta etapa não alterou a DLL. Servidor reiniciado, PID 17968, UDP 7777; profissões active e registro de módulos 8 ativos/11 desativados/0 falhas. O log não é livre de erros: registra `server-options.local.json` ausente usando defaults e `resolved context ... aetheriusBeastOriginal ... reason=exception`; stderr tem aviso de depreciação `punycode`.

Roteiro em jogo: selecionar cada profissão e seu grau; na forja testar Ferreiro e Artífice, no curtume Curtidor e Alfaiate, e na cozinha panela, forno e moinho. Conferir lista e grau, ausência da profissão errada, seleção abre só a receita correspondente e não produz item vanilla; testar materiais insuficientes e conclusão com materiais, sair e reabrir. Permanecer mais de 45 segundos em cada oficina, verificar reaparecimento de Crafting Menu/confirmação vanilla e anotar horário e ações; testar a guarda instalada pela Sol e reabertura normal após sair. As contagens simuladas não substituem a observação no jogo.


## Diagnóstico Begin / Advance (28/11, 22:50)

O log anterior preservado no backup mostra `craftingWorkshopBegin` às 22:33:44, 22:33:52 e 22:38:05, sem código de resposta ou inventário: não é possível afirmar qual requisito faltava no jogo. O serviço nativo encaminha profissão e receita; o servidor vincula sessão à estação e profissão selecionada. `assertMaterials` exige, além da receita, `RuinsLinenPile01` ×2 para Alfaiate ou `Charcoal` ×1 para Artífice no início; Curtidor exige tiras ×2. Esses preparos são conferidos separadamente, não consumidos no início; erros de molde podem cobrar custos. Agulha, tesoura, alicate, lupa e bancada de joalheiro são ilustrações fixas no CEF e não são exigências de inventário pelo servidor. Não se removeu a regra de preparo sem evidência de que deva ser gratuita.

A correção distingue falta de preparo no `world.cjs` das duas cópias; os dois `install.cjs` preservam a explicação em respostas recusadas, e o fluxo de oficina CEF exibe mensagem (ou código como último recurso). A raiz exata da recusa observada continua pendente do reteste com a mensagem agora exposta. Teste Node em `%TEMP%/northstar-profissoes-suite/server/gameplay/professions/tests/unit/item-catalog-adapter.test.cjs`: **4/4**, incluindo inventário de receita abastecido, falta de cada preparo e Begin/Advance com preparo; paridade nativa 101/17/179/137 e cozinha 35/4/1. Não é validação em jogo.

Arquivos: `overlay/aetherius-server-main/server/{gamemode/professions,gameplay/professions/integration/host}/{world,install}.cjs`, teste `gameplay/professions/tests/unit/item-catalog-adapter.test.cjs`, e `professions-module.js` do cliente e cópia de integração. SHA-256 world (ambas) `9959349166cc9e28c12bddf8f76866f52deabe3463cad2ca22010c6ef80f2303`; install gamemode `1d20e10806a552d8bb4875303fe4043f4492a66b980180c02473126cd19f6ac7`; install integração `9169dd663add97a1736fa59618a8cfda5e91ab0ccfb15b517eddb57486c69ce8`. CEF instalado 156730 bytes SHA-256 `c781dfc6b3b19bd569ee6218f1d121b9c4569bb5cbaa0e7722bf3b43021a4ce1`, manifesto atualizado. Backup servidor `C:/Code/Aetherius - Servidor Local/_backup-northstar-20261128-225004-oficinas-begin`; mod `C:/modOrganizer/_backup-northstar-20261128-225004-oficinas-begin`. Boot PID 27344: profissões active, 8 ativos/11 desativados/0 falhas; permanecem erros conhecidos de server-options ausente e aetheriusBeastOriginal. Testar em jogo as duas oficinas, registrar mensagem e verificar presença real dos itens de preparo antes de concluir causa.

## Reteste 29/11 — entrada nas oficinas CEF

O ajuste de captura de ponteiro e recuperação do cursor foi instalado para o reteste de Curtidor, Alfaiate e Artífice. Consulte [Entrada CEF](ENTRADA-CEF-RETESTE.md) para diagnóstico, simulação, hashes, backup e passos de validação em jogo.

## Catálogo do Artífice e fonte de ataduras — reteste 29/11

Decisão do dev: Picaretas são exceção à atribuição exclusiva: Ferreiro **e** Artífice Novato as fabricam. O catálogo do Ferreiro foi preservado; o Artífice recebe quatro receitas com IDs próprios e mesmos materiais do Ferreiro (2 lingotes de ferro + 1 lenha). `weapPickaxe` (`Skyrim.esm|0E3C16`) e `SSDRocksplinterPickaxe` (`Skyrim.esm|06A707`) são aceitas pelo canário de mineração; as duas variantes nórdicas também foram copiadas do Ferreiro mas **não constam** da lista atual de ferramentas do Minerador. Não presumir que funcionem na mineração. Os forcados `Pitchfork001/002` (`Skyrim.esm|0F5D07/0F5D08`) custam cada 2 lingotes de ferro + 1 lenha; a bolsa `ARMOAlchSatchelLight` (`Alchemist Outfit Variations.esp|000861`) custa 1 couro + 4 tiras, conforme COBJ do mod, mas na forja; as duas tochas existentes ganharam 1 lenha + 1 tira. Todas são Novato. A forja usa `CraftingSmithingForge` (`Skyrim.esm|088105`). O houseCARL confirmou que os forcados são MISC com `VendorItemTool`, a picareta é WEAP com essa keyword, a bolsa é ARMO, e as tochas são LIGH. Não houve alteração nos records.

Atadura `RuinsLinenPile01` (`Skyrim.esm|034CD6`): antes não era saída de nenhuma receita no catálogo; os consumidores incluem Alfaiate de todos os graus e Artífice Novato/Adepto. O Acervo de profissões não documenta sua origem. No load order ativo, o vencedor é WACCF; pesquisa reversa encontrou as listas `GlassRecl_GarbageMiscCommon` e `GlassRecl_GarbageBottles` do GlassMaking & Recycling, usadas por barris e uma urna, além do baú de Calixto e um container do Ghostshelf Keep. A lista comum contém a atadura diretamente; a busca não encontrou NPC vendedor com referência direta e não prova ausência de venda indireta. Uma instância de NPC não pôde ser analisada pelo houseCARL, portanto o levantamento não é exaustivo. A hipótese de loot avulso vanilla em ruínas não foi verificada por referências posicionadas nesta consulta.

Nova decisão do dev: Alfaiate Novato produz 2 ataduras de 1 `Leather01` (`Skyrim.esm|0DB5D2`) no curtume `CraftingTanningRack` (`Skyrim.esm|07866A`), sem outros materiais. A proporção atende receitas que pedem 1–2 unidades. O preparo normal do Alfaiate exigia ataduras, bloqueando a primeira fabricação: a exceção no motor da oficina é trabalho coordenado separadamente; a instalação desse ajuste deve ser confirmada antes de declarar o fluxo completo. Atualizar o Acervo futuramente: incluir a receita e a exceção de picaretas, e corrigir o conflito de `coleta.md` e `catalogo-e-progressao.md` (enxada) com diário/README e runtime (forcado). Não foi publicado no Acervo.

O gerador agora prefere cada arquivo do overlay ao catálogo oficial correspondente e preserva flags por recipeId. Gerou 1.774 entradas; os novos IDs têm flag ativa. O teste de mundo simulado compara nativo/CEF em todos os cinco graus de cinco profissões e estações de cozinha; Novato Ferreiro 103, Artífice 26, Curtidor 179, Alfaiate 138, cozinha 35/4/1. O mock anterior omitira EditorIDs de duas picaretas e subcontava Ferreiro em 101; corrigido. Confirma um só `weapPickaxe` por profissão e IDs distintos, mas não executa a DLL em Skyrim. A bridge nativa inspecionada guarda COBJs sintéticos por recipeId, restaura e oculta os demais para cada catálogo. Em cópia temporária completa, suíte `node --test .../tests/unit/*.test.cjs` passou **65/65**, saída `%TEMP%/northstar-artifice-suite-final.log`, usando `world.cjs` e `workshop-engine.cjs` atualizados em paralelo no overlay; antes uma execução intermediária com world antigo falhou **63/65**, incluindo a nova asserção da atadura e um teste de cozinha, e uma cópia incompleta falhou **54/57** por caminhos ausentes. Repetir integrado após conclusão do outro worker. Sem validação em jogo.

Arquivos: `overlay/aetherius-server-main/server/gameplay/professions/config/catalogo-itens/{Artifice_Novato,Alfaiate_Novato}.json`, `config/receitas-sem-cobj.json`, `tools/gerar-receitas-sem-cobj.mjs`, teste `tests/unit/item-catalog-adapter.test.cjs`. SHA-256 instalado: Artífice `e80f8e8eb018ff7eaae6ea4c7a1d7cf90402c87a763423265d1041b893db373e`; Alfaiate `8344e404a139b5760cdec51dfd7a0f9938f91acae6a842f65a173bace95a`; lista `0a4dcfeef2703fd115c592de60e3bc9f69bd14677db84c23ac21744c2271928c`. Gerador `012547af750421a4d4c96145ea72444b775cbaa7d3def99828d9d66d31b350e9`. Backup anterior `C:/Code/Aetherius - Servidor Local/_backup-northstar-20261128-225545-artifice-catalogo`. Reinício PID 22432: governador active, executores prontos e boot 8 ativos/11 desativados/0 falhas de módulo; log ainda registra `server-options.local.json` ausente e exceção `aetheriusBeastOriginal` já conhecidas. Nenhuma DLL ou arquivo do mod foi instalado nesta tarefa.


## Exceção para produzir o próprio preparo (28/11, 22:58)

`world.cjs` compara, no catálogo autorizado, o ID resolvido da saída ao ID do preparo da profissão; apenas se forem iguais dispensa a posse inicial. O custo da receita e as etapas continuam obrigatórios; uma falha de molde na receita isenta reinicia sem exigir/consumir o item inexistente, mas não entrega produto nem pula minijogo. Receitas comuns continuam a exigir o preparo e a pagar perdas por falha. O snapshot expõe contagem de itens comuns no inventário, quantidade exigida e exceção por receita; o CEF mostra disponível / necessário e identifica a receita isenta. Os dois `world.cjs`, dois `workshop-engine.cjs`, módulos CEF cliente/integração e testes de mundo/contrato foram alterados; o catálogo pertence à outra tarefa.

Carvão é `Skyrim.esm|033760`, `Charcoal`, nome vencedor `Vara de carvão` (houseCARL, perfil AETHERIUS - NORTHSTAR TESTE). O runtime de mineração usa esse mesmo FormID 210784 como bônus: Novato recebe um por ciclo de ferro segundo configuração e `calculateMiningReward`, testado na suíte. Assim a fonte governada é mineração por Minerador, com necessidade de transferência entre personagens/jogadores caso aplicável; a disponibilidade de comércio/transferência não foi verificada aqui. Na load order, listas de vendedor/minério incluem o item e COBJs de Sorcerer e GlassMaking o produzem, mas não se demonstrou que compras ou criação vanilla estejam autorizadas no servidor; a receita GlassMaking consta em `_Excluidos.json` como fora das profissões, e nenhuma saída Charcoal foi encontrada nos catálogos governados ativos pesquisados. Não se criou uma fonte nova.

Validação com catálogo real do outro worker em cópia completa: `node --test .../tests/unit/*.test.cjs` **65/65**, `%TEMP%/northstar-profissoes-suite/integrado-preparo.log`; fluxo real 1 couro → 2 ataduras começa sem nenhuma, falha molde e tenta de novo, conclui todas as etapas e confirma troca de inventário; sem couro recusa, outra receita de Alfaiate sem preparo recusa, Artífice sem carvão recusa e avança com ele. Contrato CEF para 0/2 e 0/1 **1/1**, escolha nativa **5/5**, política de mineração **9/9**. Primeiro teste intermediário falhou por traço de 401 pontos, corrigido para dentro do limite; outro falhou por catálogo temporário defasado, corrigido ao atualizar a cópia de teste; teste do CEF cliente inicialmente falhou por mock sem `classList.toggle`, corrigido. Não é validação em jogo.

Instalados no runtime e cópia local: SHA-256 `world.cjs` (ambos) `ac3007c236747865fe3609f4a0facd3044a3e3040ae33785eef0e41bdc074881`; `workshop-engine.cjs` (ambos) `173f0906be7768478071561d7d8857665f8233782db2bfeffcb649cf85ec7ff0`; CEF 157679 bytes `6172b455a89ccfc228877ed4f7d3014ce27c826b488c784169ad0f0f3b6526ad`. Manifesto do mod verificado **290/290**; captura de ponteiro no contêiner preservada, DLL e host não alterados. Backups `C:/Code/Aetherius - Servidor Local/_backup-northstar-20261128-225807-preparo` e `C:/modOrganizer/_backup-northstar-20261128-225807-preparo`. Reiniciado PID 25168, profissões active, boot 8 ativos/11 desativados/0 falhas de módulo; mantidos avisos conhecidos server-options ausente e exceção `aetheriusBeastOriginal`. Reteste do dev: criar atadura do zero e outra peça, testar Artífice com/sem carvão e verificar contadores e cursor.

## Picareta nórdica só no Ferreiro Mestre (29/11, Opus)

Decisão do dev: a "Picareta Nórdica Ancestral" é receita **apenas do Ferreiro Mestre**. As duas variantes (`DLC2AncientNordPickaxe` `Dragonborn.esm|0398E6` e `DLC2RR03NordPickaxe` `Dragonborn.esm|0206F2`) saíram do Ferreiro Novato (`blacksmith.tool.dlc2-*`, agora com `requiredRank: master` e classificação `DECISAO-DEV-PICARETA-NORDICA-MESTRE`) e do Artífice Novato (`artificer.tool.dlc2-*`, removidas). `Ferreiro_Novato.json` e `Ferreiro_Mestre.json` passaram a ter cópia no overlay (antes vinham do oficial); finais de linha originais preservados. Materiais mantidos (2 lingotes de ferro + 1 lenha) até o dev decidir outros. O Ferreiro Mestre continua bloqueado globalmente (`masterBlockedProfessions`), então essas receitas só aparecem quando o dev liberar. Elas também não constam das ferramentas do Minerador.

Contagens: Ferreiro Novato 106 → 101 ativas no nativo, Ferreiro Mestre 167, Artífice Novato 26 → 24. Suíte em cópia temporária completa: **66/66**, com asserção nova (picareta nórdica ausente do Artífice em todos os graus e presente no Ferreiro só no Mestre); log `%TEMP%/northstar-picareta-suite.log`. Instalado no servidor local (3 catálogos + `receitas-sem-cobj.json`), reiniciado (PID 17208): profissões `active`, módulos 8 ativos/11 desativados/0 falhas. Backups: `C:/Code/Aetherius - Servidor Local/_backup-northstar-20261128-231534-picareta-nordica` e, do overlay, `_backup-overlay-20261128-231434-picareta-nordica`.

Complemento (29/11, decisões do dev): as duas picaretas nórdicas do Ferreiro Mestre passam a custar **2 lingotes de ferro + 1 lenha + 3 lingotes de ébano** (`IngotEbony` `Skyrim.esm|05AD9D`, "Lingote de Ébano", confirmado no houseCARL). Elas também entram como **ferramenta do Minerador**: `mining-local-canary.json` (agora com cópia no overlay) recebe `"Dragonborn.esm|0398E6"` e `"Dragonborn.esm|0206F2"` em `tools.pickaxeFormIds`, e as duas cópias de `catalog.cjs` aceitam FormKey em texto além do ID numérico do Skyrim.esm. O dev pretende dar a ela algo especial depois. Suíte: **66/66** (`%TEMP%/northstar-picareta-suite2.log`). Instalado no servidor local (backup `_backup-northstar-20261128-232225-picareta-ebano-mineracao`), aplicado sobre o `catalog.cjs` da coleta de ervas; servidor e overlay conferidos idênticos, boot 23:22 com 0 falhas.
