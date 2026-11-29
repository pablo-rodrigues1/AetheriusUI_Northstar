# 6. Componentes

[← Layout](05-layout.md) · [Índice](../DESIGN.md) · [Estados →](07-estados.md)

Todos os componentes abaixo já são estilizados pelo `theme.css` quando usados dentro de `#module-content` com HTML semântico (`button`, `input`, `[role="tab"]`, `progress`). Prefira o elemento nativo estilizado a recriar o componente. O [template CEF](../../templates/cef-minimo/README.md) traz todos eles prontos.

## 6.1 Botões

| Tipo | Aparência | Quando |
|---|---|---|
| **Principal** | moldura 1 px `--accent`, fundo `--accent-soft`, texto `--accent-strong`; hover: fundo `rgba(230,230,230,.22)` | A ação que conclui a tela (Iniciar Fabricação, Aplicar atributos, Confirmar). **Um por tela.** |
| **Comum** | moldura 1 px `--line`, fundo `--surface-raised`, texto `--text`; hover: fundo `--surface-hover`, moldura `--line-strong` | Ações secundárias com peso (Reis, Domínios, Voltar às cidades) |
| **Texto (link)** | sem moldura e sem fundo, caixa alta 12 px, `--muted`; hover: `--accent`. Ações destrutivas ou raras podem ter sublinhado com `text-underline-offset: 4px` | Ações de cabeçalho (ATUALIZAR, VOLTAR, ← TODAS AS CLASSES), gestão (REDEFINIR CLASSE) |
| **Ícone** | 34×34, sem moldura, ícone 16 px; hover: fundo `--surface-hover` | Fechar, atualizar em modal. Sempre com `aria-label`. |
| **Perigo** | como comum, texto `--danger` | Remover, destituir, abandonar. Sempre com confirmação. |

Medidas: altura mínima 36 px (alvo de clique), padding `9px 14px` a `13px 24px` no principal, cantos retos, texto 12 a 13 px com `letter-spacing` `.06em` a `.12em`. Botões de `+`/`−` em tabelas (atributos) podem ser só texto, sem moldura.

Classes reconhecidas como principal pelo tema: `.primary`, `.is-primary`, `[type="submit"]`. Classes de perigo: `.danger`.

```html
<button type="button" class="ns-btn is-primary">APLICAR ATRIBUTOS</button>
<button type="button" class="ns-btn">Voltar às cidades</button>
<button type="button" class="ns-link">ATUALIZAR</button>
<button type="button" class="ns-icon-btn" aria-label="Fechar"><svg>…</svg></button>
```

## 6.2 Abas

Use abas só quando o conteúdo realmente não cabe numa tela (a tela de Classe aprovada **eliminou** as abas). Quando usar:

- texto em caixa alta `--muted`, sem moldura; hover: `--text`;
- aba ativa: texto `--accent-strong`, contorno interno 1 px `--line-strong` e fundo `--surface-hover`; alternativa aprovada: losango de 5 px sob o rótulo ativo;
- trilho das abas: filete inferior 1 px `--line`, `gap: 18px`;
- `role="tablist"`, `role="tab"`, `aria-selected`, navegação com ←/→.

## 6.3 Barras de progresso

- Altura **3 px** (telas aprovadas) a 5 px; cantos retos.
- Trilho `rgba(255,255,255,.08)` a `.09` (`#ffffff16`/`#ffffff18`); preenchimento `--accent` (`#e6e6e6`). Nas oficinas, a barra de XP do grau pode ser dourada.
- Acima da barra: rótulo em caixa alta à esquerda (NÍVEL 22 / 40) e valor à direita (3.480 / 5.200 XP), 12 a 13 px.
- Abaixo (opcional): estado e prazo (DISPONÍVEL · Renova às 06:00 BRT).
- Use `<progress value max>` ou `role="progressbar"` com `aria-valuenow/min/max` e `aria-label`.
- Transição de largura `.18s ease`, desligada com movimento reduzido.

## 6.4 Listas

