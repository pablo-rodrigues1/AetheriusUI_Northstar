# Fase 6.1 — Character Menu SE integrado à Aetherius

Implementação da Fase 6.1 concluída: adaptadores em `northstar/character-sheet.cjs` (teste 6/6), serviço `characterSheetService.ts`, bridge `character_sheet.cpp` e ícones Aetherius em `faction_icons.swf`. **Aguardando teste em lote.**

## Fonte
Código aberto (GPL-3.0): https://github.com/jpsteel/skyrim-character-menu. As afirmações abaixo foram conferidas no código (`src/EventProcessor.cpp`, `src/CharacterSheet.cpp`, `src/Utility.cpp`), não só no SWF.

## Como o Character Menu SE funciona
- Menu `CharacterSheet`, clipe `_root.CharacterSheet_mc`. Quatro abas: Personagem, Habilidades, Facções e Atributos.
- A **DLL preenche a tela chamando métodos do SWF**:
  - `SetGenericData(nome, raça, nível, xp, data, constelação, descRaça, descConstelação, condition)`. `condition` é o ícone de vampiro, lobisomem ou urso sobre a raça (detectado pela keyword `Vampire` e pela magia `WerewolfChange`).
  - `SetSkills(skills, classe, especialização, descriçãoDaClasse)`. **A classe é calculada pela DLL** pelas 7 maiores habilidades, numa lista fixa de 21 classes vanilla (Acrobata, Mago…). Não é configurável.
  - `SetFactions(lista)` e `SetPlayerTitle(grau, facção, sóGrau)`. Cada facção é `{factionName, rank, rankDisplayOnly, id}`; `id` é o quadro do ícone em `interface/resources/faction_icons.swf`.
- Facções extras por JSON (`interface/character/factions/*.json`), mas **só com requisito de estágio de quest** (`{quest, stage}`, conferido em `Utility.cpp`), mais `requireAll`, `gameFactionCheck` (só mostra se o jogador estiver na facção do jogo) e `rankDisplayOnly`. Usar isso exigiria um plugin com quests para cada dado Aetherius.
- **Não há API** para outros plugins (a DLL só consome a do SmoothCam).
- O mod traz o próprio botão no TAB (`interface/tweenoptions/charactermenu.json`, "CHARACTER", `skseName: CharacterSheet`).

## Proposta: a bridge completa a tela depois da DLL (sem plugin novo)
Quando o `CharacterSheet` abre, a DLL preenche a tela; logo em seguida a `AetheriusUIBridge` escreve por cima, com dados do servidor:

| Onde | O que a bridge faz | Dado da Aetherius |
|---|---|---|
| Aba Personagem → Classe (`InfoHolder.attrClass`) | troca texto, título, descrição e especialização | classe do class-system (nome, descrição, nível de classe). Sem classe → "Sem classe" |
| Aba Personagem → Raça (`InfoHolder.race.condition`) | ícone de condição | estado sobrenatural (vampiro, lobisomem, bruxa…) |
| Aba Facções (`SetFactions`) | chama de novo com as entradas Aetherius **no topo** + as que a DLL pôs (recuperadas de `aFactionClipsContainer`) | profissão e grau ("Ferreiro — Adepto"), sobrenatural e estágio, **guilda (reservada: só aparece quando o sistema existir)** |
| Cabeçalho (`SetPlayerTitle`) | título padrão = 1ª entrada | o jogador pode escolher outra entrada como título (recurso do próprio mod) |

Fluxo:
1. `CharacterSheet` abre → a bridge envia o mod event `AetheriusCharacter.Open` → o cliente pede ao servidor (`customPacket`, com limite de frequência).
2. O **servidor** monta `aetheriusCharacterSheet` com dados das fontes existentes: class-system (estado da classe), `mp.__aetheriusSupernatural` (estado e estágio, **só o que o próprio jogador já pode ver**; nunca a keyword interna, que o código marca "Nunca enviar ao cliente") e `aetheriusProfessionOf` + snapshot (profissão e grau). Textos já em pt-BR.
3. O cliente repassa à bridge (`AetheriusCharacter.Sheet`), que aplica no SWF (thread de UI, `AddUITask`). Se o menu fechar antes, nada acontece.

