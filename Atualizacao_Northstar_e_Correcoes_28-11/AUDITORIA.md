# Auditoria de segredos (gerada)

Gerada por `node tools/montar-integracao.mjs` a cada montagem. A auditoria revisada à mão, com o que foi excluído e por quê, está em [`AUDITORIA-SEGREDOS-E-LICENCAS.md`](AUDITORIA-SEGREDOS-E-LICENCAS.md).

- Arquivos varridos: 2045
- Menções às palavras `password|secret|token|senha|.local.json` (nomes de variáveis, campos e textos; revisadas): 813 em 97 arquivo(s)
- Achados de alto risco: 8; aceitos na lista revisada (`tools/integracao-auditoria-permitidos.json`): 8; **pendentes: 0**

| Arquivo | Linha | Tipo | Trecho | Situação |
|---|---|---|---|---|
| `cliente/aetherius-client-main/client/ui-core/scripts/sign-release.ps1` | 24 | IP não local | `if ('1.3.6.1.5.5.7.3.3' -notin @($certificate.EnhancedKeyUsageList \| ForEach-Object { $_.ObjectId.Value })) {` | aceito: OID de assinatura de código (Code Signing), não é IP |
| `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/widgets.js` | 31 | atribuição de segredo | `node.autocomplete = element.type === 'inputPass' ? 'current-password' : 'username';` | aceito: valor do atributo HTML autocomplete do campo de senha; não é segredo |
| `patches/aetherius-server-main/server/gamemode/professions/world.cjs.patch` | 363 | atribuição de segredo | `-        if (Number.isInteger(id) && id > 0 && id <= 0xffffffff) previewToken = 'native-preview:' + id.toString(16).padStart(8, '0');` | aceito: linha removida do preview 3D; identificador de forma, não segredo |
| `patches/aetherius-server-main/server/gameplay/professions/integration/host/world.cjs.patch` | 363 | atribuição de segredo | `-        if (Number.isInteger(id) && id > 0 && id <= 0xffffffff) previewToken = 'native-preview:' + id.toString(16).padStart(8, '0');` | aceito: linha removida do preview 3D; identificador de forma, não segredo |
| `patches/aetherius-server-main/server/gameplay/professions/tests/contract/meridian-ui.test.cjs.patch` | 63 | atribuição de segredo | `-      recipes: [{ id: "tailor.robe", name: "Túnica de linho", requiredRank: "novice", hasIngredients: true, previewToken: "native-preview:0001a2b3" }] };` | aceito: fixture de teste removida; identificador de forma, não segredo |
| `patches/aetherius-server-main.patch` | 1213 | atribuição de segredo | `-        if (Number.isInteger(id) && id > 0 && id <= 0xffffffff) previewToken = 'native-preview:' + id.toString(16).padStart(8, '0');` | aceito: linha removida do preview 3D; identificador de forma, não segredo |
| `patches/aetherius-server-main.patch` | 32530 | atribuição de segredo | `-        if (Number.isInteger(id) && id > 0 && id <= 0xffffffff) previewToken = 'native-preview:' + id.toString(16).padStart(8, '0');` | aceito: linha removida do preview 3D; identificador de forma, não segredo |
| `patches/aetherius-server-main.patch` | 33600 | atribuição de segredo | `-      recipes: [{ id: "tailor.robe", name: "Túnica de linho", requiredRank: "novice", hasIngredients: true, previewToken: "native-preview:0001a2b3" }] };` | aceito: fixture de teste removida; identificador de forma, não segredo |

## Menções por arquivo

