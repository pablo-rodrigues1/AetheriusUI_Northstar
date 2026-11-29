# Teste local da Northstar

**27/11/2026.** O servidor local foi iniciado e o perfil de teste do MO2 está instalado. O jogo ainda precisa ser aberto para validar conexão, criação de personagem e menus. O teste usa o cliente CEF já instalado, com o tema do overlay e o mod único. O bundle novo do cliente, a bridge nova e as guardas C++ da Northstar ficaram fora desta rodada.

## Como iniciar e parar

1. No terminal, execute `C:\Code\Aetherius - Servidor Local\iniciar-servidor-local.bat`. Aguarde a confirmação de `127.0.0.1:7777/UDP` e a linha `[module-registry] Boot concluído` em `logs\server.stdout.log`. O servidor ficou ligado após a verificação.
2. Abra `C:\Code\Aetherius UI - Northstar\SKSE_Northstar_Teste.lnk`. O atalho chama o MO2 com o perfil **AETHERIUS - NORTHSTAR TESTE** e o executável **SKSE**. Também é possível escolher o perfil e o SKSE manualmente no MO2. `SKSE_Qualidade.lnk` abre o perfil original.
3. O cliente solicita login offline com o perfil local descartável **900001**. O primeiro acesso deve criar o personagem. Dispensa conta do site, senha ou token. O login foi confirmado no código do bundle instalado e fica pendente em jogo.
4. Feche o jogo e execute `C:\Code\Aetherius - Servidor Local\parar-servidor-local.bat`. O script encerra o Node deste ambiente e o PostgreSQL dedicado. A parada e a reinicialização foram verificadas.

## Servidor e evidência

