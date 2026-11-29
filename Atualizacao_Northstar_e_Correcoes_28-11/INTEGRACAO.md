# Integração da Northstar ao servidor e ao cliente oficiais

Guia para integrar **toda** a Northstar aos repositórios oficiais da Aetherius (`aetherius-client`, `aetherius-server`) e ao modpack. Os próximos testes serão feitos no **servidor oficial**, então este guia termina com o checklist de reteste.

- Pasta de integração (código completo, patches, binários compilados, mod único completo, banco, testes): [`Atualizacao_Northstar_e_Correcoes_28-11/`](../Atualizacao_Northstar_e_Correcoes_28-11/README.md). A lista arquivo a arquivo, com destino, motivo e o que reaplicar, está no [`ARQUIVOS.md`](../Atualizacao_Northstar_e_Correcoes_28-11/ARQUIVOS.md); o SHA-256 e o destino de cada binário, no [`MANIFESTO.md`](../Atualizacao_Northstar_e_Correcoes_28-11/MANIFESTO.md).
- Protocolo cliente↔servidor e contrato de autoridade: [`PROTOCOLO.md`](../docs/PROTOCOLO.md).
- Base de tudo: GitHub `main` **v0.51.0** (cliente e servidor). A Northstar é essa base **mais o overlay**, com o Meridian e o Prisma removidos ([`BASE-CEF.md`](../docs/BASE-CEF.md)).

> O nome pedido para a pasta era "Atualizacao_Northstar_e_Correcoes_28/11". A barra não é permitida em nome de pasta no Windows e no Git, por isso a pasta se chama `Atualizacao_Northstar_e_Correcoes_28-11`.

## 1. Pré-requisitos

