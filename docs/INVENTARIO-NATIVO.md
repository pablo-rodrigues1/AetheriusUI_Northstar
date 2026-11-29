# Fase 5 — Inventário, magias e favoritos nativos com autoridade do servidor

Implementação da Fase 5 concluída no overlay: G1, G2, G3 (somente `DropItem`, limite de 20 ações/s) e G5 em `ActionListener.cpp`; G4 foi dispensado e G6 não se aplica. **Aguardando teste em lote.**

## Princípio (diretriz do dev)
- Inventário, magias e favoritos são os menus **nativos** do SkyUI, com o visual do Norden. **Não se alteram** os menus nem os módulos CEF.
- O menu nativo muda o estado **local**. O cliente observa a mudança e envia uma **intenção** ao servidor, que valida contra o inventário dele (fonte da verdade) e aplica ou recusa.
- Toda a proteção fica no **servidor** (C++ `ActionListener`/`MpActor`/`MpObjectReference` + gamemode) e, quando preciso, numa **ressincronização** do cliente. Nunca em reskin ou redirecionamento de menu.

## Como cada ação chega ao servidor hoje

| Ação no menu nativo | O cliente detecta em | Mensagem | Validação no servidor |
|---|---|---|---|
| Largar item | `dropItemService.ts` (`containerChanged` com o `InventoryMenu` aberto) | `DropItem` | `SweetCantDrop`; recusa ouro (`Gold001`); `DropItemEvent` (gamemode pode vetar); `RemoveItems` **exige a quantidade** (recusa se faltar); limite global de quedas |
| Guardar / pegar em baú, corpo ou ferido | `containersService.ts` | `PutItem` / `TakeItem` | `CheckInteractionAbility`; **o jogador precisa ocupar o baú** (`occupant`); `SweetCantDrop`; `Put/TakeItemEvent` (ganchos: SkyDeath, SkySocial, residências, dono do baú); `RemoveItems` exige a quantidade |
| Equipar / desequipar | `sync/equipment.ts` | `UpdateEquipment` | só o próprio ator (`equipmentIdxGuard`); magias precisam estar aprendidas; itens "vestidos" que o servidor não conhece são tirados (10/11); mãos da fera; bloqueado em SkyDeath/SkySocial |
| Usar (poção, comida, ingrediente, livro, pergaminho, tocha) | `OnEquip` | `OnEquip` | o ator precisa ter o item (ou a magia); veneno vai para a arma; bloqueado em SkyDeath/SkySocial |
| Favoritos (Q) e atalhos 1–9 | SkyUI local | — | estado só do cliente; não move item |
| Criar (forja, alquimia…) | `craftService.ts` | `CraftItem` | `craftService` no servidor; bloqueado em SkyDeath/SkySocial |
| Console (`additem`, `placeatme`…) | — | `ConsoleCommand` | só autorizados; tentativa vai ao log de segurança |

**O que já impede duplicação:** toda saída de item passa por `Inventory::RemoveItems`, que **lança erro e não aplica nada** se a quantidade não existir no inventário do servidor. Largar, guardar ou entregar mais do que se tem não cria item no servidor.

## Lacunas encontradas

| # | Lacuna | Risco | Evidência |
|---|---|---|---|
| **G1** | `OnDropItem`, `OnPutItem` e `OnTakeItem` **não** checam `SkyDeathBlocksActions` nem `SkySocialInventoryLocked`, ao contrário de equipar, usar, criar e atirar | Ferido/espírito ou jogador com inventário travado (roubo em andamento, profissão) **larga ou guarda** itens para escapar do saque ou do roubo | `ActionListener.cpp:954–1040` × `:478`, `:1108`, `:1170` |
| **G2** | Quando o servidor recusa (exceção ou veto do gamemode), **não há ressincronização** do cliente. O menu nativo já moveu o item localmente | Item "fantasma": o jogador vê algo que o servidor não reconhece (ou o item some da tela) até o próximo `SetInventory`; confusão e brechas de UI | `PutItem`/`TakeItem` lançam `runtime_error`; `DropItem` só registra no log. **A confirmar:** onde a exceção é capturada e se algo reenvia o inventário |
| **G3** | Sem limite de frequência nem idempotência por jogador para `DropItem`/`PutItem`/`TakeItem` (só o contador global de 1.000.000 quedas) | Spam de pacotes (flood) para lag ou corrida | `MpActor::DropItem` |
| **G4** | **Forma de fera:** a base fecha `InventoryMenu` **e `TweenMenu`**. A regra correta (commit `1d4c5fa6` do oficial) é bloquear só inventário e feitiços | TAB bloqueado na fera; e o `MagicMenu` nativo não é fechado | `main.cpp` (`MenuSink`, base da migração) |
| **G5** | Recusas não vão ao **log de segurança** (`aetherius::security::Report`), como já vai o console | A staff não vê tentativas de duplicação ou flood | — |
| **G6** | ~~Comércio nativo com mercadores~~ | — | **Não se aplica** (dev, 27/11): o servidor não tem NPCs mercadores. O comércio é só entre jogadores, pelo SkySocial: tela própria em CEF, com o servidor como dono da troca (token e revisão por proposta, espera mínima antes de confirmar, distância, commit no journal) |