- Cópia de código em `C:\Code\Aetherius - Servidor Local\aetherius-server-main`, com o overlay aplicado. Execução em `runtime\server`, com `scam_native.node` e `dist_back\skymp5-server.js` extraídos do ativo `server-v0.51.0.zip` da release oficial. `gamemode\` e `gameplay\` receberam a árvore da cópia de código por cima. [Release v0.51.0](https://github.com/AetheriusRP/aetherius-server/releases/tag/v0.51.0)
- O CMake do servidor encerrou com código **1** durante a configuração. O vcpkg disponível exige `builtin-baseline` ou uma configuração de registry que o manifesto do snapshot não fornece. Veja `server-cmake.log`. O addon da release preserva as regras oficiais de inventário. As mudanças de `ActionListener.cpp` e o teste `NorthstarItemGuardTest.cpp` ficaram na cópia de código, fora do binário executado.
- PostgreSQL 18.6 em `pgdata\`, banco recém-criado `northstar`, autenticação local sem senha no endereço `127.0.0.1:55432`. O HTTP escuta em `127.0.0.1:3000` e o servidor de jogo em `127.0.0.1:7777/UDP`. O estado nativo fica em `runtime\server\northstar-test-world\`, com armazenamento em arquivo. O runner canônico aplicou 11 migrações, incluindo 0013 e 0014, antes da inicialização do gamemode.
- A sincronização oficial usou o perfil de teste e registrou **446 plugins** (128 regulares, 318 leves), com nome, tamanho e CRC32. As entradas de `Character Menu SE.esp` e `ShowPlayerInMenus.esp` foram acrescentadas ao fim da ordem no perfil descartável. `Aetherius - Black Logo.esp` e `UntarnishedUI_Subtitle.esp`, fornecido pelo Norden, já estavam ativos. A trava nova de slots é exclusiva do teste. Veja `logs\sync-plugins.log`.
- O gamemode confirmou o schema do jogo e carregou GameplayCore, SkyDeath, SkySocial, SkyInventory e Smelter. Residências, loja e outros módulos opcionais ficaram desativados. O log registra o uso dos defaults pela ausência de `server-options.local.json` e a carteira de diademas indisponível porque o banco isolado não tem a tabela `users` do site.

Saída dos scripts e do log em `C:\Code\Aetherius - Servidor Local\logs`:

```text
Servidor local ouvindo em 127.0.0.1:7777/UDP (PID 6928).
[loadOrder] server-settings.json já está com a loadOrder do client (446 plugins).
[2026-11-27 20:54:59.771] [console] [info] [professions] Governador registrado em modo audit; executores de mundo: prontos.
[2026-11-27 20:54:59.790] [console] [info] [module-registry] [LAB] gameplay-core: ATIVO (0 comandos registrados)
[2026-11-27 20:54:59.867] [console] [info] [module-registry] Boot concluído: 5 ativos, 14 desativados, 0 com falha
```

O log atual está em `server.stdout.log` e `server.stderr.log`. Cada início sobrescreve os dois arquivos. `primeiro-boot.stdout.log` preserva a tentativa anterior, quando faltava configurar `GAMEPLAY_CORE_BUNDLE`. O banco registra em `postgresql.log` e a lista de migrações em `migrations.log`.

## Cliente e limites da base

| Componente | Resultado |
|---|---|
| `skymp5-client` com overlay | `npm ci` saiu com código 1 porque o snapshot não trouxe lockfile. `npm install` instalou as dependências na cópia e `npm run build` saiu com código **1** e quatro erros no webpack. Falta `src/aetherius/hostFocus`, importado por `nativeMapControl.ts` e `aetheriusHostService.ts`, e o tipo de evento `aetheriusHostFocusChanged`. O webpack emitiu um JS de 3.038.224 bytes em 27/11 às 20:47:31, apesar dos erros. Esse artefato ficou na pasta de build. Veja `aetherius-client-main\client\build-local.log`. |
| Bundle em uso | `C:\modOrganizer\Mods\AETHERIUS - UI CORE\Platform\Plugins\skymp5-client.js`, 2.997.807 bytes, de 26/11 às 23:52:09. O perfil usa o Skyrim Platform CEF e a bridge preexistente desse mod, de 27/11 às 00:23:05. A resolução de arquivos pelo perfil selecionado confirmou o CEF e ausência das DLLs Meridian/Prisma entre os mods habilitados, `overwrite` e `Data`. |
| Bridge nova | O CMake configurou com CommonLibVR, vcpkg e `MERIDIAN_SOURCE_DIR` apontando ao SDK público 1.5.0 no commit `5707877`. O MSBuild retornou **1**, com erro **C1083** em `main.cpp:13` por falta de `MeridianUIAPI/KeyboardMovementDllLoader.h`. O header também não apareceu nos mods locais pesquisados. `professions_native.obj` e `character_sheet.obj` foram emitidos em 27/11 às 20:54:53 e 20:54:45. O alvo completo não gerou DLL. Os builds CMake redundantes da CommonLib foram encerrados após a falha direta do alvo. Veja `bridge-sdk-compile.log`. [SDK público do Meridian](https://github.com/heathbrownkeyworks/MeridianUI/tree/5707877322c85a1bd1c2e3309487f266d0647ca9/src/UIPlatform/MeridianUIAPI) |
| Pacote UI Core | `ui-core/scripts/package.cjs` retornou **1** em `--bridge: AetheriusUIBridge.dll não encontrado`. A versão oficial do script empacota uma árvore Meridian, inclusive o runtime completo. Para testar o visual no CEF existente, 17 CSS do overlay foram instalados em caminhos correspondentes sob `Platform\UI`. Os scripts e HTML permanecem os do bundle CEF instalado. |
| Forja | `nativeCraftingList: ["blacksmith"]` está no arquivo de configuração em execução. `AETHERIUS_PROFESSIONS_WORLD=true` e `AETHERIUS_PROFESSIONS_UI=true` estão configurados e o governador subiu em `audit`, sem interceptação ativa. O teste da oficina pela forja exige o JS, a bridge e o registro da UI compatíveis. Mesmo com esses artefatos, o achado crítico #1 prevê que **Criar** não chamará a oficina. |
| Ficha | O lado servidor recebeu o adaptador e os quatro testes JS passaram. O mod único leva o botão **PERSONAGEM**, o menu e o SWF com os ícones C5. A ficha integrada, com classe e facções Aetherius, depende da nova bridge e do novo serviço JS. Os fontes próprios dos SWFs de Classe/Sobrenatural continuam ausentes neste snapshot. |

Para montar o teste completo, disponibilize o snapshot da migração para CEF com `hostFocus`, os tipos de evento, o empacotador e a bridge dessa base. Para um teste específico com Meridian, a dependência imediata é o SDK modificado utilizado pelo oficial, incluindo `KeyboardMovementDllLoader.h`, e o runtime Meridian correspondente. Para testar as guardas de inventário, é necessário gerar o addon do servidor com o overlay e o vcpkg/Visual Studio 2022 compatíveis com a configuração oficial.

## Instalação e backup

- Backup completo em `C:\modOrganizer\_backup-northstar-20261127-204913`. Inclui `profiles\` (24 arquivos, conferidos por SHA-256 antes da instalação e comparados depois) e `Mods\AETHERIUS - SERVIDOR LOCAL\`. O mod de servidor local existente foi habilitado no perfil de teste e seu arquivo de configurações tem prioridade menor que a sobreposição local de teste.
- `C:\modOrganizer\profiles\AETHERIUS - NORTHSTAR TESTE\` é a cópia do Qualidade. Aplicado o `modlist.txt` do overlay, com os dois mods novos ativos e a configuração local ligada. Além de `modlist.txt`, foram ajustados `plugins.txt` e `loadorder.txt`. A cópia usada para sincronizar o servidor está em `C:\Code\Aetherius UI - Northstar\aetherius-client-main\client\profiles\AETHERIUS - NORTHSTAR TESTE`.
- `C:\modOrganizer\Mods\AETHERIUS - NORTHSTAR UI\`: 690 arquivos, gerados por uma cópia de `tools/build-mod.mjs` em `C:\Code\Aetherius UI - Northstar\mod-builder\`. O manifesto externo lista os 12 mods fonte, 21 conflitos internos e quatro traduções. O Norden e a fonte Sovngarde fazem parte da saída.
- `C:\modOrganizer\Mods\AETHERIUS - NORTHSTAR CLIENT TESTE\`: 18 arquivos, incluindo 17 CSS e `Platform\Plugins\skymp5-client-settings.txt` com loopback e o perfil 900001. `AETHERIUS - UI CORE`, `AETHERIUS - SKYRIM PLATFORM CEF` e `AETHERIUS - SERVIDOR LOCAL` são as dependências já instaladas que o perfil aproveita.
- Fora do repositório, os outros arquivos novos ficaram nos dois diretórios de trabalho. A pasta do servidor contém cópia de código, release, runtime, banco, logs, dois BATs, `servidor-local.ps1` e `LEIA-ME.md`. A pasta do cliente contém cópia de código, dependências npm, SDK público, saídas e logs dos builds, staging do mod e o atalho. Foram modificados **zero arquivos** na pasta do Skyrim, no oficial local e nos perfis originais. Nenhum mod existente foi substituído ou excluído.

## Checklist em jogo

- [ ] Conectar por SKSE com o perfil de teste, criar personagem e reconectar. Conferir no servidor que o login entrou como `900001`.
- [ ] TAB abre o Tween. Conferir **PERSONAGEM** → Character Menu e Itens/Magia/Mapa/Missões/Habilidades. Abrir I/P/Q e verificar se cada tecla abre um único menu. O arquivo `controlmap.txt` selecionado pelo perfil já contém `Tween Menu 0x0f`.
- [ ] Conferir o destino dos botões Classe, Grupo, Casas, Profissões, Propriedades, Loja e Sobrenatural. Registrar quais abrem com o cliente CEF instalado e quais faltam no Tween ou dependem de módulo desligado. A matriz completa de botões depende do porte de menus.
- [ ] Conferir fonte Sovngarde, pt-BR, logo, carregamento, aparência Norden nos menus nativos e no CEF e telas antes estilizadas pelo Untarnished. No Character Menu, conferir abertura, navegação, título vanilla e aparência do menu.
- [ ] Digitar com o CEF focado e verificar B/H/E/X, poderes e pose da mochila. Comparar com o log de SkyInventory e anotar qualquer divergência dessa combinação de cliente antigo com gamemode atualizado.
- [ ] Conferir inventário, magia, favoritos e baús nativos em uso normal. Os cenários de ferido/travado, limite de largar e retorno do item recusado não validam as novas guardas nesta build.
- [ ] Em rodada futura com os binários novos, conferir forja (grau correto, receitas em memória, abertura da oficina na receita e criação somente pelo servidor), ficha (classe, ícone sobrenatural, facções Aetherius e conservação do título) e guardas C++.

## Achados da revisão que afetam a interpretação

- Forja **#1**, **#4**, **#9** e **#10**. O hook crítico impede a abertura da oficina. Bancada errada, falta de confirmação da bridge e possível ausência de restauração do catálogo também precisam de teste com a ponte completa.
- Ficha **#2**, **#7**, **#8**, **#12** e **#13**. Título padrão, numeração do estágio, envio após desconexão, validação do schema e limpeza de estado são limitações conhecidas da integração. O pass 4/4 cobre os adaptadores atuais.
- Inventário **#3**, **#5**, **#6** e **#11**. A janela do limitador, as guardas de ID/alvo e a cobertura do teste exigem o novo addon. O achado #5 aponta para código oficial chamado pelo addon atual, portanto este teste deve se restringir ao fluxo normal de jogo.
- **#14** é documental. Nenhum achado foi corrigido nesta montagem.

## Retomada do build C++ do servidor (28/11/2026)

A cópia de build usada foi `C:\Code\_deps\northstar-srv\aetherius-server-main`, com o overlay aplicado. `ActionListener.cpp` e `NorthstarItemGuardTest.cpp` nessa cópia têm os mesmos SHA-256 que os arquivos de `overlay/aetherius-server-main/`. O manifesto da cópia recebeu `builtin-baseline` `ba33ef1a2fb3c6519e819cd767bb8fd1677f1323`, igual ao commit de `C:\Code\_deps\vcpkg`; a pasta oficial e os repositórios GitHub não foram alterados.

Para remontar a cópia descartável:

```powershell
$repo = '%USERPROFILE%\orca\projects\AetheriusUI_Northstar'
$server = 'C:\Code\_deps\northstar-srv\aetherius-server-main'
Push-Location $repo
try { node tools/sync-overlay.mjs aplicar aetherius-server-main $server }
finally { Pop-Location }
```

Se o `vcpkg.json` copiado não tiver baseline, acrescente `"builtin-baseline": "ba33ef1a2fb3c6519e819cd767bb8fd1677f1323"` na cópia. Esse valor corresponde ao `HEAD` de `C:\Code\_deps\vcpkg` nesta execução.

Configure os caches no processo do PowerShell antes de executar vcpkg/CMake:

```powershell
$env:VCPKG_DOWNLOADS = 'C:\Code\_deps\vcpkg-downloads'
$env:VCPKG_DEFAULT_BINARY_CACHE = 'C:\Code\_deps\vcpkg-binary-cache'
$server = 'C:\Code\_deps\northstar-srv\aetherius-server-main'
$build = Join-Path $server 'build'
$toolchain = 'C:\Code\_deps\vcpkg\scripts\buildsystems\vcpkg.cmake'
```

O CMake inicial instalou os 62 pacotes do manifesto e encontrou `simdjson`; o log registra `All requested installations completed successfully in: 24 min`. Compilar com Visual Studio 17 2022 produziu `server_guest_lib.lib` e o objeto de `ActionListener.cpp`, mas a primeira linkedição do `unit.exe` falhou com seis `LNK2019` de símbolos `__std_*`: o vcpkg havia compilado Catch2 com MSVC 14.51/v145, enquanto o projeto usava MSVC 14.44/v143.

Para esta cópia, foi fixado `set(VCPKG_PLATFORM_TOOLSET "v143")` no início de `overlay_triplets/x64-windows-sp.cmake`. Catch2 foi reinstalado no `build/vcpkg_installed` com esse triplet; o cache binário de `_deps` forneceu o pacote compatível. A configuração final usou `-DVCPKG_MANIFEST_INSTALL=OFF` para manter as demais dependências já instaladas, e os alvos foram compilados novamente:

```powershell
$triplets = Join-Path $server 'overlay_triplets'
$installed = Join-Path $build 'vcpkg_installed'
& 'C:\Code\_deps\vcpkg\vcpkg.exe' remove 'catch2:x64-windows-sp' --classic `
  "--overlay-triplets=$triplets" "--x-install-root=$installed"
& 'C:\Code\_deps\vcpkg\vcpkg.exe' install 'catch2:x64-windows-sp' --classic `
  "--overlay-triplets=$triplets" "--x-install-root=$installed" --no-print-usage

