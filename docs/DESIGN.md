# Guia de design da Northstar

Padrão visual e de interação da interface da Aetherius (projeto **AetheriusUI Northstar**). Serve para qualquer pessoa ou IA que vá criar ou alterar um menu do servidor, seja nativo (SWF/Scaleform) ou web (CEF do Skyrim Platform). O objetivo é que todo sistema novo pareça parte do mesmo jogo.

> **Resumo em uma frase:** nativo primeiro; monocromático, discreto e sem caixas; Sovngarde em tudo; pt-BR; o servidor decide e a tela só mostra.

## Como usar este guia

1. Leia a [Filosofia](design/01-filosofia.md) para decidir se o seu menu é **SWF** ou **CEF**.
2. Use as [cores](design/02-cores.md), a [tipografia](design/03-tipografia.md) e os [ícones](design/04-icones.md) exatamente como estão aqui. Não invente tokens.
3. Monte a tela seguindo o [layout](design/05-layout.md) e os [componentes](design/06-componentes.md), com todos os [estados](design/07-estados.md).
4. Escreva os textos conforme os [textos em pt-BR](design/08-textos-pt-br.md).
5. Trate [entrada e acessibilidade](design/09-entrada-e-acessibilidade.md), principalmente o foco do CEF.
6. Compare com as [referências de antes e depois](design/10-antes-e-depois.md).
7. Parta de um template: [CEF mínimo](../templates/cef-minimo/README.md) ou [SWF mínimo](../templates/swf-minimo/README.md).
8. Antes de entregar, passe pelo [checklist de conformidade](../templates/CHECKLIST.md).

## Índice

| # | Capítulo | Conteúdo |
|---|---|---|
| 1 | [Filosofia](design/01-filosofia.md) | Nativo primeiro, SWF × CEF, fallback CEF explícito, autoridade do servidor, mapa dos menus atuais |
| 2 | [Cores](design/02-cores.md) | Tokens Norden (HEX/RGBA e papel), paleta neutra das oficinas, dourado dos minijogos, Sobrenatural, contraste medido |
| 3 | [Tipografia](design/03-tipografia.md) | Sovngarde, escala de tamanhos, pesos, caixa alta, espaçamento entre letras |
| 4 | [Ícones](design/04-icones.md) | `tweenmenu.swf` (botões do TAB), `faction_icons.swf`, ícones artísticos, losango |
| 5 | [Layout](design/05-layout.md) | Sem caixas e sem cantoneiras, moldura do workspace, receita única em duas colunas, grade, espaçamentos, limites do CEF 108 |
| 6 | [Componentes](design/06-componentes.md) | Botões, abas, barras, listas, losango de nível, requisitos/resultado, mensagens de erro, campos, teclas |
| 7 | [Estados](design/07-estados.md) | Hover, foco, selecionado, desabilitado, carregando, vazio, erro, indisponível |
| 8 | [Textos em pt-BR](design/08-textos-pt-br.md) | Tom, glossário, maiúsculas, números, mensagens do servidor |
| 9 | [Entrada e acessibilidade](design/09-entrada-e-acessibilidade.md) | Foco do CEF, teclado, um espaço por pressão, captura de ponteiro, controle, movimento reduzido |
| 10 | [Antes e depois](design/10-antes-e-depois.md) | Prévias aprovadas, com o que mudou em cada tela |

Templates e verificação:

- [`templates/CHECKLIST.md`](../templates/CHECKLIST.md): checklist de conformidade (obrigatório antes de qualquer entrega).
- [`templates/cef-minimo/`](../templates/cef-minimo/README.md): módulo CEF mínimo e funcional, com prévia no navegador.
- [`templates/swf-minimo/`](../templates/swf-minimo/README.md): menu SWF mínimo (fonte AS2 e build com o JPEXS FFDec).
- [`AGENTS-PUBLICO.md`](../AGENTS-PUBLICO.md): instruções para IAs.

## Fontes da verdade

Quando este guia e o código discordarem, o código do overlay vence e o guia deve ser corrigido:

| Assunto | Arquivo |
|---|---|
| Tokens CEF (menus `aetheriusui/*`) | `overlay/aetherius-client-main/client/ui-core/frontend/theme.css` |
| Tokens da página do Skyrim Platform (login, avisos, HUD, Staff, residências) | `overlay/aetherius-client-main/client/page-theme.css` |
| Tela de Classe aprovada | `overlay/aetherius-client-main/client/ui-core/modules/class/class-module.css` |
| Oficinas e receita única | `overlay/aetherius-client-main/client/ui-core/modules/professions/professions-module.css` |
| Sobrenatural | `overlay/aetherius-client-main/client/ui-core/modules/supernatural/supernatural-module.css` |
| Botões do TAB | `overlay/aetherius-client-main/client/ui-core/tweenoptions/*.json` e `mod-src/Interface/tweenoptions/*.json` |
| Ícones do TAB | `mod-src/Interface/tweenmenu.swf` (Norden + 4 quadros da Aetherius) |
| Ícones de facção da ficha | `mod-src/interface/resources/faction_icons.swf` |
| Fonte nos SWF | `mod-src/Interface/fontconfig.txt` |
| Conversão de cores antigas | `tools/norden-recolor.mjs` |
| Guarda de entrada do CEF (espaço, foco) | `overlay/aetherius-client-main/client/aetherius-host.js` |
| Histórico das decisões | `docs/DESIGN-NORDEN.md` (registro interno das decisões de 27 e 28/11/2026) |

## Créditos

- **Norden UI** (Nexus Mods 166086): estética de referência. A Northstar segue suas cores e seu estilo de ícones. Os arquivos do mod não estão neste repositório; veja `docs/MODS.md`.
- **Sovngarde, de Mist** (*Sovngarde - Mist's Font Replacer*): fonte oficial da Aetherius, distribuída sob a SIL OFL 1.1.
- **Tween Menu Overhaul**, **Character Menu SE** (GPL-3.0) e os demais mods do pacote estão listados com links em `docs/MODS.md`.
