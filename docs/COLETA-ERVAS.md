# Coleta de ervas (Herbalista) — 28/11, noite

**Estado:** instalado no servidor local. **Não validado em jogo**; aguarda reteste do dev.

## Problema relatado (reteste 29/11)
A coleta de ervas era instantânea, diferente da mineração (que o dev validou em 29/11).

## Causa (comprovada)
- O banco local (`gc_profession_world_sites` / `_operations`) não tinha **nenhum** site nem operação de `herbalist`: o sistema de profissões nunca recebeu a colheita. Só existia um site `miner:` (mineração validada).
- O catálogo `herbalism-local-canary.json` (igual ao oficial) cobria só **23 plantas**, quase todas cogumelos. Lavanda, flores da montanha, bagas de neve, algodão da tundra e as demais não estavam mapeadas e caíam no **harvest vanilla do SkyMP**: instantâneo, sem bolsa, sem estoque e sem cooldown (o servidor C++ dá o ingrediente e só repõe a flora após 1 h).
- Para as plantas mapeadas, o modelo server-authoritative **já existia** no `world.cjs`, o mesmo da mineração: sessão por alvo, timer do servidor, distância, lease, estoque por site, `available_at` e bolsa.

## O que mudou
1. **Catálogo expandido** (`overlay/aetherius-server-main/server/gameplay/professions/config/herbalism-local-canary.json`, revisão `local-herbalism-canary-3`): **107 plantas** (42 ingredientes), com todas as FLOR/TREE botânicas cujo PFIG é INGR na load order do perfil de teste. O levantamento foi feito pelo houseCARL (epoch `e2-b2f10dc2e01019a6`, 446 plugins, mesmos do servidor). O campo `excludedEntries` lista as 23 que ficam vanilla. Uma das 107 (`ccBGSSSE040_FloraMushroom01`, que vem do canário antigo) não está na load order atual; o catálogo a registra como issue e segue.
2. **Uma definição por grau** (`catalog.cjs`, nas duas cópias `gamemode/professions/` e `gameplay/professions/integration/host/`): antes cada planta gerava 5 definições (com 107 plantas seriam 535). Agora são 5 no total, como nas receitas. A assinatura cobre o canário inteiro, então qualquer mudança de planta, ingrediente ou política as invalida. Autorizado pelo coordenador.
3. **Teste novo:** `gameplay/professions/tests/postgres/herbalism-gathering.integration.test.cjs`.
- **Sem mudança** no `world.cjs`, no cliente e na oficina CEF. O cliente instalado (`skymp5-client.js` do mod de teste) já toca a pose `herb`.

## Decisão de escopo (dev, opção A, via coordenador)
O Herbalista governa todas as plantas e fungos botânicos. Ficam **vanilla**: o trigo (Fazendeiro), os produtos animais (ninhos/ovos, ovas, ovos de chaurus, pele de skeever no espeto, pérolas, cracas, caranguejo jovem) e as tranças e maços pendurados das casas (alho, orelha de elfo, mirriam do gelo; também os `EEJSSE001_Hanging*` do canário antigo, que saíram).

## Como funciona agora (Acervo `02-sistemas/profissoes/coleta.md` §2.2)
| Item | Valor | Onde |
|---|---|---|
| Ferramenta | Bolsa `ARMOAlchSatchelLight` (`Alchemist Outfit Variations.esp\|000861`), no inventário. É **a mesma** que o Artífice Novato fabrica, sem divergência | canário `satchel` |
| Ciclo | `60 s` pelo relógio do servidor; nada é entregue antes | `activityDurationSeconds` |
| Distância | até 300 unidades, conferida a cada 1 s e no commit | `maxDistanceUnits` |
| Site | cada referência (REFR) colocada é um site (`herbalSiteId` = descriptor do REFR); `herbalEntryId`/`basePlantForm` = forma-base | `world.cjs selectGather` |
| Estoque | `capacity` 1 por site (do catálogo, sem herdar 500); 1 trabalhador por vez | canário |
| Esgotamento/cooldown | ao consumir o último, `available_at_ms = agora + 72 h` persistido no PostgreSQL; depois disso o estoque volta com nova geração | `journal.cjs` |
| Lease | atômico (`FOR UPDATE`), TTL = ciclo + 45 s; liberado no commit e no cancelamento | `journal.lease` |
| Harvest vanilla | `onActivate` devolve `false` e `onTakeItem` recusa a transferência da flora; só o ciclo do servidor entrega | `world.cjs attachHooks` |
| Novato universal | outra profissão colhe em `novice` sem XP (Acervo §1) | `gather()` |