& 'C:\Program Files\CMake\bin\cmake.exe' -S $server -B $build `
  -G 'Visual Studio 17 2022' -A x64 "-DCMAKE_TOOLCHAIN_FILE=$toolchain" `
  -DBUILD_UNIT_TESTS=ON -DBUILD_CLIENT=OFF -DBUILD_SKYRIM_PLATFORM=OFF `
  -DBUILD_SCRIPTS=OFF -DBUILD_GAMEMODE=OFF -DPREPARE_NEXUS_ARCHIVES=OFF `
  -DVCPKG_MANIFEST_INSTALL=OFF -DNO_CLEAN_AFTER_BUILD=ON
& 'C:\Program Files\CMake\bin\cmake.exe' --build $build --config Release `
  --target server_guest_lib unit --parallel 8

Push-Location $build
try { & '.\unit\Release\unit.exe' '[NorthstarItemGuard]' }
finally { Pop-Location }
```

O build final terminou com código **0**. O filtro `[NorthstarItemGuard]` iniciou os seis casos e terminou com código **42**: todos falharam durante a preparação com `PluginIndexMapping: unknown regular runtime slot 0x0`. A configuração não recebeu `SKYRIM_DIR`/`UNIT_DATA_DIR` e o runner indicou `Skipping tests with [espm] tag`; portanto, o binário compilou, mas os casos Northstar ainda precisam de dados de jogo para validar o fluxo. O log está em `C:\Code\_deps\northstar-server-test-NorthstarItemGuard.log`.

