# 2. Cores

[← Filosofia](01-filosofia.md) · [Índice](../DESIGN.md) · [Tipografia →](03-tipografia.md)

A paleta foi medida na imagem oficial do Norden UI (Nexus 166086) e está em `theme.css` (menus `aetheriusui/*`) e `page-theme.css` (página do Skyrim Platform, prefixo `--t2-`). **Módulos não usam cor fixa: só tokens.** Exceções aprovadas estão nas seções 2.3 a 2.5.

## 2.1 Paleta Norden (padrão de toda tela)

| Token CEF | Token da página | Valor | Equivalente opaco sobre `#181818` | Papel |
|---|---|---|---|---|
| `--surface` | `--t2-surface` | `rgba(24, 24, 24, .94)` | `#181818` | Fundo do painel/workspace. Quase preto, levemente translúcido. |
| `--surface-raised` | — | `rgba(255, 255, 255, .04)` | `#212121` | Fundo de botão comum. Não use para envolver texto. |
| `--surface-hover` | `--t2-hover` | `rgba(255, 255, 255, .07)` | `#282828` | Hover, linha ou aba selecionada. |
| `--line` | `--t2-line` | `rgba(255, 255, 255, .16)` | `#3d3d3d` | Filetes de 1 px: separadores, moldura do workspace, contorno de botão e campo. |
| `--line-strong` | — | `rgba(255, 255, 255, .32)` | `#626262` | Seleção, foco, hover de botão, moldura de modal. |
| `--text` | `--t2-text` | `#dedede` | — | Texto principal. |
| `--muted` | `--t2-muted` | `#a5a5a5` | — | Texto secundário, descrições, valores de apoio. É a cor das listas do Norden. |
| `--faint` | `--t2-faint` | `#6e6e6e` | — | Rótulos pequenos, rotas, dicas, numeração. Nunca para texto que precisa ser lido. |
| `--accent` | `--t2-accent` | `#e6e6e6` | — | Destaque (substitui o verde antigo): contorno do botão principal, barra de progresso, foco de campo. |
| `--accent-strong` | `--t2-accent-strong` | `#ffffff` | — | Destaque forte: texto do item selecionado, do botão principal e da aba ativa. |
| `--accent-soft` | `--t2-accent-soft` | `rgba(230, 230, 230, .12)` | `#343434` | Fundo do botão principal. Hover: `rgba(230, 230, 230, .22)`. |
| `--accent-softer` | — | `rgba(230, 230, 230, .06)` | `#252525` | Fundo muito sutil (raro). |
| `--danger` | — | `#c4544a` | — | Perigo: destruir, remover, fraquezas, falha. |
| `--warning` | — | `#c9a45a` | — | Aviso: atenção, prazo, requisito parcial. |
| `--radius`, `--radius-sm` | — | `0` | — | Cantos retos, sempre. |
| tecla (`kbd`) | — | fundo `#8f8f8f`, texto `#141414` | — | Dica de controle (quadrado cinza-claro com letra escura). |

Outros valores fixos da linguagem comum (já embutidos no `theme.css`, não recrie):

| Uso | Valor |
|---|---|
| Sombra do workspace e de modais | `0 30px 80px rgba(0, 0, 0, .55)` (modal: `.6`) |
| Sombra de aviso (toast) | `0 14px 40px rgba(0, 0, 0, .45)` |
| Escurecimento do mundo atrás do menu | `radial-gradient(120% 90% at 30% 40%, rgba(0,0,0,.55), rgba(0,0,0,.82))` |
| Fundo de campo de texto | `rgba(0, 0, 0, .35)`; com foco: `rgba(255, 255, 255, .07)` |
| Barra de rolagem | polegar `rgba(255, 255, 255, .18)`, hover `.32`, trilho transparente, 8 px, cantos retos |
| Contorno de foco do teclado | `2px solid rgba(230, 230, 230, .45)`, `outline-offset: 2px` |

### Variante "Classe" (telas aprovadas de Classe, Casas e Sobrenatural neutro)

