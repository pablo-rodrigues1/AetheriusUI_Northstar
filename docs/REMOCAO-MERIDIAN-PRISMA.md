# Remoção do Meridian UI e do Prisma UI

Estado em 2026-11-27. Este guia lista o que precisa mudar no código, no servidor e no MO2 para que o Meridian UI e o Prisma UI saiam sem quebrar outros sistemas.

## 1. Código (overlay)

A migração do ADR-0037 já tirou o transporte do Meridian. Faltava uma dependência funcional: cinco scripts do gamemode perguntavam ao jogo se o menu `MeridianUI_FocusMenu` estava aberto, para saber se a UI Core estava em foco. Sem o Meridian esse menu nunca abre, então:
- o inventário (skyinventory) não reconheceria o menu aberto (pose da mochila);
- as teclas B/H/E/X (roubo, morte, social) e os poderes do sobrenatural disparariam enquanto o jogador digita na UI.

Correção:

| Arquivo | Mudança |
|---|---|
| `aetherius-client-main/client/src/services/services/aetheriusHostService.ts` | publica `sp.storage.aetheriusUiFocused` (boolean) sempre que o foco da UI Core muda |
| `aetherius-server-main/server/gamemode/skyinventory/src/client.js` (2 pontos) | `sp.Ui.isMenuOpen('MeridianUI_FocusMenu')` → `sp.storage.aetheriusUiFocused===true` |
| `.../skydeath/src/client.js`, `.../skyrobbery/src/client.js`, `.../skysocial/src/client.js` | idem, no `uiTyping()` |
| `.../supernatural/power-input.js` | sai da lista de menus e entra a checagem do flag |
| `.../skyinventory/tests/lifecycle.test.cjs`, `.../skyrobbery/tests/client.test.js` | mocks apontam para o flag |
| `aetherius-client-main/client/ui-core/frontend/shell.js` | mensagem "Bridge Meridian indisponível." → "Bridge da UI indisponível." |

Testes, oficial × overlay: skyinventory 15/15, skyrobbery 21/21, skydeath 93/93 nos dois. supernatural 9/11 nos dois (as 2 falhas já existiam no oficial). O client TS não foi compilado aqui; a mudança é uma linha (`sp.storage[...] = boolean`).

**Implantação:** os scripts do gamemode são enviados pelo **servidor**. O servidor e o `skymp5-client.js` (mod `AETHERIUS - UI CORE`) precisam ser atualizados **juntos**. Com só um dos lados atualizado, o flag não existe ou ninguém o lê, e o comportamento volta ao bug descrito acima.

### Referências restantes, todas não funcionais (só nome ou comentário)
- `gameplay/professions/integration/host/meridian-bridge.cjs` (`createMeridianBridge`): o "router" é o da UI Core, não o do Meridian. Funciona sem o mod. Renomear depois para `ui-bridge`.
- `gameplay/class-system/client/meridianController.ts`: consome o transporte da UI Core. Funciona sem o mod. `scripts/package-meridian.cjs` é um empacotador legado (para `Data/MeridianUI`) e não é usado no build atual.
- `phase0-basic.js` (`aetheriusDiagMeridian`): só grava um diagnóstico se o pacote chegar. Inofensivo.
- `client/meridian/` (bootstrap.js, widgets.js): **só o nome da pasta**. Os arquivos já são da página do Skyrim Platform e são copiados por `ui-core/scripts/package.cjs`. Renomear exige mexer no `build-client.bat`, que não está no snapshot.
- `client/ui-core/meridian/changes.patch`: histórico, não usado.
- Launcher (`lib.rs`): apaga `Data/MeridianUI/aetherius-client` duplicado em instalações antigas. Manter.

## 2. Modpack (MO2)

Nenhum outro mod do modpack depende do Meridian ou do Prisma. Foram varridos todos os mods em `C:\modOrganizer\Mods`: nenhum tem pasta `PrismaUI/`, nenhuma DLL SKSE referencia `PrismaUI`/`MeridianUI`, e só `AETHERIUS - MERIDIAN - COMPATIBILIDADE` usa `MeridianUI/`.

| Mod | Ação | Quem substitui |
|---|---|---|
| `Meridian UI - GPU Rendered User Interface for Skyrim - DLSS 5 Support` | desativar e depois remover | CEF do Skyrim Platform |
| `Prisma UI - Next-Gen Web UI Framework` | desativar e depois remover | — |
| `AETHERIUS - MERIDIAN - COMPATIBILIDADE` | desativar e depois remover | `AETHERIUS - SKYRIM PLATFORM CEF` (SkyrimPlatform.dll + CEF + controlmap + fontes Sovngarde) e `AETHERIUS - UI CORE` (skymp5-client.js, `Platform/UI` com index, bootstrap, widgets e residences) |
| `AETHERIUS - SKYRIM PLATFORM CEF` | **ativar** (no perfil Qualidade está desativado) | — |

Situação dos perfis locais (`C:\modOrganizer\profiles`):

| Perfil | Meridian | Prisma | Compat. | SP CEF |
|---|---|---|---|---|
| AETHERIUS - GRAFICO - QUALIDADE | ativo (l.548) | ativo (l.600) | ativo (l.43) | **desativado** (l.13) |
| AETHERIUS - PERFORMANCE | ativo (l.536) | ativo (l.588) | ativo (l.30) | não está na lista |
| Default | — | desativado | — | — |

Os perfis do repositório oficial (`client/profiles`) **já estão corretos**: sem Meridian, sem Prisma, com SP CEF ativo. O caminho mais simples é alinhar os perfis locais a eles.

### Passo a passo (MO2 fechado)
1. Faça backup de `C:\modOrganizer\profiles`.
2. Em cada perfil AETHERIUS: desmarque Meridian UI, Prisma UI e `AETHERIUS - MERIDIAN - COMPATIBILIDADE`. Marque `AETHERIUS - SKYRIM PLATFORM CEF` e deixe-o **abaixo** da UI CORE, como no perfil oficial.
3. Procure resíduos: `Data/MeridianUI` na pasta do jogo (o launcher já limpa) e `overwrite/` do MO2. Hoje não há nenhum.
4. Depois de testar em jogo, apague as pastas dos três mods em `C:\modOrganizer\Mods`.

### Verificação
- `SKSE/Plugins/MeridianUIPlugin.dll` e `PrismaUI.dll` não aparecem mais no VFS (aba Data do MO2, ou houseCARL).
- Em jogo: TAB abre o Tween, os botões abrem os menus, digitar na UI não dispara B/H/E/X nem poderes, e o inventário reconhece a abertura.
- O log da bridge (`AetheriusUIBridge.log`) não mostra erro de view.