Logs de configuração/build ficam em `C:\Code\_deps\northstar-server-configure.log`, `northstar-server-build.log`, `northstar-server-reconfigure.log` e `northstar-server-build-final.log`; o log de reinstalação de Catch2 é `northstar-catch2-v143.log`.

O cache vcpkg antigo foi medido em `%USERPROFILE%\AppData\Local\vcpkg`: **11.260.643.015 bytes (10,487 GiB)** após esta execução. Na leitura inicial tinha 11.225.189.090 bytes (10,454 GiB); houve acréscimo de 35.453.925 bytes durante a retomada. Não foi feita limpeza desse diretório.

## Dados ESM, testes e instalação do addon C++ (28/11/2026)

O teste unitário não lê os plugins por uma variável de ambiente. `unit/TestUtils.cpp` usa a opção de configuração `UNIT_DATA_DIR`; quando ela está vazia, usa `SKYRIM_DIR/Data`. `unit/main.cpp` cria o `espm::Loader` com `Skyrim.esm`, `Update.esm`, `Dawnguard.esm`, `HearthFires.esm` e `Dragonborn.esm`, e desativa o filtro `[espm]` se não encontrar `Skyrim.esm`. A tentativa anterior retornou 42 com `PluginIndexMapping: unknown regular runtime slot 0x0` porque rodou sem os ESMs; ela não mediu o comportamento funcional dos casos.

