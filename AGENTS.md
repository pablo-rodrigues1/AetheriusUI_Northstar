# AGENTS.md — AetheriusUI Northstar (instruções para IAs)

Você recebeu o link deste repositório para criar ou alterar uma interface do servidor **Aetherius** (Skyrim Special Edition multijogador, Skyrim Platform/SkyMP). Este arquivo diz o que fazer e onde está cada regra. Siga-o em vez das suas preferências de design.

## O que é a Northstar

A Northstar é a interface da Aetherius: menus nativos do jogo (SWF/Scaleform, com SkyUI e **Norden UI**) sempre que possível, e menus web (CEF do Skyrim Platform) quando necessário. Tudo com a fonte **Sovngarde**, em **português do Brasil**, e com o **servidor como única fonte de verdade**.

Este repositório contém documentação, um `overlay/` com os arquivos alterados do cliente, servidor e launcher oficiais (mesmos caminhos relativos), ferramentas e templates. **Não contém** os arquivos dos mods do Nexus (só links e créditos em `docs/MODS.md`).

## Leia nesta ordem

1. [`docs/DESIGN.md`](docs/DESIGN.md): guia de design (índice dos 10 capítulos em `docs/design/`).
2. [`docs/design/01-filosofia.md`](docs/design/01-filosofia.md): decidir **SWF ou CEF** antes de escrever código.
3. `docs/PROTOCOLO.md`: bridge, eventos e contrato cliente↔servidor. `docs/contrato-dados-personagem.md`: dados de personagem compartilhados.
4. O template certo: [`templates/cef-minimo/`](templates/cef-minimo/README.md) ou [`templates/swf-minimo/`](templates/swf-minimo/README.md).
5. [`templates/CHECKLIST.md`](templates/CHECKLIST.md): obrigatório antes de entregar.
6. `docs/INTEGRACAO.md` e `docs/MODS.md`: como aplicar o overlay e montar o mod único.

## Regras que não podem ser quebradas

1. **Nativo primeiro.** Use o menu do jogo quando existir. Se ficar em CEF, registre o **fallback CEF explícito** com o motivo e avise o desenvolvedor.
2. **Inventário, Magia, Favoritos e baús são nativos.** Não altere, reskine nem redirecione esses menus nem os módulos CEF antigos deles. A autoridade sobre itens fica no servidor e nos hooks.
3. **O servidor decide.** A tela envia intenções e mostra respostas. Nunca crie item, altere saldo ou mostre sucesso antes do `ok` do servidor. Valor ausente é "Indisponível", nunca zero. Mostre o **motivo** que o servidor mandou quando ele recusar.
4. **Visual Norden:** monocromático, destaque branco, painéis quase pretos, filetes de 1 px, cantos retos. **Sem caixas em volta de textos, sem cantoneiras.** Só os tokens de `docs/design/02-cores.md`; nenhuma cor nova. Ícones artísticos existentes são sempre mantidos. No TAB, sistemas da Aetherius usam os quadros `aetherius_*` desenhados pela Aetherius, nunca um ícone genérico do Norden reaproveitado.
5. **Sovngarde em tudo.** CEF: o `theme.css` já carrega. SWF: `$EverywhereFont` com `embedFonts = true`; nunca incorpore outra fonte.
6. **pt-BR em tudo**, com acentos, inclusive rótulos do TAB e textos nativos (`i18n/pt-BR/`).
7. **Entrada no CEF:** pedir e devolver foco; digitar não pode acionar o jogo; um espaço por pressão (não contorne a guarda do `aetherius-host.js`); captura de ponteiro no contêiner que permanece montado.
8. **CEF 108:** nada de recursos de CSS/JS posteriores ao Chromium 108, nada de rede externa, nada de `alert()`.
9. **Sem segredos e sem binários de terceiros** em qualquer arquivo que você criar: nada de tokens, senhas, `*.local.json`, IPs de produção, contas ou dados de jogadores; nada de SWF/ESP/DLL de mods do Nexus.

## Como criar um menu

### Menu CEF

1. Copie `templates/cef-minimo/` para `overlay/aetherius-client-main/client/ui-core/modules/<id>/` e troque `exemplo` pelo id.
2. Registre o id no catálogo `NAV` do `shell.js` e no `modules.json` (detalhes no README do template).
3. Implemente no servidor as ações do sistema (`snapshot` e as intenções), com validação completa e mensagens em pt-BR.
4. Crie o botão do TAB em `ui-core/tweenoptions/` com o ícone do sistema: um quadro `aetherius_<sistema>` desenhado no `tweenmenu.swf` do mod único (os existentes são `aetherius_house`, `aetherius_property`, `aetherius_professions` e `aetherius_shop`; ver `docs/design/04-icones.md`).
5. Abra `preview.html` com os estados (`?estado=falta|recusa|vazio|erro|lento`) e compare com `docs/design/10-antes-e-depois.md`.

### Menu SWF

1. Prefira **alimentar um menu nativo existente** pela bridge (como a ficha do Character Menu SE ou o catálogo do Crafting Menu).
2. Se precisar de menu novo, parta de `templates/swf-minimo/`: gere o SWF base com `make-base-swf.py`, compile o `.as` com o JPEXS FFDec (`-importScript`) e registre o menu na bridge SKSE (trecho de referência no README).
3. O SWF gerado vai para o mod (ou `mod-src/`), **não** para o repositório; versione o `.as`.

### Alterando um menu existente

- Arquivos oficiais nunca são editados no lugar: copie para `overlay/` mantendo o caminho relativo e altere a cópia.
- Arquivos legados com verde/creme: `node tools/norden-recolor.mjs <arquivos>` e revise cores montadas em código.
- Mantenha os ícones artísticos e o comportamento existente; mude o visual, não as regras.

## Verificação antes de entregar

- Rode o [checklist](templates/CHECKLIST.md) inteiro e informe os itens "n/a" com motivo.
- Gere prévias em 1600×900 e 1920×1080; a tela principal não pode precisar de rolagem.
- Teste o retorno de erro com uma recusa real do servidor (o motivo precisa aparecer).
- Liste no relatório: arquivos criados/alterados, testes executados com a saída real e o que ficou pendente. Não declare "testado em jogo" sem ter testado.

## Se as regras parecerem conflitar

O código do overlay (`theme.css`, `page-theme.css`, módulos aprovados) é a fonte da verdade visual; o guia deve ser corrigido para refletir o código. Decisões de produto (o que fica em CEF, quais cores de exceção existem) são do desenvolvedor da Aetherius: em caso de dúvida, pergunte em vez de inventar.
