# CTD da Magia em Desnutrido

**Causa confirmada no dump.** A descrição automática da habilidade de sobrevivência **Desnutrido** ultrapassa o buffer de 2.048 bytes do MagicMenu. O executável chama `strcat_s`, o CRT detecta espaço insuficiente e encerra o processo. O dump identifica a habilidade `AET_Surv_Fome4` e seu efeito `AET_Surv_VigorMax`, ambos definidos em `AETHERIUS - SOBREVIVENCIA.esp`. Nenhum dado do tomo Bola de Fogo passou pela chamada que falhou. A relação entre receber o tomo e o personagem já ter a penalidade ativa ainda precisa do controle em jogo.

## Pilha do crash

Dump completo `C:/Code/_deps/dumps-skyrim/SkyrimSE.exe.22996.dmp`, thread `0x4d24`. Reconstruí a pilha a partir do CONTEXT da exceção, aplicando os metadados de unwind x64 da seção `.pdata` aos registradores e endereços guardados na pilha. Validei as chamadas centrais pela desmontagem dos bytes do próprio dump e cruzei os endereços iniciais com o Address Library de 1.6.1170. O WinDbg via winget falhou com `0x80070422`; o unwind abaixo saiu do parser local. Os nomes descritivos representam a função observada quando o CommonLib não publica um nome.

| Quadro | Retorno ou RIP | Função |
| --- | --- | --- |
| 0 | ucrtbase + `0x71208` | `_invoke_watson+0x18`, `int 0x29`, parâmetro 5 |
| 1–2 | ucrtbase + `0x224b1`, `0x22379` | Despacho do parâmetro inválido e `_invalid_parameter_noinfo+0x9` |
| 3 | ucrtbase + `0x255cd` | `strcat_s+0x2d`, ramo `ERANGE` |
| 4 | SkyrimSE + `0x9330dd` | Formatador nativo da descrição de MagicItem, início `0x932d30`, AE ID **51900**. O `call strcat_s` está em `0x9330d7`. |
| 5 | SkyrimSE + `0x93f650` | `MagicMenuAddActiveEffectVisitor::Visit`, início `0x93f280`, ID **52072**. Chama o formatador em `0x93f64b` como fallback de descrição. |
| 6 | SkyrimSoulsRE + `0x35fa6` | Hook do visitor chama a implementação original, que entra no quadro 5. O teste sem Skyrim Souls também reproduziu. |
| 7 | SkyrimSE + `0x5c43c1` | `MagicTarget::VisitEffects`, início `0x5c4380`, ID **34540**, chama o slot virtual 1 do visitor. |
| 8–9 | SkyrimSE + `0x93d9be`, `0x93c267` | Preenchimento dos efeitos na inicialização do MagicMenu, inícios `0x93d8f0` e `0x93b680`, IDs **52043** e **52028**. |
| 10–16 | SkyrimSoulsRE + `0x36291` → SkyrimSE + `0xfa465d` → SkyrimSoulsRE + `0x32653` → SkyrimSE + `0x646984` → hdtsmp64 + `0x4318e` → SkyrimSE + `0x63ead5` → SkyrimPlatformImpl + `0x53e320` | Chamadores externos no unwind. A recuperação encerrou depois do quadro 16. |

A varredura original do bloco de pilha encontrou também endereços que não são quadros da exceção. Eles pertencem às seguintes funções:

| Endereço encontrado | Início e ID AE | Identificação |
| --- | --- | --- |
| `0x1025185` | `0x1024d40`, **84303** | Rotina interna de Scaleform/ActionScript que examina nomes com prefixo `on`. O endereço fica no epílogo após a verificação do cookie; o nome exato não consta no CommonLib local. |
| `0xce9608` | `0xce9540`, **69029** | Leitura bufferizada de `NiFile`; o bloco chama `fread` e atualiza os campos do buffer. |
| `0xcfa078` | `0xcfa040`, **69418** | `BSFile::ReadBytes`; slot `0x11` das vtables `BSFile` e `Archive`. Chama a rotina anterior e atualiza `trueFilePos`. |
| `0x1c87a2` | `0x1c8640`, **13991** | `TESFile::ReadData`; correspondência direta em `RE/T/TESFile.cpp`. |

