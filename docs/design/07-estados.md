# 7. Estados

[← Componentes](06-componentes.md) · [Índice](../DESIGN.md) · [Textos em pt-BR →](08-textos-pt-br.md)

Todo elemento interativo precisa de todos os estados abaixo. Nenhum estado depende só de cor.

## 7.1 Tabela de estados

| Estado | Visual | Como marcar | Observações |
|---|---|---|---|
| **Repouso** | texto `--muted` (listas, abas, links) ou `--text` (botões) | — | — |
| **Hover** | fundo `--surface-hover`; botão: moldura `--line-strong`; link: texto `--accent` | `:hover` | Transição de 120 ms (`--t-fast`). Sem crescer, sem brilho. |
| **Foco (teclado/controle)** | contorno `2px solid rgba(230,230,230,.45)`, `outline-offset: 2px`; campos: moldura `--accent` | `:focus-visible` | **Nunca** remova o foco sem substituto. Nas oficinas douradas o contorno é `--ws-gold`. |
| **Selecionado / ativo** | contorno interno 1 px `--line-strong` + fundo `--surface-hover` + texto `--accent-strong` | `aria-selected="true"`, `aria-pressed="true"`, `aria-current="true"`, `.is-selected` | Igual à seleção do Norden: a linha fica "contornada". |
| **Pressionado** | mesmo do hover, sem deslocamento | `:active` | — |
| **Desabilitado** | opacidade `.4` a `.45`, cursor padrão, hover sem efeito | `disabled` ou `aria-disabled="true"` | Diga **por quê** num texto próximo ("Requer Ticket de Troca de Classe."). |
| **Indisponível (sistema)** | opacidade `.38` a `.62`; rótulo "Indisponível" ou o motivo | `.is-unavailable` | Para sistemas desligados no servidor ou reservados (ex.: guilda). Mostre o motivo que o servidor informar. |
| **Carregando** | texto de estado ("Consultando sua Casa…") com `role="status"`; área com `inert`; esqueleto de linhas pulsando de `.48` a `1` em 1,4 s | `aria-busy="true"`, `inert` | Sem spinner girando. Botão que enviou o pedido fica desabilitado até a resposta. |
| **Aguardando o servidor** | botão desabilitado com rótulo de progresso ("Enviando…"); o restante da tela segue legível | `disabled` | Não aplique o resultado antes do `ok` do servidor. |
| **Vazio** | ícone artístico ou glifo apagado + título 13 px `--text` + frase `--muted`, centralizados, 32 px de respiro | — | Diga o que fazer ("Interaja com uma bancada para ver as receitas."). |
| **Erro** | linha de retorno com o motivo do servidor (ver [6.9](06-componentes.md#69-mensagens-de-erro-e-retorno-do-servidor)); botão **Atualizar** visível | `role="alert"` | O erro não apaga os dados anteriores; marque-os como possivelmente desatualizados. |
| **Sucesso** | linha de retorno em `--text` com a mensagem do servidor | `role="status"` | Sem verde. |
| **Perigo** | texto `--danger` | `.danger` | Sempre com confirmação. |
| **Valor desconhecido** | "—" ou "Indisponível" | — | **Nunca** mostre zero para saldo, quantidade ou nível que não chegou. |

## 7.2 Movimento

- Duração: 120 ms para hover/cor, 160 a 240 ms para entrada de tela, 180 ms para aviso.
- Curva: `cubic-bezier(.2, .75, .25, 1)` (`--ease`).
- Entrada do workspace: `opacity 0 → 1` e `translateY(9px) → 0`.
- Só `opacity` e `transform`. Sem pulsos contínuos fora de minijogos.
- `@media (prefers-reduced-motion: reduce)` e `html[data-motion="reduced"]` desligam transições e animações; o `theme.css` já faz isso globalmente, não reative em módulos.

## 7.3 Estados no SWF

- Hover/seleção por `onRollOver`/`onRollOut` e pela seleção da lista (`BSScrollingList` já gerencia).
- Desabilitado: `_alpha = 45` e `enabled = false`.
- Carregando: texto "Carregando…" em `0xA5A5A5` até o primeiro `SetData` vindo da bridge; se o dado não chegar em alguns segundos, "Indisponível" e botão de atualizar.