As telas aprovadas em 28/11 usam o workspace **preto a 73%** sem moldura, com variáveis locais equivalentes:

| Variável | Valor | Papel |
|---|---|---|
| fundo do workspace | `rgba(0, 0, 0, .73)`, sem borda | Superfície única, o jogo aparece levemente por trás |
| `--class-white` / `--class-gray` | `#dedede` | Texto |
| `--class-dim` | `#a5a5a5` | Texto secundário, rótulos |
| `--class-line` | `rgba(255, 255, 255, .16)` | Filetes entre colunas e seções |
| `--class-accent` | `#e6e6e6` | Item selecionado, foco, barra |
| trilho de barra | `#ffffff16` a `#ffffff18` | Fundo das barras de 3 px |

Ícones desenhados nessas telas são recoloridos para `#e6e6e6` (traço e preenchimento).

## 2.2 Paleta neutra das oficinas (receita única)

Quando a oficina abre a partir do menu nativo (modo **receita única**, classe `.ws-single-recipe`), as variáveis douradas da oficina são **neutralizadas**:

| Variável da oficina | Valor dourado original | Valor no modo receita única |
|---|---|---|
| `--ws-gold` | `#c9a46a` | `#dedede` |
| `--ws-gold-bright` | `#e6c48a` | `#ffffff` |
| `--ws-gold-dim` | `rgba(201, 164, 106, .42)` | `rgba(255, 255, 255, .28)` |
| `--ws-line` | `rgba(201, 164, 106, .22)` | `rgba(255, 255, 255, .16)` |
| `--ws-white` | `#ece6da` | `#dedede` |
| `--ws-muted` | `#a59c8d` | `#a5a5a5` |
| `--ws-faint` | `#6f685d` | `#6e6e6e` |
| selo de grau (`.ws-tier`) | dourado com fundo | texto `#dedede`, fundo transparente, borda `rgba(255, 255, 255, .25)` |

Resultado: títulos, filetes, selos e textos da oficina ficam na paleta Norden; **a arte** (ilustrações das etapas, ícones de material e ferramenta) continua dourada.

## 2.3 Dourado dos minijogos (exceção aprovada)

O dourado das profissões representa **material** (metal aquecido, couro, gema), não marca. Fica **somente** em:

- ilustrações das etapas e ícones de material/ferramenta;
- elementos do minijogo em si (alvo da forja, traço do couro, marcadores, medidores, pips de progresso);
- o losango de etapa atual com brilho.

| Variável | Valor | Uso |
|---|---|---|
| `--ws-gold` | `#c9a46a` | traço de arte, marcador concluído |
| `--ws-gold-bright` | `#e6c48a` | alvo ativo, etapa atual, traço em andamento |
| `--ws-gold-dim` | `rgba(201, 164, 106, .42)` | contorno de arte inativa |
| brilho da etapa atual | `0 0 14px rgba(230, 196, 138, .45)` | só no losango da etapa corrente |

Não use dourado em texto de interface, botões, abas ou filetes de telas novas.

## 2.4 Sobrenatural (exceção aprovada)

Vampiro, Lobisomem e Bruxa mantêm a cor de acento original. **Sem maldição**, a tela segue a paleta Norden.

| Tema (`data-theme`) | `--sn-accent` | Tingimento de fundo (`--sn-tint`) |
|---|---|---|
| `vampire` | `#d63a59` | `rgba(152, 25, 50, .065)` |
| `werewolf` | `#cca05b` | `rgba(163, 112, 39, .065)` |
| `witch` | `#ad8aca` | `rgba(123, 75, 166, .065)` |
| `neutral` (sem maldição) | `#e6e6e6` | `rgba(255, 255, 255, .025)` |

O acento temático só pinta ícones artísticos, rótulos de estágio e marcadores. Texto corrido continua `#efeeeb`/`#d1d0cf`/`#9b9d9f`.

## 2.5 Cores de estado em oficinas