Segurança: tudo é **só exibição**. Nada do que a bridge escreve muda estado de jogo; o servidor é a fonte, e a ficha não tem ações.

Esse é o primeiro consumidor do contrato `docs/contrato-dados-personagem.md` (campos `class`, `supernatural`, `professions`, `guild`). O servidor passa a ter um único montador da ficha, reaproveitável por outros menus.

## TAB (Tween)
- O botão **PERSONAGEM** passa a abrir o Character Menu nativo: `aetherius-character.json` sobrescrito no mod único (`mod-src`) com `skseName: CharacterSheet`.
- O botão "CHARACTER" do mod sai do pacote (o `build-mod` deixa de copiar `charactermenu.json`), para não haver dois botões.
- O módulo CEF que hoje se chama "PERSONAGEM" é, na verdade, o **catálogo de raças** (`RAÇAS`, ligado aos benefícios da loja). Ele ganha um botão próprio: **RAÇAS** (ícone `mirror`), com o mesmo evento `AetheriusTween_Character`.

## Etapas
| Etapa | O quê | Executor |
|---|---|---|
| C1 | Servidor: montador `aetheriusCharacterSheet` (classe, sobrenatural, profissão; guilda reservada) e o pedido do cliente, com limite de frequência | Terra |
| C2 | Cliente: serviço que repassa `Open`/`Sheet` entre a bridge e o servidor | Luna |
| C3 | Bridge: `character_sheet.cpp`, que no `CharacterSheet` aberto escreve classe, condição e facções no SWF | Sol |
| C4 | `mod-src`: botões PERSONAGEM (nativo) e RAÇAS (CEF); `build-mod` sem o `charactermenu.json`; traduções novas no `i18n` | Luna |
| C5 | Ícones Aetherius (profissões, sobrenatural, guilda) no `faction_icons.swf` | depois; até lá, ícone genérico do mod |

## Riscos a conferir
1. ~~Momento da escrita~~ **resolvido pelo código:** a DLL preenche tudo **uma única vez**, de forma síncrona, no `MenuOpenCloseEvent` de abertura (`EventProcessor.cpp`: `SetGenericData`, `SetAttributes`, `SetFactions`, `SetSkills`, `SetMiscValues`). Trocar de aba não repinta. A escrita da bridge chega depois (dados do servidor) e não é desfeita. O sink de mod events da DLL não faz nada, então não há como pedir que ela repinte.
2. **Facções vanilla:** dependem de quests do jogo, que no servidor quase não progridem. A lista deve ficar quase só com as entradas Aetherius, o que é o esperado.
3. **Sobrenatural visível ao próprio jogador:** confirmar que mostrar o estado e o estágio na ficha não revela nada que o design do sobrenatural queira esconder.

## Decisões do dev (27/11)
1. O botão **PERSONAGEM** abre o Character Menu. O "catálogo de raças" era um módulo CEF só de leitura (raças com ilustração e descrição, "criação autoritativa pendente"). Fica sem botão; o Character Menu já mostra a raça.
2. A classe exibida é **a classe da Aetherius escolhida pelo jogador**.
3. **Adaptadores** para cada função, ligáveis por configuração.

## Implementado (27/11, Opus) — sem teste em jogo
- **Servidor** `gamemode/northstar/character-sheet.cjs` (instalado no `phase0-basic.js`, depois do sobrenatural): roteador `charactersheet:request` → `aetheriusCharacterSheet`, com limite de 1 pedido/s por jogador. Adaptadores registrados em `globalThis.aetheriusCharacterSheet.register({id, order, collect})`:
  - `classe`: `gc_character_class` do GameplayCore + nome, arquétipo e descrição do `classes-config.json` do Core. Sem classe → "Sem classe".
  - `sobrenatural`: `mp.__aetheriusSupernatural.stateOf` → maldição (Vampiro/Lobisomem/Bruxa), "Estágio N" e o ícone de condição. Não envia a keyword interna.
  - `profissao`: `globalThis.aetheriusProfessionView` (novo no `world.cjs`) → "Ferreiro — Adepto".
  - **reservados** `guilda`, `casa`, `grupo`, `staff`: já existem na ficha, desligados; ligar em `northstar/character-sheet.json` e implementar o `collect` quando o sistema existir.
  - Liga/desliga cada adaptador em `gamemode/northstar/character-sheet.json`, sem recompilar. Adaptador que falha ou demora mais de 1,5 s fica de fora sem derrubar a ficha.
  - Testes: `character-sheet.test.cjs`, 6/6.
