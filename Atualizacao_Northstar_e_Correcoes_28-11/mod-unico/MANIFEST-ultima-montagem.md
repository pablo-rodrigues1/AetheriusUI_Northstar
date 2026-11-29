# AETHERIUS - NORTHSTAR UI — manifesto

Gerado por `node tools/build-mod.mjs`. Não editar à mão.

Versão: **0.9.0**. Total: 1720 arquivos (164.8 MiB). Conflitos reais (conteúdo diferente): 21.
Caminho, tamanho e SHA-256 de cada arquivo: `northstar-manifest.json` na raiz do mod.

## Pacote CEF/bridge

Origem: `AETHERIUS - NORTHSTAR UI CORE CEF TESTE` (ui-core-manifest de 2026-11-28T23:35:54.739Z, 290 arquivos conferidos).

| Arquivo | Tamanho | SHA-256 | Modificado |
|---|---:|---|---|
| `SKSE/Plugins/AetheriusUIBridge.dll` | 1112576 | `c37e4f12271d97eb122421a5ddd663285e40ebde2b02c7e29071bef8862e8eaf` | 2026-11-29T01:51:13.848Z |
| `Platform/Distribution/RuntimeDependencies/SkyrimPlatformCEF.exe.hidden` | 430080 | `b6210db09aeea905152ddbbe35cd1e94cdaa60b95c8eb7b1d080f2158d9e9b1e` | 2026-11-28T19:09:54.976Z |
| `Platform/Plugins/skymp5-client.js` | 3039823 | `c0c46f5f1a7670ee7d5a348102747b1ff4803751970bd62d49bc1c88afb8f908` | 2026-11-28T19:09:54.745Z |

## Ordem (o último vence)

| # | Mod | Arquivos vencedores |
|---|---|---|
| 1 | SkyHUD | 1 |
| 2 | Scaleform Translation Plus Plus NG | 1 |
| 3 | Map Menu Extension | 111 |
| 4 | Tween Menu Overhaul | 2 |
| 5 | Show Player In Menus | 15 |
| 6 | Character Menu SE | 16 |
| 7 | Infinity UI | 2 |
| 8 | Compass Navigation Overhaul | 1 |
| 9 | LoreBox - Item and Spell Tooltips | 3 |
| 10 | Wheeler - Northstar | 738 |
| 11 | Norden UI | 513 |
| 12 | AETHERIUS - MENU E LOGO | 6 |
| 13 | Sovngarde - Mist's Font Replacer | 5 |
| 14 | Northstar CEF (ui-core) | 291 |
| 15 | Northstar (mod-src) | 11 |

## Plugins (precisam constar na load order do servidor e dos perfis)

- `Aetherius - Black Logo.esp` (AETHERIUS - MENU E LOGO)
- `Character Menu SE.esp` (Character Menu SE)
- `ShowPlayerInMenus.esp` (Show Player In Menus)
- `UntarnishedUI_Subtitle.esp` (Norden UI)

## Traduções pt-BR (i18n/pt-BR)

- `Character Menu SE_ENGLISH.txt`: 133 chaves
- `Map Menu Worldspace Selection_ENGLISH.txt`: 125 chaves
- `ShowPlayerInMenus_english.txt`: 96 chaves
- `skyui_se_english.txt`: 311 chaves

## Conflitos

| Arquivo | Vencedor | Sobrescritos |
|---|---|---|
| `interface/charactersheet.swf` | Norden UI | Character Menu SE |
| `Interface/fontconfig.txt` | Northstar (mod-src) | Norden UI, Sovngarde - Mist's Font Replacer |
| `Interface/hudmenu.swf` | Norden UI | SkyHUD |
| `Interface/InfinityUI/HUDMenu/HUDMovieBaseInstance/CompassShoutMeterHolder/Compass.swf` | Norden UI | Compass Navigation Overhaul |
| `Interface/InfinityUI/HUDMenu/HUDMovieBaseInstance/QuestItemList.swf` | Norden UI | Compass Navigation Overhaul |
| `Interface/loadingmenu.swf` | AETHERIUS - MENU E LOGO | Norden UI |
| `Interface/loadwaitspinner.swf` | AETHERIUS - MENU E LOGO | Norden UI |
| `Interface/lvlWidget.swf` | Northstar (mod-src) | Norden UI |
| `interface/resources/faction_icons.swf` | Northstar (mod-src) | Character Menu SE |
| `Interface/skyhud/compassmarkerart.swf` | Norden UI | SkyHUD |
| `Interface/startmenu.swf` | AETHERIUS - MENU E LOGO | Norden UI |
| `interface/translations/Character Menu SE_ENGLISH.txt` | Northstar (i18n pt-BR) | Character Menu SE, Norden UI |
| `interface/translations/Map Menu Worldspace Selection_ENGLISH.txt` | Northstar (i18n pt-BR) | Map Menu Extension |
| `Interface/translations/ShowPlayerInMenus_english.txt` | Northstar (i18n pt-BR) | Show Player In Menus |
| `Interface/translations/skyui_se_english.txt` | Northstar (i18n pt-BR) | Norden UI |
| `interface/tweenmenu.swf` | Northstar (mod-src) | Tween Menu Overhaul, Norden UI |
| `interface/tweenoptions/inventory.json` | Northstar (mod-src) | Tween Menu Overhaul |
| `interface/tweenoptions/magic.json` | Northstar (mod-src) | Tween Menu Overhaul |
| `interface/tweenoptions/map.json` | Northstar (mod-src) | Tween Menu Overhaul |
| `interface/tweenoptions/quests.json` | Northstar (mod-src) | Tween Menu Overhaul |
| `SKSE/Plugins/CompassNavigationOverhaul.ini` | Norden UI | Compass Navigation Overhaul |
