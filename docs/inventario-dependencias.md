# Inventário de dependências — Meridian / Prisma / Untarnished

Levantado em 2026-11-27 com `tools/inventario-deps.sh` (181 linhas em ~50 arquivos, sem contar `.md`, `dist`, `build` e `.packages`) e por inspeção do MO2 local. Para atualizar, rode o script de novo.

Classificação:
- **F**: funcional, quebra se o Meridian sair;
- **N**: só nome/comentário;
- **G**: gerado ou histórico, não editar.

## 1. Dependências funcionais (F)

| Área | Arquivo(s) | Uso | Ação Northstar |
|---|---|---|---|
| Detecção de foco da UI | `server/gamemode/skyinventory/src/client.js` (183, 341), `skydeath/src/client.js:133`, `skyrobbery/src/client.js:45`, `skysocial/src/client.js:97`, `supernatural/power-input.js:83`, teste `skyinventory/tests/lifecycle.test.cjs:32` | `sp.Ui.isMenuOpen('MeridianUI_FocusMenu')` decide se a UI está aberta ou se o jogador está digitando | Trocar por um helper único de foco (`hostFocus` do client ou um estado `sp.storage` publicado pela bridge). **No skyinventory, sem essa troca a abertura do inventário quebra.** Fase 1. |
| Diagnóstico | `server/gamemode/phase0-basic.js:623-657` | pacote `aetheriusDiagMeridian` grava `diagnostico-meridian.jsonl` | Remover ou renomear para diagnóstico CEF. Fase 1. |
| Profissões (servidor) | `gameplay/professions/integration/host/meridian-bridge.cjs`, `gamemode/professions/install.cjs`, `integration/host/install.cjs`, `tools/professions-world-check.cjs`, testes `tests/contract/meridian-*.test.cjs` e `tests/postgres/*` | `createMeridianBridge`: router de rotas UI↔servidor com autoridade (identidade do host, rejeição de payload extra, idempotência) | **Manter a lógica**: é o melhor modelo de autoridade atual. Só renomear para `ui-bridge` e reapontar o transporte. Serve de referência para o PROTOCOLO. Fase 1. |
| Profissões (build) | `gameplay/professions/scripts/build-entrega.mjs:785-986` | copia arquivos para `MeridianUI/aetheriusui/` | Reapontar para `Platform/UI/aetheriusui/`. Fase 1. |
| Classes (cliente) | `gameplay/class-system/client/{index.ts,meridianController.ts}`, `scripts/package-meridian.cjs`, `package.json` (e a cópia em `gameplay/core/modules/class-system/`) | controlador do menu de classe e empacotamento para `Data/MeridianUI` | Renomear para um controller neutro, empacotar para `Platform/UI` e manter as duas cópias em sincronia. Fase 1. Depois, SWF `class.as` (Fase 6). |
| Launcher | `aetherius-launcher-main/src-tauri/src/lib.rs:1080-1095` | limpa `Data/MeridianUI/aetherius-client` duplicado | Manter como limpeza de resíduo em instalações antigas e documentar como legado. Fase 1. |
| Client: host/foco | `client/src/services/services/browserService.ts`, `uiSoundService.ts`, `uiSoundScript.ts`, `emoteControl.ts`, `Voiptoggleservice.ts`, `client/ui-core/native/src/{main.cpp,host.h}`, `ui-core/scripts/{package.cjs,diagnose-cef.ps1}`, `ui-core/frontend/{shell.js,ui-sounds.js}` | sobras da migração do ADR-0037 | Revisar linha a linha: o que for comentário é N; o que for lógica migra para `hostFocus`. Fase 1. |
| Client: pasta `meridian/` | `client/meridian/` (`bootstrap.js`, `widgets.js`, `SkyrimPlatform.ini`, 27 testes) e `package.json` (`test:meridian`) | bootstrap `front-loaded`, atalhos e widgets ainda são usados | Mover para `client/src/aetherius/` ou `client/platform/`, renomear o script de teste e remover a pasta. Fase 1. |

## 2. Só nomenclatura/comentários (N)

`client/admin-panel/app.js` (1450, 1964), `client/aetherius-host.js:2`, `client/index.html` (43, 1032, 1080, 1131), `ui-core/frontend/chargen.css` (14), `gamemode/survival-hud.js` (6-9), `gamemode/survival-service.js:10`, `professions/src/contracts/ports.ts:41`, `alchemy-module.css:191` ("Untarnished-inspired palette"). Atualizar os comentários quando o arquivo for tocado. A paleta será trocada pela Norden na Fase 3.

## 3. Gerado ou histórico (G), não editar à mão

- `client/ui-core/meridian/changes.patch` (604 linhas): patch do fork Meridian. Remover na Fase 1.
- `server/config/security-manifest.json` (34): regenerar com `--previous` após as mudanças.
- `release-manifests/v0.37.0.json`, `config/loadorder-v0.42.json`, `tools/weather/generated/load-order-manifest.json`, `admin-items-official.json`: histórico ou gerado. Regenerar só se a ferramenta dona fizer isso.
- `gameplay/core/runtime/.packages/build-*`: builds gerados, ignorar.

## 4. Modpack local (`C:\modOrganizer`)

Mods ainda instalados que devem sair:
- `Meridian UI - GPU Rendered User Interface for Skyrim - DLSS 5 Support`
- `Prisma UI - Next-Gen Web UI Framework`
- `AETHERIUS - MERIDIAN - COMPATIBILIDADE` (substituído por `AETHERIUS - SKYRIM PLATFORM CEF`)
- `Aetherius UI - Untarnished Baseline` (plugin `UntarnishedUI_Subtitle.esp`, que também está em `loadorder.txt` e `plugins.txt`)

Situação dos perfis locais em relação ao oficial (`client/profiles`):

| Perfil | Diferença |
|---|---|
| Qualidade (local) | Os 12 mods do pacote estão instalados mas **desativados**. `AETHERIUS - SKYRIM PLATFORM CEF` também está desativado. Untarnished ativo. |
| Performance (local) | Meridian UI, Prisma UI e `MERIDIAN - COMPATIBILIDADE` **ativos**. Mods do pacote ausentes ou desativados. `SERVIDOR LOCAL` desativado. |
| Oficial (repo) | Ativa 9 dos 12 mods (faltam SkyHUD, LoreBox e Sovngarde). `AETHERIUS - SKYRIM PLATFORM CEF` ativo. Untarnished ainda ativo. |

O MO2 local está defasado em relação ao repositório oficial. Na Fase 1.4, o desenvolvedor decide se os perfis locais serão sincronizados a partir do overlay.
