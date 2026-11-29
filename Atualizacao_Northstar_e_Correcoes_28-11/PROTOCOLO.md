# Protocolo da Northstar (Fase 8.3)

Como as peças da interface conversam: **servidor (gamemode)** ↔ **cliente** (`skymp5-client`, TypeScript, dentro do Skyrim Platform) ↔ **AetheriusUIBridge** (DLL SKSE) ↔ **menus** (SWF nativos do Skyrim/SkyUI e páginas CEF). Inclui o contrato de autoridade do servidor, que vale para qualquer menu novo.

Estado: 29/11/2026, base `main` v0.51.0 + overlay da Northstar (base CEF, sem Meridian). Arquivos citados são caminhos no repositório oficial; a cópia completa de cada um está em [`Atualizacao_Northstar_e_Correcoes_28-11/`](../Atualizacao_Northstar_e_Correcoes_28-11/ARQUIVOS.md).

## 1. Visão geral

```
            customPacket (JSON, confiável)                 SKSE ModEvent (nome, strArg, numArg)
 SERVIDOR  ─────────────────────────────▶  CLIENTE TS  ───────────────────────────────────────▶  BRIDGE (DLL)
 gamemode  ◀─────────────────────────────  skymp5-     ◀───────────────────────────────────────   │      │
           {type:'<sistema>:<ação>'}       client.js    ModEvent de volta (escolhas, aberturas)  │      │
                                              │  ▲                                              SWF     CEF
                                 IPC do SP    │  │ browserMessage                          (Scaleform)  (views)
                     (AetheriusHostIn/        ▼  │ (skyrimPlatform.sendMessage)                           │
                      AetheriusHost)       PÁGINA DO SP (index.html + aetherius-host.js) ── iframes ─────┘
```

Quatro transportes:

| Transporte | Direção | Onde | Limite |
|---|---|---|---|
| **customPacket** do SkyMP | servidor ↔ cliente | `mp.sendCustomPacket(userId, json)` no servidor; `sendCustomPacket(controller, payload)` e o evento `customPacketMessage` no cliente | depende do pacote: 16 KiB para ficha e mapa, 32 KiB por parte do catálogo, 16 KiB por envelope `aetherius-ui:v1` |
| **SKSE ModEvent** | cliente ↔ bridge (e Papyrus) | `player.sendModEvent(nome, strArg, numArg)` no cliente; `ModCallbackEvent` na bridge | `kMaxBridgeBytes` na bridge; o cliente valida tamanho antes |
| **IPC do Skyrim Platform** | bridge ↔ cliente | exports `SkyrimPlatform_IpcSubscribe`/`SkyrimPlatform_IpcSend` (bridge, `host.cpp`); `sp.on('ipcMessage')` e `sp.sendIpcMessage('AetheriusHostIn', …)` (cliente, `aetheriusHostService.ts`) | JSON pequeno (`op`, `view`, `id`) |
| **Página CEF** | cliente ↔ views | `sp.browser.executeJavaScript(...)` (para a página) e `window.skyrimPlatform.sendMessage(...)` → evento `browserMessage` (da página) | `bounded_json.h` na bridge; envelope de 16 KiB |

Regra de ouro: **o servidor decide, o cliente pede e mostra.** Nenhuma mensagem que sai do cliente, da bridge ou de uma página é tratada como verdade pelo servidor (seção 7).

## 2. Pacotes cliente ↔ servidor

### 2.1 Pedidos do cliente (`{ type: '<sistema>:<ação>' }`)

O cliente envia `customPacket` com `type`. O `ui-event-router` do gamemode (`server/gamemode/core/ui-event-router`) despacha pelo prefixo. O ator é sempre o da **conexão** (`userId → actorId` no servidor); o cliente nunca informa quem ele é.

| `type` | Quem envia | Handler | Resposta | Limites no servidor |
|---|---|---|---|---|
| `charactersheet:request` | `characterSheetService.ts`, ao receber `AetheriusCharacter.Open` | `server/gamemode/northstar/character-sheet.cjs` | `aetheriusCharacterSheet` | 1 pedido/s por ator; adaptador com mais de 1,5 s fica de fora |
| `charactersheet:wheelerIdentity` (`request`: hex ≤ 64) | `aetheriusHostService.ts`, a cada 3 s até ter a identidade | idem | `aetheriusWheelerIdentity` | 1/s por ator; só responde ao dono da conexão |
| `politicalmap:request` | `politicalMapService.ts`, ao receber `AetheriusPoliticalMap.Open` | `server/gamemode/phase0-basic.js` (bloco "Northstar") | `aetheriusPoliticalMap` | 1 a cada 500 ms por ator; só jogador online |
| `aetherius-ui:v1:request` (envelope, seção 2.3) | `aetheriusUiService.ts` | `server/ts/systems/aetheriusUiSystem.ts` e módulos (profissões, Casas, Classe...) | `aetherius-ui:v1:message` | envelope validado (versão, tipo, 16 KiB, profundidade 16, sessão) |