Para manter a pasta do jogo em leitura, copiei esses cinco ESMs de `C:\Games\Steam\steamapps\common\Skyrim Special Edition\Data` para `C:\Code\_deps\northstar-srv\skyrim_data_files` (**363.401.747 bytes** no total). Os SHA-256 de origem e cópia coincidiram. Configurei a cópia do servidor com `-DUNIT_DATA_DIR=C:/Code/_deps/northstar-srv/skyrim_data_files` e mantive `VCPKG_DOWNLOADS` e `VCPKG_DEFAULT_BINARY_CACHE` em `C:\Code\_deps`. Procedimento de configuração e execução:

```powershell
$server = 'C:\Code\_deps\northstar-srv\aetherius-server-main'
$build = Join-Path $server 'build'
$toolchain = 'C:\Code\_deps\vcpkg\scripts\buildsystems\vcpkg.cmake'
$env:VCPKG_DOWNLOADS = 'C:\Code\_deps\vcpkg-downloads'
$env:VCPKG_DEFAULT_BINARY_CACHE = 'C:\Code\_deps\vcpkg-binary-cache'
& 'C:\Program Files\CMake\bin\cmake.exe' -S $server -B $build `
  -G 'Visual Studio 17 2022' -A x64 "-DCMAKE_TOOLCHAIN_FILE=$toolchain" `
  '-DUNIT_DATA_DIR=C:/Code/_deps/northstar-srv/skyrim_data_files' `
  -DBUILD_UNIT_TESTS=ON -DBUILD_CLIENT=OFF -DBUILD_SKYRIM_PLATFORM=OFF `
  -DBUILD_SCRIPTS=OFF -DBUILD_GAMEMODE=OFF -DPREPARE_NEXUS_ARCHIVES=OFF `
  -DVCPKG_MANIFEST_INSTALL=OFF -DNO_CLEAN_AFTER_BUILD=ON