**Pose (apresentação, não prova):** o servidor envia `aetheriusGatherPose` `{pose:'herb'}` no início e `{pose:null}` ao concluir ou cancelar. O cliente (`aetheriusUiService.ts setGatherPose`) guarda a arma e toca `IdleKneelingEnter`; na saída toca `IdleChairExitStart`. Os dois eventos foram conferidos pelo houseCARL nos IDLE vanilla `IdleKneelingEnter` (`Skyrim.esm|0E8E52`) e `IdleKneelingExit` (`Skyrim.esm|0E8E53`, AnimationEvent `IdleChairExitStart`, `0_Master.hkx`). O cancelamento (sair do alcance, morrer, trocar de sessão) envia `pose:null`, e o cliente só toca a saída se a pose chegou a tocar.

## Testes (saída real)
Cópia temporária do runtime local com o overlay aplicado. PostgreSQL local em schema descartável (`northstar_herb_test_<pid>`, apagado ao final) e `professionApi` real do `aetherius-gameplay-core.cjs`:
```
ok 1 - catálogo do Herbalista: plantas botânicas governadas, excluídas ficam vanilla, uma definição por grau
ok 2 - ciclo do Herbalista no servidor: tempo, estoque, esgotamento, cooldown, cancelamento e dois jogadores
# tests 2 / pass 2 / fail 0
```
Cobre:
- nada antes de 59 s, entrega aos 60 s; pose `herb` → `null`;
- o segundo jogador no mesmo site recebe "Este recurso já está sendo trabalhado.";
- o site fica com `remaining` 0 e `available_at_ms` = commit + 259.200.000;
- os dois jogadores recebem "esgotado" antes do cooldown;
- sair do alcance gera "Coleta interrompida.", libera o lease, manda `pose:null`, não consome estoque e não entrega nada depois;
- após 72 h a geração passa a 1 e a coleta funciona;
- sem a bolsa aparece "A ferramenta deste ofício precisa estar no inventário.";
- trigo fora de fazenda segue vanilla; `onTakeItem` da lavanda é recusado.

Log: `docs/coleta-ervas-teste-29-11.log`.

Regressão: suíte `tests/unit/*.test.cjs` **65/65** na cópia com as mudanças e **65/65** na cópia sem elas. Uma primeira execução sem a pasta `gamemode/professions` deu 54/57 nas duas cópias por `MODULE_NOT_FOUND`, problema do ambiente e não da mudança.

Comando (dentro de `server/gameplay/professions` de uma cópia completa, com `gamemode/professions` ao lado):
```
NODE_PATH=<runtime>/gamemode/node_modules NORTHSTAR_GAMEPLAY_CORE=<runtime>/gameplay/core/aetherius-gameplay-core.cjs \
  node --test tests/postgres/herbalism-gathering.integration.test.cjs
```

## Instalação (servidor local)
- Backup: `C:/Code/Aetherius - Servidor Local/_backup-northstar-20261128-231642-coleta-ervas`, com os 3 arquivos originais de `runtime/server` e de `aetherius-server-main/server`.
- Instalado em `runtime/server` e `aetherius-server-main/server`. SHA-256:
  - `catalog.cjs` (ambas as cópias): `e47b4f559a4624e6de14edf8873415719ab56dc9d0327d1e4a853a17929a50b6` (original `2d39b987…302b`)
  - `herbalism-local-canary.json`: `c2a8df0c269694d1f8e032df45b0ed14bea3fd5d549e5ef76b337b9bb43a413a` (original `e7b24870…346a`)
  - teste: `3aa0f80ce46cbc683dde0fcd69c4205c3d7b2328f71b946798b14d296b045527`