- **Cliente** `characterSheetService.ts` (registrado no `index.ts`): `AetheriusCharacter.Open` → `charactersheet:request`; `aetheriusCharacterSheet` → `AetheriusCharacter.Sheet`.
- **Bridge** `character_sheet.{h,cpp}` (`Install()` no `kDataLoaded`): avisa a abertura; ao receber a ficha (thread de UI), escreve a classe (`InfoHolder.attrClass`), a condição (`InfoHolder.race.condition`) e chama de novo o `SetFactions` com as facções da Aetherius no topo e as do mod depois. Antes, zera o `aFactionClipsContainer` (o SWF não limpa) e depois restaura o título escolhido pelo jogador. **Compila sem erros nem avisos.**
- **TAB** (`mod-src`): `aetherius-character.json` → `skseName: CharacterSheet`, "PERSONAGEM"; o `build-mod` não copia mais o `charactermenu.json` do mod (sem botão duplicado).

## A conferir no teste em jogo
- A classe, a condição e as facções aparecem e não somem ao trocar de aba.
- Ícones das facções da Aetherius: o `id` é o nome da profissão ou maldição; sem quadro com esse nome no `faction_icons.swf`, aparece o primeiro quadro. Ícones próprios: etapa C5.
- O título escolhido pelo jogador continua depois da reescrita.

## Ícones (C5)

`mod-src/interface/resources/faction_icons.swf` preserva os 27 quadros originais do clipe exportado `FactionIcons` e acrescenta 14 quadros vetoriais monocromáticos: `blacksmith`, `artificer`, `tanner`, `tailor`, `cook`, `alchemist`, `herbalist`, `miner`, `farmer`, `hunter`, `enchanter`, `vampire`, `werewolf` e `witch`. Os estados sobrenaturais usam losango. A pendência de ícones próprios mencionada acima foi atendida; resta conferir a aparência e a seleção em jogo.

Para remontar o mod único, execute `node tools/build-mod.mjs`; o manifesto deve apontar `Northstar (mod-src)` como vencedor. Para reconstruir o SWF a partir do original atualizado, use o ffdec para exportar as formas dos 14 quadros deste SWF em SVG, acrescente cópias dessas formas e sprites ao SWF original, e acrescente os quadros com os mesmos rótulos ao sprite `FactionIcons`, mantendo os quadros anteriores e o `stop` de cada quadro. O ffdec oferece `-swf2xml`, `-xml2swf`, `-replace` para importar SVG e `-dumpSWF` para conferir os rótulos; exporte os sprites em PNG e compare os 27 quadros anteriores antes de substituir o arquivo. O mod de origem é GPL-3.0: https://github.com/jpsteel/skyrim-character-menu.

## Decisões pedidas ao dev (respondidas acima)
1. O botão **PERSONAGEM** abre o Character Menu nativo, e o catálogo de raças vira um botão **RAÇAS**?
2. Na aba Personagem, **trocar a classe calculada pelo mod** (Acrobata, Mago…) pela classe da Aetherius?
3. O que entra na aba Facções: profissão e grau, sobrenatural e estágio, e guilda quando existir. Falta algo (casa, grupo, cargo da staff)? Algum desses deve ficar oculto?

## Nível de classe na ficha (28/11, em implementação)

O adaptador de classe consulta `gc_leveling_progress` pela mesma identidade da ficha e envia `level` e `progressPercent`; a DLL escreve no `LevelMeter` da ficha e no widget STB em thread de UI. Sem classe, mostra nível 1 e barra vazia; nível máximo 40 mostra barra cheia, seguindo o read-model do Core. A alteração foi empacotada e o servidor local reiniciado; a Sol fará o build e a instalação da DLL combinada com o mapa; falta testar em jogo.

