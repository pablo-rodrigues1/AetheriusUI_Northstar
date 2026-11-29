# Perfis do Mod Organizer 2

**Escopo:** estado lido em `C:\modOrganizer\profiles` em 28/11/2026, comparado às versões de `modlist.txt` do overlay. Os perfis locais foram consultados somente para leitura. Os arquivos do overlay são o resultado versionado; não foram aplicados aos perfis locais nesta tarefa.

## O que cada arquivo do perfil controla

| Arquivo | Papel | Northstar |
|---|---|---|
| `modlist.txt` | Lista de mods do painel esquerdo do MO2, incluindo o estado ligado (`+`) ou desligado (`-`) e a prioridade de sobrescrita. No perfil Northstar, o mod único fica no topo, com prioridade máxima. | Muda em Qualidade e Performance. Não há versão de Default no overlay. |
| `plugins.txt` | Plugins ativados para o jogo (`*`) e desativados, separados da prioridade dos arquivos soltos. | Sem alteração: o mod único preserva os nomes dos plugins que já existiam. |
| `loadorder.txt` | Ordem de carregamento dos plugins pelo jogo. | Sem alteração prevista. |
| `lockedorder.txt` | Plugins cuja posição está bloqueada pelo MO2. | Sem alteração prevista. |
| `archives.txt` | BSA/BA2 que o perfil carrega. | Sem alteração prevista. |
| `initweaks.ini` | Ajustes do perfil para a inicialização do jogo, lidos pelo MO2. | Sem alteração prevista. |
| `Skyrim.ini`, `SkyrimPrefs.ini`, `SkyrimCustom.ini` | INIs de configuração do jogo associados ao perfil; `SkyrimCustom.ini` pode estar vazio. | Qualidade e Performance não têm esses arquivos próprios; Default os tem e a Northstar não os altera. |
| `settings.ini` | Preferências do perfil no MO2, como salvamentos/configurações locais e invalidação automática de arquivos. Não é o INI de gameplay do Skyrim. | Sem alteração prevista. |

Arquivos temporários ou de interface do próprio MO2 não fazem parte do diff da Northstar. O conteúdo de `archives.txt`, `initweaks.ini`, `lockedorder.txt` e `settings.ini` pode variar por perfil sem afetar a composição do mod único.

## Regras comuns de composição

- Os 12 mods de interface definidos no `AGENTS.md` são montados em `AETHERIUS - NORTHSTAR UI`, na ordem documentada em `docs/MOD-UNICO.md`; o último da lista vence conflitos. O overlay próprio em `mod-src/` e as traduções também vencem os arquivos de origem.
- O mod único deve ser ativado no topo de `modlist.txt`. Não mantenha os mods fonte como caixas separadas ativas no perfil.
- `AETHERIUS - UI CORE` continua ligado. `AETHERIUS - SKYRIM PLATFORM CEF` deve estar ligado para a interface CEF Northstar.
- O plugin `UntarnishedUI_Subtitle.esp` permanece na ordem: a versão que acompanha o Norden é idêntica à do Untarnished. A mudança é de arquivos do painel esquerdo; os nomes/slots de plugins do perfil não mudam.
- As versões Qualidade e Performance no overlay não alteram `plugins.txt`, `loadorder.txt`, INIs, `archives.txt` ou `lockedorder.txt`.

## AETHERIUS - GRAFICO - QUALIDADE (Qualidade)

| Item | Estado atual lido | Estado do overlay / alteração exigida |
|---|---|---|
| Mod único | Ausente | `+AETHERIUS - NORTHSTAR UI` na primeira linha, prioridade máxima. |
| CEF | `-AETHERIUS - SKYRIM PLATFORM CEF` | Ativar (`+`); manter `AETHERIUS - UI CORE` ativo. |
| Mods-fonte do pacote | Tween Menu Overhaul, Sovngarde, SkyHUD, Show Player In Menus, Scaleform Translation Plus Plus NG, Norden UI, Map Menu Extension, LoreBox, Infinity UI, Compass Navigation Overhaul e Character Menu SE constam desligados. `AETHERIUS - MENU E LOGO` está ligado separadamente. | Retirar as entradas individuais do perfil; os 12 arquivos-fonte são entregues pela caixa do mod único. |
| Resíduos/substituições | Untarnished Baseline, Meridian UI, Prisma UI e AETHERIUS - MERIDIAN - COMPATIBILIDADE estão ligados. | Retirar essas entradas. A aparência-base passa ao Norden dentro do pacote; a CEF é servida pelo Skyrim Platform. |
| Servidor local | `-AETHERIUS - SERVIDOR LOCAL` | Continua desligado. |