- Reiniciado às 23:16, PID 21348: `[professions] Governador registrado em modo active; executores de mundo: prontos`; `Boot concluído: 8 ativos, 11 desativados, 0 com falha`. Seguem os erros conhecidos de `server-options.local.json` ausente e `resolved context ... reason=exception`.
- **Depois da instalação (~23:25)**, o coordenador alterou a linha `const pickaxes` (picaretas por FormKey em texto) nas duas cópias do `catalog.cjs` no overlay. A versão atual do overlay, SHA-256 `f969838f2819e3b146f4037fa168d8f91d23943f1a74ad499f4731c3b18559b4`, mantém a mudança do Herbalista e passou de novo nos testes (herbalismo 2/2, suíte unit 65/65). Ela **não** foi instalada por este worker: o runtime continua com `e47b4f55…`, e a instalação fica com o coordenador, junto com o `mining-local-canary.json`.
- **Mod de teste não alterado** (o cliente já tinha a pose), portanto o `ui-core-manifest.json` ficou igual.

## Reteste do dev
1. Com a bolsa no inventário, ativar uma lavanda ou flor da montanha: o personagem se ajoelha, aparece "Coleta iniciada. Permaneça perto do recurso." e, depois de ~60 s, "Coleta concluída." com o ingrediente.
2. Ativar de novo a mesma planta: "Este recurso está esgotado e precisa se recuperar."
3. Começar e se afastar (> 300 unidades): "Coleta interrompida.", o personagem se levanta e não recebe nada.
4. Sem a bolsa: aviso da ferramenta, sem pose.
5. Trigo, ninhos e maços pendurados continuam com a coleta vanilla.

## Limites conhecidos
- A flora pode **parecer** colhida no cliente por previsão do jogo antes da recusa do servidor. Isso não foi observado nem testado em jogo; se acontecer, é só visual (o servidor não entrega nada).
- Mover-se dentro do alcance tira a pose no cliente, mas o ciclo continua (a animação não é prova). Não há "parar" voluntário além de se afastar, como na mineração.
- `Herbalista_BaseResources.json` (catálogo de itens) ainda descreve só as 23 entradas antigas. Ele não é lido em runtime pela coleta e não foi alterado (escopo do catálogo).
- Na integração com o oficial, aplicar o overlay do canário e do `catalog.cjs`.

