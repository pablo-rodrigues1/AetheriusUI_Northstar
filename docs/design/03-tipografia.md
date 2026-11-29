# 3. Tipografia

[← Cores](02-cores.md) · [Índice](../DESIGN.md) · [Ícones →](04-icones.md)

## 3.1 Fonte oficial: Sovngarde

A **Sovngarde** (do *Sovngarde - Mist's Font Replacer*, licença SIL OFL 1.1, com permissão de distribuição) é a fonte oficial da Aetherius e vale para **toda** a interface. Não há segunda fonte: nada de Georgia, Segoe UI, Arial ou fonte do sistema visível.

### No CEF

O `theme.css` já declara a fonte. Não declare outra vez nem aponte para outro arquivo:

```css
@font-face { font-family: Sovngarde; src: url("./fonts/Sovngarde-Bold.ttf"); font-weight: 400 900; }
body { font-family: Sovngarde, Georgia, serif; }
```

O `components.css` termina com `* { font-family: Sovngarde, Georgia, serif !important; }`, então mesmo CSS legado com `'Segoe UI'` ou `Georgia` acaba em Sovngarde. Georgia é só reserva técnica caso o arquivo da fonte falhe; uma tela que aparece em Georgia está **quebrada**.

Em páginas fora do `aetheriusui/` (ex.: uma tela injetada pelo servidor), declare o `@font-face` apontando para a mesma `Sovngarde-Bold.ttf` distribuída com o cliente e use `font-display: block` para não piscar outra fonte.

### No SWF

O `fontconfig.txt` do mod único mapeia as fontes simbólicas do jogo para Sovngarde:

```
fontlib "Interface\fonts_sovngarde.swf"
map "$EverywhereFont"       = "Sovngarde" Normal
map "$EverywhereBoldFont"   = "Sovngarde" Normal
map "$EverywhereMediumFont" = "Sovngarde" Normal
map "$StartMenuFont"        = "Sovngarde" Normal
map "$DialogueFont"         = "Sovngarde" Normal
map "$ConsoleFont"          = "SovngardeConsole" Normal
```

Em SWF novo, **use sempre o nome simbólico** (`$EverywhereFont`, `$EverywhereBoldFont`), com `embedFonts = true`, e nunca incorpore uma fonte no próprio SWF. Assim a fonte vem do `fontconfig` e muda junto com o resto do jogo. Fontes temáticas (`$DragonFont`, `$DaedricFont`, livros) continuam como estão.

### Peso

A distribuição tem **um único arquivo, Bold**. Os pesos 400 a 900 no CSS apontam todos para ele. Na prática:

- não dependa de contraste de peso para hierarquia (`500` e `700` ficam iguais);
- crie hierarquia com **tamanho, cor e espaçamento entre letras**;
- não use `font-synthesis` nem negrito falso; o `components.css` já define `font-synthesis: none`.

## 3.2 Escala de tamanhos (CEF, em px a 1920×1080)

| Papel | Tamanho | Espaçamento (`letter-spacing`) | Caixa | Cor | Exemplo |
|---|---|---|---|---|---|
| Título do workspace | 22 px (`#workspace-title`) | `.06em` (telas aprovadas: até `.2em`) | ALTA | `--text` | CLASSE, PROFISSÕES |
| Rota sob o título | 10 px | `.1em` | baixa | `--faint` | `/class` |
| Título de destaque da tela (nome da classe, da receita) | `clamp(22px, 2.2vw, 38px)` | `.07em` | ALTA ou Título | `--text` | INVOCADOR |
| Sobretítulo (kicker) | 10 a 12 px | `.14em` a `.23em` | ALTA | `--faint`/`--muted` | CONJURADORES |
| Título de coluna/seção | 12 px | `.2em` | ALTA | `--muted` | ATRIBUTOS, GRIMÓRIO, REQUISITOS |
| Subtítulo de grupo dentro da seção | 14 a 17 px | `.03em` a `.05em` | Frase | `--text` | Materiais de criação |
| Texto corrido | 13 a 16 px | `.02em` a `.045em` | Frase | `--text` ou `--muted` | descrições |
| Valor numérico | 14 a 17 px, `font-variant-numeric: tabular-nums` | normal | — | `--text` | 8 / 3, 3.480 / 5.200 XP |
| Rótulo pequeno / metadado | 11 a 12 px | `.12em` a `.14em` | ALTA | `--muted`/`--faint` | ESTÁGIO 02 / 06 |
| Botão | 12 a 13 px | `.06em` a `.12em` | ALTA (principal) ou Frase | `--text` | APLICAR ATRIBUTOS |
| Dica de atalho | 10 px | `.08em` | Frase | `--faint` | `TAB` Fechar `ESC` Voltar |
| Tecla (`kbd`) | 9 px, 700 | normal | ALTA | `#141414` em `#8f8f8f` | TAB |

Nunca use menos de **11 px** para informação necessária (a Sovngarde fica ilegível abaixo disso em 1080p). 9 e 10 px só em teclas e rotas.

### Responsividade do tamanho

O jogo roda de 1280×720 a 4K, e o CEF segue o tamanho da janela. Use `clamp()` para títulos e tamanhos fixos em px para texto corrido. As telas aprovadas têm ajustes por altura (`@media (max-height: 950px)`), reduzindo espaçamentos verticais antes de reduzir a fonte. A tela inteira precisa caber **sem rolagem** em 1600×900 e 1920×1080 (ver [Layout](05-layout.md)).

## 3.3 Caixa alta

- **Caixa alta** para: título do workspace, sobretítulos, títulos de seção, rótulos de botão principal, rótulos do TAB (`CLASSE`, `GRUPO`), selos (`TIER I`) e teclas.
- **Escreva o texto já em maiúsculas** no código (`'ATRIBUTOS'`) ou use `text-transform: uppercase` só quando o texto vem do servidor em caixa normal. Nos rótulos do TAB e do SWF, o texto é escrito em maiúsculas no JSON/tradução, porque o Scaleform não aplica `text-transform`.
- Mantenha acentos em maiúsculas: PROFISSÕES, MISSÕES, ATUALIZAÇÃO.
- **Caixa de frase** (só a primeira letra maiúscula) para: nomes de itens, receitas e magias, descrições, mensagens, rótulos de campo e botões secundários.
- Nunca caixa alta em parágrafos.

## 3.4 Espaçamento entre letras e linhas

- Caixa alta sempre com espaçamento positivo: `.12em` a `.23em`. Quanto menor o texto, maior o espaçamento.
- Texto corrido: `.02em` a `.045em` (a Sovngarde é estreita e ganha legibilidade com um pouco de ar).
- Altura de linha: `1.5` a `1.7` em parágrafos, `1.1` a `1.4` em títulos e rótulos.
- Largura de parágrafo: até ~620 px (cerca de 75 caracteres).

## 3.5 No SWF

- Textos criados em AS2 usam `TextFormat` com `font = "$EverywhereFont"` e `embedFonts = true`.
- Tamanhos do Scaleform são em pontos do palco (o palco padrão do Skyrim é 1280×720, escalado). Referência prática: título 24 a 28, item de lista 18 a 20, descrição 14 a 16, rótulo 12 a 13.
- Use `letterSpacing` do `TextFormat` para caixa alta (2 a 3 no palco de 1280 de largura).
- Cor do texto em AS2 vem dos mesmos valores: `0xDEDEDE` (texto), `0xA5A5A5` (secundário), `0x6E6E6E` (rótulo), `0xFFFFFF` (selecionado).
