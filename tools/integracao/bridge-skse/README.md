# AetheriusUIBridge (SKSE, C++)

Destino: `client/ui-core/native/` no `aetherius-client`. Compila a `AetheriusUIBridge.dll` **sem o SDK do Meridian**. O transporte é a camada `Aetherius::Host` (`src/host.{h,cpp}`), que fala com o Skyrim Platform pelos exports `SkyrimPlatform_IpcSubscribe` e `SkyrimPlatform_IpcSend`.

| Módulo | Arquivos | Doc |
|---|---|---|
| Host CEF (views `Main`, `Hud`, `Loading`, `Chargen`) | `src/host.*`, `src/main.cpp` | [`BASE-CEF.md`](../../docs/BASE-CEF.md) |
| Profissões nativas (catálogo → COBJ em memória, filtro por grau, escolha → oficina CEF, guarda da forja) | `src/professions_native.*`, `src/professions_guard.h` | [`PROFISSOES-PONTE.md`](../../docs/PROFISSOES-PONTE.md) |
| Ficha do Character Menu | `src/character_sheet.*` | [`CHARACTER-MENU.md`](../../docs/CHARACTER-MENU.md) |
| Mapa político | `src/political_map.*` | [`MAPA.md`](../../docs/MAPA.md) |
| Entrega da configuração do SkyUI (corrige a pausa de ~3 s em I/P) | `src/skyui_settings.*`, `AetheriusUIBridge.ini` | [`LENTIDAO-INVENTARIO-MAGIA.md`](../../docs/LENTIDAO-INVENTARIO-MAGIA.md) |
| JSON com limites de tamanho e profundidade | `src/bounded_json.h` | [`PROTOCOLO.md`](../PROTOCOLO.md) |

Removidos (ver `../patches/remover.json`): `src/preview_policy.h`, `tests/native-preview-policy.test.cpp` e `tests/native-movement.test.cpp` (preview 3D e movimento do Meridian).

Build e verificação: fase 3 do [`INTEGRACAO.md`](../INTEGRACAO.md).