- Linha sem moldura; hover clareia o fundo para `--surface-hover`.
- **Selecionada:** contorno interno 1 px `--line-strong`, fundo `--surface-hover`, texto `--accent-strong`. Marque com `aria-selected="true"` ou `.is-selected`; o tema aplica o estilo.
- Estrutura: ícone (opcional, 22 a 40 px) · nome (`--text`) com detalhe abaixo (`--muted`, 11 a 13 px) · valor ou marcador à direita.
- Separação entre linhas: filete inferior sutil, não caixas.
- Lista longa rola dentro da própria área, com barra fina.
- Cabeçalho de lista: rótulo em caixa alta `--faint`, sem fundo.

## 6.5 Losango de nível

O nível/grau aparece num **losango** à direita do cabeçalho:

- Quadrado de 46 a 50 px girado 45°, borda 1 px (`--line-strong` na paleta neutra; dourada nas oficinas), sombra interna `inset 0 0 0 4px rgba(0,0,0,.6)`.
- Conteúdo girado de volta (`rotate(-45deg)`): numeral romano do grau (I a V) ou número do nível, 20 px.
- À esquerda do losango: nome do grau (Novato) em `--text`, barra de XP de 3 px e legenda "Ferreiro · 120 XP" em `--muted`.
- O nível exibido é o **do servidor** (nível da classe Aetherius). O mesmo valor aparece na ficha do personagem e no losango do HUD (STB Widgets), que a bridge alimenta.

```html
<div class="ns-rank">
  <div class="ns-rank-copy"><strong>Novato</strong><progress max="100" value="22"></progress><small>Ferreiro · 120 XP</small></div>
  <div class="ns-diamond" aria-label="Grau I"><span>I</span></div>
</div>
```

## 6.6 Trilha de etapas e marcos

- Etapas do minijogo: losangos de 54 a 60 px ligados por um filete; número e nome embaixo. Atual: borda 2 px clara + brilho; concluída: borda apagada; futura: borda `rgba(255,255,255,.32)`.
- Marcos de progressão (Classe): `◆` cheio para alcançado, `◇` vazio para futuro, números `01 05 10 …` embaixo em 15 px, filete horizontal ligando todos.
- Estágios (Sobrenatural): ícones artísticos em linha, o atual com o acento temático e um ponto embaixo.

## 6.7 Requisitos e resultado

