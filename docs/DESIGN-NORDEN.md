# Design Norden — referência para a UI Aetherius

Base do futuro `DESIGN.md` público (Fase 8). Medido na imagem oficial do Norden UI (Nexus 166086, `pictureUrl`) e aplicado em `ui-core/frontend/theme.css` e `page-theme.css` (overlay).

## Princípios (do autor)
"Funcionalidade limpa do design moderno, o ar rústico dos nórdicos e a contenção de um esquema **monocromático e discreto**."

- **Sem cor de marca.** O destaque é o branco. Cor só para estado: perigo (vermelho) e aviso (âmbar).
- **Painéis** quase pretos, levemente translúcidos, com **moldura de 1px cinza** e **cantos retos**.
- **Seleção** = moldura de 1px mais clara e fundo um pouco mais claro (a linha selecionada fica "contornada").
- **Teclas** (dicas de botão): quadrado cinza-claro com a letra escura (`M1 Equipar`, `R Largar`).
- **Ícones**: traço branco, simples. Molduras em **losango** (quadrado a 45°) para ícones de estado e efeitos; círculos para ícones de hora/ciclo.
- **Fonte**: Sovngarde em tudo (oficial da Aetherius). Títulos em caixa alta com espaçamento leve.

## Tokens (CSS)

| Token | Valor | Uso |
|---|---|---|
| `--surface` | `rgba(24,24,24,.94)` (#181818) | fundo dos painéis |
| `--surface-raised` | `rgba(255,255,255,.04)` | cartões, botões |
| `--surface-hover` | `rgba(255,255,255,.07)` | hover, linha selecionada |
| `--line` | `rgba(255,255,255,.16)` (≈#545454 sobre o painel) | molduras |
| `--line-strong` | `rgba(255,255,255,.32)` | seleção, foco, modais |
| `--text` | `#dedede` | texto principal |
| `--muted` | `#a5a5a5` | texto secundário (cor da lista do Norden) |
| `--faint` | `#6e6e6e` | rótulos, dicas |
| `--accent` | `#e6e6e6` | destaque (no lugar do verde) |
| `--accent-strong` | `#ffffff` | destaque forte |
| `--accent-soft` | `rgba(230,230,230,.12)` | fundo do botão principal |
| `--danger` | `#c4544a` | perigo, destruir, fraquezas |
| `--warning` | `#c9a45a` | aviso |
| `--radius`, `--radius-sm` | `0` | cantos retos |
| tecla (`kbd`) | fundo `#8f8f8f`, texto `#141414` | dicas de controle |

Regra: **módulos não usam cor fixa**, só tokens. `tools/norden-recolor.mjs` converte o verde e o creme do tema 2 em arquivos do overlay.

## O que mudou no overlay (Fase 3)
- `theme.css`: tokens acima. A estrutura saiu do "vidro sem moldura" (tema 2) para molduras de 1px e cantos retos: frame, painéis, seleção, abas, botões, campos, selos, modais, baú/refino/gestos, criação de personagem e HUD.
- `page-theme.css` (página do Skyrim Platform: login, avisos, HUD, staff, residências): mesmos valores (`--t2-*`).
- Verde `#4fc787/#5fd197/#69cf99/#78dda1/#8fd08f/#8ec5a3/#7fe0ad` e creme `#f2ede4/rgba(242,237,228)` trocados em 20 arquivos CSS/JS (alquimia, profissões, classe, inventário, loja, grupo, propriedades, baú, refino, gestos, criação de personagem, admin, residências, launcher-theme).
- **Mantido**: o dourado dos minijogos de profissão (forja, calor, couro, gemas). Ele representa material e não é cor de marca.

## Telas injetadas pelo servidor (27/11)
As telas que o gamemode injeta no navegador do Skyrim Platform também foram recoloridas (overlay do servidor): troca entre jogadores e grupo (`skysocial/src/ui.js`), SkyDeath (`skydeath/src/ui.js`), roubo (`skyrobbery/src/ui.js`) e casas (`sky-houses/src/ui.js`, `client.js`). Entraram mais dois tons na troca: o verde `#91c5a4` e o cinza-esverdeado `#8b968d` (vira `#8f8f8f`). O `norden-recolor.mjs` agora também troca cores com alfa (`#rrggbbaa`), o que pegou fundos translúcidos que tinham escapado na classe e na alquimia.

## Tween (TAB)
Decisão do dev (29/11): os botões dos sistemas da Aetherius usam os **ícones desenhados pela Aetherius**, quadros acrescentados ao `tweenmenu.swf` do mod único (`mod-src/Interface/tweenmenu.swf`): Casas `aetherius_house`, Propriedades `aetherius_property`, Profissões `aetherius_professions`, Loja `aetherius_shop`. Os demais botões usam quadros do Norden: Personagem `human`, Classe `swords`, Grupo `squad`, Sobrenatural `werewolf`, Itens `inventory`, Magia `magic_alt`, Missões `scroll`, Mapa `map`. Sistema novo = quadro novo `aetherius_<sistema>`. Regras e imagens em `docs/design/04-icones.md`.

Histórico interno: antes dos quadros próprios (28/11), Casas, Propriedades, Profissões e Loja usavam rótulos genéricos do Norden. Isso foi substituído e não deve ser usado.

## Pendências de design
- Revisão visual em jogo (teste em lote): contraste do texto `--muted` sobre o painel, legibilidade das molduras.
- Telas com SVG ou canvas próprios (classe, sobrenatural, mapa de casas): conferir se alguma cor fixa escapou da varredura (ela cobre hex/rgba em CSS/JS, não cores montadas em código).
- SWFs próprios (`ui-core/swf/src/class.as`, `supernatural.as`): alinhar cores na Fase 6.

## Exceções decididas pelo dev (28/11)
- **Sobrenatural:** Vampiro, Lobisomem e Bruxa mantêm as cores originais do oficial; **sem maldição, a tela segue a paleta Norden** (28/11). A fonte Sovngarde e o pt-BR valem para todas.
- **Seleção de classe:** mesmo design do oficial, só recolorido para a paleta Norden.
- **Tela da classe:** as animações e as informações ficam todas na mesma tela, sem rolagem.
- **Interface limpa (regra geral, 28/11):** nada de caixas/cartões com fundo ou borda de cor diferente envolvendo textos. Separar por espaçamento, tipografia e, no máximo, filetes finos.
- **Tela da classe:** sem as três abas (Progressão, Grimório, Atributos). Tudo numa única tela, sem rolagem nem troca de abas, incluindo a distribuição de atributos. Organização livre.
- **Ícones artísticos (regra geral, 28/11):** manter sempre os ícones desenhados (classes, arquétipos, maldições, estágios, disciplinas etc.) em todas as interfaces. Nunca removê-los ao reorganizar.
- **Aprovado (28/11):** Seleção de classe, tela da classe e Sobrenatural, conforme `preview-out/limpo2-*`. São a referência visual para os próximos menus CEF.
