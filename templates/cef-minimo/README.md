# Template CEF mínimo (módulo `aetheriusui`)

Módulo de exemplo no padrão Northstar, com cabeçalho (sobretítulo, título, grau com barra e losango), duas colunas separadas por filete (lista com seleção | requisitos, resultado, campo de texto, botão principal) e todos os estados: carregando, vazio, erro, desabilitado, aguardando o servidor e recusa com o motivo do servidor. Leia antes o [guia de design](../../docs/DESIGN.md).

| Arquivo | O que é |
|---|---|
| `exemplo-module.js` | O módulo: `registerModule`, snapshot, seleção por mouse e teclado, envio de intenção, retorno do servidor, `unmount` |
| `exemplo-module.css` | Estilo só com tokens do `theme.css`; sem caixas, sem cantoneiras; compatível com Chromium 108 |
| `preview.html` | Prévia no navegador, com o `theme.css` do overlay e um servidor simulado |

## Ver a prévia

Abra `preview.html` num Chrome/Edge (arquivo local, sem servidor). Estados pela URL:

| URL | Mostra |
|---|---|
| `preview.html` | normal |
| `?estado=falta` | material faltando: botão desabilitado e dica |
| `?estado=recusa&clicar=1` | o servidor recusa e a linha de retorno mostra o motivo |
| `?estado=vazio` | lista vazia |
| `?estado=erro` | falha no snapshot com botão Atualizar |
| `?estado=lento` | carregando |

Captura automática (Chrome headless):

```sh
chrome --headless=new --window-size=1600,900 --virtual-time-budget=3000 \
  --screenshot=exemplo.png "file:///<caminho>/templates/cef-minimo/preview.html?estado=recusa&clicar=1"
```

A prévia usa Georgia porque a pasta `fonts/` não fica ao lado do `theme.css` no overlay. No jogo, a Sovngarde vem do pacote do cliente.

## Usar no jogo

1. Copie a pasta para `client/ui-core/modules/<id>/` e renomeie `exemplo` para o id do seu sistema em todos os arquivos (id, rota, `assets`, `capabilities`, nome do sistema em `context.request`, prefixo de classe CSS).
2. **Catálogo:** o shell só aceita módulos que existem no catálogo `NAV` de `ui-core/frontend/shell.js`, com o mesmo `id`, `route` e `slot` (`radialSlot`). Acrescente a entrada (ex.: `{ id: 'exemplo', label: 'EXEMPLO', route: '/exemplo', slot: 12, icon: 'module' }`).
3. **Manifesto:** acrescente em `client/ui-core/modules.json`:
   ```json
   { "id": "exemplo", "slot": 12, "route": "/exemplo", "sdkMajor": 1,
     "styles": ["modules/exemplo/exemplo-module.css"],
     "scripts": ["modules/exemplo/exemplo-module.js"] }
   ```
   O `scripts/package.cjs` gera o `modules-config.js` a partir dele e recusa caminhos fora da pasta do módulo.
4. **Servidor:** implemente as ações `snapshot` e `confirm` do sistema `exemplo` no gamemode, com validação completa (identidade, permissão, materiais, limite de frequência, idempotência). Respostas: `{ ok: true, model }`, `{ ok: true, message }` ou `{ ok: false, code, message }`, com `message` em pt-BR. Contrato e transporte em `docs/PROTOCOLO.md`.
5. **TAB:** crie `ui-core/tweenoptions/aetherius-exemplo.json` com `papyrus_event`, `menuName` em MAIÚSCULAS e o ícone do sistema: um quadro `aetherius_<sistema>` desenhado no `tweenmenu.swf` do mod único (ver [Ícones 4.1](../../docs/design/04-icones.md#novo-ícone-no-tab)). A bridge abre a rota ao receber o evento.
6. Se o menu poderia ser nativo, registre o **fallback CEF explícito** com o motivo ([Filosofia 1.2](../../docs/design/01-filosofia.md#fallback-cef-explícito)).
7. Passe pelo [checklist](../CHECKLIST.md).

## O que o template já garante

- Nenhum `innerHTML` com dado do servidor (usa `textContent`).
- O botão principal fica desabilitado enquanto falta requisito e enquanto espera a resposta; o resultado só aparece depois do `ok` do servidor.
- O motivo da recusa é exibido como veio (`message`), com tradução de código local e código cru como últimos recursos.
- O `unmount` acontece no `abort` do `context.signal`; nenhuma resposta tardia mexe numa tela fechada.
- Classes sem `panel`/`card`/`box`/`tile`/`section` no nome (o `theme.css` desenharia moldura nelas) e o link de texto usa `-button-` no nome para não receber moldura de botão.
- Sem APIs posteriores ao Chromium 108, sem rede externa, sem `alert()`.