| Item | Versão / observação |
|---|---|
| Repositórios | cópias de trabalho de `aetherius-client` e `aetherius-server` no `main` v0.51.0 (ou mais novo; ver seção 9) |
| Git | qualquer versão recente (para `git apply`) |
| Node.js | 22.x (testado com 22.14) |
| Visual Studio | 2022 ou 2026 (17/18) com C++ desktop; CMake ≥ 3.20 |
| vcpkg | com `builtin-baseline` válido; triplet `x64-windows-static-md` para a bridge |
| CommonLibSSE-NG | a mesma usada pelo build oficial da bridge (`COMMONLIB_SOURCE_DIR`) |
| CEF | distribuição binária **108.4.13 x64**, a do port `overlay_ports/cef-prebuilt` do servidor (compatível com o `libcef.dll` do Skyrim Platform) |
| PostgreSQL | o de produção, com as migrações oficiais aplicadas (ver `banco/README.md` da pasta) |
| Skyrim SE | runtime 1.6.1170 com SKSE; Skyrim Platform com `AETHERIUS - SKYRIM PLATFORM CEF` (o launcher oficial já instala) |
| Mod Organizer 2 | o do modpack oficial, perfis Qualidade e Performance |
| Mod único | `mod-unico/AETHERIUS - NORTHSTAR UI/` da pasta, ou `AETHERIUS-NORTHSTAR-UI-<versão>.zip` dos [Releases](https://github.com/pablo-rodrigues1/AetheriusUI_Northstar/releases) |

**O mod único é obrigatório e precisa entrar no modpack.** A Northstar não funciona sem ele: ele traz a `AetheriusUIBridge.dll`, o renderer CEF, o `skymp5-client.js`, o frontend, os 12 mods de interface consolidados, o Wheeler adaptado, os SWFs e ícones da Northstar e as traduções. A versão atual está completa em `mod-unico/AETHERIUS - NORTHSTAR UI/` da pasta de integração e também nos [Releases](https://github.com/pablo-rodrigues1/AetheriusUI_Northstar/releases) (detalhes em [`MOD-UNICO.md`](../docs/MOD-UNICO.md)). Os arquivos de terceiros são publicados com autorização dos autores ([`LICENCAS-MOD-UNICO.md`](../docs/LICENCAS-MOD-UNICO.md)).

Regras:
- Nunca aplique nem compile dentro do espelho oficial somente leitura. Trabalhe numa cópia de trabalho ou num branch.
- Nada de segredo no repositório: `*.local.json`, tokens, senhas e strings de conexão ficam fora (ver a auditoria da pasta).

## 2. Ordem de aplicação (resumo)

| Fase | O quê | Verificação rápida |
|---:|---|---|
| 0 | Branch nos dois repositórios; conferir que estão na v0.51.0 | `git apply --check` dos patches passa |
| 1 | Base CEF + overlay: aplicar os patches combinados (ou copiar os arquivos completos) e apagar os removidos | nenhuma referência a `MeridianUIAPI` no cliente |
| 2 | Correções do oficial que tocam a bridge: conferir que continuam no `main.cpp` da Northstar | busca por `ARTO`, `VeilRune` |
| 3 | Build da DLL da bridge, do renderer CEF e do cliente (`skymp5-client.js`), e o pacote `ui-core-mod` | `ctest` 3/3; webpack sem erro de tipo; pacote com renderer |
| 4 | Servidor: gamemode, `gameplay/professions`, `class-system`, `server/ts`, C++ (`ActionListener.cpp`) | `unit.exe "[NorthstarItemGuard]"`; testes Node; boot com 0 falhas |
| 5 | Banco: nada obrigatório; conferir migrações oficiais e permissão de `CREATE` | `northstar_corruption_events` aparece após o 1º evento |
| 6 | Mod único: copiar `mod-unico/AETHERIUS - NORTHSTAR UI` (ou o zip dos Releases) para o MO2; remontar com `tools/build-mod.mjs` só se recompilou algo na fase 3 | hashes do `MANIFESTO.md` e do `northstar-manifest.json` |
| 7 | Perfis MO2: `modlist.txt` de Qualidade e Performance | mod único no topo; Meridian/Prisma/Untarnished desligados |
| 8 | `security-manifest.json` regenerado com `--previous` | launcher libera o JOGAR; servidor não acusa DLL desconhecida |
| 9 | Checklist de testes no servidor oficial | seção 8 |

## 3. Fase 0 e 1 — base CEF e overlay

A pasta de integração já é "base CEF + overlay": cada patch é a diferença entre o `main` v0.51.0 e a Northstar, incluindo a remoção do Meridian, a migração para o CEF do Skyrim Platform e todas as funcionalidades novas. A cada montagem, os patches combinados são conferidos com `git apply --check` contra o espelho local da v0.51.0 (resultado no topo do `ARQUIVOS.md`).

**Opção A — patches (recomendada):**

```sh
# na raiz da cópia de trabalho do aetherius-client
git switch -c northstar
git apply --check <pasta>/patches/aetherius-client-main.patch
git apply <pasta>/patches/aetherius-client-main.patch

# na raiz da cópia de trabalho do aetherius-server
git switch -c northstar
git apply --check <pasta>/patches/aetherius-server-main.patch
git apply <pasta>/patches/aetherius-server-main.patch
```

Os patches combinados já criam os arquivos novos e apagam os 5 arquivos de `patches/remover.json` (`preview_policy.h`, `native-preview-policy.test.cpp`, `native-movement.test.cpp`, `meridianDiagnosticsService.ts`, `ui-core/meridian/changes.patch`).

**Opção B — arquivos completos:** copie `cliente/`, `bridge-skse/`, `skyrim-platform/`, `servidor/`, `testes/` e `perfis-mo2/` (a subpasta `<repositório>/` de cada uma) por cima da cópia de trabalho e apague os arquivos de `patches/remover.json`. No repositório da Northstar, o mesmo é feito por:

```sh
node tools/sync-overlay.mjs aplicar aetherius-client-main <destino>/aetherius-client-main
node tools/sync-overlay.mjs aplicar aetherius-server-main <destino>/aetherius-server-main
```

`aplicar` copia o oficial (sem `node_modules` e `.git`), põe o overlay por cima, apaga os removidos e se recusa a escrever dentro da pasta oficial.

O launcher (`aetherius-launcher`) **não** tem mudanças de código. Ele só passa a ver o novo `security-manifest.json` (fase 8).

**Verificar:**
- `git status` mostra os arquivos esperados (a contagem por pasta está no `ARQUIVOS.md`).
- `grep -r "MeridianUIAPI" client/ui-core/native` não encontra nada; `client/meridian/SkyrimPlatform.ini` tem `BackendName=tilted`.
- `node tools/sync-overlay.mjs status` (no repositório da Northstar) não acusa `DRIFT`.

## 4. Fase 2 — correções do oficial

A lista de commits do oficial desde 26/11 está em [`CORRECOES-OFICIAL.md`](../docs/CORRECOES-OFICIAL.md). Como os patches são contra a v0.51.0, as correções que já estavam nela continuam (a Northstar alterou o `main.cpp` a partir dessa versão). Confira no `main.cpp` resultante: runa ARTO do ritual da bruxa, duração de comida e poções na descrição, sons no motor e filtro das feras. As correções fora da interface (`appearance.ts`, `formView.ts`, `movementGet.ts`, gamemode) estão em arquivos que a Northstar não toca.

## 5. Fase 3 — build da bridge, do renderer e do cliente

A pasta de integração já traz as três peças compiladas dentro do mod único (hashes no `MANIFESTO.md`). Recompile para gerar os binários oficiais pelo pipeline da Aetherius ou se mudar algum fonte. As três peças vão juntas no pacote `ui-core-mod`. O renderer **precisa** ser o recompilado: o host CEF se recusa a criar os iframes se o executável antigo estiver ativo.

### 5.1 `AetheriusUIBridge.dll`

```sh
cmake -S <client>/client/ui-core/native -B <build-bridge> \
  -G "Visual Studio 18 2026" -A x64 \
  -DCMAKE_TOOLCHAIN_FILE=<vcpkg>/scripts/buildsystems/vcpkg.cmake \
  -DVCPKG_TARGET_TRIPLET=x64-windows-static-md \
  -DCOMMONLIB_SOURCE_DIR=<CommonLibSSE-NG> -DBUILD_TESTING=ON
cmake --build <build-bridge> --config Release --parallel 8
ctest -C Release --test-dir <build-bridge>
```

Saída: `<build-bridge>/dist/Release/Data/SKSE/Plugins/AetheriusUIBridge.dll`. Esperado: `ctest` 3/3 (CharacterPresentationPolicy, LocalizedPresentation, ColorblindMatrix). Não precisa do SDK do Meridian.

### 5.2 Renderer CEF (`SkyrimPlatformCEF.exe.hidden`)

O `CMakeLists.txt` avulso está em `skyrim-platform/northstar-cef-renderer/` da pasta (no repositório da Northstar, `tools/cef-renderer/`). Ele compila só o processo de UI do Skyrim Platform a partir do `aetherius-server` com a Northstar aplicada.

```sh
cmake -S <pasta>/skyrim-platform/northstar-cef-renderer -B <renderer-build> \
  -G "Visual Studio 18 2026" -A x64 \
  -DCEF_ROOT=<cef_binary_108.4.13_windows64> \
  -DNORTHSTAR_SERVER_SOURCE=<server> -DCMAKE_POLICY_VERSION_MINIMUM=3.5
cmake --build <renderer-build> --config Release --parallel 8
```

Saída: `<renderer-build>/Release/SkyrimPlatformCEF.exe.hidden`. **Não** recompile a `SkyrimPlatformImpl.dll`: a tentativa anterior causou crash na inicialização ([`BASE-CEF.md`](../docs/BASE-CEF.md), seção "Repetição de teclas").

### 5.3 Cliente (`skymp5-client.js`) e pacote `ui-core-mod`

```sh
cd <client>/client
npm ci
npx webpack          # o ts-loader faz a checagem de tipos; qualquer erro de tipo reprova o build
node ui-core/scripts/package.cjs \
  --bridge <build-bridge>/dist/Release/Data/SKSE/Plugins/AetheriusUIBridge.dll \
  --cef-renderer <renderer-build>/Release/SkyrimPlatformCEF.exe.hidden \
  --allow-unsigned-development
```

Saídas: `build/dist/client/Data/Platform/Plugins/skymp5-client.js` e `build/dist/ui-core-mod` (cerca de 290 arquivos, com `ui-core-manifest.json` contendo tamanho e SHA-256 de cada um). Para distribuição assinada, troque `--allow-unsigned-development` pela assinatura (`ui-core/scripts/sign-release.ps1`, certificado de Code Signing).

**Verificar:** `node --test tests/cef-host.test.cjs` (1/1) e `node --test meridian/config.test.cjs` em `client/`. O `ui-core-manifest.json` lista `AetheriusUIBridge.dll`, `SkyrimPlatformCEF.exe.hidden` e `skymp5-client.js`.

## 6. Fase 4 — servidor

1. **Gamemode e gameplay** (JavaScript): já aplicados na fase 1. As duas cópias das profissões (`server/gamemode/professions/` e `server/gameplay/professions/integration/host/`) precisam ficar iguais; se o build oficial gera o gamemode a partir de `gameplay/professions`, rode `node server/gameplay/professions/scripts/build-entrega.mjs` como de costume.
2. **`server/ts`:** compile como de costume (a Northstar só remove `previewToken` do inventário e ajusta as ações de profissões em `aetheriusUiSystem.ts`).
3. **C++ (`ActionListener.cpp`, guardas de inventário):**

```sh
cmake -S <server> -B <server>/build -G "Visual Studio 17 2022" -A x64 \
  -DCMAKE_TOOLCHAIN_FILE=<vcpkg>/scripts/buildsystems/vcpkg.cmake \
  -DSKYRIM_DIR=<Skyrim Special Edition> \
  -DBUILD_UNIT_TESTS=ON -DBUILD_CLIENT=OFF -DBUILD_SKYRIM_PLATFORM=OFF \
  -DBUILD_SCRIPTS=OFF -DBUILD_GAMEMODE=OFF -DPREPARE_NEXUS_ARCHIVES=OFF
cmake --build <server>/build --config Release --target server_guest_lib unit
<server>/build/unit/Release/unit.exe "[NorthstarItemGuard]"     # com UNIT_DATA_DIR apontando para os dados do Skyrim
```

Esperado: 6 casos / 27 asserções. Depois, gere o addon (`scam_native.node`) pelo processo normal de release do servidor. A pasta traz o addon já compilado com o `ActionListener.cpp` da Northstar em `binarios/servidor/scam_native.node` (SHA-256 no `MANIFESTO.md`), útil para comparar ou para o primeiro teste; o build oficial deve ser o do pipeline do servidor. Se o CMake falhar no vcpkg (ex.: falta `simdjson.h`), é dependência não instalada, não falha de teste.

### 6.1 Flags de configuração

| Flag | Onde | Valor para a Northstar |
|---|---|---|
| `AETHERIUS_PROFESSIONS_MODE` | ambiente | `active` (em `audit` o servidor não governa as bancadas e a forja vanilla abre com todas as receitas) |
| `AETHERIUS_PROFESSIONS_UI` | ambiente | `true` |
| `AETHERIUS_PROFESSIONS_WORLD` | ambiente | `true` (ignorado com aviso se `UI` não for `true`) |
| `nativeCraftingList` | `server/gameplay/professions/config/world-defaults.json` | `["blacksmith", "artificer", "tanner", "tailor", "cook"]` (já no arquivo da Northstar) |
| `AETHERIUS_PROFESSIONS_NATIVE_LIST` | ambiente, opcional | soma profissões ao `nativeCraftingList` |
| `masterBlockedProfessions` | `server/gameplay/professions/config/defaults.json` (oficial, não alterado) | `["miner", "blacksmith", "tanner"]`: Mestre bloqueado até o dev liberar. A Picareta Nórdica Ancestral só existe no Ferreiro Mestre e, portanto, fica bloqueada enquanto `blacksmith` estiver nessa lista |
| `ITEM_AND_RECIPE_ENABLED` | por item em `server/gameplay/professions/config/receitas-sem-cobj.json` | `false` tira o item do jogo (reiniciar o servidor) |
| adaptadores da ficha | `server/gamemode/northstar/character-sheet.json` | `classe`, `sobrenatural`, `profissao` = `true`; `guilda`, `casa`, `grupo`, `staff` = `false` (reservados) |
| `GAMEPLAY_CORE_MODE_CLASSES`, `_RACES`, `_STANDING_STONES`, `_LEVELING` | ambiente | `active` em produção (sem isso a Classe recusa com `MODE_OR_STALE_BINDING`) |
| `ENABLE_SURVIVAL_SERVICE`, `ENABLE_RESIDENCES`, `ENABLE_REFINEMENT` | ambiente | como em produção |
| `AETHERIUS_CORRUPTION_HALF_LIFE_HOURS` | ambiente, opcional | `24` (1–720); pesos `AETHERIUS_CORRUPTION_{FEEDING,TRANSFORMATION,RITUAL}_WEIGHT` |
| painel F7 | `server/config/admin-panel.local.json` (`{"enabled": true}`) e `official-db.local.json` | arquivos **locais** de produção; nunca vão para o Git |
| `[NativeMenus] EnableSkyUISettings` | `Data/SKSE/Plugins/AetheriusUIBridge.ini` (no mod único) | `1` (inventário e magia sem a pausa de ~3 s) |
| `[NativeMenus] EnableLegacyNordenItemPreview` | idem | `0` |

**Verificar:** inicie o servidor e procure no log `[professions] Governador registrado em modo active; executores de mundo: prontos` e `Boot concluído: N ativos, M desativados, 0 com falha`. Rode os testes Node da pasta `testes/` (comandos em `testes/README.md`): ficha 6/6, mapa político, `skyinventory` 15/15, profissões 65/65 numa cópia completa do runtime.

## 7. Fases 5 a 8 — banco, mod único, perfis e manifesto

### 7.1 Banco (fase 5)

Nenhuma migração nova obrigatória. As migrações oficiais do gameplay-core (incluindo `0006`, `0007`, `0013`, `0014`) e as de `sky-houses`, `residences` e `shop` precisam estar aplicadas. O servidor cria sozinho a tabela `northstar_corruption_events`; se a conta do servidor não tiver `CREATE`, rode `banco/001_northstar_corruption_events.sql`. Detalhes em `banco/README.md` da pasta. **Não** crie os stubs de `users`/`sessions` do ambiente local.

### 7.2 Mod único (fase 6)

1. Copie `mod-unico/AETHERIUS - NORTHSTAR UI/` da pasta para `Mods/` do MO2, com esse nome exato. Alternativa: baixe o zip e o `SHA256SUMS.txt` dos [Releases](https://github.com/pablo-rodrigues1/AetheriusUI_Northstar/releases), confira (`Get-FileHash` ou `sha256sum -c SHA256SUMS.txt`) e instale pelo MO2 → Instalar mod.
2. Confira os hashes da bridge, do renderer e do cliente com o `MANIFESTO.md`.
3. Se o pacote `ui-core-mod` da fase 3 for diferente do que veio no zip (DLL, renderer ou cliente recompilados), monte de novo com `node tools/build-mod.mjs --zip --mods <Mods do MO2> --cef <ui-core-mod>` e confira o `mod/MANIFEST.md`.
4. Desative as caixas que ele substitui (lista em [`MOD-UNICO.md`](../docs/MOD-UNICO.md)) e os mods removidos pela Northstar: Meridian UI, Prisma UI, `AETHERIUS - MERIDIAN - COMPATIBILIDADE` e `Aetherius UI - Untarnished Baseline` ([`MODS.md`](../docs/MODS.md), seção "Mods a remover").

**Verificar:** o `northstar-manifest.json` na raiz do mod lista os SHA-256 da `AetheriusUIBridge.dll`, do `SkyrimPlatformCEF.exe.hidden` e do `skymp5-client.js`, e eles batem com o `MANIFESTO.md` (ou com os da fase 3, se você recompilou). No VFS do MO2, o mod único vence `AETHERIUS - UI CORE` e `AETHERIUS - SKYRIM PLATFORM CEF`.

### 7.3 Perfis MO2 (fase 7)

Aplique os `modlist.txt` de `perfis-mo2/` (Qualidade e Performance). `+AETHERIUS - NORTHSTAR UI` fica no topo; `plugins.txt` e `loadorder.txt` não mudam; Default não muda. Antes/depois e conferência: [`PERFIS-MO2.md`](../docs/PERFIS-MO2.md).

**Verificar:** os quatro plugins de sempre continuam com o mesmo nome e posição (`Aetherius - Black Logo.esp`, `Character Menu SE.esp`, `ShowPlayerInMenus.esp`, `UntarnishedUI_Subtitle.esp`); nenhum mod do pacote aparece ativo fora do mod único.

### 7.4 `security-manifest.json` (fase 8)

O manifesto lista os SHA-256 das DLLs aceitas. A bridge nova, a `wheeler.dll`/`dmenu.dll` do mod único e a `LoreBox.dll` mudam os hashes. Regenere de forma **cumulativa**:

```sh
cd <server>/server
node tools/build-security-manifest.js --mo2 <MO2> --skyrim "<Skyrim Special Edition>" \
  --out config/security-manifest.json --previous config/security-manifest.json \
  --mods "AETHERIUS - NORTHSTAR UI"
```

`--mods` inclui a pasta nova, que ainda não está no `aetherius-mods-lock.json`. Com `--previous`, os hashes antigos continuam aceitos.

**Verificar:** o launcher libera o JOGAR com o perfil Northstar, e o log do servidor não acusa DLL desconhecida ao conectar.

## 8. Checklist de testes no servidor oficial

Reúne o que o dev ainda não retestou e o que precisa ser confirmado no ambiente oficial (fontes: `RETOMADA.md`, [`TESTE-EM-LOTE.md`](../docs/TESTE-EM-LOTE.md), [`ENTRADA-CEF-RETESTE.md`](../docs/ENTRADA-CEF-RETESTE.md), [`PROFISSOES-PONTE.md`](../docs/PROFISSOES-PONTE.md), [`COLETA-ERVAS.md`](../docs/COLETA-ERVAS.md), [`MAPA.md`](../docs/MAPA.md), [`WHEELER.md`](../docs/WHEELER.md), [`LENTIDAO-INVENTARIO-MAGIA.md`](../docs/LENTIDAO-INVENTARIO-MAGIA.md)). Use uma conta de teste com login por token e uma conta Staff S+.

**Já validado em jogo no ambiente local (reconfirmar no oficial):** inventário e magia instantâneos; mapa abre (político e seletor Skyrim/Solstheim); HUD de sobrevivência; painel F7 com alvo; forja do Ferreiro (catálogo nativo e oficina na receita); nível da Classe no Character Menu; Minerador.

### 8.1 Inicialização e base CEF
- [ ] O jogo inicia; o log do SKSE carrega `AetheriusUIBridge.dll` e `wheeler.dll`; o `AetheriusUIBridge.log` não tem erro de `SkyrimPlatform.dll` ausente.
- [ ] HUD e loading aparecem (iframes); não há aviso de isolamento; tela de criação de personagem funciona (sem tela cinza ao finalizar).
- [ ] Foco: com um menu CEF aberto, o personagem não anda nem pula; SkyParkour, DMK, BFCO e gamepad não disparam; B/H/E/X e poderes não disparam ao digitar.
- [ ] Sem atalho LB+Start; preview de itens só vanilla.
- [ ] Reconectar durante a criação de personagem (pendência conhecida).

### 8.2 TAB, menus nativos e visual
- [ ] TAB abre o Tween. Personagem → Character Menu; Classe, Grupo, Casas, Profissões, Propriedades, Loja e Sobrenatural abrem os módulos CEF; Itens, Magia, Mapa e Missões abrem os nativos; HABILIDADES não aparece.
- [ ] I/P/Q abrem um menu por tecla; `Tween Menu 0x0f` no controlmap vencedor.
- [ ] Inventário e Magia abrem sem a pausa de 3 s, por TAB e por I/P; `SkyUI config: <menu> delivered (...)` no log da bridge; baú, forja, comércio e presente sem regressão.
- [ ] Fonte Sovngarde e pt-BR em todos os menus; logo e loading Aetherius; visual Norden nos CEF; Classe e Sobrenatural conforme as telas aprovadas (`preview-out/limpo2-*`); Casas no padrão da Classe.
- [ ] Classe e Profissões não aparecem como "indisponíveis".
- [ ] Losango do STB mostra o nível da Classe (ex.: 30).

### 8.3 Ficha (Character Menu)
- [ ] Classe Aetherius, ícone sobrenatural, facções Aetherius com ícones, título preservado.
- [ ] Abrir, atualizar, sair do personagem e reconectar com o servidor rodando.

### 8.4 Inventário com autoridade do servidor
- [ ] Ferido (DOWNED), espírito ou com inventário travado (troca no SkySocial, commit de profissão) não larga, não guarda e não pega.
- [ ] Flood de largar: acima de 20 por segundo é descartado; o item recusado volta à tela; `item.rejected` no log de segurança.
- [ ] Quem saqueia um ferido continua conseguindo.

### 8.5 Profissões
- [ ] **Forja (guarda):** completar o minijogo sem a oficina fechar, sem a confirmação vanilla "Você deseja criar este item?" e sem produto vanilla; procurar `Crafting Menu suprimido durante oficina CEF` no log.
- [ ] **As 5 profissões:** selecionar cada profissão e grau; Ferreiro e Artífice na forja, Curtidor e Alfaiate no curtume, Cozinheiro na panela, no forno e no moinho. Lista certa para o grau, nenhuma receita de outra profissão, "Criar" abre só a receita escolhida, materiais insuficientes são recusados com explicação, conclusão com materiais entrega o item; sair e reabrir; ficar mais de 45 s na oficina.
- [ ] **Alfaiate e Artífice:** a oficina inicia com o preparo (2 panos de linho ou 1 carvão); sem preparo, a recusa aparece explicada; a primeira Atadura de Linho pode ser feita sem ataduras.
- [ ] **Catálogo do Artífice:** picaretas, dois forcados, bolsa de alquimista e materiais para tochas no Novato; Alfaiate Novato faz 1 couro → 2 ataduras.
- [ ] **Picareta Nórdica Ancestral:** não aparece no Ferreiro Novato nem no Artífice; só no Ferreiro Mestre (bloqueado enquanto `masterBlockedProfessions` incluir `blacksmith`).
- [ ] **Cursor nas oficinas de precisão:** no Curtidor, arrastar de INÍCIO até FIM e soltar cedo; recomeçar e completar na zona verde; no Alfaiate e no Artífice, falha e repetição de traço; ficar na oficina durante uma reabertura suprimida do menu nativo.
- [ ] **Coleta de ervas:** a colheita não é mais instantânea: 60 s com a bolsa de alquimista no inventário, até 300 unidades, cooldown de 72 h no site, pose ajoelhada; trigo, ovos e maços pendurados continuam vanilla.
- [ ] As 64 receitas de Cozinheiro sem estação continuam indisponíveis ([`COZINHEIRO-SEM-ESTACAO.md`](../docs/COZINHEIRO-SEM-ESTACAO.md)).

### 8.6 Mapa
- [ ] Abrir pelo TAB e pela tecla; Espaço abre o seletor; trocar para Solstheim e voltar; mapa local, marcadores, zoom e Esc.
- [ ] F para a visão tática; abas Domínio, Guerra e Corrupção por clique, A/D e controle.
- [ ] Staff S+: anexar e desanexar uma hold com o mapa aberto em outro cliente (cor e nome mudam); encerrar guerra.
- [ ] Rei: declarar guerra em TAB → Casas → Território; anúncio na HUD; Zona Vermelha e pulso.
- [ ] Corrupção: alimentação, transformação e ritual mudam a cor na publicação seguinte (60 s); `northstar_corruption_events` recebe as linhas.

### 8.7 Painel F7 e campos de texto
- [ ] "Definir profissão": digitar um motivo com espaços, segurar espaço, alternar o foco antes de soltar; cada pressão insere um espaço; Backspace e colagem funcionam; chat e demais menus sem regressão.
- [ ] Ações com alvo (actorId ≥ 0x80000000) funcionam.

### 8.8 Wheeler
- [ ] Reskin Dragonborn e escala de tempo normal ao abrir e fechar.
- [ ] Editar a roda em Inventário e Magia (armas, armadura, munição, tocha, pergaminhos, magias, poderes, gritos, comida, poções, venenos).
- [ ] Item ou magia removido pelo servidor com a roda aberta: a roda indica indisponibilidade e ignora a ação.
- [ ] Bloqueio com chat, CEF focado, Tween e caixa de texto do SkyUI; inventário volta quando a roda é forçada a fechar.
- [ ] Layout por personagem (dois personagens, trocar, deslogar, reiniciar), em `Documents\My Games\Skyrim Special Edition\Aetherius\wheeler\<id>.json`; JSON inválido ou acima de 256 KiB é ignorado; sem identidade do servidor, a roda fica bloqueada.

## 9. Se o oficial mudou depois da v0.51.0

1. Rode `git apply --check` com o patch combinado. Se passar, aplique.
2. Se falhar, aplique os patches **por arquivo** (`patches/<repo>/<caminho>.patch`) com `git apply --3way` e resolva os conflitos. O `ARQUIVOS.md` diz, para cada arquivo, se ele é novo (copie inteiro) ou alterado (reaplique o diff), e quantas linhas trazem a marca "Northstar" para ajudar a localizar cada trecho.
3. Arquivos com duas cópias (profissões em `gamemode/` e em `gameplay/.../host/`) precisam continuar idênticos.
4. No repositório da Northstar, `node tools/sync-overlay.mjs status` mostra o drift; depois de reaplicar, `aceitar <arquivo>` e `node tools/montar-integracao.mjs` regeneram a pasta e os patches.

## 10. Riscos

| Risco | Mitigação |
|---|---|
| Renderer antigo ativo: o host não cria os iframes (tela sem HUD/menus CEF) | o mod único traz o renderer novo; conferir o hash no `northstar-manifest.json` |
| `SkyrimPlatformImpl.dll` recompilada localmente causa crash na inicialização | não distribuir nenhuma; usar a do `AETHERIUS - SKYRIM PLATFORM CEF` |
| Movimento sob menu CEF (antes bloqueado pelo Meridian) | foco do CEF captura o teclado; testar SkyParkour, DMK, BFCO e gamepad (8.1) |
| Crafting Menu reabre sobre a oficina (intermitente) | guarda da forja na bridge; reteste 8.5 |
| `aetheriusProfessionInventoryLocked` também bloqueia baús durante o commit | janela curta; observar reclamações |
| Lista do baú no cliente fica errada depois de uma recusa | o servidor está certo; reabrir o baú corrige |
| Pacote CEF sem assinatura (`unsigned-development`) | assinar antes de distribuir, se o launcher exigir |
| `security-manifest.json` sem a DLL nova | regenerar com `--previous` (7.4) |
| 49 telas que só o Untarnished estilizava voltam ao visual original | visual, nada quebra; criar reskin em `mod-src/` se incomodar |
| Mestre bloqueado esconde a Picareta Nórdica | decisão do dev; liberar tirando `blacksmith` de `masterBlockedProfessions` |

## 11. Reversão

1. **Código:** volte o branch `northstar` nos dois repositórios (`git switch main`, ou reverta o commit de integração) e publique o build anterior do servidor e do cliente.
2. **Modpack:** desative `AETHERIUS - NORTHSTAR UI`, reative as caixas que ele substituía, Meridian UI, Prisma UI, `AETHERIUS - MERIDIAN - COMPATIBILIDADE` e `Aetherius UI - Untarnished Baseline`, e restaure os `modlist.txt` anteriores dos perfis.
3. **Manifesto:** o `security-manifest.json` é cumulativo; a versão anterior continua aceitando os hashes antigos. Pode ficar como está.
4. **Banco:** `northstar_corruption_events` pode ficar (nada depende dela); para remover, `DROP TABLE IF EXISTS northstar_corruption_events;`. Sites e operações de profissões gravados são dados de jogo comuns: não apague sem decisão do dev.
5. **Configuração:** volte `AETHERIUS_PROFESSIONS_*` e `nativeCraftingList` aos valores anteriores, se tiverem mudado.
6. **Verificar:** o jogo inicia com o Meridian, o log do servidor fecha o boot com 0 falhas e o launcher libera o JOGAR.
