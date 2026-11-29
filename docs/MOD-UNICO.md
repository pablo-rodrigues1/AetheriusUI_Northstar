# Mod único "AETHERIUS - NORTHSTAR UI"

Uma só caixa do MO2 com **tudo** o que a Northstar precisa no cliente:

- os 12 mods de interface do pacote e o Wheeler consolidado (detalhes em [WHEELER.md](WHEELER.md));
- o **pacote CEF/bridge**: `SKSE/Plugins/AetheriusUIBridge.dll` (+ `.ini`), `SKSE/Plugins/SkyrimPlatform.ini`, o renderer `Platform/Distribution/RuntimeDependencies/SkyrimPlatformCEF.exe.hidden`, `Platform/Plugins/skymp5-client.js`, o frontend e os módulos CEF em `Platform/UI/`, os botões do Tween `Interface/tweenoptions/aetherius-*.json` e o `ui-core-manifest.json`;
- os arquivos próprios (`mod-src/`: `lvlWidget.swf` adaptado, `tweenmenu.swf`, `faction_icons.swf`, `fontconfig.txt`, botões pt-BR, créditos e licenças) e as traduções pt-BR (`i18n/pt-BR/`);
- `northstar-manifest.json` na raiz: versão, caminho, tamanho e SHA-256 de cada arquivo e os hashes-chave do pacote CEF.

**O mod é obrigatório.** Sem ele a Northstar não funciona: a bridge, o renderer e o cliente JS fazem parte do pacote, e o Tween, o Character Menu, o inventário nativo e a HUD dependem dos SWFs dele.

Fica de fora, de propósito: qualquer configuração local (`Platform/Plugins/skymp5-client-settings.txt`, login por token, contas, `*.local.json`, `.bak`, logs). Isso continua num mod separado de cada máquina, como o `AETHERIUS - NORTHSTAR CLIENT TESTE` do perfil de teste, ou na instalação do launcher.

## Instalação no MO2

1. Baixe `AETHERIUS-NORTHSTAR-UI-<versão>.zip` do Release e confira com o `SHA256SUMS.txt` (`sha256sum -c SHA256SUMS.txt` ou `Get-FileHash`).
2. MO2 → **Instalar mod** → escolha o zip → nome **`AETHERIUS - NORTHSTAR UI`**. A raiz do zip já é a pasta `Data` (`Interface/`, `SKSE/`, `Platform/`, plugins), então o MO2 não pede ajuste.
3. **Prioridade:** no topo da lista do perfil (prioridade máxima), acima de `AETHERIUS - UI CORE` e de `AETHERIUS - SKYRIM PLATFORM CEF`, que ele sobrescreve (DLL, renderer, cliente JS, frontend, `fontconfig.txt`, `SkyrimPlatform.ini`). Só um mod de configuração local (settings do cliente) pode ficar acima, e ele não tem arquivos em comum.
4. Plugins: os 4 de sempre (`Aetherius - Black Logo.esp`, `Character Menu SE.esp`, `ShowPlayerInMenus.esp`, `UntarnishedUI_Subtitle.esp`), com os mesmos nomes e slots. `plugins.txt`, `loadorder.txt` e `plugin-slots.lock.json` **não mudam**.

### O que ele substitui

Desative (o mod único já traz os arquivos vencedores):

| Mod | Motivo |
|---|---|
| SkyHUD, Scaleform Translation Plus Plus NG, Map Menu Extension, Tween Menu Overhaul, Show Player In Menus, Character Menu SE, Infinity UI, Compass Navigation Overhaul, LoreBox, Norden UI, `AETHERIUS - MENU E LOGO`, Sovngarde, `Wheeler - Northstar` | consolidados no mod único |
| `AETHERIUS - NORTHSTAR UI CORE CEF TESTE` | pacote CEF/bridge agora dentro do mod único |
| `AETHERIUS - NORTHSTAR TESTE SkyUI Timeout v2/v3` | testes da lentidão; a correção validada é a da bridge (ver abaixo) |
| Meridian UI, Prisma UI, `AETHERIUS - MERIDIAN - COMPATIBILIDADE`, `Aetherius UI - Untarnished Baseline` | removidos pela Northstar ([MODS.md](MODS.md)) |

`AETHERIUS - UI CORE` e `AETHERIUS - SKYRIM PLATFORM CEF` podem continuar ativos abaixo dele (o launcher oficial os instala); tudo o que os dois têm em comum com a Northstar é vencido pelo mod único.

### Inventário e magia instantâneos (SkyUI)

O atraso de ~3 s ao abrir inventário e magia foi resolvido **na bridge** (`skyui_settings.cpp`: a bridge entrega a configuração do SkyUI no lugar do Papyrus; log `SkyUI config: InventoryMenu delivered (...; 50 ms)`), com os SWFs **originais** do Norden. Foi esse o estado que o dev validou em 28/11, às 23:16–23:21: perfil com as duas variantes "SkyUI Timeout" desativadas e `EnableSkyUISettings=1`. Por isso o mod único **não** leva os SWFs com o timeout alterado do mod "Timeout v2". Os SWFs v2 abriam o inventário rápido, mas a Magia fechava o jogo, e o v2 ficou só com 3 dos 4 SWFs. Histórico em [LENTIDAO-INVENTARIO-MAGIA.md](LENTIDAO-INVENTARIO-MAGIA.md).

