# Auditoria de segredos e licenças (revisada)

Feita em 29/11/2026 sobre **tudo** o que entra nesta pasta, antes da publicação no repositório público. A auditoria automática roda de novo a cada `node tools/montar-integracao.mjs` e fica em [`AUDITORIA.md`](AUDITORIA.md). O script termina com erro se aparecer um achado de alto risco fora da lista revisada (`ferramentas/integracao-auditoria-permitidos.json`) ou um nome de arquivo proibido (`*.local.json`, `.env*`, `*.pem`, `*.key`, `*.pfx`, `*.p12`, `id_rsa*`).

Por decisão do dev (29/11), a pasta leva **todos os artefatos**: código, binários compilados, o mod único completo (inclusive os arquivos de terceiros, com autorização dos autores), SWFs, ícones e o Wheeler adaptado. A auditoria abaixo garante que nada disso traz configuração local, tokens, contas ou dados pessoais.

## 1. Buscas feitas

Varredura de todos os arquivos de texto da pasta (código, patches, INIs, JSON, TXT, SVG, o `skymp5-client.js` do mod e as traduções UTF-16), exceto os textos de licença. Binários (DLL, EXE, `.node`, SWF, ESP, PEX, fontes, imagens) não têm texto pesquisável útil; eles vêm de builds próprios ou dos mods de origem e estão listados com SHA-256 no [`MANIFESTO.md`](MANIFESTO.md).

| Padrão | Resultado | Conclusão |
|---|---|---|
| `password`, `passwd` | campos e variáveis | formulário de login do `authService.ts` (já existia no oficial), tipo de input em `aetherius-host.js`, `autocomplete='current-password'` em `widgets.js`, comentário do `sign-release.ps1` ("nenhuma senha de PFX vai para a linha de comando"). Nenhum valor. |
| `secret` | nomes de item e o próprio scanner | "Armadura Secreta de Vampira" etc. Nenhum valor. |
| `token` | identificadores de código | `previewToken` (removido pelos patches), token de sessão do login, tickets de foco. Nenhum token literal; o token do teste local (`northstar-teste-900001`) **não** aparece na pasta. |
| `senha` | textos de interface e guias | nenhum valor |
| `.local.json` | só menções em comentário/guia | **nenhum arquivo `*.local.json` foi copiado** |
| `api[_-]?key`, chave privada (`BEGIN … PRIVATE KEY`), tokens de serviço (`ghp_`, `github_pat_`, `sk-`, `xox?-`, `AKIA…`) | 0 | — |
| strings de conexão (`postgres://`, `mysql://`, `mongodb://`, `Server=…;Password`) | `postgresql://northstar@127.0.0.1:55432/northstar` | padrão do teste de integração: local, sem senha. O README usa marcadores (`<usuario>@127.0.0.1:<porta>`). |
| e-mails | 0 | — |
| IPv4 fora de faixas locais | 1 | OID `1.3.6.1.5.5.7.3.3` (Code Signing) no `sign-release.ps1`. Versões de 4 partes são ignoradas. No `skymp5-client.js` só aparece `127.0.0.1`. |
| URLs | só públicas | Nexus, GitHub, `skymp.net`, `gateway.skymp.net`, `aetherius.net.br` (site público), `discord.gg` (convite público do oficial), `timestamp.digicert.com`, `example.org` e o marcador `https://SEU-SITE-AQUI`. |
| caminhos de usuário (`C:\Users\<nome>`) | 1 na origem | `mod-src-src/wheeler/README.md` tinha o caminho local do repositório; na cópia ele vira `<raiz-do-repositorio>`. Caminhos de ferramenta sem nome de usuário (ex.: `C:\Code\...` no `validation.json` do logo) foram mantidos. |
| configuração local no mod (`skymp5-client-settings.txt`, `*.local.json`, `.bak`, `.log`, `.pdb`) | 0 | o script recusa esses nomes; o `build-mod.mjs` já os deixa fora |

Os achados de alto risco aceitos estão listados no `AUDITORIA.md`; todos são falsos positivos revisados: o OID acima, as linhas `previewToken = 'native-preview:' + id…` e `previewToken: "native-preview:0001a2b3"` (linhas **removidas** pelos patches, com um identificador de forma) e `autocomplete='current-password'`.