### 2.2 Pacotes do servidor (`customPacketType`)

| `customPacketType` | Conteúdo | Consumidor no cliente | Destino |
|---|---|---|---|
| `aetheriusProfessionNative` | `{ profession, rank, station, target, seq, total, pose?, recipes… }` em partes de até 24 KB (máx. 64 partes) | `professionNativeService.ts` | ModEvent `AetheriusProfessions.Catalog` (seção 3.1) |
| `aetheriusProfessionOpen` | `{ profession, recipeId?, view?, portable?, pose? }` | `aetheriusUiService.ts` | view `main`, módulo `professions` (oficina CEF) |
| `aetheriusGatherPose` | `{ pose: 'herb' \| … \| null }` | `aetheriusUiService.ts` (`setGatherPose`) | animação (apresentação; não prova nada) |
| `aetheriusCharacterSheet` | `{ class?: {name, specialization, description}, condition?: 'vampire'\|'werewolf'\|'werebear'\|'', factions?: [{name, rank, rankOnly?, icon?}] }` | `characterSheetService.ts` | ModEvent `AetheriusCharacter.Sheet` |
| `aetheriusWheelerIdentity` | `{ request, actorId, characterKey }` (`characterKey` = `profile:…` ou `character:…`) | `aetheriusHostService.ts` | IPC `{op:'wheeler', characterKey, blocked}` |
| `aetheriusPoliticalMap` | `{ rev, holds: [{id, owner, color}] (9), wars: [{id, attacker, targets, zone}], warZone: [id], corruption: [{id, curse, band}], ownerNames }` | `politicalMapService.ts` (aceita só `rev` ≥ o último) | ModEvent `AetheriusPoliticalMap.Snapshot` |
| `aetheriusWarAnnouncement` | `{ text }` (1–240 caracteres) | `politicalMapService.ts` (fila, 1 a cada 4 s, fora de menu e loading) | ModEvent `AetheriusPoliticalMap.Announce` |
| `aetherius-ui:v1:session` / `aetherius-ui:v1:message` | sessão e envelopes do servidor | `aetheriusUiService.ts` | views CEF (`aetherius-ui-message`) |
| `aetheriusRefineOpen`, `aetheriusSmelterOpen`, `aetheriusContainerInfo`, `aetheriusApplyPotion`, `aetheriusEquipInstance`, `aetheriusNotification`… | pacotes oficiais preexistentes | `aetheriusUiService.ts` | sem mudança de contrato na Northstar |

### 2.3 Envelope `aetherius-ui:v1` (oficial, mantido)

`client/vendor/aetherius-ui-core/shared/protocol.ts`: `protocolVersion: 1`, `kind` ∈ `request | response | event | snapshot | patch | error`, `messageId`, `correlationId`, `sessionId`, `moduleId`, `action` (obrigatório em `request`), `revision`/`baseRevision` (em `patch`), máximo de **16 KiB** e profundidade 16. As oficinas usam este envelope com as ações `craftingWorkshopSnapshot`, `craftingWorkshopBegin` (`{profession, recipeId}`), `craftingWorkshopAdvance` (`{expectedStage, profession}`), `craftingWorkshopInput` e `craftingWorkshopCraft`; o servidor recusa qualquer chave a mais (`INVALID_REQUEST`).

## 3. Eventos da bridge (SKSE ModEvent)

O cliente envia ModEvents só dentro do `update` (fora dele as funções do jogo podem lançar exceção).

### 3.1 `AetheriusProfessions.*` — menu de criação nativo → oficina CEF

| Evento | Sentido | `strArg` / `numArg` |
|---|---|---|
| `AetheriusProfessions.Catalog` | cliente → bridge | uma parte do `aetheriusProfessionNative` / índice da parte |
| `AetheriusProfessions.CatalogDone` | cliente → bridge | ID local da solicitação / total de partes |
| `AetheriusProfessions.Ready` | bridge → cliente | o mesmo ID, depois de aplicar o catálogo |
| `AetheriusProfessions.Selected` | bridge → cliente | `{"profession","recipeId"}` (`recipeId` ≤ 160) |