## Plantas governadas e deixadas de fora
| Ingrediente | Plantas (FLOR/TREE) |
|---|---|
| Raiz de Canis `MAG_CanisRoot01` | TreeFloraCanisRoot01 (Skyrim.esm|0BB94A) |
| Raiz Trepadeira `MAG_CreepClusterRoot` | FloraCreepCluster (Skyrim.esm|0B03AF), FloraCreepClusterRock (Skyrim.esm|0B202C) |
| Flor Brilhante `MAG_DLC01GlowPlant01Ingredient` | DLC01Gleamblossom01 (Dawnguard.esm|010F37), DLC01Gleamblossom01old (Dawnguard.esm|00A24D) |
| Flor Amarela da Montanha `MAG_DLC1MountainFlower01Yellow` | DLC1TreeFloraMountainFlower01Yellow (Dawnguard.esm|002A76), DLC1TreeFloraMountainFlower02Yellow (Dawnguard.esm|002A77) |
| Raiz de Trepadeira CinerÃ¡ria `MAG_DLC2AshCreepCluster` | DLC2FloraCreepClusterAsh (Dragonborn.esm|0195DC), DLC2FloraCreepClusterAshRock (Dragonborn.esm|0195DD) |
| Musgo Parasol Imperador `MAG_DLC2HangingMoss` | DLC2TreeFloraHangingMoss01 (Dragonborn.esm|01FF64), DLC2TreeFloraHangingMoss02 (Dragonborn.esm|01FF65), DLC2TreeFloraHangingMoss03 (Dragonborn.esm|01FF66) |
| Arranha-papo `MAG_DLC2Scathecraw01` | DLC2TreeFloraScathecraw01 (Dragonborn.esm|017E93), DLC2TreeFloraScathecraw02 (Dragonborn.esm|017E94) |
| Vagem de Grama de Cinzas `MAG_DLC2SpikyGrassAsh01` | DLC2TreeFloraSpikyGrassAsh01 (Dragonborn.esm|016E24), DLC2TreeFloraSpikyGrassAsh02 (Dragonborn.esm|016E25) |
| Raiz de Trama `MAG_DLC2TramaRoot01` | DLC2FloraTramaRoot01 (Dragonborn.esm|017005), DLC2FloraTramaRoot02 (Dragonborn.esm|0184EF), DLC2FloraTramaRoot03 (Dragonborn.esm|018B19) |
| LÃ­ngua de DragÃ£o `MAG_DragonsTongue` | TreeFloraDragonsTongue01 (Skyrim.esm|0BB94D), TreeFloraDragonsTongue02 (Skyrim.esm|0BB94E) |
| LÃ­quen Gigante `MAG_GiantLichen` | FloraGiantLichen (Skyrim.esm|07E8C2) |
| Cogumelo Brilhante `MAG_GlowingMushroom` | GlowingMushroomCluster (Skyrim.esm|07EE00), GlowingMushroomSingle (Skyrim.esm|09748B) |
| Musgo Pendurado `MAG_HangingMoss` | TreeFloraHangingMoss01 (Skyrim.esm|0BB94F), TreeFloraHangingMoss02 (Skyrim.esm|0BB950), TreeFloraHangingMoss03 (Skyrim.esm|0BB951) |
| Uvas de Jazbay `MAG_JazBay` | TreeFloraJazBay01 (Skyrim.esm|0BB949) |
| Bagas de Zimbro `MAG_JuniperBerries` | TreeFloraJuniper01 (Skyrim.esm|0BB948) |
| Lavanda `MAG_Lavender` | TreeFloraLavender01 (Skyrim.esm|01BB3D) |
| Mora Tapinella `MAG_MoraTapinellaBits` | TreePineForestHollow01BMoraTapinella (Skyrim.esm|0ECE9A), TreePineForestLog01MoraTapinella (Skyrim.esm|0ECE21), TreePineForestStump01MoraTapinella (Skyrim.esm|0EC7E7), TreePineForestStump02AMoraTapinella (Skyrim.esm|0EC875), TreePineForestStump02BMoraTapinella (Skyrim.esm|0EC876), TreeReachTreeStump01MoraTapinella (Skyrim.esm|108EE2) |
| Flor Azul da Montanha `MAG_MountainFlower01Blue` | TestTreeFloraMountainFlower01Blue (Skyrim.esm|08B5C4), TreeFloraMountainFlower01Blue (Skyrim.esm|0BCF3D), TreeFloraMountainFlower02Blue (Skyrim.esm|0BCF3F) |
| Flor PÃºrpura da Montanha `MAG_MountainFlower01Purple` | TreeFloraMountainFlower01Purple (Skyrim.esm|0BCF3A), TreeFloraMountainFlower02Purple (Skyrim.esm|0B91F8) |
| Flor Vermelha da Montanha `MAG_MountainFlower01Red` | TreeFloraMountainFlower01Red (Skyrim.esm|0BCF3C), TreeFloraMountainFlower02Red (Skyrim.esm|0BCF3E) |
| Amanita Voadora `MAG_Mushroom01` | FloraMushroom01 (Skyrim.esm|04D9FF), FloraMushroom01FallForestDirt01 (Skyrim.esm|0E644B), FloraMushroom01ReachDirt01 (Skyrim.esm|0ECA55), FloraMushroom01Small (Skyrim.esm|04DA03), FloraMushroom01SmallReachDirt01 (Skyrim.esm|0ECA56), FloraMushroom01SmallSGrass01_WS (Grand Solitude - The Walls of High King Erling.esp|9BF2C4) |
| Coroa Sangrenta `MAG_Mushroom02` | FloraMushroom02 (Skyrim.esm|04DA04), FloraMushroom02Dirt01 (Skyrim.esm|0DB6BC), FloraMushroom02FallForestDirt (Skyrim.esm|0DD676), FloraMushroom02ReachDirt01 (Skyrim.esm|0ECA57), FloraMushroom02SGrass01_WS (Grand Solitude - The Walls of High King Erling.esp|9BF2C3), FloraMushroom02Small (Skyrim.esm|04DA05), FloraMushroom02SmallDirt01 (Skyrim.esm|0F3E57), FloraMushroom02SmallFallForestDirt (Skyrim.esm|0DD679), FloraMushroom02SmallReachDirt01 (Skyrim.esm|0ECA58), FloraMushroom02SmallSGrass01_WS (Grand Solitude - The Walls of High King Erling.esp|9BF2C8) |
| ChapÃ©u Branco `MAG_Mushroom03` | FloraMushroom03 (Skyrim.esm|04DA06), FloraMushroom03Dirt01 (Skyrim.esm|0DB68B), FloraMushroom03ReachDirt01 (Skyrim.esm|0ECA59), FloraMushroom03Small (Skyrim.esm|04DA07), FloraMushroom03SmallFallForestGrass (Skyrim.esm|0DD683), FloraMushroom03SmallReachDirt01 (Skyrim.esm|0ECA5A) |
| Fezes de Diabrete `MAG_Mushroom04` | FloraMushroom04 (Skyrim.esm|04DA08), FloraMushroom04ReachDirt01 (Skyrim.esm|0ECA5B), FloraMushroom04Small (Skyrim.esm|04DA09), FloraMushroom04SmallReachDirt01 (Skyrim.esm|0ECA5C), FloraMushroom04SmallSGrass01_WS (Grand Solitude - The Walls of High King Erling.esp|9BF2C5) |
| PodridÃ£o de Namira `MAG_Mushroom05` | FloraMushroom05 (Skyrim.esm|04DA0A), FloraMushroom05Dirt01 (Skyrim.esm|0CE84C), FloraMushroom05ReachDirt01 (Skyrim.esm|0ECA5D), FloraMushroom05SGrass01_WS (Grand Solitude - The Walls of High King Erling.esp|9BF2C1), FloraMushroom05Small (Skyrim.esm|04DA0B), FloraMushroom05SmallReachDirt01 (Skyrim.esm|0ECA5E), FloraMushroom05SmallSGrass01_WS (Grand Solitude - The Walls of High King Erling.esp|9BF2C7) |
| BotÃ£o-de-Ouro `MAG_Mushroom06` | FloraMushroom06 (Skyrim.esm|04DA0C), FloraMushroom06ReachDirt01 (Skyrim.esm|0ECA5F), FloraMushroom06SGrass01_WS (Grand Solitude - The Walls of High King Erling.esp|9BF2C6), FloraMushroom06Small (Skyrim.esm|04DA1F), FloraMushroom06SmallDirt01 (Skyrim.esm|0F675F), FloraMushroom06SmallReachDirt01 (Skyrim.esm|0ECA60), FloraMushroom06SmallSGrass01_WS (Grand Solitude - The Walls of High King Erling.esp|9BF2C2) |
| Beladona `MAG_Nightshade` | TreeFloraNightshade01 (Skyrim.esm|0C43B0), TreeFloraNightshade02 (Skyrim.esm|0C43B6) |
| Raiz de Nirn `MAG_Nirnroot` | BYOHHouseIngrdNirnroot01 (HearthFires.esm|0110C8) |
| Pholiota Escamosa `MAG_ScalyPholiotaBits` | TreeAspenLog01ScalyPholiota (Skyrim.esm|070E42), TreeAspenStump01ScalyPholiota (Skyrim.esm|06F94D) |
| Bagas de Neve `MAG_Snowberry` | TreeFloraSnowberry01 (Skyrim.esm|0BCF33), TreeFloraSnowberry01Snow (Skyrim.esm|0BCF34), TreeFloraSnowberry02 (Skyrim.esm|0DF015) |
| Vagem de Grama `MAG_SpikyGrass01` | TreeFloraSpikyGrass01 (Skyrim.esm|0BE3E0), TreeFloraSpikyGrass02 (Skyrim.esm|0BE3E1) |
| Vagem de Cogumelo do PÃ¢ntano `MAG_SwampFungalPod01` | FloraSwampFungalPod01 (Skyrim.esm|07E8B8) |
| Ramo de Cardo `MAG_Thistle01` | TreeFloraThistle01 (Skyrim.esm|0B91F0) |
| AlgodÃ£o da Tundra `MAG_TundraCotton` | TreeFloraTundraCotton01 (Skyrim.esm|0BB947) |
| Casca Podre `MAG_ccBGS_RootRotScaleIngredient` | ccBGS_RootRotScale (Update.esm|00306B) |
| Fauce Gritador `MAG_ccBGS_RootScreamingMawIngredient` | ccBGS_RootScreamingMaw (Update.esm|00306A) |
| Gancho Espinhoso `MAG_ccBGS_RootThornHookIngredient` | ccBGS_RootThornHook (Update.esm|00306C) |
| Sino da Morte `MAG_deathBell` | TreeFloraDeathBell01 (Skyrim.esm|0BB94B), TreeFloraDeathBell02 (Skyrim.esm|0BB94C) |
| Folhas de Babosa `RP_AloeVeraLeaves01` | RP_AloeVera01 (_ResourcePack.esl|0000D1), RP_AloeVera02 (_ResourcePack.esl|0000D2) |
| Steel-Blue Entoloma `ccBGSSSE040_Mushroom01` | ccBGSSSE040_FloraMushroom01 (ccbgssse040-advobgobs.esl|000836) |
| Bloodgrass `ccBGSSSE067_IngredientBloodgrass` | ccBGSSSE067_FloraBloodGrass01 (ccbgssse067-daedinv.esm|033F2B) |
| Spiddal Stick `ccBGSSSE067_IngredientSpiddalStick` | ccBGSSSE067_FloraSpiddalStickDead01 (ccbgssse067-daedinv.esm|033F2D) |