O TrueHUD original não expõe nível no `PlayerWidget`: `PlayerWidget.cpp::Update` chama `UpdateInfo`, que atualiza valores de recursos, e o ActionScript vencedor `TrueHUD_Widgets.swf` também só escreve números de saúde, magia e vigor. `Indicator.LevelText` pertence ao `InfoBarBase` de atores; sua atualização usa o nível do ator e só escreve texto quando o nível muda. Os `TrueHUD_Assets*.swf` vencedores no mod único são bibliotecas gráficas; não se deve alterar esse indicador de outros atores para representar o jogador. Falta identificar o componente que desenha o losango indicado antes de implementar o HUD.

### Widget de nível no HUD

O losango, ouro e peso são do STB Widgets, não do SkyHUD: `STB_Widgets.ini` configura `Lvl`, `Gold` e `Weight` juntos e o VFS resolve `Interface/lvlWidget.swf` ao mod único. O SWF vencedor expõe `widget.Update` com XP atual, XP necessário, nível e combate; o código público `STB-Team/STB-Widgets-Nexus/src/WidgetLvlWidget.cpp` envia o nível vanilla a cada 200 ms. A bridge consulta a ficha a cada 5 s pelo serviço já instalado, reaplica a apresentação no `lvlWidget` por tarefas de UI coalescidas a cada 50 ms e expira a ficha após 20 s sem resposta; o STB pode repintar temporariamente entre atualizações. Não há alteração do nível real. A recompilação do SWF não é necessária.

Teste: compare ficha e losango com a aba CLASSE, inclusive valores/percentual de XP, troca de classe, nível máximo e personagem sem classe; observe cintilação após mudar XP, carregamento, abertura/fechamento de menus, combate e desconexão. A taxa de consulta e a reaplicação periódica exigem validação em jogo e carga antes de produção.

## STB Widgets: nível da classe no losango (28/11)

O VFS do perfil de teste aponta `Interface/lvlWidget.swf` e `SKSE/Plugins/STB_Widgets.ini` para o mod único; `SetLvlVisible=true`. O código do STB registra o menu próprio `lvlWidget` e, no `AdvanceMovie`, envia XP e nível vanilla a `widget.Update` a cada 0,2 s; o SWF decompilado identifica `_root.widget.lvl_Text.text` como o campo visível, com preset 4. A ficha no Character Menu mostrou nível 30 no reteste, confirmando que o valor chega à bridge pelo menos na abertura da ficha, mas a sobrescrita periódica anterior podia perder a corrida contra o `AdvanceMovie` do STB; o log anterior não tinha instrumentação suficiente para provar se essa foi a única causa.

O SWF tem agora uma pequena adaptação AS2: enquanto `_root.northstarClassData` for preenchido pela bridge, `Update` substitui XP, XP necessário e nível pelo estado de classe e conserva o combate informado pelo STB. A bridge atualiza esse campo, o limpa após 20 s sem ficha, registra recepção do nível e a cada 30 s informa se `lvlWidget`, o campo, `SetVariable` e `Invoke` foram encontrados; o SWF continua aceitando valores vanilla quando não há dado de classe. A recompilação experimental pelo FFDec foi reexportada e os outros 11 scripts conferidos sem mudança; ainda depende de validação visual em jogo.

SWF instalado em `C:/modOrganizer/Mods/AETHERIUS - NORTHSTAR UI/Interface/lvlWidget.swf` e salvo como fonte do mod em `mod-src/Interface/lvlWidget.swf` (SHA-256 `AB877D71CACCAF4480C71492857E7725167C34FAF3ADAF58CBFE336E76009353`), com AS2 legível em `mod-src-src/stb-widget/lvlWidget.as`. Backup anterior em `C:/modOrganizer/_backup-northstar-lvlwidget-20261128-2110/lvlWidget.swf`. A DLL completa de validação não foi instalada; após a Sol combinar e instalar, testar nível 30 no losango, barra/XP, combate, menus, reconexão e ausência de classe, conferindo as linhas `CharacterSheet HUD:` no log da bridge.
