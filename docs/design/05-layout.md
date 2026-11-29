# 5. Layout

[← Ícones](04-icones.md) · [Índice](../DESIGN.md) · [Componentes →](06-componentes.md)

## 5.1 Regra principal: sem caixas, sem cantoneiras

Decisão do dev (28/11/2026), válida para todo menu novo:

- **Não** envolva textos em caixas ou cartões com fundo ou borda diferente.
- **Não** use cantoneiras, molduras ornamentais ou cantos decorados (`.ws-corner` está desligado nas telas novas).
- **Separe** blocos com espaçamento, tipografia (título de seção em caixa alta + cor `--muted`) e, no máximo, um **filete de 1 px** `--line`.
- Uma única superfície por tela: o workspace. Nada de painel sobre painel.

O `theme.css` antigo ainda aplica moldura de 1 px a qualquer elemento com `panel`, `card`, `tile`, `box` ou `section` no nome da classe, dentro de `#module-content`. **Não use essas palavras em nomes de classe** em módulos novos (prefira `-col`, `-group`, `-block`, `-list`), ou zere a moldura explicitamente.

Permitido como contorno: botões, campos de texto, selos curtos (`TIER I`), teclas e o próprio workspace. Esses são controles, não caixas de texto.

## 5.2 A moldura do workspace

Todo menu CEF dentro do `aetheriusui/` abre num **workspace** controlado pelo shell:

