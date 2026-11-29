# Servidor (`aetherius-server`)

- `server/gamemode/professions/` e `server/gameplay/professions/integration/host/`: **duas cópias** do mesmo código (`world.cjs`, `catalog.cjs`, `install.cjs`, `workshop-engine.cjs`, `item-catalog-adapter.cjs`). A do gamemode é a que roda; a de `gameplay` é a fonte empacotada por `scripts/build-entrega.mjs`. Mantenha as duas iguais.
- `server/gameplay/professions/config/`: catálogos (`catalogo-itens/*.json`), `world-defaults.json` (`nativeCraftingList`), `receitas-sem-cobj.json` (interruptor `ITEM_AND_RECIPE_ENABLED` por item) e os canários de mineração e coleta de ervas.
- `server/gamemode/northstar/`: ficha do Character Menu (`character-sheet.cjs`; adaptadores ligados/desligados em `character-sheet.json`).
- `server/gamemode/sky-houses/src/`: mapa político (`political-map.js`), corrupção (`map-corruption.js`, `corruption-cells.json`) e integração com Casas/Território.
- `server/gamemode/phase0-basic.js`: registro dos módulos e handler `politicalmap:request`.
- `server/gamemode/{skyinventory,skydeath,skyrobbery,skysocial,supernatural}/` e `werewolf-service.js`: foco do Meridian → `sp.storage.aetheriusUiFocused`; eventos sobrenaturais alimentam a corrupção do mapa.
- `server/gamemode/admin-panel/jarl-admin.cjs`: painel de Casas/Cyrodiil da Staff S+ (mapa).
- `server/gameplay/class-system/`: empacotamento para `Platform/UI`.
- `server/ts/systems/`: inventário (sem `previewToken`) e `aetheriusUiSystem.ts` (ações das profissões).
- `server/cpp/server_guest_lib/ActionListener.cpp`: guardas de inventário G1, G2, G3 e G5 (ver [`INVENTARIO-NATIVO.md`](../../docs/INVENTARIO-NATIVO.md)).

Lista completa, motivo de cada arquivo e patches: seção `servidor` do [`ARQUIVOS.md`](../ARQUIVOS.md).
