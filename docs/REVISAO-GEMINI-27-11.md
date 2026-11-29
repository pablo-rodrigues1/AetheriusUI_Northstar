# Revisão do código da Northstar — Gemini (27/11)

Revisor: worker `antigravity` (dispatch `ctx_0aa0edc370e4`), somente leitura. 14 achados: 1 crítico, 3 altos, 6 médios, 4 baixos. Nenhum permite criar ou duplicar itens no servidor. **Nenhum foi corrigido ainda.**

Sem problemas: trecho Northstar do `phase0-basic.js`, `character-sheet.json`, `character-sheet.test.cjs` (exceto a asserção do #7), `aetheriusProfessionView` no `world.cjs`, `characterSheetService.ts`.

## Crítico
1. **`professions_native.cpp:202-233` — o hook não dispara.** `CraftSelectedItem` não existe no SkyrimSE.exe 1.6.1170 e é código morto no `craftingmenu.swf` do Norden. Os callbacks reais do `ConstructibleObjectMenu` são `ChooseItem` (`GameDelegate.call("ChooseItem", [index])`, `CraftingMenu.as:574-579`) e `CraftButtonPress`. **Correção:** interceptar `ChooseItem`/`CraftButtonPress` no proxy, ler o índice de `a_args[0]` (fallback `currentIndex`), desligar `g_applied.active` ao enviar `Selected` (evita disparo duplo) e atualizar `docs/PROFISSOES-PONTE.md`.

## Alto
2. **`character_sheet.cpp:74-79,124-128` — título "TITLE1".** Sem facções vanilla, o SWF deixa `playerTitleRank.text="TITLE1"` invisível; a bridge o lê como título escolhido e o reaplica. **Correção:** só preservar o título se `playerTitleRank._visible` for true; depois do `SetFactions(list)` não vazio, tornar `playerTitleRank._visible = true`.
3. **`ActionListener.cpp:180-200` — janela de limite poluída.** Empurrar `now` no 1º excedente mistura recusas com ações aceitas: em flood contínuo o log e o reenvio disparam até 20×/s e o jogador fica bloqueado. **Correção:** separar `accepted` (só aceitas) de `lastOverflowReport` (relatório no máximo 1×/s).
4. **`world.cjs:390,420-433` — bancada errada.** `station` vai como `rows[0].stationKey`, não a keyword da bancada ativada; Ferreiro (compartilhado) num curtume recebe a forja. **Correção:** mandar a keyword presente em `targetKeywords(target)`; não liberar o compartilhado entre famílias de bancada.

## Médio
5. **`ActionListener.cpp:1144-1155` — queda do servidor.** `MpActor::DropItem` (oficial, `MpActor.cpp:1991-1993`) faz `lookupRes.rec->GetId()` sem checar nulo: `DropItem` com baseId inexistente derruba o servidor. **Correção:** recusar antes (`before < msg.count` ou `LookupById(baseId).rec == nullptr`) com `RejectItemAction(..."invalid")`.
6. **`ActionListener.cpp:1032,1078` — `GetFormAt` fora da guarda.** Alvo inválido lança antes da trava e do `try/catch`, sem log nem reenvio. **Correção:** checar trava antes e mover `GetFormAt` para dentro do `try`.
7. **`character-sheet.cjs:70` — estágio errado.** `stageOf` é 0..5; o sobrenatural mostra `+1`. **Correção:** `Estágio ${stageOf(...) + 1}` e ajustar `character-sheet.test.cjs:35`.
8. **`character-sheet.cjs:139-142` — corrida no `userId`.** Desconexão durante o `await build` pode mandar a ficha a outro jogador no mesmo slot. **Correção:** revalidar `mp.getUserByActor(actorId) === userId` depois do `await`.
9. **`world.cjs:388-400` + `professionNativeService.ts:65-77` — sem confirmação.** `nativeAllow` é gravado mesmo com `station` nulo; o cliente reativa a bancada sem saber se a bridge aplicou o catálogo. **Correção:** não gravar `nativeAllow` sem estação válida; a bridge emite `AetheriusProfessions.Ready` no fim do `ApplyUnsafe` e só então o cliente reativa.
10. **`professions_native.cpp:180-196,291-292` — sem restauração se o menu não abrir.** As receitas ficam ocultas até outra abertura. **Correção:** timeout que chama `Restore()` se o Crafting Menu não abrir em poucos segundos.
11. **`NorthstarItemGuardTest.cpp` — FormID compartilhado.** `0xff000000` colide com `DropItemTest.cpp`; o teste de limite não confere `SetInventory` nem cobre put/take. **Correção:** FormID próprio, checar `SentSetInventory`, cobrir `OnPutItem`/`OnTakeItem`.

## Baixo
12. **`character-sheet.cjs:51,96`** — validar `schema` com `/^[a-z_][a-z0-9_]*$/` (como o `gameplay-core-bridge.js:67`).
13. **`character-sheet.cjs:105,138` e `world.cjs:376,1024-1040`** — `lastRequest` e `nativeAllow` sem limpeza; podar e limpar no `characterLeft()`/`stop()`.
14. **Docs** — os cabeçalhos de `INVENTARIO-NATIVO.md`, `CHARACTER-MENU.md` e `PROFISSOES-PONTE.md` ainda dizem "nada implementado".