- `patches/aetherius-client-main.patch`: 171
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/Plugins/skymp5-client.js`: 106
- `patches/aetherius-server-main.patch`: 63
- `patches/aetherius-client-main/client/ui-core/native/src/main.cpp.patch`: 53
- `cliente/aetherius-client-main/client/src/services/services/authService.ts`: 44
- `servidor/aetherius-server-main/server/gamemode/supernatural/power-input.js`: 17
- `ferramentas/montar-integracao.mjs`: 16
- `patches/aetherius-server-main/server/gameplay/professions/scripts/build-entrega.mjs.patch`: 16
- `cliente/aetherius-client-main/client/ui-core/modules/professions/alchemy/alchemy-module.js`: 15
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/aetheriusui/modules/professions/alchemy/alchemy-module.js`: 15
- `cliente/aetherius-client-main/client/src/services/services/bookReaderService.ts`: 14
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/aetheriusui/modules/inventory/inventory-module.js`: 14
- `patches/aetherius-client-main/client/ui-core/modules/professions/professions-module.js.patch`: 14
- `patches/aetherius-server-main/server/gameplay/professions/integration/ui/modules/professions/professions-module.js.patch`: 14
- `servidor/aetherius-server-main/server/gamemode/sky-houses/src/runtime.js`: 14
- `cliente/aetherius-client-main/client/aetherius-host.js`: 9
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/aetherius-host.js`: 9
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/aetheriusui/modules/inventory/preview-controller.js`: 9
- `patches/aetherius-server-main/server/gamemode/professions/world.cjs.patch`: 8
- `patches/aetherius-server-main/server/gameplay/professions/integration/host/world.cjs.patch`: 8
- `servidor/aetherius-server-main/server/gameplay/professions/scripts/build-entrega.mjs`: 8
- `cliente/aetherius-client-main/client/ui-core/modules/house/house-render.js`: 7
- `INTEGRACAO.md`: 7
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/aetheriusui/container/container.js`: 7
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/aetheriusui/modules/house/house-render.js`: 7
- `patches/aetherius-client-main/client/src/services/services/authService.ts.patch`: 7
- `servidor/aetherius-server-main/server/gamemode/sky-houses/src/ui.js`: 7
- `cliente/aetherius-client-main/client/admin-panel/app.js`: 5
- `cliente/aetherius-client-main/client/ui-core/modules/professions/professions-module.js`: 5
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/admin-panel/app.js`: 5
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/aetheriusui/modules/professions/professions-module.js`: 5
- `patches/aetherius-client-main/client/ui-core/frontend/native-presentation.js.patch`: 5
- `patches/aetherius-server-main/server/gameplay/professions/tests/unit/item-catalog-adapter.test.cjs.patch`: 5
- `cliente/aetherius-client-main/client/src/services/services/uiSoundScript.ts`: 4
- `cliente/aetherius-client-main/client/ui-core/frontend/ui-sounds.js`: 4
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/aetheriusui/ui-sounds.js`: 4
- `patches/aetherius-client-main/client/src/services/services/containerControl.ts.patch`: 4
- `patches/aetherius-server-main/server/gameplay/professions/tests/contract/meridian-ui.test.cjs.patch`: 4
- `servidor/aetherius-server-main/server/gamemode/skysocial/src/client.js`: 4
- `servidor/aetherius-server-main/server/gameplay/professions/integration/ui/modules/professions/professions-module.js`: 4
- `servidor/aetherius-server-main/server/gamemode/supernatural/feeding.js`: 3
- `testes/aetherius-client-main/client/tests/cef-host.test.cjs`: 3
- `banco/README.md`: 2
- `cliente/aetherius-client-main/client/index.html`: 2
- `cliente/aetherius-client-main/client/ui-core/modules/supernatural/supernatural-module.css`: 2
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/aetheriusui/modules/supernatural/supernatural-module.css`: 2
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/index.html`: 2
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/ui-core/modules/supernatural/supernatural-module.css`: 2
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/widgets.js`: 2
- `patches/aetherius-client-main/client/index.html.patch`: 2
- `patches/aetherius-client-main/client/ui-core/modules/house/house-render.js.patch`: 2
- `patches/aetherius-client-main/client/ui-core/modules/supernatural/supernatural-module.css.patch`: 2
- `patches/aetherius-server-main/server/gamemode/sky-houses/src/ui.js.patch`: 2
- `patches/aetherius-server-main/server/ts/systems/aetheriusInventoryService.ts.patch`: 2
- `servidor/aetherius-server-main/server/gamemode/skysocial/src/ui.js`: 2
- `servidor/aetherius-server-main/server/gameplay/professions/config/receitas-sem-cobj.json`: 2
- `testes/aetherius-server-main/server/gameplay/professions/tests/unit/item-catalog-adapter.test.cjs`: 2
- `bridge-skse/aetherius-client-main/client/ui-core/native/src/main.cpp`: 1
- `cliente/aetherius-client-main/client/admin-panel/admin.css`: 1
- `cliente/aetherius-client-main/client/page-theme.css`: 1
- `cliente/aetherius-client-main/client/src/services/services/emoteControl.ts`: 1
- `cliente/aetherius-client-main/client/ui-core/frontend/launcher-theme.css`: 1
- `cliente/aetherius-client-main/client/ui-core/frontend/modules/properties/properties.css`: 1
- `cliente/aetherius-client-main/client/ui-core/frontend/theme.css`: 1
- `cliente/aetherius-client-main/client/ui-core/modules/class/class-module.css`: 1
- `cliente/aetherius-client-main/client/ui-core/scripts/diagnose-cef.ps1`: 1
- `cliente/aetherius-client-main/client/ui-core/scripts/sign-release.ps1`: 1
- `ferramentas/build-mod.mjs`: 1
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/admin-panel/admin.css`: 1
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/aetheriusui/launcher-theme.css`: 1
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/aetheriusui/modules/class/class-module.css`: 1
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/aetheriusui/modules/class/data.js`: 1
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/aetheriusui/modules/properties/properties.css`: 1
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/aetheriusui/modules/supernatural/icons.js`: 1
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/aetheriusui/modules/supernatural/supernatural-data.js`: 1
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/aetheriusui/refine/refine.js`: 1
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/aetheriusui/theme.css`: 1
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/page-theme.css`: 1
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/ui-core/modules/supernatural/icons.js`: 1
- `mod-unico/AETHERIUS - NORTHSTAR UI/Platform/UI/ui-core/modules/supernatural/supernatural-data.js`: 1
- `mod-unico/AETHERIUS - NORTHSTAR UI/SKSE/Plugins/dmenu/docs/LICENSES/CommonLibSSE-NG-GPL-3.0.txt`: 1
- `mod-unico/AETHERIUS - NORTHSTAR UI/SKSE/Plugins/dmenu/docs/LICENSES/FLICK-GPL-3.0.txt`: 1
- `mod-unico/AETHERIUS - NORTHSTAR UI/SKSE/Plugins/dmenu/docs/LICENSES/LICENSE`: 1
- `mod-unico/README.md`: 1
- `patches/aetherius-client-main/client/ui-core/modules/class/class-module.css.patch`: 1
- `patches/aetherius-client-main/client/ui-core/scripts/diagnose-cef.ps1.patch`: 1
- `patches/aetherius-server-main/server/ts/systems/aetheriusInventoryReadModel.ts.patch`: 1
- `patches/aetherius-server-main/server/ts/systems/aetheriusUiSystem.ts.patch`: 1
- `PROTOCOLO.md`: 1
- `servidor/aetherius-server-main/server/cpp/server_guest_lib/ActionListener.cpp`: 1
- `servidor/aetherius-server-main/server/gamemode/phase0-basic.js`: 1
- `servidor/aetherius-server-main/server/gamemode/professions/workshop-engine.cjs`: 1
- `servidor/aetherius-server-main/server/gamemode/skyinventory/src/client.js`: 1
- `servidor/aetherius-server-main/server/gameplay/professions/integration/host/workshop-engine.cjs`: 1
- `servidor/aetherius-server-main/server/ts/systems/aetheriusUiSystem.ts`: 1
- `servidor/README.md`: 1
- `testes/aetherius-server-main/server/gameplay/professions/tests/contract/meridian-ui.test.cjs`: 1