| Situação | Valor |
|---|---|
| Material suficiente (`.recipe-ready`) | `#e6e6e6` (antes era verde) |
| Material faltando (`.recipe-missing`) | `#e09a6a` |
| Tempo perdido no minijogo (`data-state="late"`) | `#e07a6a` |

## 2.6 Contraste medido (WCAG 2.x)

Razões de contraste calculadas com a fórmula de luminância relativa da WCAG. "Pior caso" = painel a 94% sobre cena totalmente branca (`#262626`).

| Cor do texto | sobre `#181818` | pior caso `#262626` | sobre `#000000` | Uso permitido |
|---|---|---|---|---|
| `#ffffff` | 17,76 | 15,13 | 21,00 | qualquer |
| `#e6e6e6` accent | 14,23 | 12,13 | 16,83 | qualquer |
| `#dedede` text | 13,20 | 11,25 | 15,61 | qualquer |
| `#a5a5a5` muted | 7,21 | 6,14 | 8,53 | qualquer texto (AAA a partir de 7) |
| `#6e6e6e` faint | 3,48 | **2,97** | 4,12 | **só** rótulos de 10 px+ em caixa alta e dicas não essenciais; nunca informação necessária |
| `#c4544a` danger | 3,99 | 3,40 | 4,71 | texto ≥ 14 px ou junto de ícone/palavra; nunca a única pista |
| `#c9a45a` warning | 7,56 | 6,44 | 8,94 | qualquer |
| `#c9a46a` ouro | 7,61 | 6,49 | 9,00 | arte e números do minijogo |
| `#e6c48a` ouro claro | 10,68 | 9,10 | 12,63 | idem |
| `#e09a6a` falta | 7,61 | 6,49 | 9,00 | qualquer |
| `#d63a59` vampiro | 3,90 | — | 4,61 | rótulos ≥ 12 px em caixa alta, ícones |
| `#cca05b` lobisomem | 7,40 | — | 8,75 | qualquer |
| `#ad8aca` bruxa | 6,14 | — | 7,27 | qualquer |
| tecla `#141414` sobre `#8f8f8f` | 5,70 | | | dica de tecla |

Filetes não são texto: `--line` (`#3d3d3d`, 1,63:1) é intencionalmente sutil. Seleção e foco usam `--line-strong` (2,91:1) **junto** com mudança de fundo e de cor do texto, nunca só o filete.

Regras derivadas:

- Texto necessário para jogar: `--text` ou `--muted`.
- `--faint` só para metadados (rota, numeração "01 / 06", dica de atalho repetida em outro lugar).
- Nunca comunique estado só por cor: some ícone (✓, ×), palavra ("Falta 1") ou forma (losango cheio/vazio).

## 2.7 Cores proibidas e conversão

O tema antigo usava verde (`#4fc787`, `#5fd197`, `#69cf99`, `#78dda1`, `#8fd08f`, `#8ec5a3`, `#91c5a4`, `#7fe0ad`), cinza-esverdeado (`#8b968d`) e creme (`#f2ede4`, `#f6f1e4`, `#f2eee4`, `rgba(242, 237, 228, …)`). **Não use nenhum deles.** Para converter um arquivo legado:

```
node tools/norden-recolor.mjs caminho/do/arquivo.css [outro.js ...]
```

O script troca verde → `#e6e6e6` (o `#7fe0ad` vira `#ffffff`), `#8b968d` → `#8f8f8f`, creme → `#dedede`/`rgba(255, 255, 255, …)`, preserva o alfa (inclusive `#rrggbbaa`) e **pula** `modules/supernatural` (paleta temática aprovada). Ele não pega cores montadas em código (ex.: `` `rgb(${r},…)` ``) nem cores dentro de imagens; revise essas à mão.

Restos de verde ainda presentes em `components.css` (`.ui-button`, `.ui-panel`, `.ui-modal` com `rgba(14,38,23,…)`, `rgba(8,15,10,…)`, `rgba(192,218,201,…)`) são legado do tema 2. Em código novo, não use as classes `.ui-*` desse arquivo sem sobrescrever o fundo; prefira os elementos nativos estilizados pelo `theme.css`.
