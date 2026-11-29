# Mod único "AETHERIUS - NORTHSTAR UI"

**O mod único é obrigatório.** Sem ele a Northstar não funciona: além dos 12 mods de interface consolidados e do Wheeler, ele carrega o pacote CEF da Northstar (`AetheriusUIBridge.dll`, o renderer `SkyrimPlatformCEF.exe.hidden`, o `skymp5-client.js`, o frontend e os módulos CEF), os SWFs adaptados e as traduções pt-BR. Ele precisa entrar no modpack oficial e ficar no topo da prioridade dos perfis Qualidade e Performance.

- **Nesta pasta:** o mod montado completo e atual em [`AETHERIUS - NORTHSTAR UI/`](AETHERIUS%20-%20NORTHSTAR%20UI/) (gerado por `tools/build-mod.mjs`; versão e hashes no [`MANIFESTO.md`](../MANIFESTO.md) e no `northstar-manifest.json` dentro do mod). Ele inclui os arquivos de terceiros dos mods consolidados, publicados **com autorização dos autores** ([`docs/LICENCAS-MOD-UNICO.md`](../../docs/LICENCAS-MOD-UNICO.md)). Para instalar, copie a pasta para `Mods/` do MO2 (ou use o zip dos Releases).
- **Também nos [Releases](https://github.com/pablo-rodrigues1/AetheriusUI_Northstar/releases)** como `AETHERIUS-NORTHSTAR-UI-<versão>.zip` + `SHA256SUMS.txt`.
- Configuração local, tokens e contas **não** estão no mod (conferido pela auditoria da pasta).
- Instalação, prioridade, o que ele substitui e como atualizar a DLL/CEF: [`docs/MOD-UNICO.md`](../../docs/MOD-UNICO.md). Origem, versão e link de cada mod: [`docs/MODS.md`](../../docs/MODS.md). Créditos e licenças: [`docs/LICENCAS-MOD-UNICO.md`](../../docs/LICENCAS-MOD-UNICO.md).

## Mods de origem

Ordem de sobrescrita (o de baixo vence):

| # | Mod | Origem | Versão usada |
|---:|---|---|---|
| 1 | SkyHUD | [Nexus 463](https://www.nexusmods.com/skyrimspecialedition/mods/463) | 0.90.0.0B |
| 2 | Scaleform Translation Plus Plus NG | [Nexus 77359](https://www.nexusmods.com/skyrimspecialedition/mods/77359) | 1.10.0.0 |
| 3 | Map Menu Extension | [Nexus 188483](https://www.nexusmods.com/skyrimspecialedition/mods/188483) | 1.0.0.0 |
| 4 | Tween Menu Overhaul | [Nexus 143275](https://www.nexusmods.com/skyrimspecialedition/mods/143275) | 1.2.1.0 |
| 5 | Show Player In Menus | [Nexus 81291](https://www.nexusmods.com/skyrimspecialedition/mods/81291) | 2.0.3.0 |
| 6 | Character Menu SE | [Nexus 173074](https://www.nexusmods.com/skyrimspecialedition/mods/173074) | 1.4.0.0 |
| 7 | Infinity UI | [Nexus 74483](https://www.nexusmods.com/skyrimspecialedition/mods/74483) | 2.0.3.0 |
| 8 | Compass Navigation Overhaul | [Nexus 74484](https://www.nexusmods.com/skyrimspecialedition/mods/74484) | 2.2.0.0 |
| 9 | LoreBox - Item and Spell Tooltips | [Nexus 156534](https://www.nexusmods.com/skyrimspecialedition/mods/156534) | 1.0.8.0 |
| 10 | Wheeler - Northstar (dMenu, Wheeler, CTD-Fix, Dragonborn Reskin; patch em `mod-src-src/wheeler`) | [ZombiesYard/wheeler](https://github.com/ZombiesYard/wheeler) e páginas listadas em [`docs/WHEELER.md`](../../docs/WHEELER.md) | ver `WHEELER.md` |
| 11 | Norden UI | [Nexus 166086](https://www.nexusmods.com/skyrimspecialedition/mods/166086) | 1.2.6.0 |
| 12 | AETHERIUS - MENU E LOGO | interno da Aetherius (já está no modpack oficial) | d2026.10.1 |
| 13 | Sovngarde - Mist's Font Replacer (fonte oficial, com permissão de distribuição) | [Nexus 386](https://www.nexusmods.com/skyrimspecialedition/mods/386) | 8.9.0.0 |

Depois vêm as camadas da Northstar: o pacote CEF (`ui-core`), `mod-src/` (arquivos próprios) e `i18n/pt-BR/`.

## Montar localmente

Com os mods acima instalados em `Mods/` do MO2 e o pacote CEF compilado (fase 3 do [`INTEGRACAO.md`](../INTEGRACAO.md)):

```sh
node tools/build-mod.mjs --zip                 # mod/AETHERIUS - NORTHSTAR UI + dist/release/*.zip + SHA256SUMS.txt
node tools/build-mod.mjs --mods <pasta Mods> --cef <pasta do ui-core-mod>
```

Confira o `mod/MANIFEST.md` gerado (arquivos vencedores, conflitos, hashes da DLL, do renderer e do cliente). A última montagem conhecida está em `MANIFEST-ultima-montagem.md`.

## O que tem nesta pasta

Lista exata, gerada a cada montagem: [`CONTEUDO.md`](CONTEUDO.md).

- `AETHERIUS - NORTHSTAR UI/`: o mod montado completo (instalar como uma caixa no MO2).
- `mod-src/Interface/`: nossos SWFs e ícones (`tweenmenu.swf` com os quadros `aetherius_*`, `resources/faction_icons.swf`, `lvlWidget.swf` adaptado), `fontconfig.txt` (Sovngarde no SWF e no CEF) e `tweenoptions/*.json` (botões Personagem, Itens, Magia, Mapa e Missões em pt-BR). `mod-src/Northstar/`: créditos e licenças que vão no mod.
- A camada `mod-src/Wheeler - Northstar/` (Wheeler adaptado: `wheeler.dll`, dMenu, reskin Dragonborn, INIs KID) não é repetida aqui para não duplicar 79 MB: ela já está inteira dentro do mod montado, e a origem para remontar fica em `mod-src/` na raiz do repositório.
- `mod-src-src/stb-widget/lvlWidget.as`: fonte ActionScript do `lvlWidget.swf`.
- `mod-src-src/wheeler/`: `northstar.patch` sobre o Wheeler (revalidação de posse, layout por personagem, bloqueio por CEF/chat), com `LICENSE` (BSD-3) e `CREDITS.md` do projeto original.
- `i18n/pt-BR/`: traduções pt-BR (SkyUI, Character Menu SE, seletor de mundo do mapa, Show Player In Menus), em UTF-8 `chave<TAB>texto`.
- **Mapa e ficha não têm SWF próprio:** a bridge escreve nos SWFs que já vêm dos mods (`mapextension.swf` do Map Menu Extension e o menu do Character Menu SE, ambos com o visual do Norden), por isso eles não aparecem como arquivo nosso.