Fluxo:
1. O jogador ativa a bancada. O servidor (`world.cjs`, se a profissão está em `nativeCraftingList`) abre a sessão da estação e envia o catálogo da **profissão selecionada até o grau dele**, só com receitas da família da bancada.
2. O cliente junta as partes e as repassa à bridge. A bridge dá a keyword da bancada às receitas permitidas (COBJ vanilla sem condição de perk, ou COBJ criado em memória), esconde as outras e responde `Ready`.
3. Com `Ready` (em até 4 s), o cliente reativa a bancada e o jogo abre o Crafting Menu (o servidor deixa passar a 2ª ativação por até 10 s).
4. Em "Criar" (`ChooseItem`/`CraftButtonPress`), a bridge cancela a criação vanilla, envia `Selected` e fecha o menu. O cliente transforma isso em `aetheriusProfessionOpen` com `recipeId`, e a oficina CEF abre direto no minijogo.
5. A oficina chama `craftingWorkshopBegin`; **o servidor valida grau, receita, estação, materiais e preparo**, e só ele entrega o item. Enquanto a oficina está aberta, a bridge esconde (`kHide`) qualquer Crafting Menu que reabra e descarta callbacks de criação (guarda da forja, `professions_guard.h`). O `onCraft` do servidor continua vetando a criação vanilla.

### 3.2 `AetheriusUI.*` — views CEF e foco

| Evento | Sentido | Conteúdo |
|---|---|---|
| `AetheriusUI.ToView` | cliente → bridge | pacote para uma view (`RouteClientPacket`); usado pela HUD sobrenatural e pelo serviço de UI |
| `AetheriusUI.FromView` | bridge → cliente | envelope `request` vindo da página (`protocolVersion: 1`, `kind: 'request'`); sons de página são tratados na bridge e não sobem |
| `AetheriusUI.FocusState` | bridge → cliente | `"true"`/`"false"`; só quando muda, ou no máximo 1/s como refresh |
| `AetheriusUI.Ready` | bridge → cliente | `"1"`: a view principal carregou |
| `AetheriusUI.SoundPrefs`, `AetheriusUI.VeilRune`, `AetheriusUI.EquipInstance`, `AetheriusUI.ApplyPotion` | cliente → bridge | preferências de som e ações oficiais preexistentes |

Na página, a bridge entrega pacotes como `CustomEvent` (`aetherius-ui-message` na view `main`, `aetherius-hud-state` na `hud`) com `detail` em Base64, e chama `window.AetheriusUI.nativeFocusChanged(bool)`, `setBeastForm(bool)` e `openFromTween(módulo)`.

O estado de foco que os outros sistemas devem ler é **`sp.storage.aetheriusUiFocused`** (publicado por `aetheriusHostService.ts`). Ele substitui o antigo menu `MeridianUI_FocusMenu`. SkySocial, SkyRobbery e Casas mantêm os próprios flags (`skySocialFocused`, `skyRobberyFocused`, `skyHousesFocused`), e o host não solta o foco do navegador enquanto um deles estiver ativo.

### 3.3 `AetheriusTween_*` — botões do TAB

O Tween Menu Overhaul lê `Interface/tweenoptions/aetherius-*.json`; cada botão emite o ModEvent `AetheriusTween_<módulo>`, com `<módulo>` ∈ `class`, `party`, `house`, `professions`, `properties`, `shop`, `supernatural` (lista fechada em `main.cpp`). Se o Tween ainda está aberto, a bridge guarda o pedido e abre o módulo CEF quando ele fecha; senão abre na hora (`window.AetheriusUI.openFromTween`). Personagem, Itens, Magia, Mapa e Missões abrem os menus **nativos** (`tweenoptions` próprios em `mod-src/Interface/tweenoptions`). HABILIDADES saiu do TAB.

### 3.4 `AetheriusCharacter.*` — ficha (Character Menu SE)

`AetheriusCharacter.Open` (bridge → cliente, ao abrir o CharacterSheet) → `charactersheet:request` → `aetheriusCharacterSheet` → `AetheriusCharacter.Sheet` (cliente → bridge, `strArg` = JSON ≤ 16 KiB). A bridge escreve classe, ícone sobrenatural e facções por cima do que o mod calculou (`character_sheet.cpp`). Só exibição.