& 'C:\Program Files\CMake\bin\cmake.exe' --build $build --config Release `
  --target server_guest_lib unit --parallel 8
Push-Location $build
try {
  & '.\unit\Release\unit.exe' '[NorthstarItemGuard]'
  & '.\unit\Release\unit.exe' '[DropItemTest]'
} finally { Pop-Location }
& 'C:\Program Files\CMake\bin\cmake.exe' --build $build --config Release `
  --target skymp5-server --parallel 8
```

Com os dados, o loader leu os cinco arquivos e os dois filtros passaram:

```text
[NorthstarItemGuard] — código 0; 6 casos, 27 asserções; All tests passed.
[DropItemTest]       — código 0; 1 caso, 12 asserções; All tests passed.
```

Logs: configuração em `C:\Code\_deps\northstar-server-reconfigure-data.log`, compilação dos testes em `C:\Code\_deps\northstar-server-build-unit-data.log`, addon em `C:\Code\_deps\northstar-server-build-addon.log`, e resultados em `C:\Code\_deps\northstar-server-test-NorthstarItemGuard-data.log` e `C:\Code\_deps\northstar-server-test-DropItemTest-data.log`. O alvo `skymp5-server` compilou com código 0 e gerou `C:\Code\_deps\northstar-srv\aetherius-server-main\build\dist\server\scam_native.node` (**12.108.288 bytes**). Antes da instalação, o addon anterior (**11.786.752 bytes**, SHA-256 `36D629EBA57E6DEC4D41586D2821E1D859378148093C692DB37EB2B4FB034EAB`) foi copiado e conferido em `C:\Code\_deps\northstar-srv\backups\server-local-20261128-104935\scam_native.node`. O addon Northstar foi instalado em `C:\Code\Aetherius - Servidor Local\runtime\server\scam_native.node`; o SHA-256 instalado é `42802AC1265DFAAEA98628305E018D5B583EB6F2132D795E710CF0B6828F1830`, igual ao artefato do build.

O processo foi parado e reiniciado. O smoke confirmou o processo vivo, `127.0.0.1:7777/UDP` e `Boot concluído: 5 ativos, 14 desativados, 0 com falha` em `C:\Code\Aetherius - Servidor Local\logs\server.stdout.log`; stderr contém apenas o aviso de depreciação `punycode`. Permanecem os avisos locais já conhecidos sobre defaults de `server-options.local.json` e a tabela `users` ausente do banco isolado.

## Stub da tabela `users` (28/11)
O whitelist (`whitelist.js` → `findSiteUser`) exige a tabela `users` do site. Sem ela, o login 900001 era expulso ("Conexão perdida"). O orquestrador criou no banco local (`northstar`, porta 55432) um stub mínimo de `users` (id, username, profile_id, role, ban/vip/whitelist, status) com a linha `profile_id 900001`, `role player`. Para desfazer: `DROP TABLE users;`. Para testar Staff ou Rei, ajuste `role` e o cargo na Casa dessa linha.

## Login por token e módulos de produção (28/11, Opus)
- O login offline (`gameData.profileId`) não cria a identidade oficial (`mp.aetheriusOfficialIdentity`). Sem ela, Profissões, forja, painel F7, Propriedades e sincronização de inventário falham com `IDENTITY_UNAVAILABLE`. Agora o teste usa o login por token, como em produção: há um stub da tabela `sessions` com o token `northstar-teste-900001`, e o cliente de teste usa `gameData.token` (backup `skymp5-client-settings.txt.bak-antes-token`).
- `users.role` do 900001 = `superadmin`, para testar o F7 e os fluxos de Staff.
- `servidor-local.ps1`: `AETHERIUS_PROFESSIONS_MODE=active`, o mesmo de produção (em `audit` o servidor não governa as bancadas e a forja vanilla abre com todas as receitas). Também foram ligados `ENABLE_SURVIVAL_SERVICE`, `ENABLE_RESIDENCES` e `ENABLE_REFINEMENT`. Backup em `servidor-local.ps1.bak-antes-active`.
- `GAMEPLAY_CORE_MODE_CLASSES/RACES/STANDING_STONES/LEVELING=active` (padrão `off`: sem isso a Classe recusa com `MODE_OR_STALE_BINDING`). Backup em `servidor-local.ps1.bak-antes-gc-modes`.