## Proposta de implementação

Toda a parte de servidor fica no C++ do servidor (overlay de `aetherius-server-main/server/cpp/server_guest_lib`). A parte de cliente fica no `skymp5-client` (overlay). Nenhum arquivo de menu é tocado.

| Etapa | O quê | Onde | Executor |
|---|---|---|---|
| 5.1 | **G1:** aplicar `SkyDeathBlocksActions`/`SkySocialInventoryLocked` em `OnDropItem`, `OnPutItem`, `OnTakeItem`. Exceção: `TakeItem`/`PutItem` **do próprio saque autorizado** (o SkyDeath abre o ferido como container; o saqueador não está bloqueado, só o ferido) | `ActionListener.cpp` | Sol |
| 5.2 | **G2:** ao recusar `DropItem`/`PutItem`/`TakeItem`/`OnEquip`/`UpdateEquipment`, reenviar o inventário real ao cliente (`SendInventoryUpdate` do ator e, se houver, do container) | `ActionListener.cpp` / `MpActor` | Sol |
| 5.3 | **G3:** limite por jogador (ex.: 20 ações de item/s, com janela deslizante). Acima disso, descarta, registra e reenvia o inventário | `ActionListener.cpp` | Sol |
| 5.4 | **G5:** toda recusa → `aetherius::security::Report` com ação, item, quantidade e motivo (sem flood no log: agregar por jogador) | idem | Terra |
| 5.5 | **G4:** forma de fera fecha só `InventoryMenu` e `MagicMenu`; `TweenMenu`, `MapMenu` e `FavoritesMenu` livres. **Precisa de autorização** (`main.cpp`, área de inventário e magias) | `main.cpp` (overlay) | Sol |
| 5.6 | **G6:** analisar o comércio nativo e repetir esta tabela | — | Opus |
| 5.7 | Testes (servidor, C++/unit): pegar mais do que existe; largar ferido/travado; largar ouro e `SweetCantDrop`; pacote repetido; flood; desconexão no meio (baú ocupado liberado); container de outro jogador (sem ocupação). Usar a pasta `unit/` do servidor | `aetherius-server-main/unit` | Sol + revisão Gemini |

## Decisões do dev (27/11)
1. C++ do servidor via overlay: **autorizado**.
2. Forma de fera (5.5/G4): **não será feita**; o comportamento vanilla já impede a fera de usar o TAB.
3. Limite de 20 por segundo: **aprovado**. Aplicado **só ao largar** (ver abaixo).

## Implementado (27/11, Opus) — `overlay/aetherius-server-main/server/cpp/server_guest_lib/ActionListener.cpp`
- **G1:** `OnDropItem`, `OnPutItem` e `OnTakeItem` recusam com SkyDeath (ferido/espírito/morto) e com o inventário travado (SkySocial ou profissão). Quem está **saqueando** o ferido não é afetado, porque a trava é do ator que envia.
- **G2:** toda recusa reenvia o inventário real ao jogador (`SendInventoryUpdate`). Isso vale para a trava, `SweetCantDrop`, a exceção do servidor (sem ocupar o baú, quantidade inexistente) e o veto silencioso (ouro, gamemode), que é detectado comparando a quantidade antes e depois. As exceções continuam subindo, como antes.
- **G3:** no máximo **20 itens largados por segundo** por jogador (janela deslizante de 1 s). Acima disso, descarta; só a 1ª recusa da janela vai ao log e reenvia o inventário, para o flood não multiplicar o tráfego. **Pegar e guardar não têm limite**: o "pegar tudo" do baú nativo envia um `TakeItem` por tipo de item de uma vez (`containersService.ts`), e um limite quebraria baús grandes. Pegar e guardar já exigem ocupar o baú e ter a quantidade.
- **G5:** recusas vão ao log de segurança como `item.rejected` (`action`, `reason`, `baseId`, `count`, `target`). O veto silencioso do gamemode só ressincroniza, sem log, porque é regra de jogo e não indício de trapaça.
- **Testes:** `overlay/aetherius-server-main/unit/NorthstarItemGuardTest.cpp` (ferido não larga; inventário travado não larga; largar mais do que tem não cria item e ressincroniza; limite de 20/s).
- **Não compilado nem executado aqui:** a máquina não tem o build do servidor (vcpkg/CMake). Compilar e rodar `unit` antes de integrar.

## Riscos a conferir no teste
- **Profissão:** `aetheriusProfessionInventoryLocked` agora também bloqueia guardar e pegar em baús. A trava só fica ligada durante o commit e a recuperação (`world.cjs`), então o impacto é pequeno.
- **Lado do baú:** a ressincronização corrige o inventário do jogador. A lista do baú no cliente pode continuar errada até reabrir; o servidor continua certo.
- **G6:** encerrado. Não há mercadores; a troca entre jogadores (SkySocial) já é server-authoritative.
