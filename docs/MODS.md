# Mods da interface Northstar

Estado das versões: valores lidos dos `meta.ini` em `C:\modOrganizer\Mods`. A ordem abaixo é a ordem de cópia e sobrescrita definida no `AGENTS.md`: cada item sobrescreve o que veio antes; a fonte Sovngarde tem prioridade máxima. O código aberto foi marcado somente quando `docs/REFERENCIAS.md` registra uma origem de código para aquele mod; ausência nessa lista não confirma que o código seja fechado.

Além dos 12 abaixo, `Wheeler - Northstar` entra entre LoreBox e Norden. É a cópia local consolidada de dMenu, dMenu NG, Wheeler, CTD-Fix e Dragonborn Reskin, com origem e limitações em [WHEELER.md](WHEELER.md); sua prioridade não substitui Norden ou fonte. O build atribui seus arquivos a essa camada no manifesto.

## Pacote único

| # | Mod | O que faz e por que entra na Northstar | Origem | Versão instalada | Código aberto |
|---:|---|---|---|---|---|
| 1 | SkyHUD | Permite ocultar, redimensionar e reposicionar elementos do HUD; também oferece elementos alternativos, como bússola e mira. É uma das camadas de HUD do pacote. O manifesto registra um arquivo vencedor dele; o Norden vence `hudmenu.swf` e a arte de marcadores da bússola. | [Nexus, mod 463](https://www.nexusmods.com/skyrimspecialedition/mods/463) | 0.90.0.0B | A confirmar em `REFERENCIAS.md` |
| 2 | Scaleform Translation Plus Plus NG | Componente de tradução Scaleform pelo nome do mod; integra a lista prescrita do pacote. O manifesto não registra arquivo vencedor dele nem detalha a integração específica: a confirmar. | [Nexus, mod 77359](https://www.nexusmods.com/skyrimspecialedition/mods/77359) | 1.10.0.0 | A confirmar em `REFERENCIAS.md` |
| 3 | Map Menu Extension | Extensão do menu de mapa. A Northstar prevê usá-la na Fase 6; `REFERENCIAS.md` registra camadas de alianças, recompensas e clima, com possível camada de dados Aetherius. O manifesto registra 111 arquivos vencedores. | [Nexus, mod 188483](https://www.nexusmods.com/skyrimspecialedition/mods/188483) | 1.0.0.0 | Sim — código de jpsteel, GPL-3.0; [repositório](https://github.com/jpsteel/skyrim-mapmenu-extension) |
| 4 | Tween Menu Overhaul | Reformula o Tween Menu, que é o menu aberto por TAB. A Northstar usa seus botões nativos para integrar as abas; os rótulos de Itens, Magia, Mapa, Missões e Habilidades são fornecidos em pt-BR. O Norden vence o SWF do menu e o manifesto registra dois arquivos vencedores do mod. | [Nexus, mod 143275](https://www.nexusmods.com/skyrimspecialedition/mods/143275) | 1.2.1.0 | Sim — código de jpsteel, GPL-3.0; [repositório](https://github.com/jpsteel/skyrim-tweenmenu) |
| 5 | Show Player In Menus | Mostra o jogador nos menus. Faz parte do conjunto de menus nativos e tem tradução pt-BR no build Northstar. O manifesto registra 15 arquivos vencedores e seu plugin. | [Nexus, mod 81291](https://www.nexusmods.com/skyrimspecialedition/mods/81291) | 2.0.3.0 | A confirmar em `REFERENCIAS.md` |
| 6 | Character Menu SE | Adiciona o menu de personagem. É o destino da aba Personagem no Tween e a base nativa para exibir dados Aetherius integrados, como classe e estado sobrenatural; guilda fica reservada para integração futura. O manifesto registra 17 arquivos vencedores e seu plugin; o Norden fornece o SWF vencedor do menu. | [Nexus, mod 173074](https://www.nexusmods.com/skyrimspecialedition/mods/173074) | 1.4.0.0 | Sim — código de jpsteel, GPL-3.0; [repositório](https://github.com/jpsteel/skyrim-character-menu) |
| 7 | Infinity UI | Componente de interface Infinity UI incluído na composição do HUD. O manifesto registra dois arquivos vencedores do mod e arquivos Infinity UI do Norden no pacote; a função de integração específica além disso fica a confirmar. | [Nexus, mod 74483](https://www.nexusmods.com/skyrimspecialedition/mods/74483) | 2.0.3.0 | A confirmar em `REFERENCIAS.md` |
| 8 | Compass Navigation Overhaul | Modifica a bússola e sua navegação. Integra a camada de HUD; o manifesto registra um arquivo vencedor do mod, enquanto o Norden vence dois outros arquivos de bússola/itens de missão. | [Nexus, mod 74484](https://www.nexusmods.com/skyrimspecialedition/mods/74484) | 2.2.0.0 | A confirmar em `REFERENCIAS.md` |
| 9 | LoreBox - Item and Spell Tooltips | Adiciona tooltips para itens e feitiços. Está incluído na camada de interface nativa do pacote; o inventário e as magias continuam nos menus nativos do Skyrim/SkyUI. O manifesto registra três arquivos vencedores. | [Nexus, mod 156534](https://www.nexusmods.com/skyrimspecialedition/mods/156534) | 1.0.8.0 | A confirmar em `REFERENCIAS.md` |
| 10 | Norden UI | Tema visual principal da Northstar, aplicado aos menus nativos e aos ícones conforme a diretriz do projeto. É a maior camada do pacote: o manifesto registra 515 arquivos vencedores e compatibilidade/reskins para os outros componentes. | [Nexus, mod 166086](https://www.nexusmods.com/skyrimspecialedition/mods/166086) | 1.2.6.0 | A confirmar em `REFERENCIAS.md` |
| 11 | AETHERIUS - MENU E LOGO | Substitui as telas inicial e de carregamento pela identidade Aetherius. O README local descreve tela preta com logo centralizada; o manifesto registra seis arquivos vencedores e o plugin `Aetherius - Black Logo.esp`. | Sem página Nexus confirmada: `meta.ini` informa `modid=0`; versão de origem interna. | d2026.10.1 | Não se aplica como mod de origem local; a confirmar em `REFERENCIAS.md` |
| 12 | Sovngarde - Mist's Font Replacer | Fonte oficial do servidor. A Northstar a aplica à interface nativa e ao CEF; o `fontconfig.txt` unificado preserva também as linhas específicas do Skyrim Platform CEF. Última prioridade do pacote. | [Nexus, mod 386](https://www.nexusmods.com/skyrimspecialedition/mods/386) | 8.9.0.0 | A confirmar em `REFERENCIAS.md` |

> As fontes de código aberto registradas em `docs/REFERENCIAS.md` são Character Menu SE, Tween Menu Overhaul e Map Menu Extension. Para os demais mods, a documentação disponível não confirma o estado do código.

### Montagem e posição no MO2

Na raiz do repositório, execute:

```sh
node tools/build-mod.mjs
```

O script lê os 12 mods em `C:\modOrganizer\Mods`, copia os arquivos na ordem acima e aplica as camadas próprias `mod-src/` e `i18n/pt-BR/`. A saída é `mod/AETHERIUS - NORTHSTAR UI`; ela não é versionada. O manifesto versionado em `mod/MANIFEST.md` lista a origem dos arquivos vencedores, conflitos, plugins e traduções.

Instale a pasta de saída como **um único mod** no MO2. Nos perfis Aetherius, `+AETHERIUS - NORTHSTAR UI` ocupa o topo da prioridade de mods (prioridade máxima), substituindo as entradas individuais do pacote. As alterações documentadas estão em `overlay/aetherius-client-main/client/profiles/` para Qualidade e Performance. A lista de plugins/load order não muda segundo `docs/MOD-UNICO.md`.

## Mods a remover

As situações de perfil abaixo refletem `docs/REMOCAO-MERIDIAN-PRISMA.md` e `docs/MOD-UNICO.md`, com estado local registrado em 27/11/2026. “Default —” significa que a tabela de origem não lista o mod naquele perfil. Não faça alterações em `C:\modOrganizer` sem autorização do desenvolvedor; os caminhos de overlay abaixo são as cópias documentadas para o repositório.

### Meridian UI

- **Motivo:** a Northstar remove Meridian e suas dependências. A função de foco que ainda dependia de `MeridianUI_FocusMenu` foi substituída pelo flag `sp.storage.aetheriusUiFocused`; a UI é fornecida pelo CEF do Skyrim Platform.
- **MO2 e perfis:** desative o mod no MO2 e, após a conferência/teste, remova sua pasta de mods. Remova-o dos perfis Aetherius Qualidade e Performance, onde estava ativo; Default não o lista. O overlay do mod único já substitui as entradas individuais pelo mod único.
- **O que pode ficar:** a verificação documentada não encontrou resíduo atual em `Data/MeridianUI` nem em `overwrite/`. Confira esses locais; o launcher limpa a cópia antiga `Data/MeridianUI/aetherius-client`. Permanecem referências de nome não funcionais no código e uma limpeza legada do launcher, detalhadas em `docs/REMOCAO-MERIDIAN-PRISMA.md`.
- **Substitui:** CEF do Skyrim Platform (`AETHERIUS - SKYRIM PLATFORM CEF`) e `AETHERIUS - UI CORE`; a mudança de foco depende de servidor e cliente implantados juntos.
- **Verifique:** Meridian ausente no VFS, sem `SKSE/Plugins/MeridianUIPlugin.dll`; confira `Data/MeridianUI` e `overwrite/`. Em jogo, o guia indica conferir TAB, botões do menu, digitação/foco e abertura do inventário.

### Prisma UI

- **Motivo:** a varredura documentada não encontrou dependências do Prisma no modpack, em pastas `PrismaUI/` ou em DLLs SKSE.
- **MO2 e perfis:** desative no MO2 e depois remova a pasta do mod. Estava ativo nos perfis Qualidade e Performance, e desativado em Default; retire-o das listas dos perfis Aetherius.
- **O que pode ficar:** a varredura de 27/11/2026 não encontrou pasta `PrismaUI/` nem DLL SKSE referenciando PrismaUI. O guia também orienta conferir `overwrite/`; não registra resíduo atual.
- **Substitui:** nenhum substituto direto é indicado na fonte; não foi encontrada dependência funcional que precise de substituição.
- **Verifique:** `PrismaUI.dll` ausente no VFS e nenhuma pasta `PrismaUI/` ou referência em DLL SKSE, conforme guia.

### AETHERIUS - MERIDIAN - COMPATIBILIDADE

- **Motivo:** é o único mod do pacote local que usa `MeridianUI/`; a integração Meridian foi substituída.
- **MO2 e perfis:** desative e depois remova a pasta do mod. Estava ativo nos perfis Qualidade e Performance; Default não o lista. Remova-o das listas dos perfis Aetherius.
- **O que pode ficar:** o guia não identifica resíduo próprio deste mod. Confira `Data/MeridianUI` e `overwrite/`; na verificação registrada, não havia resíduos atuais.
- **Substitui:** `AETHERIUS - SKYRIM PLATFORM CEF` (deve ficar ativo e abaixo da UI CORE) e `AETHERIUS - UI CORE`.
- **Verifique:** confirme a ausência de `MeridianUI/` no VFS, de `MeridianUIPlugin.dll`, e teste os fluxos de menu/foco descritos no guia de remoção.

### Aetherius UI - Untarnished Baseline

- **Motivo:** a Northstar substitui o Untarnished pelo Norden UI como visual-base. A saída consolidada do mod único já não depende da pasta individual do Untarnished.
- **MO2 e perfis:** `docs/MOD-UNICO.md` confirma que, nos perfis Qualidade e Performance do overlay, a entrada do Untarnished foi removida e os 12 mods (mais MENU E LOGO) foram consolidados em `+AETHERIUS - NORTHSTAR UI`, no topo. A fonte não descreve o procedimento específico de remoção da pasta no MO2: a confirmar. Não há status de Default confirmado nessa fonte.
- **O que pode ficar:** `UntarnishedUI_Subtitle.esp` é idêntico ao plugin incluído no Norden, portanto removê-lo não muda a load order. Há 49 arquivos exclusivos do Untarnished sem cópia solta em outro mod; sem eles, essas telas voltam ao visual original de cada mod (BSA) ou ao vanilla. A fonte diz que nada quebra, mas o visual pode ficar fora do padrão Norden.
- **Substitui:** Norden UI como tema-base. Os 49 arquivos exclusivos não têm substituto identificado; se algum visual destoar, a fonte recomenda procurar reskin compatível com Norden ou criá-lo em `mod-src/`.
- **Verifique:** faça a conferência visual das telas exclusivas no teste em lote. `docs/MOD-UNICO.md` registra que esse aspecto ainda precisava de conferência visual; não afirma teste dentro do jogo.

## Redistribuição

**Este repositório não redistribui os arquivos dos mods nem o mod único montado.** Ele documenta suas funções, versões locais, origens, ordem e integração; obtenha os arquivos dos respectivos autores e use o processo de montagem acima.
