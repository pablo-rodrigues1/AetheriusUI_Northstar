# Licenças e créditos do mod único "AETHERIUS - NORTHSTAR UI"

Levantamento de 29/11/2026, feito com as ferramentas Nexus do houseCARL (nome, autor, versão e link de cada página) e com a origem de cada arquivo registrada em `mod/manifest.json`.

## Autorização

O dev informou em 29/11/2026: **"nós temos autorização para a publicação dos autores"**. Com isso, o zip **completo** do mod único (`dist/release/AETHERIUS-NORTHSTAR-UI-<versão>.zip`) pode ir para os Releases públicos do GitHub. Por isso não existe variante "somente liberados".

- A autorização é do dev junto aos autores. Este repositório não guarda as mensagens; quem publicar deve ter esse registro à mão caso algum autor ou o Nexus pergunte.
- Os binários continuam **fora do git**: eles vão só como anexo de Release. No repositório ficam os créditos, os links e o processo de montagem (`docs/MODS.md`, `docs/MOD-UNICO.md`).
- Se um autor retirar a permissão, remova o mod de `ORDER` em `tools/build-mod.mjs`, gere uma versão nova e apague o anexo antigo do Release.

## O que vai dentro do zip

Versão 0.9.0: 1.721 arquivos (1.720 do mod e o `northstar-manifest.json`). A contagem por origem é a de arquivos **vencedores**, ou seja, os que de fato vão no zip.

