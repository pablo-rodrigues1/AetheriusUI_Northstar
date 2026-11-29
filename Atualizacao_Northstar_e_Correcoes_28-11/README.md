# Atualização Northstar e correções de 28/11

Pasta de integração da **AetheriusUI Northstar** ao servidor e ao cliente oficiais da Aetherius. Ela reúne **todos os artefatos** da Northstar: o código completo de cada arquivo que ela cria ou altera (cliente, bridge SKSE, Skyrim Platform/renderer CEF, servidor, painel administrativo, perfis do MO2), os **patches** de cada arquivo contra o oficial, os **binários compilados** (bridge, renderer, `skymp5-client.js`, addon do servidor), o **mod único completo** com os SWFs, ícones e o Wheeler adaptado, o material do banco, os testes e o guia passo a passo. Cada binário tem SHA-256 e destino no [`MANIFESTO.md`](MANIFESTO.md).

> **Sobre o nome:** o nome pedido foi "Atualizacao_Northstar_e_Correcoes_28/11". A barra (`/`) não é permitida em nomes de pasta no Windows e no Git (ela separa diretórios), por isso a pasta se chama `Atualizacao_Northstar_e_Correcoes_28-11`.

**Comece pelo [`INTEGRACAO.md`](INTEGRACAO.md).** Ele traz pré-requisitos, a ordem exata de aplicação, como compilar, como verificar cada fase, o checklist de testes no servidor oficial, riscos e reversão. O protocolo cliente↔servidor está em [`PROTOCOLO.md`](PROTOCOLO.md).

## Conteúdo

| Pasta / arquivo | O que tem |
|---|---|
| [`INTEGRACAO.md`](INTEGRACAO.md) | Guia de integração (cópia de `docs/INTEGRACAO.md`). |
| [`PROTOCOLO.md`](PROTOCOLO.md) | Bridge, eventos, pacotes e contrato de autoridade do servidor (cópia de `docs/PROTOCOLO.md`). |
| [`MANIFESTO.md`](MANIFESTO.md) / `manifesto-binarios.json` | SHA-256, tamanho e onde instalar cada binário (DLLs, renderer, `skymp5-client.js`, `scam_native.node`, SWFs, plugins, ícones). |
| [`ARQUIVOS.md`](ARQUIVOS.md) / `arquivos.json` | Um registro por arquivo: destino no repositório oficial, novo/alterado/removido, link para o doc que explica o motivo, linhas "Northstar" e o que fazer se o oficial tiver mudado. |
| `cliente/` | `aetherius-client`: `skymp5-client` (TypeScript), frontend `ui-core`, módulos CEF, painel F7, página do host CEF, `tweenoptions`. |
| `bridge-skse/` | `aetherius-client/client/ui-core/native`: código C++ da `AetheriusUIBridge.dll` (host CEF, profissões nativas, ficha, mapa político, SkyUI settings) e o `CMakeLists.txt`. |
| `skyrim-platform/` | Renderer CEF alterado (`aetherius-server/skyrim-platform/src/tilted/ui_process`), `SkyrimPlatform.ini` com `BackendName=tilted` e o `CMakeLists.txt` avulso que compila só o renderer (`northstar-cef-renderer/`). |
| `servidor/` | `aetherius-server`: gamemode (profissões, sky-houses com o mapa político, skysocial, skyinventory, skydeath, skyrobbery, sobrenatural, painel adm, ficha), `gameplay/professions` (catálogos, canários e configs), `class-system`, `server/ts` e o C++ do servidor (`ActionListener.cpp`). |
| `testes/` | Testes novos e alterados (Node e Catch2), com os comandos em `testes/README.md`. |
| `perfis-mo2/` | `modlist.txt` dos perfis Qualidade e Performance. |
| `banco/` | O que muda no PostgreSQL (nenhuma migração nova obrigatória; uma tabela criada pelo próprio servidor). |
| `mod-unico/` | O **mod único completo** (`AETHERIUS - NORTHSTAR UI/`, com a bridge, o renderer, o cliente JS, os 12 mods consolidados e o Wheeler adaptado; terceiros com autorização dos autores), nossos SWFs e ícones (`mod-src/`), as fontes (`mod-src-src/`: ActionScript e patch do Wheeler) e as traduções. Também nos [Releases](https://github.com/pablo-rodrigues1/AetheriusUI_Northstar/releases). |
| `binarios/servidor/` | `scam_native.node`: addon do servidor compilado com as guardas de inventário. |
| `patches/` | `aetherius-client-main.patch` e `aetherius-server-main.patch` (todo o overlay, para `git apply` na raiz de cada repositório), um `.patch` por arquivo alterado e `remover.json` (arquivos do oficial que a Northstar apaga). |
| `ferramentas/` | `sync-overlay.mjs`, `build-mod.mjs` e `montar-integracao.mjs` (cópias de `tools/`). |
| `licencas/` | Textos de licença dos repositórios oficiais (GPL-3.0 e AGPL-3.0). |
| [`AUDITORIA-SEGREDOS-E-LICENCAS.md`](AUDITORIA-SEGREDOS-E-LICENCAS.md) | Auditoria revisada: buscas feitas, o que foi excluído e por quê, licenças. |
| [`AUDITORIA.md`](AUDITORIA.md) | Auditoria automática gerada a cada montagem. |

Dentro de `cliente/`, `bridge-skse/`, `skyrim-platform/`, `servidor/`, `testes/` e `perfis-mo2/`, cada arquivo fica em `<pasta>/<repositório>/<caminho no repositório>`. Exemplo: `servidor/aetherius-server-main/server/gamemode/professions/world.cjs` vai para `server/gamemode/professions/world.cjs` no repositório `aetherius-server`.

## Duas formas de aplicar

1. **Patches (recomendado enquanto o oficial for a v0.51.0):** na raiz de uma cópia de trabalho de cada repositório, `git apply --check` e depois `git apply` com o patch combinado. Os patches foram conferidos com `git apply --check` contra o espelho local do `main` v0.51.0 a cada montagem (resultado no topo do `ARQUIVOS.md`).
2. **Cópia dos arquivos completos:** copiar as árvores `<pasta>/<repositório>/` por cima da cópia de trabalho e apagar os arquivos de `patches/remover.json`. É o mesmo que `node ferramentas/sync-overlay.mjs aplicar <repo> <destino>`.

Se o oficial tiver avançado além da v0.51.0, use os patches por arquivo e o `ARQUIVOS.md` para reaplicar as mudanças sobre a versão nova (as linhas marcadas "Northstar" ajudam a localizar cada trecho).

## Regenerar esta pasta

```sh
node tools/montar-integracao.mjs
```

O script apaga e refaz a pasta a partir de `overlay/`, `docs/INTEGRACAO.md`, `docs/PROTOCOLO.md`, `mod-src/`, `mod-src-src/`, `i18n/` e dos textos fixos em `tools/integracao/`. Ele roda `git apply --check` (só leitura) contra `C:\Code\Aetherius - OFICIAL` (ou `AETHERIUS_OFICIAL`) e termina com erro se a auditoria encontrar um segredo fora da lista revisada (`tools/integracao-auditoria-permitidos.json`). Não edite os arquivos desta pasta à mão: edite a origem e rode o script de novo.