Cada sistema contribui com um **adaptador** no servidor: `globalThis.aetheriusCharacterSheet.register({ id, order, collect })`, em que `collect(actorId)` devolve um pedaço da ficha ou `null`. Os adaptadores são ligados em `server/gamemode/northstar/character-sheet.json` (`classe`, `sobrenatural`, `profissao` ligados; `guilda`, `casa`, `grupo`, `staff` reservados e desligados). Um sistema futuro (ex.: guildas) só precisa registrar o adaptador e ligar a chave. Contrato de dados: [`contrato-dados-personagem.md`](../docs/contrato-dados-personagem.md).

### 3.5 `AetheriusPoliticalMap.*` — mapa

| Evento | Sentido | Conteúdo |
|---|---|---|
| `AetheriusPoliticalMap.Open` | bridge → cliente | o mapa abriu; o cliente pede `politicalmap:request` |
| `AetheriusPoliticalMap.Snapshot` | cliente → bridge | o pacote `aetheriusPoliticalMap` inteiro |
| `AetheriusPoliticalMap.Announce` | cliente → bridge | texto do anúncio de guerra para a HUD |
| `AetheriusPoliticalMap.Clear` | cliente → bridge | conexão caiu, foi aceita ou negada: limpar o estado |

A bridge (`political_map.cpp`) desenha as camadas Domínio/Guerra/Corrupção sobre o Map Menu Extension e o seletor Skyrim/Solstheim. Anexar, desanexar e encerrar guerras são comandos da Staff S+ pelo painel (`jarl-admin.cjs`, `staffAction`); declarar guerra é do Rei pelo módulo de Casas (`declareWar`). Toda mudança gera nova `rev` e um `broadcast` para os jogadores online. Detalhes e mudanças recentes: [`MAPA.md`](../docs/MAPA.md).

## 4. Host CEF (IPC bridge ↔ cliente ↔ página)

A bridge é dona das views (`Main` camada 20, `Hud` 10, `Chargen` 30, `Loading` 40) e anuncia o estado delas por IPC (`sourceSystemName: 'AetheriusHost'`): `{op: 'clear' | 'create' | 'destroy' | 'focus' | 'visible', view, id, value?}`. O cliente repassa à página (`window.__aetheriusHost.handle`), que cria um iframe isolado por view (`isolation.html`; renderer com `isolatedFrames`).

Da página para a bridge, `window.skyrimPlatform.sendMessage('aetheriusHost', view, id, op, name, arg)` com `op` ∈ `ready | call`. O cliente **só aceita `call` da view `main` ou de uma view focada**, com `name` e `arg` em texto, e repassa por `sp.sendIpcMessage('AetheriusHostIn', …)`. Mensagens de controle extras: `aetheriusHostIsolationWarning` (bool) e `aetheriusHostReleaseFocus` (com ticket, para não soltar o foco de outra view). O cliente também envia `{op: 'reset'}` quando a página recarrega e `{op: 'wheeler', characterKey, blocked}` a cada mudança (ou a cada 500 ms): o Wheeler fica **bloqueado** com o CEF focado, com o chat aberto e sem identidade do servidor.

## 5. Mod único, SWF e Papyrus

No SkyMP o Papyrus dos mods de interface não responde como no jogo solo. Por isso:
- a bridge entrega a configuração do SkyUI no lugar do Papyrus (`skyui_settings.cpp`; liga com `EnableSkyUISettings=1` em `AetheriusUIBridge.ini`), o que elimina a pausa de ~3 s em I/P;
- a bridge aplica os offsets de preview do Norden e fecha o StatsMenu (HABILIDADES fora do TAB);
- o preview 3D de itens é **só o vanilla** (o preview do Meridian foi removido sem substituto; qualquer ação visual desconhecida responde `unsupported`).

## 6. Configuração que muda o protocolo