**Diff de `modlist.txt` (Northstar):**

```diff
- -Tween Menu Overhaul
- -Sovngarde - Mist's Font Replacer
- -SkyHUD
- -Show Player In Menus
- -Scaleform Translation Plus Plus NG
- -Norden UI
- -Map Menu Extension
- -LoreBox - Item and Spell Tooltips
- -Infinity UI
- -Compass Navigation Overhaul
- -Character Menu SE
- +AETHERIUS - MENU E LOGO
- +Aetherius UI - Untarnished Baseline
- +Meridian UI - GPU Rendered User Interface for Skyrim - DLSS 5 Support
- +Prisma UI - Next-Gen Web UI Framework
- -AETHERIUS - SKYRIM PLATFORM CEF
+ +AETHERIUS - NORTHSTAR UI
+ +AETHERIUS - SKYRIM PLATFORM CEF
```

`plugins.txt`, `loadorder.txt`, `lockedorder.txt`, `archives.txt`, `initweaks.ini` e `settings.ini`: sem diff Northstar. Não há `Skyrim.ini`, `SkyrimPrefs.ini` ou `SkyrimCustom.ini` neste perfil.

## AETHERIUS - PERFORMANCE (Performance)

| Item | Estado atual lido | Estado do overlay / alteração exigida |
|---|---|---|
| Mod único | Ausente | `+AETHERIUS - NORTHSTAR UI` na primeira linha, prioridade máxima. |
| CEF | Entrada não encontrada no `modlist.txt` atual | Adicionar/ativar `+AETHERIUS - SKYRIM PLATFORM CEF`; manter `AETHERIUS - UI CORE` ativo. |
| Mods-fonte do pacote | `AETHERIUS - MENU E LOGO`, Untarnished Baseline, Meridian UI, Prisma UI e AETHERIUS - MERIDIAN - COMPATIBILIDADE estão ligados; os demais mods-fonte não têm entrada ativa separada. | Retirar essas entradas. Os 12 mods-fonte ficam encapsulados no mod único. |
| Servidor local | Não faz parte da composição do perfil Northstar | Não alterar como parte deste diff. |

**Diff de `modlist.txt` (Northstar):**

```diff
- +AETHERIUS - MENU E LOGO
- +Aetherius UI - Untarnished Baseline
- +Meridian UI - GPU Rendered User Interface for Skyrim - DLSS 5 Support
- +Prisma UI - Next-Gen Web UI Framework
- +AETHERIUS - MERIDIAN - COMPATIBILIDADE
+ +AETHERIUS - NORTHSTAR UI
+ +AETHERIUS - SKYRIM PLATFORM CEF
```

As linhas dos 11 outros mods-fonte individuais não estão ativas no perfil Performance atual; não as habilite como caixas separadas. `plugins.txt`, `loadorder.txt`, `lockedorder.txt`, `archives.txt`, `initweaks.ini` e `settings.ini`: sem diff Northstar. Não há INIs do Skyrim neste perfil.

## Default

O perfil Default é genérico e não tem uma versão Northstar em `overlay/aetherius-client-main/client/profiles/`. Portanto, não ativar o mod único nem alterar a ordem, plugins ou INIs deste perfil. A leitura atual mostra `-Prisma UI - Next-Gen Web UI Framework` (desligado); Meridian e Untarnished não aparecem na lista relevante. Não há diff Northstar para aplicar.

Os arquivos presentes são `modlist.txt`, `plugins.txt`, `loadorder.txt`, `lockedorder.txt`, `archives.txt`, `settings.ini`, `skyrim.ini`, `skyrimprefs.ini` e `skyrimcustom.ini` vazio. Todos ficam como estão. Se Default passar a ser um perfil Aetherius, criar primeiro a correspondente versão de overlay e então registrar o diff; não copiar Qualidade/Performance por suposição.

## Conferência antes de aplicar

1. Confira os nomes reais dos três diretórios de perfil: `AETHERIUS - GRAFICO - QUALIDADE`, `AETHERIUS - PERFORMANCE` e `Default`.
2. Instale/mantenha apenas `AETHERIUS - NORTHSTAR UI` como caixa consolidada e ponha-a no topo dos dois perfis Aetherius. Preserve as entradas de plugins/load order.
3. Compare o estado final com `overlay/aetherius-client-main/client/profiles/`. O overlay contém `modlist.txt` para Qualidade e Performance, não versões dos outros arquivos nem de Default.
4. Não edite `C:\modOrganizer\profiles` sem a autorização do desenvolvedor. A cópia de teste `AETHERIUS - NORTHSTAR TESTE` é descartável e não substitui os perfis de produção.