```
┌──────────────────────────────────────────────────────────────┐  ← 3vh/3vw do canto da tela
│  TÍTULO  /rota                              TAB Fechar ESC Voltar │  ← topo: 20px 28px 14px
│                                                              │
│  conteúdo do módulo (.module-content: 4px 28px 28px)         │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

- Largura máxima **1440 px**, centralizado; ocupa a tela com respiro de 3vh/3vw.
- Sem barra lateral: a navegação é o TAB (Tween). Cada tela abre sozinha; **TAB fecha**, **ESC volta**.
- Fundo: `--surface` (`rgba(24,24,24,.94)`) com moldura de 1 px `--line`; nas telas aprovadas de Classe, Casas e Sobrenatural, preto a 73% sem moldura.
- Atrás do workspace, o mundo é escurecido por um degradê radial (não use desfoque).
- Título no canto superior esquerdo, em caixa alta; rota em `--faint`; dicas de tecla no canto superior direito.

Telas de ação fora do menu (baú, refino, gestos) usam o mesmo fundo e moldura, centralizadas, sem o cabeçalho do workspace.

## 5.3 Grade e espaçamento

Escala de espaçamento (múltiplos de 4 px; base `--space: 4px`):

| Passo | px | Uso típico |
|---|---|---|
| 1 | 4 | entre rótulo e valor |
| 2 | 8 | entre linhas de uma lista densa, ícone e texto |
| 3 | 12 | entre itens de lista, padding de botão vertical (9 a 12) |
| 4 | 16 | entre grupos dentro de uma coluna; gap da grade de colunas |
| 5 | 20 a 24 | entre seções; padding do topo do workspace |
| 6 | 28 | padding lateral do conteúdo |
| 7 | 32 a 48 | entre colunas largas (`clamp(16px, 1.6vw, 32px)` de cada lado do filete) |

- Colunas lado a lado são separadas por **filete vertical** `--line` com padding simétrico, não por caixas.
- Seções empilhadas são separadas por **filete horizontal** + 8 a 12 px de padding acima.
- Linhas de lista: altura mínima 46 a 56 px nas oficinas, 48 px em listas genéricas; filete inferior `rgba(255,255,255,.06)` a `--line`.
- Alinhe números à direita com `tabular-nums`.

### Tela de Classe (referência aprovada)

Três colunas proporcionais `27fr 40fr 33fr`: identidade + atributos | progressão | grimório. Filetes verticais entre colunas. Tudo numa tela, **sem abas e sem rolagem**, incluindo a distribuição de atributos. Abaixo de 700 px de largura, uma coluna.

![Tela da classe aprovada](img/classe-tela-depois.jpg)

## 5.4 Receita única (oficina aberta pelo menu nativo)

Quando o jogador escolhe uma receita no Crafting Menu nativo e clica em Criar, a oficina CEF abre **naquela receita**, sem a lista de receitas. O layout passa a ter **duas colunas**:

| Coluna | Largura | Conteúdo |
|---|---|---|
| Esquerda (principal) | `minmax(0, 1.8fr)` | Cabeçalho do item (ícone em círculo, nome, descrição, selo de grau e tipo), trilha de etapas em losango, ilustração da etapa + instruções, nota de rodapé da etapa |
| Direita (lateral) | `minmax(260px, .9fr)` | **REQUISITOS** (materiais de criação com disponível/necessário, ferramentas com ✓, preparação), **RESULTADO** (item, tipo, selo de grau), botão principal (Iniciar Fabricação/Costura…) e a linha de retorno do servidor |

Acima das duas colunas fica o cabeçalho da bancada: emblema da profissão, sobretítulo (FERREIRO), nome da bancada, descrição, e à direita o grau (Novato), barra de XP e losango de nível, com ATUALIZAR e VOLTAR.

Regras do modo receita única (`.ws-single-recipe`):

- painéis, caixas de ícone e títulos de painel **sem fundo e sem borda**;
- cantoneiras ocultas;
- paleta neutra (ver [Cores 2.2](02-cores.md#22-paleta-neutra-das-oficinas-receita-única)), arte dourada preservada;
- abaixo de 800 px de largura, uma coluna (lateral desce).

![Oficina em receita única](img/oficina-receita-unica.jpg)

## 5.5 Tamanho e rolagem

- A tela principal de cada menu deve caber **sem rolagem** em 1600×900 e 1920×1080. Teste nas duas.
- Listas longas rolam **dentro** da própria área (ex.: `max-height: min(56vh, 560px); overflow-y: auto`), nunca empurram a página inteira.
- Retorno do servidor (mensagem de erro ou sucesso) fica fixo no rodapé da área (`position: sticky; bottom: 0`), visível sem rolar.
- Ajuste por altura antes de largura: `@media (max-height: 950px)` reduz paddings verticais e tamanho de ícones antes de reduzir fonte.
- Abaixo de 1100 px de largura, simplifique (uma ou duas colunas).

## 5.6 Comportamento dentro do CEF 108

O Skyrim Platform embute o **CEF 108** (Chromium 108). Isso limita o CSS e o JS disponíveis:

| Pode usar | Não use (não existe no Chromium 108) |
|---|---|
| CSS Grid, Flexbox, `gap`, `clamp()`, `min()`, `max()` | Aninhamento de CSS (`&`), Chromium 112+ |
| `:has()`, `:is()`, `:where()`, `:focus-visible` | `color-mix()`, Chromium 111+ |
| Container queries (`@container`), `aspect-ratio`, `inset` | `text-wrap: balance`, Chromium 114+ |
| `@layer`, variáveis CSS, `accent-color` | Atributo `popover`, Chromium 114+ |
| `dvh`/`svh`/`lvh` (com cuidado: o CEF ocupa a janela do jogo) | Subgrid, Chromium 117+ |
| ES2022 (classes com campos privados, `at()`, `structuredClone`, `AbortController`) | View Transitions (111+), `Array.prototype.toSorted` (110+) |

Outros cuidados:

- **Sem rede externa.** Fontes, ícones e scripts vêm do pacote local. Nada de CDN, Google Fonts ou imagens remotas.
- **Fundo transparente.** `html, body { background: transparent }`: o jogo aparece por trás. Qualquer fundo é do workspace.
- **Sem `alert()`, `confirm()`, `prompt()`**: bloqueiam o CEF. Use o modal do shell.
- **Isolamento.** Módulos rodam em iframes isolados (`aetherius-host.js`) e falam com o jogo por `MessagePort`. Não acesse `window.parent` nem `window.skyrimPlatform` diretamente; use o `context.request` do SDK.
- **Desempenho.** Animações só de `opacity` e `transform`; nada de `filter: blur()` ou `backdrop-filter` sobre a tela inteira (custa composição a cada quadro do jogo). Pare timers e polling no `unmount`.
- **Escala do Windows.** O CEF segue a escala de DPI; meça em 100% e 125%.

## 5.7 No SWF

- Palco de referência 1280×720 (escala para a resolução do jogo). Ancore pelos cantos com `Stage.align` e reposicione no `onResize` se o menu ocupar a tela.
- Mesmas regras: sem caixas, filetes de 1 px (`lineStyle(1, 0xFFFFFF, 16)`), fundo do painel `0x181818` com alfa 94.
- Espaçamento proporcional à escala do palco (16 px em 1080p ≈ 11 no palco de 720).