| Planta | Ingrediente | Motivo |
|---|---|---|
| TreeFloraWheat01 (Skyrim.esm|0BB953) | `MAG_Wheat` | Fazendeiro (grão) |
| EEJSSE001_HangingLavenderHarvestable (cceejsse001-hstead.esm|000825) | `MAG_Lavender` | maço pendurado de casa |
| EEJSSE001_HangingTundraCotton (cceejsse001-hstead.esm|00081E) | `MAG_TundraCotton` | maço pendurado de casa |
| HangingElvesEar01 (Skyrim.esm|034D2D) | `MAG_ElvesEar` | maço pendurado de casa |
| HangingFrostMirriam (Skyrim.esm|034D2C) | `MAG_FrostMirriam` | maço pendurado de casa |
| ccBGSSSE001_JuvenileMudcrabFlora (ccBGSSSE001-Fish.esm|169958) | `ccBGSSSE001_JuvenileMudcrabIng` | produto animal (caranguejo jovem) |
| NordicBarnacleCluster01 (Skyrim.esm|07EDF6) | `MAG_NordicBarnacles` | produto animal (craca) |
| BirdsNest (Skyrim.esm|07E8C9) | `MAG_BirdEgg01` | produto animal (ninho) |
| BirdsNest02 (Skyrim.esm|023CFF) | `MAG_BirdEgg02` | produto animal (ninho) |
| BYOHHawkNest (HearthFires.esm|00F1CE) | `MAG_BYOHHawkEgg01` | produto animal (ninho) |
| ChickenNest (Skyrim.esm|1062D1) | `MAG_BirdEgg03` | produto animal (ninho) |
| DeadFXSalmon01 (Skyrim.esm|10C3B4) | `MAG_BYOHSalmonRoe01` | produto animal (ovas) |
| DeadFXSalmon02 (Skyrim.esm|10C3B5) | `MAG_BYOHSalmonRoe01` | produto animal (ovas) |
| SlaughterfishEggNest01 (Skyrim.esm|07E8C6) | `MAG_SlaughterfishEgg01` | produto animal (ovas) |
| ChaurusEggSac01 (Skyrim.esm|1016A1) | `MAG_ChaurusEggs` | produto animal (ovos de chaurus) |
| ChaurusEggSac02 (Skyrim.esm|1016A2) | `MAG_ChaurusEggs` | produto animal (ovos de chaurus) |
| ChaurusEggSac03 (Skyrim.esm|1016A3) | `MAG_ChaurusEggs` | produto animal (ovos de chaurus) |
| DLC2PearlOysterLarge01 (Dragonborn.esm|03828C) | `MAG_Pearl` | produto animal (pérola) |
| DLC2PearlOysterThin01 (Dragonborn.esm|03828D) | `MAG_PearlSmall` | produto animal (pérola) |
| CharredSkeever03 (Skyrim.esm|0775FE) | `MAG_CharredSkeeverHide` | produto animal (skeever no espeto) |
| GiantSkewer01CharredSkeever01 (Skyrim.esm|052185) | `MAG_CharredSkeeverHide` | produto animal (skeever no espeto) |
| GiantSkewer01CharredSkeever02 (Skyrim.esm|052189) | `MAG_CharredSkeeverHide` | produto animal (skeever no espeto) |
| HangingGarlicBraid (Skyrim.esm|034D30) | `MAG_Garlic` | trança pendurada de casa |