EngineFixes e DynamicStringDistributor também estavam entre os endereços da varredura bruta, mas não no unwind da exceção. Isso é compatível com o teste sem o mod de tradução, que também caiu. [Assinatura de strcat_s e ERANGE](https://learn.microsoft.com/en-us/cpp/c-runtime-library/reference/strcat-s-wcscat-s-mbscat-s)

## Evidência do dado inválido

- A instrução em `+0x9330d7` chama `strcat_s(rbp-0x80, 0x800, rbp+0x780)`. O destino tinha **2.024 bytes** e o próximo fragmento tinha **73 bytes**. A concatenação precisava de **2.098 bytes**, contando o NUL. O dump preserva 24 bytes copiados do fragmento final e o destino com o primeiro byte zerado pelo CRT. No ramo de falta de espaço, `strcat_s` grava `errno=0x22` antes do handler inválido; o unwind recupera exatamente `RBX=0x22` nesse ponto.
- O destino contém várias repetições de `<font …>+10</font> Fome: vigor máximo reduzido.` com magnitudes crescentes. O fragmento que não coube é `<font face='$EverywhereMediumFont' size='20' color='#FFFFFF'>+172</font> `. O formatador usa um efeito da posição 20 para esse fragmento. O `ActiveEffect` efetivamente visitado aponta para o mesmo feitiço, mas sua magnitude é **49**. A descrição percorre outras entradas de magnitude condicional da habilidade além daquela ativa.
- No frame do formatador, `R13` aponta para o `SpellItem` runtime `FE12F80B`; o `Effect::baseEffect` resolve para `FE12F800`. O houseCARL confirmou `00080B:AETHERIUS - SOBREVIVENCIA.esp` (`AET_Surv_Fome4`, **Desnutrido**) e `000800:AETHERIUS - SOBREVIVENCIA.esp` (`AET_Surv_VigorMax`, **Fome: vigor máximo reduzido**). São registros próprios do plugin, ambos sem overrides. A habilidade tem 41 faixas condicionais de vigor máximo e uma penalidade de regeneração. A posição 20 tem magnitude 172 com `GetBaseActorValue(Stamina)` no intervalo [344,1; 385,4[.

## Conflitos do tomo Bola de Fogo

| Registro de origem | Vencedor | Cadeia/característica |
| --- | --- | --- |
| BOOK `0A2706:Skyrim.esm` | `MysticismMagic.esp` | Skyrim → Mysticism. `MAG_SpellTomeFireball`, ensina `01C789:Skyrim.esm`. |
| SPEL `01C789:Skyrim.esm` | `MysticismMagic.esp` | Skyrim → Dawnguard → USSEP → Mysticism. `MAG_Fireball`, com três efeitos. |
| MGEF `01CEA1:Skyrim.esm` | `MysticismMagic.esp` | Skyrim → Mysticism. `MAG_FireDamageFFAimedArea50`; descrição tem o marcador `<mag>`. |
| MGEF `0153D3:Skyrim.esm` | `Vokrii - Minimalistic Perks of Skyrim.esp` | Skyrim → USSEP → Mysticism → Vokrii. Efeito de Impacto. |
| MGEF `0F3930:Skyrim.esm` | `Mysticism - Vokrii Compatibility Patch.esp` | Skyrim → USSEP → Mysticism → Vokrii → patch. Efeito de fogo ao acertar. |

## Correção proposta e teste

Criar um override MGEF no pacote de sobrevivência com apenas o bit `HideInUI` (`0x8000`) adicionado a `AET_Surv_VigorMax` (`000800`). É a menor mudança que cobre o crash observado. O visitor nativo já rejeita esse bit em `+0x93f2d4`; o formatador também pula entradas com esse bit em `+0x932fe6`. A penalidade continua sendo aplicada com o mesmo arquétipo e condições. A entrada de vigor máximo sai da lista nativa de efeitos ativos, e a penalidade de regeneração continua visível.

Incluir no mesmo patch `AET_Surv_MagiaMax` (`000802`) e `AET_Surv_VidaMax` (`000808`). A sede tem a mesma estrutura de 41 faixas e uma penalidade de regeneração, e `AET_Surv_Frio4Vida` tem 41 entradas. Verificar fome, sede e hipotermia no perfil de teste com personagem que tenha a penalidade ativa. Comparar P e TAB com e sem o tomo, confirmar a abertura da aba Efeitos Ativos, a redução real dos atributos e o retorno ao normal ao remover a penalidade. O único crash identificado pelo dump é o de fome; sede e hipotermia são riscos pelo mesmo desenho de dados.

O teste anterior sem Skyrim Souls e sem tradução já foi concluído e o perfil foi restaurado pelo dev.

## Correção aplicada no teste

O perfil **AETHERIUS - NORTHSTAR TESTE** carrega `AETHERIUS - SOBREVIVENCIA.esp` do mod local `C:/modOrganizer/Mods/AETHERIUS - SOBREVIVENCIA (teste Northstar)`. A cópia ocupa a maior prioridade de arquivos do perfil para vencer a cópia de mesmo nome em `AETHERIUS - TRADUCAO PT-BR`, que era a vencedora e serviu de base. O mod original foi desmarcado só nesse perfil. O plugin manteve nome, posição, masters e FormIDs. Os hashes de `plugins.txt`, `loadorder.txt`, dos arquivos de Qualidade, Performance e Default e das duas cópias anteriores do ESP conferem com o backup.

A comparação binária da cópia com o vencedor anterior encontrou três bytes diferentes em todo o arquivo, um em cada campo `MGEF` `DATA.Flags`. Cada valor passa de `0x00000A06` para `0x00008A06`: `Recover, Detrimental, NoDuration, NoArea` + `HideInUI`.

Após ativar a cópia, o houseCARL confirmou a nova origem do arquivo no VFS, os três flags no vencedor e os 446 plugins ativos do perfil. O ESPFE retirado está ausente do VFS.

| MGEF alterado | Uso identificado pelo houseCARL |
| --- | --- |
| `000800` `AET_Surv_VigorMax` | 41 entradas em cada magia `AET_Surv_Fome2`, `Fome3` e `Fome4`. |
| `000802` `AET_Surv_MagiaMax` | 41 entradas em cada magia `AET_Surv_Sede2`, `Sede3` e `Sede4`. |
| `000808` `AET_Surv_VidaMax` | 41 entradas em `AET_Surv_Frio4Vida`. |

A auditoria cobriu as dez magias e os nove MGEFs do plugin. As demais magias de frio têm de dois a quatro efeitos, cada um listado uma vez. Cada penalidade de regeneração também consta uma única vez por magia. As três alterações acima cobrem todos os efeitos repetidos encontrados.

Backup em `C:/modOrganizer/_backup-northstar-survival-hideinui-20261128-185826`. O ESPFE descartado foi retirado da lista e da pasta de mods e arquivado nesse backup. SkyPatcher ficou desativado. Para reverter com MO2 e Skyrim fechados, restaure somente o `modlist.txt` do backup no perfil de teste. Isso volta a mostrar a cópia traduzida anterior.

### Teste em jogo

1. Abra o perfil **AETHERIUS - NORTHSTAR TESTE** pelo SKSE. Leve o mesmo personagem ao estágio máximo de fome, de sede e de frio, primeiro um por vez. Em hipotermia, confirme que a redução de vida máxima foi aplicada antes de testar.
2. Sob cada penalidade, abra **Magia** por **P** e depois por **TAB**. Abra também **Efeitos Ativos**. Repita com e sem o tomo Bola de Fogo não lido.
3. Verifique que o jogo continua aberto e que os máximos de vigor, magia e vida seguem reduzidos sob a penalidade correspondente. Confira a recuperação após alimentação, hidratação e aquecimento. A verificação do patch no disco foi concluída. O teste em jogo está pendente.