## 2. O que ficou de fora e por quê

| Excluído | Motivo |
|---|---|
| `*.local.json` do servidor (`admin-panel.local.json`, `official-db.local.json`, `database.local.json`, `server-options.local.json`) | configuração local com credenciais; não existe nenhum no overlay |
| `skymp5-client-settings.txt` e o mod `AETHERIUS - NORTHSTAR CLIENT TESTE` | login por token e configurações da máquina de teste |
| stubs de `users`/`sessions` do banco local | conta de teste 900001 e token de teste; não se aplicam ao oficial |
| `SkyrimPlatformImpl.dll` recompilada (`SkyrimPlatformImpl.terra-crash.dll`) | causa crash na inicialização; a Northstar usa a original do mod `AETHERIUS - SKYRIM PLATFORM CEF` |
| `mod-unico/mod-src/Wheeler - Northstar/` (738 arquivos, 79 MB) | não repetido: a camada Wheeler já está inteira dentro do mod montado; a origem para remontar fica em `mod-src/` na raiz do repositório |
| `dist/release/*.zip` | o zip tem o mesmo conteúdo do mod montado; vai só nos Releases |
| logs, backups (`_backup-*`), `preview-out/`, `docs/reteste-29-11/` | evidências locais e cópias de segurança |
| `tools/test-professions-guard.cpp`, `tools/test-professions-native-choice.cjs`, `tools/preview/` | ferramentas de laboratório; ficam no repositório, fora da pasta |

## 3. Licenças

| Conteúdo | Licença | Observação |
|---|---|---|
| Arquivos de `aetherius-client` (cliente TS, frontend, bridge, `SkyrimPlatform.ini`) e os binários gerados deles (`AetheriusUIBridge.dll`, `skymp5-client.js`) | GPL-3.0 (`licencas/aetherius-client-GPL-3.0.txt`) | obras derivadas do repositório oficial |
| Arquivos de `aetherius-server` fora de `server/` (`skyrim-platform/`, `unit/`) e o renderer `SkyrimPlatformCEF.exe.hidden` | GPL-3.0 (`licencas/aetherius-server-GPL-3.0.txt`) | o renderer usa a distribuição binária do CEF (BSD) |
| Arquivos de `aetherius-server/server/` e o addon `scam_native.node` | AGPL-3.0 (`licencas/aetherius-server-server-AGPL-3.0.txt`) | `class-system` declara GPL-3.0-only e tem `LICENSE` próprio |
| Mods consolidados no mod único (SkyHUD, Scaleform Translation++, Map Menu Extension, Tween Menu Overhaul, Show Player In Menus, Character Menu SE, Infinity UI, Compass Navigation Overhaul, LoreBox, Norden UI, Sovngarde) | licença de cada autor | publicados **com autorização dos autores**; créditos em `mod-unico/AETHERIUS - NORTHSTAR UI/Northstar/CREDITOS.txt` e em [`docs/LICENCAS-MOD-UNICO.md`](../docs/LICENCAS-MOD-UNICO.md). Map Menu Extension, Tween Menu Overhaul e Character Menu SE são GPL-3.0 (código de jpsteel) |
| Wheeler adaptado (`wheeler.dll`, patch em `mod-unico/mod-src-src/wheeler`), dMenu | BSD-3-Clause (Wheeler); licenças do dMenu e terceiros em `SKSE/Plugins/dmenu/docs/LICENSES/` dentro do mod | `LICENSE` e `CREDITS.md` copiados |
| Fonte Sovngarde - Mist's Font Replacer | permissão de distribuição (fonte oficial do servidor) | — |
| `AETHERIUS - MENU E LOGO` | interno da Aetherius | — |
| SWFs e ícones próprios (`tweenmenu.swf` com os quadros `aetherius_*`, `faction_icons.swf`, `lvlWidget.swf`), traduções pt-BR | trabalho da Northstar sobre os SWFs dos mods de origem | fonte do `lvlWidget` em `mod-unico/mod-src-src/stb-widget/lvlWidget.as` |

Quem publicar deve manter os textos de `licencas/` e os créditos do mod junto dos arquivos e preservar os avisos de copyright.
