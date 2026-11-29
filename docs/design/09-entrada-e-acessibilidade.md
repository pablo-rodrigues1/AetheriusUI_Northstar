# 9. Entrada e acessibilidade

[← Textos em pt-BR](08-textos-pt-br.md) · [Índice](../DESIGN.md) · [Antes e depois →](10-antes-e-depois.md)

O CEF é uma camada por cima do jogo. Teclado, mouse e controle chegam primeiro ao Skyrim, que os repassa ao CEF **só quando a interface tem foco**. Quase todos os defeitos de entrada vêm desse limite. Esta seção é obrigatória para qualquer tela CEF.

## 9.1 Foco do CEF

- Uma tela CEF que aceita entrada **pede foco** ao abrir e **devolve** ao fechar. O shell faz isso para módulos `aetheriusui/*`; telas injetadas pelo servidor usam a API de foco do cliente (`aetheriusUiSetFocus`), nunca a do Meridian UI (removido).
- O estado de foco fica em `sp.storage.aetheriusUiFocused`. A bridge e outros mods (Wheeler, atalhos de poder) consultam esse estado.
- **Enquanto o CEF tem foco, digitar não pode disparar o jogo**: B, H, E, X, atalhos de poder, roda do Wheeler e movimento ficam travados. Teste com SkyParkour, DMK, BFCO e controle.
- O host só devolve o foco se o próprio iframe ainda for o dono e não houver modal aberto.
- Ao perder o foco (Alt+Tab, menu nativo por cima, chat), a tela cancela arrastos, libera a captura de ponteiro e limpa estados de tecla.

## 9.2 Teclado

| Tecla | Ação padrão |
|---|---|
| `TAB` | Fecha o menu CEF e volta ao jogo (o TAB do jogo abre o Tween) |
| `ESC` | Volta um nível: fecha modal → sai da subtela → fecha o menu |
| `Enter` / `Espaço` | Ativa o botão focado |
| `↑ ↓` | Move a seleção na lista |
| `← →` | Troca de aba; ajusta `+`/`−` quando o foco está num valor |
| `Tab` / `Shift+Tab` dentro de formulário | Percorre os campos (só enquanto um campo está focado) |

Regras:

- Mostre as teclas principais no canto superior direito (`TAB Fechar ESC Voltar`).
- Toda ação feita com mouse precisa ser possível com teclado ou controle.
- Ordem de foco segue a leitura: cabeçalho → conteúdo (esquerda para direita) → ação principal.
- Ao abrir, o foco vai para o primeiro controle útil ou para a área de conteúdo (`#module-content`, `tabindex="-1"`).

## 9.3 Um espaço por pressão

O Skyrim Platform pode repetir o caractere de espaço sem um novo `keydown` (repetição como `CHAR` órfão). A guarda em `aetherius-host.js` garante **uma inserção por pressão de espaço**:

- uma autorização é criada no `keydown` de espaço (sem `repeat`) e consumida no primeiro `keypress`/`beforeinput`;
- repetições (`event.repeat`) em campos editáveis são bloqueadas;
- a autorização é limpa em `keyup`, `focusin`, `focusout`, `blur` da janela e `skymp5-client:browserUnfocused`.

Em telas novas: **não** reimplemente essa guarda e **não** a contorne (ex.: inserindo espaço por código no `keydown`). Carregue a página com o `aetherius-host.js` (o shell e as views isoladas já carregam). Teste: digitar "A B" num campo deve produzir exatamente `A B`; segurar espaço deve inserir um espaço só.

Nas telas de precisão (minijogos), espaço fora de um campo ou controle interativo não rola a página; ele aciona a ação do minijogo quando previsto (`preventDefault` só nesse caso).

## 9.4 Ponteiro e captura

- O cursor do jogo depende do `CursorMenu`. Se ele fechar com uma oficina CEF aberta, a bridge o reabre; a tela não precisa (nem deve) tentar mover o cursor.
- **Arrasto:** a captura de ponteiro (`setPointerCapture`) pertence a um **contêiner que continua montado** durante todo o arrasto, nunca ao SVG ou elemento que será re-renderizado.
- Guarde o `pointerId` e o elemento do arrasto. Libere a captura **antes** de substituir o conteúdo.
- Encerre o arrasto em `pointerup`, `pointercancel`, `lostpointercapture`, `blur` e no `unmount`.
- Use `touch-action: none` só na área de arrasto.

```js
function startDrag(container, event) {
  const drag = { id: event.pointerId };
  container.setPointerCapture(drag.id);
  const end = () => {
    if (container.hasPointerCapture?.(drag.id)) container.releasePointerCapture(drag.id);
    for (const [type, fn] of handlers) container.removeEventListener(type, fn);
    window.removeEventListener('blur', end);
  };
  const handlers = [['pointermove', e => { if (e.pointerId === drag.id) move(e); }],
                    ['pointerup', end], ['pointercancel', end], ['lostpointercapture', end]];
  for (const [type, fn] of handlers) container.addEventListener(type, fn);
  window.addEventListener('blur', end);
  return end; // chame também no unmount
}
```

## 9.5 Controle (gamepad)

- Menus nativos (SWF) já funcionam com controle; prefira-os quando o uso com controle for importante.
- No CEF, garanta navegação por foco (setas/Enter/ESC), alvos de no mínimo 36 px e nada que exija passar o mouse por cima (tooltip deve abrir também com foco: `:focus-within`).
- Não dependa de combinação de botões do controle (ex.: LB+Start foi removido).

## 9.6 Acessibilidade

- **Contraste:** siga a [tabela de contraste](02-cores.md#26-contraste-medido-wcag-2x). Informação necessária só em `--text`/`--muted`.
- **Não só cor:** todo estado tem forma, ícone ou palavra além da cor (✓, ◆/◇, "Falta 1", "Indisponível").
- **Tamanho:** texto necessário com 11 px ou mais a 1080p; alvos de clique com 36 px ou mais.
- **Semântica:** `button` para ações, `a` só para links reais, `role="tab"`, `aria-selected`, `aria-pressed`, `aria-label` em botões de ícone, `role="status"`/`role="alert"` para retornos, `aria-busy` ao carregar.
- **Movimento reduzido:** respeite `prefers-reduced-motion` e `html[data-motion="reduced"]`.
- **Daltonismo:** o cliente tem modo para daltonismo na bridge; vermelho/âmbar sempre acompanhados de texto ou ícone.
- **Leitura:** parágrafos curtos, largura até ~75 caracteres, altura de linha 1,5 a 1,7.
- **Sem tempo-limite escondido:** se uma ação expira, diga quanto tempo resta ou o que fazer depois.
