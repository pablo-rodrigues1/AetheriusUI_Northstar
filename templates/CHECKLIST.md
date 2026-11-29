# Checklist de conformidade Northstar

Marque cada item antes de entregar um menu novo ou alterado. Um item que não se aplica deve ser marcado com "n/a" e o motivo. Referência: [guia de design](../docs/DESIGN.md).

Menu: ____________ · Tecnologia: ☐ SWF ☐ CEF · Autor: ____________ · Data: ____/____/______

## 1. Decisão de tecnologia ([Filosofia](../docs/design/01-filosofia.md))

- [ ] Verifiquei se existe menu nativo equivalente (SkyUI, Norden, mods do pacote) e se dá para alimentá-lo com dados do servidor.
- [ ] Se é CEF e poderia ser nativo: o **fallback CEF explícito** está registrado (menu, motivo, quem decidiu, condição para rever) e o desenvolvedor foi avisado.
- [ ] Inventário, Magia, Favoritos e baús **não** foram alterados nem redirecionados.
- [ ] Mapeei quais dados de outros sistemas o menu mostra e quais menus mostram os dados dele (incluindo espaço reservado para guilda).

## 2. Autoridade do servidor

- [ ] Toda ação vira uma **intenção** enviada ao servidor; nada muda estado no cliente.
- [ ] O resultado só aparece depois do `ok` do servidor.
- [ ] Botões ficam desabilitados enquanto aguardam resposta; clique repetido não gera pedido duplicado (mesmo `requestId` no reenvio).
- [ ] Valores ausentes aparecem como "Indisponível"/"—", nunca como zero.
- [ ] Nenhum dado oculto (keywords internas, estado privado de terceiros) é exibido.
- [ ] O servidor revalida tudo (posse, quantidade, permissão, frequência); filtros do cliente são só visuais.

## 3. Cores ([Cores](../docs/design/02-cores.md))

- [ ] Só tokens (`--surface`, `--line`, `--text`, `--muted`, `--faint`, `--accent*`, `--danger`, `--warning`); nenhuma cor fixa nova no módulo.
- [ ] Nenhum verde ou creme do tema antigo (`#4fc787`, `#f2ede4`…); rodei `node tools/norden-recolor.mjs` nos arquivos legados.
- [ ] Dourado só em arte e elementos de minijogo; acentos de maldição só no Sobrenatural.
- [ ] Texto necessário em `--text` ou `--muted`; `--faint` só em metadados.
- [ ] Nenhum estado comunicado só por cor (há ícone, forma ou palavra).

## 4. Tipografia ([Tipografia](../docs/design/03-tipografia.md))

- [ ] Sovngarde em tudo (CEF: tema; SWF: `$EverywhereFont` com `embedFonts`). Nenhum texto aparece em Georgia, Segoe UI ou Arial no jogo.
- [ ] Caixa alta com espaçamento positivo em títulos, sobretítulos, seções, TAB e selos; caixa de frase no resto.
- [ ] Informação necessária com 11 px ou mais (1080p); números com `tabular-nums`.

## 5. Ícones ([Ícones](../docs/design/04-icones.md))

- [ ] Botão do TAB com ícone único: sistema da Aetherius usa um quadro `aetherius_*` do `tweenmenu.swf` do mod único (novo sistema = quadro novo `aetherius_<sistema>`); `menuName` em MAIÚSCULAS, pt-BR.
- [ ] Ícones artísticos existentes foram mantidos.
- [ ] Ícones de interface monocromáticos, `currentColor`; botões só de ícone têm `aria-label`.
- [ ] Losango usado para estado, etapa e nível.
- [ ] Novo sistema que aparece na ficha tem quadro próprio no `faction_icons.swf`.

## 6. Layout ([Layout](../docs/design/05-layout.md))

- [ ] **Sem caixas** em volta de textos e **sem cantoneiras**; separação por espaço, tipografia e filetes de 1 px.
- [ ] Cantos retos em tudo (`--radius: 0`).
- [ ] Classes CSS sem `panel`/`card`/`box`/`tile`/`section` no nome (ou moldura zerada).
- [ ] A tela principal cabe **sem rolagem** em 1600×900 e 1920×1080; listas longas rolam por dentro.
- [ ] Retorno do servidor visível sem rolar.
- [ ] CSS/JS compatível com Chromium 108 (sem aninhamento de CSS, `color-mix()`, `text-wrap: balance`, `popover`, subgrid).
- [ ] Sem rede externa, sem `alert/confirm/prompt`, fundo da página transparente.

## 7. Componentes e estados ([Componentes](../docs/design/06-componentes.md), [Estados](../docs/design/07-estados.md))

- [ ] Um único botão principal por tela.
- [ ] Hover, foco visível, selecionado, desabilitado (com o motivo), carregando, vazio, erro e indisponível implementados.
- [ ] Erro mostra o **motivo enviado pelo servidor**; sem resposta, mensagem genérica com o próximo passo (Atualizar).
- [ ] Ações destrutivas, gastos e operações privilegiadas pedem confirmação.
- [ ] Movimento reduzido respeitado; animações só de `opacity`/`transform`.

## 8. Textos ([Textos em pt-BR](../docs/design/08-textos-pt-br.md))

- [ ] Todos os textos em pt-BR, com acentos, inclusive em maiúsculas.
- [ ] Termos do glossário (Itens, Magia, Missões, Casa × Propriedade, grau, Atualizar).
- [ ] Sem jargão técnico, sem exclamação, sem emoji.
- [ ] Números `3.480`, datas `dd/mm/aaaa`, horário 24 h.
- [ ] SWF: chaves novas em `i18n/pt-BR/`, nada de texto fixo em inglês.

## 9. Entrada e acessibilidade ([Entrada](../docs/design/09-entrada-e-acessibilidade.md))

- [ ] CEF pede foco ao abrir e devolve ao fechar; digitar não dispara atalhos do jogo (B, H, E, X, poderes, Wheeler).
- [ ] TAB fecha, ESC volta um nível (modal → subtela → menu).
- [ ] Tudo funciona por teclado/controle; foco inicial definido; tooltips abrem também com foco.
- [ ] Campos de texto passam no teste de espaço: "A B" digitado vira `A B`; segurar espaço insere um só.
- [ ] Arrastos: captura no contêiner que permanece montado; liberada em `pointerup`, `pointercancel`, `lostpointercapture`, `blur` e `unmount`.
- [ ] Semântica: `button`, `role="tab"`, `aria-selected`, `role="status"`/`role="alert"`, `aria-busy`.

## 10. Entrega

- [ ] Prévia gerada (1600×900 e 1920×1080) e comparada com as [referências aprovadas](../docs/design/10-antes-e-depois.md).
- [ ] Testado em jogo: abrir pelo TAB, fechar, reabrir, perder foco (Alt+Tab, chat), desconectar com a tela aberta.
- [ ] Timers e polling param no `unmount`; nenhuma resposta tardia altera tela fechada.
- [ ] Nenhum segredo, IP de produção, conta ou dado de jogador nos arquivos, prévias ou logs anexados.
- [ ] Nenhum binário de mod de terceiros no repositório (só links e créditos).
- [ ] Revisão por outra pessoa/IA concluída.
