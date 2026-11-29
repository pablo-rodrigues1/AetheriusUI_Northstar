# Fase 6.3 — Mapa nativo integrado à Aetherius

Análise de 27/11/2026 para revisão do desenvolvedor. A matriz classifica Mapa como nativo. A abertura nativa já existe e a entrega proposta é acrescentar pontos da Aetherius ao mapa do mundo. [Matriz de menus](matriz-menus.md)

## Fonte

- Map Menu Extension (GPL-3.0), clonado em diretório temporário no commit `75ca1684d8d29447c6c5684447eead99fea1cca6`. As referências a `src/*.cpp` nesta seção usam esse commit. O `meta.ini` instalado no MO2 indica `1.0.0.0` (L3–4). A correspondência exata entre a DLL instalada e o commit fica a confirmar. [Código do Map Menu Extension](https://github.com/jpsteel/skyrim-mapmenu-extension/tree/75ca1684d8d29447c6c5684447eead99fea1cca6)
- FFDec 26.5.0 exportou os scripts de `map.swf`, `mapextension.swf` e `mapextensionhint.swf` do pacote montado. Comparei SHA-256 com as instalações locais. `map.swf` corresponde ao Norden e os dois filmes `mapextension*` correspondem ao Map Menu Extension. As linhas de ActionScript abaixo referem-se à saída do FFDec. A origem do desenho do HUD consta no manifesto, e os hashes de `Compass.swf` e da DLL de CNO também conferem com Norden e Compass Navigation Overhaul, respectivamente. `mod/MANIFEST.md` L46–47, L53 e L62.
- O houseCARL viu o perfil local **AETHERIUS - GRAFICO - QUALIDADE** ainda com `map.swf` e `Compass.swf` vencedores do Untarnished e nenhum dos dois `mapextension*` fornecido por mod ativo. A varredura não incluiu as BSAs base por falta da configuração de arquivos. A análise do pacote montado descreve a instalação planejada. O vencedor depois da instalação do pacote fica a confirmar em ambos os perfis.
- As referências a `client/` e `server/gamemode/` usam o snapshot de `C:\Code\Aetherius - OFICIAL`. Onde indicado, a ponte da Northstar vem do `overlay/`. [RETOMADA](../RETOMADA.md)

## Como o Map Menu Extension funciona

- A DLL registra **MapExtension** (`mapextension.swf`) e **MapExtensionHint** (`mapextensionhint.swf`). Ao abrir o **MapMenu** do jogo aparece a dica. O atalho do mod abre o seletor de Tamriel. O INI instalado define Espaço para abrir, R para regiões, F para modo, A/D para percorrer e os códigos de controle. A troca de mundo enfileira o alvo e reabre o mapa nativo com outro worldspace de visualização. Tratar essa navegação separadamente de viagem rápida. `src/main.cpp` L17–23, L118, `MapExtension.h` e `MapExtensionHint.h` L15–16, `EventProcessor.cpp` L43–105, L231–321, `MapExtension.cpp` L75–114, `Map Menu Extension.ini` L1–16.
- Em `kDataLoaded` a DLL carrega os JSONs de `Data/interface/worldmaps` e os de `tactical/factions`, `tactical/climates` e `tactical/regions` (regiões em subpastas por província). O catálogo de mundos usa nome, ID, plugin e região, com opções como nuvens e centro do mapa. `worldmaps/skyrim.json` instalado exemplifica esses campos. O INI configura atalhos, e os JSONs fornecem definições locais carregadas na inicialização. `src/main.cpp` L17–23, `Utility.cpp` L37–42, L1030–1189, L1202–1447, L1464–1515, `worldmaps/skyrim.json` L1–7.
- **Alianças** usam `factionId` com troca opcional por valor de keyword da localização. **Recompensas criminais** usam `GetCrimeGold()` da facção do jogo. **Clima** é uma classificação regional por estação, com a estação do Seasons of Skyrim quando disponível e valor padrão 3 na falta da API. No JSON instalado de Whiterun constam `CWOwner`, `CrimeFactionWhiterun` e quatro entradas sazonais. Esses caminhos refletem dados locais do Skyrim. `Utility.cpp` L235–328, `EventProcessor.cpp` L128–211, `worldmaps/tactical/regions/skyrim/whiterun.json` L1–16.

| Filme e clipe | Métodos chamados pela DLL | Evidência |
|---|---|---|
| Dica, `_root.MapExtensionHint_mc` | `setButton`, `setWidescreen` | `EventProcessor.cpp` L77–101 |
| Seletor, `_root.MapMenuExtension_mc` | `SetWorldOptions`, `SetTacticalRegions`, `SetSeasonText`, `SetGamepad` na abertura | `EventProcessor.cpp` L104–229 |
| Mesmo seletor | `SetStats` em resposta ao `GetStats` do SWF. Exibe locais descobertos e contagens de missões | `MapExtension.cpp` L116–150, `MapExtension.as` L392–405, L487–496 e L701–727 |
| Mapa do jogo | `updateButtons` no painel de botões | `Hooks.cpp` L268–361 |

O seletor chama `PlaySound`, `CloseMenu`, `ChangeWorld` e `GetStats` por `GameDelegate`. A comparação dos métodos nativos com o SWF mostra o limite da integração pronta. `SetWorldOptions` agrupa opções nos clipes existentes de `TamrielMap`. `SetTacticalRegions` reseta os clipes e só aplica entradas cujos nomes de província e região já existem em `TamrielTacticalMap`. `ShowAlliances`, `ShowCrime` e `ShowSurvival` alternam as três visualizações previstas. Um JSON extra pode parametrizar regiões existentes. Para pontos com coordenadas ou um quarto modo, é preciso adicionar uma interface de apresentação. `MapExtension.cpp` L55–60, `mapextension.swf` → `__Packages/MapExtension.as` L511–700.

## O que o CEF de mapa faz hoje

- O módulo `map` registra a rota `/map`, entrada 6 do radial e capacidade `map.open`. Ao ativar, chama `AetheriusNativePresentation.openMap`. O módulo consiste nesse registro e nessa chamada. A interface visível é o **MapMenu** do jogo. Não encontrei no módulo camadas, marcadores, pedidos de casas ou grupo, mapa web ou ações de viagem. `client/ui-core/modules/map/map-module.js` L1–13.
- O caminho direto do módulo envia `mapOpen` à bridge. Ela valida o estado do jogo e dos menus, fecha a view e enfileira a abertura do **MapMenu**. A bridge também trata cancelamento e confirma a abertura. `client/ui-core/frontend/native-presentation.js` L8–31, `client/ui-core/native/src/main.cpp` L774–812 e L1587–1597.
- Há também um controlador de envelopes `map` no cliente. `NativeMapControl` valida sessão, conexão e foco, prepara um ticket de 5 s, confirma ou cancela e, após a liberação do foco, aciona uma vez a tecla configurada para `Quick Map`. Emite `nativeMapState` com sucesso ou falha. O serviço intercepta esses envelopes antes de encaminhá-los. Esse caminho e a abertura direta da bridge têm a mesma finalidade local. O módulo acima usa o caminho direto. `client/src/services/services/nativeMapControl.ts` L15–36, L39–64 e L74–90, `aetheriusUiService.ts` L133, L189 e L219.
- No pacote Northstar, `interface/tweenoptions/map.json` já aponta **MAPA** diretamente para `skseName: MapMenu` (L1–7). O pedido de dados pode partir da abertura do menu, cobrindo o Tween e o atalho do jogo. Nenhum recurso do módulo CEF de Mapa requer fallback identificado nesta análise.

## Proposta — Mapa do mundo com uma camada Aetherius

Manter a navegação, mapa local, busca de locais e marcadores do jogo no `map.swf` do Norden. Usar o Map Menu Extension como seletor de mundos e manter o CNO no HUD com a bússola e lista de missões no estilo Norden. A camada Aetherius começa no **mapa do mundo** e usa ícones Norden, fonte Sovngarde e rótulos pt-BR. A bússola continua funcionando em conjunto com o mapa. Mostrar nela um destino Aetherius selecionado fica para um protótipo posterior, com os mesmos dados filtrados. No pacote, a parte confirmada do CNO é a substituição de clipes no HUD via Infinity UI e o INI Norden com distância, marcadores e lista de missões. Uma API de CNO para receber pontos do servidor fica a confirmar. `map.swf` → `__Packages/Map/MapMenu.as` L269–307, `mod/MANIFEST.md` L46–47 e L62, `SKSE/Plugins/CompassNavigationOverhaul.ini` L6–71.

### Onde a bridge escreve

1. A bridge já usada pelo Character Menu pode recuperar o filme do menu aberto e invocar ActionScript na thread de UI. O mapa do Norden instancia `_root.WorldMap`. Prototipar um método próprio nesse filme, por exemplo `WorldMap.SetAetheriusMarkers`, com clipes exclusivos para desenho e legenda. Usar a **DLL existente** como ponte, sem DLL adicional ou ESP novo no desenho inicial. Isso exige extensão do SWF e trabalho de integração da projeção. A viabilidade em jogo fica a confirmar. `overlay/.../client/ui-core/native/src/character_sheet.cpp` L29–35, L151–177, `map.swf` → `frame_1/DoAction.as` L1–17.
2. A distinção principal em relação à ficha é a câmera. O SWF cria os marcadores do jogo a partir de `MarkerData`. `RefreshMarkers` recebe posições já normalizadas e multiplica por largura e altura do mapa. Para os pontos Aetherius, a bridge precisa obter projeção com a câmera do **mundo exibido** pelo MapMenu e recalculá-la ao mover, girar ou ampliar o mapa. O código analisado confirma o formato consumido no SWF, e a API ou ponto de integração para projetar coordenadas 3D arbitrárias fica a confirmar no protótipo. Manter os clips e IDs Aetherius fora de `MarkerData`, que é recriado pelo motor e indexado pelas rotinas de seleção e clique. `MapMenu.as` L94–105, L114–219, `Hooks.cpp` L1209–1310.
3. O seletor `MapExtension` pode receber dados agregados por região em uma etapa posterior. Invocar `SetTacticalRegions` reaproveita apenas polígonos e campos da camada existente e reseta seus dados. Para uma visão política da Aetherius, propor método e modo próprios no SWF, associados a IDs de território validados. Conservar ou ocultar as três camadas do Skyrim é decisão do desenvolvedor. `MapExtension.as` L565–700.

### Dados e origem no servidor

| Dado no mapa | Fonte confirmada e proposta |
|---|---|
| **Minhas propriedades** | `residences` filtra por perfil e conta em `store.cjs` L227–240. O catálogo tem `name` e `refs` tipo `entry` com descritores verificados. Usar a mesma regra de propriedade em um adaptador de leitura dedicado, com o catálogo e o cache saudável do sistema. Escolher entrada pública de chegada exterior com `host.resolve` e `mp.get(ref, 'locationalData')`. Caso haja várias entradas, escolher uma âncora de mapa por imóvel. Se a referência exterior ou a associação a worldspace não estiver disponível, omitir o ponto até haver âncora validada. Não usar a entrada de compra/gestão para montar o mapa: ela executa `retireLegacyKeys` e chama a consulta de propriedades com lock, além de retornar informações desnecessárias. `residences/catalog.cjs` L27–50, `host.cjs` L5–30, `service.cjs` L32–45 e L62–64, `store.cjs` L227–240, `install.cjs` L75–105 e L184–198. |
| **Membros do grupo** | `mp.__skySocial.group(actorId)` resolve o grupo e seus membros. O modelo social já publica identidade projetada e presença, sem coordenadas na lista de membros. O servidor pode coletar `pos` e `worldOrCellDesc` dos membros autorizados, como o sistema já faz para testar proximidade. Começar com outros membros online, vivos, no mesmo mundo exterior e dentro da política de compartilhamento. Reusar a regra de identidade e ocultar pontos que permitam inferir disfarces, transformações ou interiores privados. Essa política de localização é nova e precisa de aprovação. `skysocial/src/index.js` L64–68, `system.js` L13–24 e L184–196, `identity.js` L29–51. |
| **Casa política, sede ou castelo** | **Casas** (`sky-houses`) modela associação a casa/guarda, cidade e território. O catálogo de castelos tem referências de portas e validação dos pares. Se o desenvolvedor quiser esta camada, usar a sede pública com âncora aprovada por cidade ou castelo, e o vínculo político retornado pelo sistema. Aplicar a mesma regra de exposição por perfil. O painel de Casas e sua integração municipal com residências são pontos de consulta para adaptação. `sky-houses/src/runtime.js` L103, `system.js` L139, `castles.js` L3–26, `aetherius-residences.js` L54–65. |
| **Oficinas, bancos e guildas** | Reservar espaço no contrato para oficinas e a futura sede de guilda. O código de bancos já oferece pontos de atendimento (`publicPoint`), se houver interesse em habilitá-los. Catálogo e regras de visibilidade de oficinas e sedes ficam a confirmar. `sky-houses/src/locations.js` L17–26, [contrato de personagem](contrato-dados-personagem.md). |

### Contrato proposto

O mapa recebe uma projeção dos campos `house`, `party` e, futuramente, `guild` do contrato comum. Identidade, vínculos e permissões vêm dos adaptadores dos donos desses sistemas. A ficha nativa, o painel de Grupo e Propriedades podem usar os mesmos adaptadores de leitura, cada qual com os campos de que precisa. A posição de grupo fica no contrato do mapa, com prazo curto, sem ampliar o snapshot permanente da ficha. [Contrato de dados de personagem](contrato-dados-personagem.md)

| Mensagem proposta | Campos e comportamento |
|---|---|
| `map:subscribe` | `{version, requestId}`. O roteador autentica a sessão ativa e resolve o personagem pelo remetente. Inscrição limitada por jogador e com expiração. |
| `aetheriusMapSnapshot` | `{version, requestId, rev, validForMs, layers, markers}`. `layers` indica disponibilidade por sistema, incluindo `guild: false` inicialmente. Cada marcador contém `{id, kind, label, icon, worldspace, x, y, z}`. `id` é opaco para o consumidor, `icon` é um ID do conjunto visual, `worldspace` é um descritor estável entre load orders e as coordenadas são unidades do motor. Nenhum dado de conta, interior privado, estado oculto ou referência clicável de viagem. |
| `map:unsubscribe` | Encerra a inscrição. O servidor também expira a inscrição por inatividade ou sessão encerrada. |

Seguir o padrão da ficha para transportar o snapshot por `customPacket` e repassá-lo da camada TS à bridge. Abrir a partir de `MenuOpenCloseEvent`, enviar instantâneo inicial e atualizar somente com o menu ativo. Revalidar permissões em cada montagem, limitar frequência, tamanho e quantidade de marcadores e descartar valores não finitos. Remover entradas revogadas no snapshot seguinte e ao expirar. Descartar respostas atrasadas por sessão, geração de abertura e revisão. A reabertura do MapMenu na troca de mundo deve esconder imediatamente pontos de outro contexto. O cliente filtra para a superfície exibida e a bridge só desenha. Visibilidade é decidida no servidor antes do envio. Incorporação de seleção de destino exige decisão própria. O cliente já chama `enableFastTravel(false)` no update. O protótipo deve preservar esse comportamento e não introduzir ação de viagem. `client/src/services/services/disableFastTravelService.ts` L3–11, `client/src/index.ts` L156, [padrão da ficha](CHARACTER-MENU.md#implementado-2711-opus--sem-teste-em-jogo).

## TAB (Tween)

- Manter o botão **MAPA** já presente no pacote e a ação nativa `Quick Map`. Observar a abertura real em ambos os caminhos. A remoção de rotas e fallbacks de abertura CEF pode ser avaliada após conferir consumidores externos e a confirmação no jogo. `mod/AETHERIUS - NORTHSTAR UI/interface/tweenoptions/map.json` L1–7, `nativeMapControl.ts` L28–36.

## Etapas

| Etapa | O quê | Executor sugerido |
|---|---|---|
| M1 | Prototipar um ponto de teste sobre um local conhecido no `map.swf` Norden via bridge. Validar projeção e convivência com Map Menu Extension antes de integrar dados reais. | Sol |
| M2 | Montador do snapshot no servidor com adaptadores de propriedades e grupo, limites, autorização e remoção de pontos revogados. | Terra |
| M3 | Transporte TS/bridge, ciclo de vida do MapMenu e atualização sem recriar clipes a cada amostra. | Terra |
| M4 | Ícones, filtro e legenda pt-BR no mapa. Conferir fonte, botão MAPA e compatibilidade do pacote com os dois perfis. | Terra |
| M5 | Teste em lote. Decidir, com os resultados, se haverá pontos na bússola e camada política no seletor. | Dev e Terra |

## Riscos a conferir em jogo

1. **Projeção.** Conferir posição em zoom, rotação, pan, redimensionamento, ultrawide e troca de mundo. Testar pares cidade/interior e worldspaces filhos. O mapa local precisa continuar usável, com a camada do mundo oculta. Confirmar que a busca e seleção originais funcionam e que um clique num ponto Aetherius não dispara viagem rápida.
2. **Ciclo de vida.** Abrir pelo Tween e pela tecla remapeada, voltar do seletor, testar teclado e controle, fechar durante a resposta e reabrir após troca de personagem. Conferir teclas do seletor, ordem de carregamento do SWF e a bússola do CNO com Infinity UI. Verificar também o custo de atualização com um grupo em raide, que chega a 20 membros. `skysocial/src/system.js` L37–53.
3. **Visibilidade.** Testar compra, revenda, perda de sessão, saída e expulsão do grupo, morte, máscara e transformação. Verificar ausência imediata de pontos quando muda o contexto visível e ausência de dados restritos no pacote enviado. Conferir imóveis com várias entradas e referências que resolvem para interior.
4. **Camadas locais.** Conferir se alianças, recompensas e climas do Skyrim são adequados ao RP antes de exibi-los no pacote final. A nomenclatura pode sugerir que refletem o servidor. Conferir a tradução e a fonte também no seletor e na dica da extensão.
5. **Fallback.** O CEF atual só abre o mapa e por isso não oferece uma solução de marcadores. Se a projeção no mapa nativo falhar no protótipo, manter o mapa nativo para navegação e levar ao dev a decisão sobre uma lista de localizações em Propriedades/Grupo ou um novo painel CEF. Nesse caso, registrar explicitamente os pontos afetados e a limitação técnica da projeção.

## Decisões pedidas ao dev

1. **Escopo de propriedades.** Começar só pelas residências próprias? Incluir residências de que o personagem é membro, ofertas públicas e sedes de Casas em camadas optativas?
2. **Grupo e RP.** Aprovar pontos só para membros online e vivos, no mesmo mundo exterior? Definir se o compartilhamento é opt-in, se há limite de distância ou posição aproximada e que casos de disfarce exigem esconder o ponto.
3. **Camadas do seletor.** Exibir alianças, recompensas e clima do Skyrim com rótulos próprios, ocultá-las ou planejar a substituição por dados do servidor?
4. **Interação.** Aprovar o protótipo de uma camada de leitura no SWF Norden pela bridge existente? Um ponto pode virar destino na bússola em fase posterior, ou a primeira entrega deve ficar só com ícone e legenda?

## Respostas do dev (28/11) e mapa político

- **Termos:** *Casa* = família nobre (estilo Game of Thrones); *Propriedade* = residência do jogador.
- **Mapa vanilla:** fica como está (nativo, sem camada nova por enquanto).
- **Pedido:** mostrar no Map Menu Extension, só para Skyrim, qual Casa Maior (9 reis, uma por hold) domina cada hold, sincronizado com o painel dos reis. Cada hold tem uma cor original; uma hold anexada passa a ter a cor do conquistador.

**Viabilidade: sim.** O `MapExtension.as` já tem polígonos por território (`TamrielTacticalMap`) e a função `SetTacticalRegions(regionOptions)`, que aceita `factionColor` por região (hex ou número) e pinta com `Color.setRGB` (L565-700; `ShowAlliances` L650). É o mecanismo da camada "alianças" vanilla. A bridge chama essa função com as cores vindas do servidor, como já faz na ficha. Nenhum SWF novo é necessário para a cor; renomear a camada "Alianças" para "Domínios" e o tooltip com o nome da Casa exigem só edição de texto/tradução.

**A confirmar:**
1. Os IDs dos polígonos do `TamrielTacticalMap` de Skyrim correspondem às 9 holds (`sky-houses/src/territories.js`).
2. O servidor oficial (`sky-houses`) hoje modela **uma Casa Maior por hold** (`city-governments.js:8-9`) e não tem guerra nem anexação no código lido. Falta a fonte do "painel dos reis" e das guerras: onde fica o estado de quem domina cada hold?

## Especificação do mapa político (dev, 28/11)

**Modelo atual mantido:** uma Casa Maior por hold, com a sede na capital (`sky-houses`). A guerra existe só no RP; o código registra o resultado.

### Domínio (anexação), só pela Staff
- Painel adm: **Anexar Holds** e **Desanexar Holds**. Estado `dominion: {holdId -> holdId dominante}`, guardado pelo servidor (persistido e auditado em `records`, como `king-appoint`).
- Um reino vai de 0 a 9 holds. Uma hold desanexada volta à própria Casa Maior. Uma hold é dominada por exatamente um reino.
- Só a Staff pode alterar (`houses.admin(actor)`).

### Cores (lore)
Cada hold mantém a cor original; as holds dominadas recebem a cor do reino dominante. Proposta inicial, ajustável:

| Hold | Capital | Cor |
|---|---|---|
| haafingar | Solitude | vermelho escuro `#7a1414` |
| whiterun | Whiterun | amarelo `#d4a017` |
| eastmarch | Windhelm | azul escuro `#1f3a68` |
| winterhold | Winterhold | azul claro `#7fb3d5` |
| rift | Riften | roxo `#5b2a6e` |
| reach | Markarth | marrom/bronze `#8a5a2b` |
| falkreath | Falkreath | verde escuro `#2f5a2f` |
| pale | Dawnstar | cinza-azulado `#6b7b8c` |
| hjaalmarch | Morthal | verde-oliva `#5d6b3a` |

### Guerra (painel dos reis)
- No painel dos reis: **Declarar Guerra**, com escolha de uma ou mais holds alvo e confirmação. Só o Rei (líder da Casa Maior) declara, em nome do reino.
- Cada guerra cria uma **Zona Vermelha de Guerra**: a hold do agressor, a hold alvo e as holds **entre elas** (menor caminho no grafo de vizinhança das holds; empate → todas as do empate). Pintura vermelho vibrante `#ff1a1a`, sobrepondo a cor de domínio; tooltip "Zona Vermelha de Guerra" e a lista das guerras.
- Várias guerras ao mesmo tempo: cada uma tem sua própria zona, e a união delas é pintada. Uma hold presente em duas guerras lista as duas.
- Encerrar guerra: **somente a Staff**, no painel adm (decisão do dev, 28/11).
- Ao confirmar: mensagem para **todos os jogadores online**, com o mesmo mecanismo da descoberta de local (centro-topo da HUD), em maiúsculas: `WHITERUN DECLARA GUERRA A SOLITUDE` (várias: `… A SOLITUDE E RIFTEN`). Os nomes usam a capital.

### Cliente
- A bridge chama `SetTacticalRegions` no Map Menu Extension (só no mapa de Skyrim), com `factionColor` por hold, e mantém a camada "Alianças" renomeada para **Domínios**. Atualiza ao abrir o mapa e a cada mudança, se o mapa estiver aberto. O mapa vanilla não muda.
- Snapshot servido pelo servidor: `{rev, holds:[{id, owner, color}], wars:[{id, attacker, targets, zone}]}`. O cliente só desenha.

## Implementação do overlay (28/11)

A Staff S+ usa **Governos das cidades → Domínios** para anexar ou desanexar várias holds e encerrar uma guerra. O Rei usa **TAB → Casas → Território** para selecionar os alvos e confirmar a declaração. A sessão ADM, a revisão e o motivo são validados antes da mutação. O servidor também confere a Casa, a liderança, os IDs e a validade da ação. Uma hold já pertencente ao reino informado pode acompanhar outras em uma operação que efetivamente altere o domínio. Cada hold é uma unidade indivisível.

O JSON já usado por Casas persiste `dominion`, `wars`, `politicalRev` e os respectivos `records` na mesma gravação. Estado legado começa com domínio próprio e sem guerra. Registros de uma hold ainda sem Casa ficam sob `political:<hold>` e aparecem no painel de registros assim que a Casa Maior for provisionada. A anexação troca o proprietário direto da hold, inclusive se ele próprio perdeu sua sede. Desanexar restaura a Casa original. A declaração usa a hold-sede do Rei como origem, mesmo que ela esteja anexada, e só aceita alvos externos ao seu domínio. Um mesmo agressor pode manter várias guerras, sem repetir um alvo que já está em uma guerra dele.

### Grafo de vizinhança

O grafo representa as fronteiras terrestres entre holds, incluindo passagens por fronteiras montanhosas. As arestas têm custo unitário e são bidirecionais. Cada aresta aparece uma vez na tabela.

| Hold | Fronteiras |
|---|---|
| Haafingar | Reach, Hjaalmarch |
| Hjaalmarch | Reach, Whiterun, Pale |
| Pale | Whiterun, Winterhold, Eastmarch |
| Winterhold | Eastmarch |
| Reach | Whiterun, Falkreath |
| Whiterun | Falkreath, Eastmarch, Rift |
| Eastmarch | Rift |
| Falkreath | Rift |

Uma hold integra a zona se a soma das distâncias mínimas até o agressor e até algum alvo for a distância mínima entre o agressor e esse alvo. Isso inclui todos os caminhos empatados. Exemplo: Haafingar → Whiterun atravessa Reach ou Hjaalmarch, e a zona inclui os dois. A união das zonas ativas tem cor `#ff1a1a`. Encerrar uma guerra preserva as zonas das outras.

### Entrega e integração

- `overlay/aetherius-server-main/server/gamemode/sky-houses/src/political-map.js:10` define a paleta e o grafo. `:79` contém ações Staff, `:109` a declaração, `:124` a montagem do snapshot e `:150` o broadcast.
- `overlay/aetherius-server-main/server/gamemode/sky-houses/src/runtime.js:7` publica mudanças e alimenta o painel. `core-bridge.js:5` permite a declaração pelo TAB, `ui.js:124` renderiza o painel legado e `records.js:54` recupera registros anteriores à instalação da Casa.
- `overlay/aetherius-server-main/server/gamemode/sky-houses/src/admin-panel.js:27` valida a sessão Staff. `overlay/aetherius-server-main/server/gamemode/admin-panel/jarl-admin.cjs:56` recebe as ações pelo fluxo ADM autenticado e auditado.
- `overlay/aetherius-server-main/server/gamemode/phase0-basic.js:477` atende `politicalmap:request` pelo roteador, no mesmo transporte da ficha. O wire envia `aetheriusPoliticalMap` com `rev`, `holds`, `wars` e `ownerNames` para os tooltips. Cada declaração efetiva publica o snapshot e um `aetheriusWarAnnouncement` a todas as sessões online. Mudanças de domínio e encerramentos publicam o snapshot.
- `overlay/aetherius-client-main/client/admin-panel/app.js:571` inclui a tela ADM. `overlay/aetherius-client-main/client/ui-core/modules/house/house-render.js:124` inclui a ação no painel TAB.
- `overlay/aetherius-client-main/client/src/services/services/politicalMapService.ts:7` recebe pacotes, filtra revisões antigas e entrega os eventos SKSE. `overlay/aetherius-client-main/client/src/index.ts:121` instala o serviço.
- `overlay/aetherius-client-main/client/ui-core/native/src/political_map.cpp:163` escreve no filme separado `MapExtension` quando o MapMenu está em Tamriel. A extensão mantém os valores de crime e clima ao reaplicar os dados. `political_map.h:5`, `main.cpp:1751` e `CMakeLists.txt:25` conectam o módulo à bridge.
- `overlay/.base.json:62` registra os hashes dos arquivos oficiais copiados e as entradas novas do overlay.
- `i18n/pt-BR/Map Menu Worldspace Selection_ENGLISH.txt:12` traduz `$ALLIANCES` como **Domínios**. O empacotador de traduções entrega a alteração no mod único.

O dump FFDec confirma o sprite `TamrielTacticalMap_mc` 214, com o clipe `skyrim` 103. Seus filhos `reach`, `haafingar`, `hjaalmarch`, `pale`, `winterhold`, `eastmarch`, `whiterun`, `falkreath` e `rift` correspondem um a um aos IDs em `territories.js`. O MapMenu pede o snapshot ao abrir. O seletor aplica o cache ao abrir e recebe as mudanças enquanto estiver aberto.

### Anúncio de guerra e teste em jogo

No `hudmenu.swf` efetivo do pacote Northstar, o callback `SetLocationName` está vazio. O dump confirma que `HUDMovieBaseInstance.LocationLockBase.LocationNameBase` ainda contém a animação de descoberta. A bridge escreve o texto no `LocationTextInstance` dessa animação, posiciona o clipe no centro superior e toca a timeline. Em um HUD sem o clipe, usa a mensagem nativa `kLocationDiscovery`. O serviço TS espera o fim de menus que encobrem a HUD e espaça anúncios simultâneos para que a animação possa rodar. Implementação em `political_map.cpp:206`.

- Node v22.14.0, sobre a base oficial mais o overlay temporário. Novo teste `sky-houses/src/political-map.test.cjs:25` com **8/8**. Somando a regressão da ficha, **14 testes, 14 aprovados, 0 falhas**. `node --check` aprovado em 12 arquivos JS/CJS. Os dois arquivos TS transpilaram sem diagnósticos.
- MSVC, CommonLibVR `ng` e headers de `C:/Code/_deps`. `political_map.cpp=0` na compilação isolada. `main.cpp=2` com a base oficial no include path, bloqueado por `MeridianUIAPI/ViewDllLoader.h` ausente. A DLL completa depende da base CEF da Northstar.
- Em jogo, conferir a abertura por Tween e atalho, a inicialização de `MapExtension`, o modo Domínios com controle e teclado, as cores após mudanças com o seletor aberto e a preservação de crime, clima e mapas de outros mundos. Conferir a legibilidade do tooltip com muitas guerras sobrepostas, a posição e a duração da animação de HUD e o recebimento da mesma declaração em duas sessões online. Conferir as ações ADM com contas S+ de consulta e escrita e as ações de Casas com Rei e Mão.

## Seletor de Skyrim e Solstheim e abas políticas

A bridge aplica o layout ao filme separado `MapExtension` depois da inicialização do seletor. As duas vistas mostram Skyrim e apenas o contorno de Solstheim que o SWF original desenha dentro do clipe de Morrowind. A máscara preserva o clipe e seus callbacks de seleção e hover. O seletor usa somente `0x3C:Skyrim.esm` e `0x800:Dragonborn.esm`. Skyrim abre pelo próprio polígono. Solstheim abre o seletor com uma opção e usa a troca de mundo do mod. A bridge centraliza e ajusta a escala dos dois mapas à área visível, reservando espaço para os controles de cima e de baixo. O layout usa os nomes e a geometria do `mapextension.swf` presente no perfil de teste.

Na visão tática, use as abas por clique ou os controles laterais de teclado e controle da extensão. Estas três abas substituem as camadas anteriores.

- **Domínio** mostra o proprietário atual, com a paleta das nove holds e o nome da Casa no hover. Anexação e desanexação de Staff publicam o snapshot na hora.
- **Guerra** mostra a base cinza e pulsa somente as holds da união de zonas ativas. O vermelho alterna entre `#ff1a1a` e `#961a1a` a cada 650 ms. O hover nessa zona exibe **Zona Vermelha de Guerra** e as guerras aplicáveis. O servidor mantém o cálculo dos caminhos mínimos descrito acima e publica novamente após cada declaração ou encerramento.
- **Corrupção** mostra cinza quando a hold está limpa. Vermelho indica Vampiros, âmbar indica Licantropos e roxo escuro indica Bruxas. A cor dominante fica mais intensa conforme a faixa. O hover mostra **Rumores de sangue**, **Uivos à noite**, **Marcas de bruxaria** ou **Sem rumores**. Solstheim aparece nas duas vistas e fica fora das nove holds políticas de Skyrim.

A prévia usa os contornos exportados com FFDec e dados ilustrativos. [Prévia das quatro vistas](../preview-out/northstar-mapa-abas.png)

### Corrupção no servidor

A pontuação é um rastro de três ações confirmadas pelo servidor.

| Métrica | Momento em que registra |
|---|---|
| Alimentação vampírica | Depois de creditar a reserva de sangue em `supernatural/feeding.js` |
| Transformação em Besta | Depois de efetivar a forma e confirmar o diário em `werewolf-service.js`, incluindo transformações voluntárias e forçadas |
| Ritual de bruxa | Depois de confirmar o consumo e creditar o ritual em `supernatural/veil-ritual.js` |

As três métricas estão ligadas. `map-corruption.js` resolve a hold a partir de `locationalData` do servidor. Para interiores e mundos com localização, segue o vínculo do lugar e a cadeia de localizações até uma das nove holds. Para Tamriel usa uma grade extraída dos registros `CELL` com localização atribuída em `Skyrim.esm`. São 911 células exteriores com classificação explícita. Eventos em exteriores sem correspondência, locais sem vínculo e outros mundos ficam sem atribuição. Portadores e sua presença fora dessas ações ficam fora da métrica.

O PostgreSQL grava o ID do recibo, a hold, o tipo, os pontos e o instante na tabela `northstar_corruption_events`. O ID primário torna o recibo idempotente. A faixa é recalculada no boot e a cada 60 segundos, com meia-vida padrão de 24 horas reais. Empates na dominância seguem a ordem Vampiro, Licantropo, Bruxa. A soma decaída das três maldições determina a faixa pelos limites 0,25, 1,5, 4 e 8 pontos. O snapshot só expõe `{ id, curse, band }` por hold e mantém `holds`, `wars`, `warZone` e os nomes das Casas para as outras abas.

| Configuração do servidor | Padrão |
|---|---:|
| `AETHERIUS_CORRUPTION_HALF_LIFE_HOURS` | 24 |
| `AETHERIUS_CORRUPTION_FEEDING_WEIGHT` | 1 |
| `AETHERIUS_CORRUPTION_TRANSFORMATION_WEIGHT` | 1 |
| `AETHERIUS_CORRUPTION_RITUAL_WEIGHT` | 1 |

### Teste no perfil Northstar

1. Abra o mapa pelo TAB/Tween e pela tecla de atalho. Pressione Espaço para o seletor. Use o mouse para conferir hover, o clique em Skyrim e a opção única de Solstheim. Troque para Solstheim e volte. Confira também o mapa local do jogo, marcadores, zoom e retorno pelo Esc. Repita o ciclo de abrir e fechar e, se disponível, em 16:9 e ultrawide.
2. Pressione F para a visão tática. Confira as três abas por clique, A/D e controle. Em **Domínio**, anexe e desanexe uma hold com o menu aberto em outro cliente e confira cor e nome. Em **Guerra**, abra duas guerras com zonas parcialmente comuns, confira o pulso e o tooltip, encerre uma e verifique se só a zona da guerra sobrevivente continua a pulsar. Alterne para **Domínio** durante a guerra e confira as cores de lore.
3. Em locais reconhecidos, conclua uma alimentação, uma transformação e um ritual com personagens de teste. Confira o texto de RP e a cor na próxima publicação de 60 segundos. Repita eventos na mesma hold para mudar de faixa e confira a dominância. Cancele uma alimentação ou um ritual para verificar que o cancelamento fica sem crédito. Reinicie o servidor local e confira a mesma trilha no mapa.
4. A bridge Release compilou, ctest passou 3/3 e os testes Node do mapa e de regressão de Sobrenatural passaram 40/40. O servidor local iniciou em 127.0.0.1:7777, e um teste em transação revertida no PostgreSQL confirmou gravação, deduplicação, recarga e decaimento. Hover, troca de mundo, cliques nas abas e renderização precisam do teste em jogo.

Para reverter a instalação, feche o jogo e restaure a DLL e o manifesto da caixa **AETHERIUS - NORTHSTAR UI CORE CEF TESTE** a partir de `C:/modOrganizer/_backup-northstar-20261128-195920-map-tabs`. O backup de gamemode anterior à instalação está em `C:/Code/Aetherius - Servidor Local/_backup-northstar-20261128-195920-map-tabs`, com os caminhos relativos a `runtime/server/gamemode`. A tabela de auditoria pode permanecer no PostgreSQL durante uma reversão.


## Locais descobertos (persistência por personagem)

No SkyMP o cliente não salva o jogo. Mesmo assim, os locais descobertos **não se perdem**: o oficial v0.51.0 já os guarda por personagem **no servidor**. A Northstar não muda esse caminho e não cria cópia local (decisão do dev em 29/11: "se já salva, beleza"). O caminho está no overlay (`client/src/index.ts`), no `skymp5-client.js` da base CEF e no servidor local.

### Caminho

1. **Descoberta, no cliente** (`client/src/services/services/mapMarkerService.ts`): o evento `locationDiscovery` traz só o nome do local. Por isso, depois do evento, e também numa varredura a cada 20 s, o serviço procura o REFR de base `MapMarker` (STAT `0x10`) mais próximo do jogador, num raio de 6000 unidades. Se o marcador estiver visível no mapa e ainda não tiver sido enviado, ele manda o customPacket `{ type: "map:discovered", data: { refId } }`.
2. **Validação e gravação, no servidor** (`server/gamemode/map-markers-service.js`, rota `map` em `phase0-basic.js`): o servidor aceita o pacote só de um personagem ativo. Exige um `refId` inteiro e um limite de 10 avisos a cada 10 s. O REFR precisa ter `XMRK` na load order do servidor, e o jogador precisa estar a até 8000 unidades dele. A gravação vai para `gameplay_map_markers (character_id, marker_desc)`, com o descritor estável `id:Plugin.esp` e no máximo 4000 locais por personagem.
3. **Restauração no login** (`whitelist.js`, depois de sincronizar o inventário): `onCharacterActive` lê a lista do personagem e a converte para os IDs da load order atual. Locais de plugins removidos ficam no banco, mas não são enviados. O servidor manda `{ customPacketType: "aetheriusMapMarkers", refIds }` em lotes de 400. O cliente chama `ObjectReference.addToMap(false)` em cada marcador ainda não visível, 5 s e 30 s depois de receber a lista. A segunda passada cobre o `loadGame` do SkyMP, que refaz o mundo no login. A lista sai do banco do personagem ativo, então trocar de personagem não mistura as listas. O cliente limpa o estado ao desconectar.

### Segurança

- O servidor é a fonte de verdade. O cliente só informa um `refId`, e o servidor confere o registro e a distância. O marcador restaurado é apenas visual.
- **Viagem rápida desligada:** `DisableFastTravelService` chama `Game.enableFastTravel(false)` em todo quadro, e `addToMap(false)` não libera viagem para o marcador. Restaurar os locais, portanto, não dá vantagem de deslocamento. O cliente pode forjar um aviso, mas só de um marcador perto do jogador e dentro do limite de frequência. O efeito máximo seria marcar um local vizinho no próprio mapa.

### Reteste no servidor (oficial ou local)

Ainda não há evidência em jogo de que o caminho funcione ou falhe. O log do servidor local de 28/11 não tem nenhum `map:discovered`.

1. Entre com um personagem e chegue perto de um local novo (aparece "Local descoberto"). No log do servidor (`logs/server.stdout.log` no local), procure:
   - `[phase0] customPacket from actor <hex>: { type: 'map:discovered', data: { refId: ... } }`
   - `[map-markers] char=<uuid> descobriu <id>:<Plugin.esp> (N no total).`
   - Se aparecer `[map-markers] Descoberta recusada: ... a <dist> unidades.`, o marcador escolhido pelo cliente estava longe demais.
2. Saia e entre de novo com o mesmo personagem. Procure `[map-markers] char=<uuid>: N locais enviados ao mapa.` e confira os locais no mapa depois de 5 a 30 s. No console do Skyrim Platform, os traços do cliente são `Trace in MapMarkerService: locais do mapa recebidos N` e `... locais do mapa restaurados N`.
3. Entre com outro personagem da mesma conta e confira que os locais do primeiro não aparecem.
4. No banco, rode `SELECT character_id, count(*) FROM gameplay_map_markers GROUP BY 1;`.
5. Confira que a viagem rápida continua indisponível ao clicar num local restaurado.

Se a restauração falhar, os pontos a investigar primeiro são: `addToMap` chamado antes de o mundo terminar de carregar, já que as passadas são fixas em 5 s e 30 s, e a escolha do "marcador mais próximo" quando há dois marcadores perto.