## Como montar

```
node tools/build-mod.mjs                    # mod em mod/AETHERIUS - NORTHSTAR UI
node tools/build-mod.mjs --zip              # + dist/release/AETHERIUS-NORTHSTAR-UI-<versão>.zip e SHA256SUMS.txt
node tools/build-mod.mjs --mods <pasta>     # outra instalação do MO2
node tools/build-mod.mjs --cef <pasta>      # outro pacote CEF (padrão: Mods\AETHERIUS - NORTHSTAR UI CORE CEF TESTE)
node tools/build-mod.mjs --version 0.9.1    # versão (padrão: tools/mod-version.txt)
```

Ordem das camadas (a de baixo vence):

1. os 12 mods + Wheeler, na ordem do `AGENTS.md`;
2. **Northstar CEF (ui-core)**: o pacote do `package.cjs` (bridge, renderer, cliente, frontend). O build lê o pacote **instalado** no momento em que roda, para nunca regredir uma DLL que outro worker acabou de instalar. Antes de copiar, confere cada arquivo contra o `ui-core-manifest.json` do próprio pacote (tamanho e SHA-256) e recusa arquivos fora dele. No fim, garante que nenhuma camada de cima sobrescreveu o pacote. Os hashes da DLL, do renderer e do `skymp5-client.js` ficam em `mod/MANIFEST.md` e no `northstar-manifest.json`;
3. **`mod-src/`**: arquivos próprios, que vencem tudo;
4. **`i18n/pt-BR/`**: traduções gravadas em `Interface/translations/` (UTF-16 LE com BOM e CRLF), com conferência de chaves.

Saídas que não são versionadas: `mod/AETHERIUS - NORTHSTAR UI`, com um `meta.ini` só para o MO2 mostrar a versão (fora do zip), e `dist/release/` com o zip, uma cópia `northstar-manifest-<versão>.json` e o `SHA256SUMS.txt`. Versionados: `mod/MANIFEST.md` (origem dos arquivos, conflitos, hashes do CEF) e `mod/manifest.json`.

### Atualizar a DLL ou o CEF

O pacote CEF é preparado no mod de staging `AETHERIUS - NORTHSTAR UI CORE CEF TESTE`, que fica **desativado** no perfil. Quem atualizar a DLL, o renderer ou o frontend faz assim:

1. instala no staging e atualiza o `ui-core-manifest.json` (o `package.cjs` já faz isso);
2. roda `node tools/build-mod.mjs --zip`;
3. com o Skyrim fechado, faz backup e substitui `C:\modOrganizer\Mods\AETHERIUS - NORTHSTAR UI` pela saída.

Se você instalar só no staging, nada muda em jogo, porque ele está desativado.

## Resultado (0.9.0, 29/11/2026)

- 1.720 arquivos (62,3 MiB no zip; 1.721 entradas com o manifesto): 1.427 do mod único anterior (idênticos byte a byte), 291 do pacote CEF e os 2 arquivos de créditos e licença.
- Pacote CEF (ui-core-manifest de 28/11 23:35, 290 arquivos conferidos):
  - `AetheriusUIBridge.dll` `c37e4f12…8eaf` (build de 28/11 22:51, igual a `C:\Code\_deps\build-bridge-northstar\dist\Release`)
  - `SkyrimPlatformCEF.exe.hidden` `b6210db0…9b1e` (igual a `renderer-build/Release`)
  - `skymp5-client.js` `c0c46f5f…f908`
- Traduções: SkyUI (311 chaves), Character Menu (133), Map Menu Extension (125) e Show Player In Menus (96), todas completas.
- Licenças e créditos: [LICENCAS-MOD-UNICO.md](LICENCAS-MOD-UNICO.md) (há autorização dos autores para publicar o zip completo).

## Untarnished Baseline

- O `UntarnishedUI_Subtitle.esp` do Untarnished é **idêntico** ao que vem no Norden. Remover o mod não muda a load order.
- 49 arquivos só existem no Untarnished (reskins de outros mods e algumas configurações). Depois da remoção, essas telas voltam ao visual original de cada mod ou ao vanilla. **Nada quebra**, mas o visual pode ficar fora do padrão Norden. Se algum incomodar, crie o reskin em `mod-src/`.

## Perfis (overlay)

`overlay/aetherius-client-main/client/profiles/{AETHERIUS - GRAFICO - QUALIDADE,AETHERIUS - PERFORMANCE}/modlist.txt`:
- saíram as linhas dos mods do pacote, `AETHERIUS - MENU E LOGO` e `Aetherius UI - Untarnished Baseline`;
- entrou `+AETHERIUS - NORTHSTAR UI` no **topo** (maior prioridade), acima de UI CORE e SKYRIM PLATFORM CEF.

## Pendências para release

- Publicar o zip e o `SHA256SUMS.txt` no Release, com o texto de créditos de `LICENCAS-MOD-UNICO.md`. Quem publica é o coordenador, depois de revisar. **Nada em `AetheriusRP/*`.**
- O pacote CEF é `unsigned-development` (campo `distribution` do `ui-core-manifest.json`). Assinar, se o launcher passar a exigir.
- Regenerar o `security-manifest.json` do servidor (`tools/build-security-manifest.js --previous`), por causa da DLL nova da bridge e da `LoreBox.dll`.