| Flag | Onde | Efeito |
|---|---|---|
| `nativeCraftingList` | `server/gameplay/professions/config/world-defaults.json` (padrão Northstar: as 5 profissões) | profissões que usam o menu de criação nativo + oficina CEF |
| `AETHERIUS_PROFESSIONS_NATIVE_LIST` | ambiente do servidor (lista separada por vírgulas) | soma-se ao `nativeCraftingList` |
| `masterBlockedProfessions` | `server/gameplay/professions/config/defaults.json` (oficial: `miner`, `blacksmith`, `tanner`) | grau Mestre bloqueado nessas profissões até o dev liberar |
| `AETHERIUS_PROFESSIONS_MODE` | ambiente | `active` governa as bancadas (produção); `audit` só observa, e a forja vanilla abre com todas as receitas |
| `AETHERIUS_PROFESSIONS_UI`, `AETHERIUS_PROFESSIONS_WORLD` | ambiente | `true`/`true` para a UI nova e os executores de mundo; `WORLD` sem `UI` é ignorado com aviso |
| `ITEM_AND_RECIPE_ENABLED` | por item em `receitas-sem-cobj.json` | `false` tira a receita do menu nativo, da oficina e do `Begin` (reiniciar o servidor) |
| adaptadores da ficha | `server/gamemode/northstar/character-sheet.json` | liga/desliga cada parte da ficha |
| `AETHERIUS_CORRUPTION_HALF_LIFE_HOURS` (24), `…_FEEDING_WEIGHT`, `…_TRANSFORMATION_WEIGHT`, `…_RITUAL_WEIGHT` | ambiente | decaimento e pesos da corrupção no mapa |
| `EnableSkyUISettings` (1), `EnableLegacyNordenItemPreview` (0) | `Data/SKSE/Plugins/AetheriusUIBridge.ini`, seção `[NativeMenus]` | entrega da config do SkyUI; diagnóstico antigo de preview |

## 7. Contrato de autoridade do servidor

Vale para todo menu da Northstar e para qualquer menu novo (SWF ou CEF):

1. **O servidor é a única fonte de verdade** de inventário, itens, grau, receitas, materiais, classe, estado sobrenatural, Casas, domínio e guerras. Cliente, bridge e páginas guardam só cópias para exibir.
2. **Pedido, nunca fato.** O cliente envia intenções (`craftingWorkshopBegin`, `charactersheet:request`, `politicalmap:request`). O servidor identifica o ator pela conexão, valida tudo de novo e responde. Nenhum campo do cliente é usado como prova (ator, grau, quantidade, preço).
3. **Filtros visuais não são segurança.** O filtro de receitas por grau na bridge, o bloqueio do Wheeler e o preview existem para a experiência. Um cliente adulterado que mostre mais receitas não ganha nada, porque o `Begin` é validado.
4. **Inventário nativo com guardas no C++ do servidor** (`ActionListener.cpp`):
   - **G1:** largar, guardar e pegar são recusados com SkyDeath (ferido, espírito, morto) e com o inventário travado (SkySocial ou commit de profissão);
   - **G2:** toda recusa reenvia o inventário real (`SendInventoryUpdate`), inclusive o veto silencioso do gamemode;
   - **G3:** no máximo 20 itens largados por segundo por jogador (pegar e guardar sem limite, por causa do "pegar tudo");
   - **G5:** recusas vão ao log de segurança como `item.rejected` (`action`, `reason`, `baseId`, `count`, `target`).
5. **Entrega só pelo servidor.** Profissões e coleta entregam no commit do servidor, depois do timer do servidor, com lease atômico e estoque por site (coleta de ervas: 60 s, 300 unidades, cooldown de 72 h). O harvest vanilla e a criação vanilla são vetados (`onActivate`, `onTakeItem`, `onCraft`).
6. **Limites em todo transporte:** tamanho (16 KiB por envelope e ficha, 32 KiB por parte de catálogo, 240 caracteres por anúncio), profundidade de JSON (`bounded_json.h`, 16 no envelope), taxa por ator (ficha e identidade 1/s, mapa 500 ms) e listas fechadas (profissões, módulos do Tween, `customPacketType`).
7. **Idempotência e ordem:** a corrupção usa o ID do recibo como chave primária; o mapa usa `rev` crescente; o catálogo usa `seq/total` e um ID de solicitação.
8. **Falhar fechado.** Sem identidade do servidor, o Wheeler fica bloqueado; sem catálogo válido, a sessão abre direto na oficina CEF; um adaptador da ficha que falha fica de fora e o resto da ficha sai.

Checklist para um menu novo:
- [ ] Os dados vêm de um pacote do servidor ou de um adaptador comum (como a ficha), e nenhum menu guarda a fonte de verdade.
- [ ] Cada ação do jogador é um pedido com campos fechados, validado no servidor, com limite de taxa.
- [ ] O tamanho de cada mensagem é conferido no servidor, no cliente e na bridge.
- [ ] A recusa devolve o estado real ao cliente.
- [ ] O foco publica e respeita `sp.storage.aetheriusUiFocused`.
- [ ] O menu é nativo (SWF) quando possível; se ficar em CEF, o motivo é registrado ([`matriz-menus.md`](../docs/matriz-menus.md), [`FASE-6.4.md`](../docs/FASE-6.4.md)).
