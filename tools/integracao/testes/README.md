# Testes

Os arquivos desta pasta vão para o mesmo caminho no repositório oficial (ver a seção `testes` do `ARQUIVOS.md`). Rode-os na **cópia de trabalho com a Northstar aplicada**, nunca no espelho oficial. Registre o comando, o código de saída e a saída completa.

## Automáticos

| Teste | Repositório / pasta | Comando | Referência (28/11) |
|---|---|---|---|
| `unit/NorthstarItemGuardTest.cpp` (guardas de inventário G1–G5) | `aetherius-server`, build CMake com `-DBUILD_UNIT_TESTS=ON` | `build/unit/Release/unit.exe "[NorthstarItemGuard]"`, com `UNIT_DATA_DIR` apontando para os dados do Skyrim | 6 casos / 27 asserções ✅ |
| Testes da bridge | build da `AetheriusUIBridge` com `-DBUILD_TESTING=ON` | `ctest -C Release --test-dir <build-bridge>` | 3/3 ✅ |
| `client/tests/cef-host.test.cjs` | `aetherius-client/client` | `node --test tests/cef-host.test.cjs` | 1/1 ✅ |
| `client/meridian/config.test.cjs` (`BackendName=tilted`) | `aetherius-client/client` | `node --test meridian/config.test.cjs` | ✅ (7 falhas em outros testes da pasta `meridian/` também acontecem no oficial puro) |
| `gamemode/northstar/character-sheet.test.cjs` (ficha) | `aetherius-server/server/gamemode` | `node --test northstar/character-sheet.test.cjs` | 6/6 ✅ |
| `sky-houses/src/political-map.test.cjs` e `map-corruption.test.cjs` (mapa político) | `aetherius-server/server/gamemode/sky-houses` | `node --test src/political-map.test.cjs src/map-corruption.test.cjs` | ✅ |
| `skyinventory/tests/lifecycle.test.cjs` | `aetherius-server/server/gamemode/skyinventory` | `node --test tests/lifecycle.test.cjs` | 15/15 ✅ |
| `skyrobbery/tests/client.test.js` | `aetherius-server/server/gamemode/skyrobbery` | `node --test tests/client.test.js` | ✅ |
| `professions/tests/unit/item-catalog-adapter.test.cjs` | `aetherius-server/server/gameplay/professions` | `node --test tests/unit/*.test.cjs` (suíte completa) | 65/65 ✅ numa cópia completa do runtime; `MODULE_NOT_FOUND` indica ambiente incompleto, não falha da Northstar |
| `professions/tests/contract/meridian-ui.test.cjs` | idem | `node --test tests/contract/*.test.cjs` | o teste do preview 3D saiu; o da forja confirma que não há botão "Visualizar" |
| `professions/tests/postgres/herbalism-gathering.integration.test.cjs` | idem, com PostgreSQL | ver abaixo | 2/2 ✅ |

Teste de integração da coleta de ervas. Ele cria e apaga um schema descartável `northstar_herb_test_<pid>`. **Use um banco de teste, nunca o de produção.**

```sh
NODE_PATH=<runtime>/gamemode/node_modules \
NORTHSTAR_GAMEPLAY_CORE=<runtime>/gameplay/core/aetherius-gameplay-core.cjs \
NORTHSTAR_PG_URL=postgresql://<usuario>@127.0.0.1:<porta>/<banco_de_teste> \
  node --test tests/postgres/herbalism-gathering.integration.test.cjs
```

## Em jogo

O checklist completo para o servidor oficial está no [`INTEGRACAO.md`](../INTEGRACAO.md) (seção 8).