| Origem no build | Arquivos | Autor(es) | Página | Versão no pacote (Nexus hoje) | Licença e obrigações |
|---|---:|---|---|---|---|
| SkyHUD | 1 | SkyHUD Team | [Nexus 463](https://www.nexusmods.com/skyrimspecialedition/mods/463) | 0.90.0B (0.90.1B) | Permissões da página Nexus; créditos |
| Scaleform Translation Plus Plus NG | 1 | Ryan---VersuchDrei | [Nexus 77359](https://www.nexusmods.com/skyrimspecialedition/mods/77359) | 1.10 (1.10) | Permissões da página Nexus; créditos |
| Map Menu Extension | 111 | JPSteel2 (jpsteel) | [Nexus 188483](https://www.nexusmods.com/skyrimspecialedition/mods/188483) | 1.0 (1.0) | Código GPL-3.0 ([repositório](https://github.com/jpsteel/skyrim-mapmenu-extension)): o link do código-fonte acompanha o Release |
| Tween Menu Overhaul | 2 | JPSteel2 (jpsteel) | [Nexus 143275](https://www.nexusmods.com/skyrimspecialedition/mods/143275) | 1.2.1 (1.2.1) | Código GPL-3.0 ([repositório](https://github.com/jpsteel/skyrim-tweenmenu)): link do fonte no Release |
| Show Player In Menus | 15 | myztikrice | [Nexus 81291](https://www.nexusmods.com/skyrimspecialedition/mods/81291) | 2.0.3 (2.0.3) | Permissões da página Nexus; créditos |
| Character Menu SE | 16 | JPSteel2 (jpsteel) | [Nexus 173074](https://www.nexusmods.com/skyrimspecialedition/mods/173074) | 1.4 (1.4) | Código GPL-3.0 ([repositório](https://github.com/jpsteel/skyrim-character-menu)): link do fonte no Release |
| Infinity UI | 2 | alexsylex | [Nexus 74483](https://www.nexusmods.com/skyrimspecialedition/mods/74483) | 2.0.3 (2.0.3) | Permissões da página Nexus; créditos |
| Compass Navigation Overhaul | 1 | alexsylex | [Nexus 74484](https://www.nexusmods.com/skyrimspecialedition/mods/74484) | 2.2.0 (2.2.0) | Permissões da página Nexus; créditos |
| LoreBox - Item and Spell Tooltips | 3 | shazdeh2 | [Nexus 156534](https://www.nexusmods.com/skyrimspecialedition/mods/156534) | 1.0.8 (1.0.8) | Permissões da página Nexus; créditos |
| Wheeler - Northstar | 738 | dTry (Wheeler, dMenu), zombiesyard (CTD-Fix e fork), c0kAdam (dMenu NG), borokoshow (Dragonborn Reskin) | [Wheeler 97345](https://www.nexusmods.com/skyrimspecialedition/mods/97345) · [dMenu 97221](https://www.nexusmods.com/skyrimspecialedition/mods/97221) · [dMenu NG 166751](https://www.nexusmods.com/skyrimspecialedition/mods/166751) · [CTD-Fix 132074](https://www.nexusmods.com/skyrimspecialedition/mods/132074) · [Dragonborn Reskin 100043](https://www.nexusmods.com/skyrimspecialedition/mods/100043) | Wheeler 1.2, dMenu 1.2.1, dMenu NG 1.4, CTD-Fix 1.0.1, Reskin 1.9.2 (Reskin 1.9.2 hoje) | `wheeler.dll` é derivada do fork [ZombiesYard/wheeler](https://github.com/ZombiesYard/wheeler), **BSD 3-Clause** (© 2024 dTry): a nota de copyright e a licença vão no zip (`Northstar/licencas/wheeler-BSD-3-Clause.txt`); patch em `mod-src-src/wheeler/`. Ícones e estilos do Reskin: permissões da página Nexus |
| Norden UI | 513 | Nithog | [Nexus 166086](https://www.nexusmods.com/skyrimspecialedition/mods/166086) | 1.2.6 (1.2.7) | Permissões da página Nexus; créditos. O Norden traz SWFs derivados do **SkyUI** (SkyUI Team, [Nexus 12604](https://www.nexusmods.com/skyrimspecialedition/mods/12604)) e do Dear Diary Dark Mode, que o próprio autor credita |
| AETHERIUS - MENU E LOGO | 6 | Aetherius | interno (`modid=0`) | d2026.10.1 | Próprio do servidor |
| Sovngarde - Mist's Font Replacer | 5 | Mist | [Nexus 386](https://www.nexusmods.com/skyrimspecialedition/mods/386) | 8.9 (8.9) | Fonte oficial do servidor, com permissão de distribuição (`AGENTS.md`). A cópia TTF do CEF segue a **SIL OFL 1.1** (`Platform/UI/fonts/Sovngarde-OFL.txt`, © 2016 mjorka) |
| Northstar CEF (ui-core) | 291 | Aetherius / Northstar | este repositório (overlay) | ui-core de 28/11 | Próprio: bridge, renderer e `skymp5-client.js` compilados do overlay sobre o cliente oficial (o fonte do overlay fica neste repositório público; vale a licença do upstream SkyMP para o cliente) |
| Northstar (mod-src) | 11 | Northstar | este repositório | — | Próprio. `lvlWidget.swf` é adaptado do **STB Widgets** (STB team, [Nexus 136148](https://www.nexusmods.com/skyrimspecialedition/mods/136148)); fonte AS2 em `mod-src-src/stb-widget/`. `tweenmenu.swf` e os botões partem do Tween Menu Overhaul (GPL-3.0) |
| Northstar (i18n pt-BR) | 4 | Northstar | este repositório | — | Traduções próprias de textos do SkyUI, Character Menu, Map Menu Extension e Show Player In Menus |

Todos os mods do Nexus acima estão com download direto desativado pelo autor ("manager only"). Isso não muda a autorização, mas é mais um motivo para manter o link da página de cada autor no texto do Release.

## Créditos dentro do pacote

`Northstar/CREDITOS.txt` (gerado a partir de `mod-src/Northstar/`) lista autores e links, e `Northstar/licencas/` traz os textos de licença que precisam acompanhar binários: BSD-3 do Wheeler. A OFL da fonte já vem no pacote CEF.

## Texto sugerido para o Release

> AETHERIUS - NORTHSTAR UI <versão>: mod único da interface Northstar para o Mod Organizer 2. Inclui arquivos de SkyHUD, Scaleform Translation++ NG, Map Menu Extension, Tween Menu Overhaul, Show Player In Menus, Character Menu SE, Infinity UI, Compass Navigation Overhaul, LoreBox, Wheeler/dMenu/Dragonborn Reskin, Norden UI, SkyUI (via Norden), STB Widgets (lvlWidget adaptado) e da fonte Sovngarde, publicados com autorização dos autores. Créditos e links em `Northstar/CREDITOS.txt` e em `docs/LICENCAS-MOD-UNICO.md`. Código GPL: Tween Menu Overhaul, Character Menu SE e Map Menu Extension (github.com/jpsteel). Wheeler: BSD-3 (github.com/ZombiesYard/wheeler).

## Pendências

- A autorização foi informada pelo dev, sem registro por autor neste repositório. Se o Release for revisado por terceiros, guarde as confirmações de cada autor fora do git.
- Norden UI 1.2.7 saiu em 28/11; o pacote 0.9.0 usa a 1.2.6 instalada. Atualizar exige novo build e reteste visual.