Bloco da coluna lateral da oficina (ver [receita única](05-layout.md#54-receita-única-oficina-aberta-pelo-menu-nativo)):

```
REQUISITOS ───────────────────────────◇
Materiais de criação
[ícone] Lingote de Ferro              8 / 3
[ícone] Tiras de Couro                4 / 1
Ferramentas necessárias
[ícone] Forja                            ✓
Preparação do molde
[ícone] Pano de linho                  × 2

RESULTADO ────────────────────────────◇
[ícone] Espada de Ferro            TIER I
        Arma
[      Iniciar Fabricação      ]
  Prepare todos os requisitos para começar.
```

- Título de seção em caixa alta + filete com losango de 6 px na ponta.
- Subgrupos em caixa de frase, `--text`, com filete abaixo.
- Linha: ícone 28 a 32 px · nome · quantidade **disponível / necessária** à direita (`tabular-nums`).
- Suficiente: `#e6e6e6`. Faltando: `#e09a6a` **e** o número mostra a falta (ex.: `0 / 2`). Ferramenta presente: `✓`. Preparação: `× quantidade`.
- Exceções de regra (ex.: a receita que produz o próprio preparo) são indicadas em texto abaixo da linha, não por cor.
- Resultado: ícone, nome, tipo, selo de grau (contorno 1 px, caixa alta).
- Botão principal ocupa a largura da coluna; a dica embaixo diz o que falta, em `--muted`.

## 6.8 Selos (badges)

Retângulo com moldura 1 px `--line`, cantos retos, 8 a 14 px de texto em caixa alta, `letter-spacing .12em`. Uso: grau (`TIER I`), estado curto (`Rei nomeado`, `Trono vago`). Nas telas limpas, prefira texto simples à direita ao selo.

## 6.9 Mensagens de erro e retorno do servidor

Toda ação enviada ao servidor tem um **retorno visível**. Regras:

1. **Mostre o motivo que o servidor mandou**, palavra por palavra (`result.message`, em pt-BR). Ex.: "Faltam 2 Pano de linho para o preparo do molde."
2. Se o servidor mandar só um código, traduza com uma tabela local (`errors[code]`); se não houver tradução, mostre o código como último recurso, nunca um vazio.
3. Se não houver resposta (tempo esgotado, painel fechado), mostre uma mensagem genérica **e o próximo passo**: "Não foi possível avançar nesta oficina. Clique em Atualizar para consultar o estado da etapa no servidor."
4. Nunca invente o motivo no cliente nem diga que deu certo antes da confirmação.
5. Lugar: uma linha de retorno fixa no rodapé da área da ação (`role="status"` para sucesso/informação, `role="alert"` para erro), visível sem rolar. Não use `alert()`.
6. Aparência: texto 13 a 15 px; erro com `--danger` **ou** com um filete esquerdo de 2 px `--danger` e texto `--text`; sucesso em `--text`. Sem caixa colorida.
7. A mensagem some quando o estado muda (nova tentativa, troca de etapa), não por tempo.

```js
try {
  const result = await context.request('meu-sistema', 'acao', payload);
  if (!result?.ok) throw Object.assign(new Error(result?.message || ''), { code: result?.code });
  setFeedback(result.message || 'Pedido confirmado pelo servidor.', 'status');
} catch (error) {
  setFeedback(error.message || ERROS[error.code] || error.code ||
    'Não foi possível concluir agora. Clique em Atualizar para consultar o servidor.', 'alert');
}
```

## 6.10 Campos de texto

- Moldura 1 px `--line`, cantos retos, fundo `rgba(0,0,0,.35)`, texto `--text`, padding `8px 10px`, altura mínima 36 px.
- **Foco:** moldura `--accent` e fundo `rgba(255,255,255,.07)`; sem brilho.
- Rótulo acima do campo, em caixa de frase 12 a 13 px, `--text` ("Motivo da alteração"); requisito no placeholder ou abaixo ("com pelo menos 8 caracteres").
- Placeholder em `--faint`, nunca como único rótulo.
- `select` com a mesma moldura; `input[type=range]` com `accent-color: var(--accent)`.
- Validação: mensagem abaixo do campo, ligada por `aria-describedby`.
- Todo campo de texto precisa da guarda de entrada do CEF (ver [capítulo 9](09-entrada-e-acessibilidade.md)): digitar não pode disparar atalhos do jogo.

## 6.11 Dicas de tecla

`<kbd>` = quadrado cinza `#8f8f8f` com letra `#141414`, 9 px, caixa alta. Ao lado, a ação em `--faint`/`--muted`: `TAB Fechar ESC Voltar`. Coloque no canto superior direito do workspace ou no rodapé de telas de ação. Mostre o botão do controle quando o jogador estiver no controle (o SWF usa a fonte `ControllerButtons`).

## 6.12 Modais e confirmação

- Moldura 1 px `--line-strong`, fundo `--surface`, sombra `0 30px 80px rgba(0,0,0,.6)`, cantos retos, largura até 620 px.
- Título em caixa de frase 14 a 22 px; texto `--muted`; ações à direita no rodapé (principal por último).
- Fundo atrás: `rgba(0,0,0,.72)`.
- ESC fecha o modal antes de fechar o menu. O foco volta ao botão que abriu.
- Confirmação obrigatória para ações destrutivas, gastos e operações privilegiadas.

## 6.13 Avisos (toasts)

Canto inferior direito, moldura 1 px `--line`, fundo `--surface`, texto `--text` 11 a 13 px, entrada de 180 ms. Só para eventos assíncronos fora da tela atual; retorno de uma ação da tela vai na linha de retorno (6.9).

## 6.14 Equivalência no SWF

| Componente | SWF (AS2) |
|---|---|
| Painel | `beginFill(0x181818, 94)` + `lineStyle(1, 0xFFFFFF, 16)`; sem cantos arredondados |
| Lista | `Shared.BSScrollingList` do SkyUI ou lista própria; linha selecionada com `lineStyle(1, 0xFFFFFF, 32)` e fundo `0xFFFFFF` alfa 7 |
| Botão de dica | clipe de tecla do Norden/SkyUI (`ButtonArt`) |
| Barra | dois retângulos de 3 px: trilho `0xFFFFFF` alfa 9, preenchimento `0xE6E6E6` |
| Losango | quadrado desenhado e girado 45°, `lineStyle(1, 0xFFFFFF, 32)` |
