# Teste em lote da Northstar

## Iniciar

1. Execute `C:\Code\Aetherius - Servidor Local\iniciar-servidor-local.bat`. Aguarde a porta de jogo `127.0.0.1:7777/UDP` e a linha `[module-registry] Boot concluído` em `logs\server.stdout.log`. O HTTP local usa `127.0.0.1:3000`.
2. Abra `C:\Code\Aetherius UI - Northstar\SKSE_Northstar_Teste.lnk`. Ele chama `C:\modOrganizer\ModOrganizer.exe` com o perfil **AETHERIUS - NORTHSTAR TESTE** e o executável **SKSE**. Pelo MO2, selecione esse mesmo perfil e execute **SKSE**.
3. O cliente está configurado para entrar offline com o perfil descartável **900001**. Crie o personagem no primeiro acesso, reconecte e confira o ID no log local. Esse login dispensa conta do site.
4. Ao terminar, feche o jogo e execute `C:\Code\Aetherius - Servidor Local\parar-servidor-local.bat`.

## Preparação

- [x] Bridge completa, renderer CEF 108 e `skymp5-client.js` da base CEF com overlay. Os 289 arquivos do manifesto `ui-core-manifest.json` conferiram por SHA-256. Pacote local de desenvolvimento sem assinatura.
- [x] Gamemode e gameplay do overlay instalados no runtime local. O mapa usa Casas, habilitado no script de inicialização. O governador de profissões iniciou em modo `audit`.
- [x] Testar com o addon C++ compilado com o overlay. `[NorthstarItemGuard]` (6 casos/27 asserções) e `[DropItemTest]` (1 caso/12 asserções) passaram; o backup do addon anterior está em `C:\Code\_deps\northstar-srv\backups\server-local-20261128-104935`. O `scam_native.node` novo foi instalado no runtime local e o servidor reiniciado; smoke em `logs\server.stdout.log`: `127.0.0.1:7777/UDP`, `Boot concluído: 5 ativos, 14 desativados, 0 com falha`. O bundle TypeScript executado continua sendo o da release v0.51.0; o build CMake emitiu o bundle no diretório de build, mas a instalação desta etapa foi somente do addon C++.
- [x] `node tools/build-mod.mjs` gerou o mod único com 1.428 arquivos e quatro plugins, incluindo Wheeler na posição 10.
- [x] Perfil **AETHERIUS - NORTHSTAR TESTE** com as três caixas Northstar e os 446 plugins da preparação local.

## Ordem e arquivos vencedores

As três primeiras entradas do `modlist.txt` estão em ordem decrescente de prioridade. **AETHERIUS - UI CORE**, **AETHERIUS - SKYRIM PLATFORM CEF** e **AETHERIUS - SERVIDOR LOCAL** fornecem as dependências com prioridade menor. Meridian UI, sua caixa de compatibilidade, Prisma UI e Untarnished Baseline já estavam fora da lista ativa do perfil e seguem desativados, assim como os mods-fonte individuais do mod único.

| Caixa do MO2 | Arquivos vencedores confirmados pelo houseCARL |
|---|---|
| AETHERIUS - NORTHSTAR UI | `Interface/{tweenmenu,charactersheet,inventorymenu,magicmenu,favoritesmenu,map,loadingmenu,startmenu}.swf`, `Interface/fontconfig.txt` e `Interface/fonts_sovngarde.swf` |
| AETHERIUS - NORTHSTAR CLIENT TESTE | `Platform/Plugins/skymp5-client-settings.txt` e `Platform/UI/aetheriusui/theme.css`. Os 17 CSS de teste foram conferidos contra o pacote CEF. |
| AETHERIUS - NORTHSTAR UI CORE CEF TESTE | `SKSE/Plugins/AetheriusUIBridge.dll`, `SKSE/Plugins/SkyrimPlatform.ini`, `Platform/Distribution/RuntimeDependencies/SkyrimPlatformCEF.exe.hidden`, `Platform/Plugins/skymp5-client.js`, `Platform/UI/{index.html,aetherius-host.js}`, `Platform/UI/aetheriusui/{index.html,isolation.html}` e `Platform/UI/fonts/Sovngarde-Bold.ttf` |
| AETHERIUS - SKYRIM PLATFORM CEF | `SKSE/Plugins/SkyrimPlatform.dll` e `Interface/controls/pc/controlmap.txt`, com `Tween Menu 0x0f` |

O renderer novo vence o arquivo homônimo de **AETHERIUS - SKYRIM PLATFORM CEF** e o de `Data`. O houseCARL resolveu o perfil de teste por uma cópia de `ModOrganizer.ini` apontada para os diretórios reais de mods, perfis e overwrite. A varredura encontrou os arquivos soltos listados e as BSAs dos plugins. As BSAs base ficaram fora por falta de `sResourceArchiveList`. A instância original foi reativada após a conferência.

## Smoke do servidor

O smoke inicial do lote (28/11/2026, 10:13) ficou registrado em `C:\Code\Aetherius - Servidor Local\logs\northstar-teste-em-lote.stdout.log` e `northstar-teste-em-lote.stderr.log`; usou o addon da release v0.51.0. O processo 3940 abriu `127.0.0.1:7777/UDP`.

```text
[2026-11-28 10:13:21.937] [console] [info] [professions] Governador registrado em modo audit; executores de mundo: prontos.
[2026-11-28 10:13:22.162] [console] [info] [sky-houses] Ativo: Casas, cargos, guarda e tesouro; 0/9 bancos ligados
[2026-11-28 10:13:22.173] [console] [info] [module-registry] Boot concluído: 5 ativos, 14 desativados, 0 com falha
```

O log também registra defaults de `server-options.local.json`, depreciação de `punycode` e carteira de diademas indisponível pela ausência da tabela `users` do site no banco isolado. O smoke confirmou o boot e a porta. A sessão de jogo e as ações administrativas autenticadas seguem pendentes. Os fluxos de Staff S+ exigem a identidade oficial e um painel com permissão de escrita. Para testar declaração de guerra, é preciso provisionar o Rei no ambiente autenticado de teste.

Após instalar o addon C++ do overlay, o servidor foi reiniciado às 10:50 (processo 22012). `C:\Code\Aetherius - Servidor Local\logs\server.stdout.log` confirma `127.0.0.1:7777/UDP` e `Boot concluído: 5 ativos, 14 desativados, 0 com falha`; `server.stderr.log` contém o aviso de depreciação `punycode`.

## Checklist em jogo

- [ ] Conectar, criar personagem e reconectar como **900001**.
- [ ] **Mapa político.** Abrir Domínios, conferir cores, Zona Vermelha e anúncio na HUD. Validar anexação, desanexação e encerramento de guerra com a Staff S+. Validar declaração de guerra como Rei em **TAB → Casas → Território**.
- [ ] **Classe e Sobrenatural.** Comparar com `preview-out/limpo2-*` e conferir altura da janela, fonte e cliques.
- [ ] **CEF.** Conferir foco e bloqueio de movimento, incluindo SkyParkour, DMK, BFCO e gamepad. Verificar HUD e loading nos iframes, ausência do atalho LB+Start e preview vanilla de itens.
- [ ] **Ficha.** Conferir abertura, atualização, saída do personagem e reconexão com o servidor rodando.
- [ ] **TAB.** Abre Tween. Conferir Personagem → Character Menu, Classe, Grupo, Casas, Profissões, Propriedades, Loja, Sobrenatural, Itens, Magia, Mapa, Missões e Habilidades.
- [ ] **Atalhos.** I/P/Q abrem um menu por tecla. Conferir `Tween Menu 0x0f` no controlmap vencedor.
- [ ] **Foco e mochila.** Digitar na UI sem disparar B/H/E/X nem poderes. Conferir a pose da mochila.
- [ ] **Visual.** Conferir fonte Sovngarde, pt-BR, logo e carregamento Aetherius, visual Norden nos menus CEF e telas antes estilizadas pelo Untarnished.
- [ ] **Inventário.** Com o addon Northstar, conferir que o jogador ferido ou travado fica impedido de largar, guardar e pegar itens. Conferir o limite de largadas e o retorno do item recusado à tela.
- [ ] **Forja nativa do Ferreiro.** Conferir receitas filtradas pelo grau e criadas em memória. **Criar** abre a oficina CEF na receita selecionada. Conferir que o servidor cria o item.
- [ ] **Character Menu.** Conferir classe Aetherius, ícone sobrenatural, facções Aetherius com ícones C5 e título preservado.

### Wheeler

O mod único fornece `SKSE/Plugins/wheeler.dll`, `SKSE/Plugins/dmenu.dll` e `SKSE/Plugins/wheeler/Styles.ini`, com `SlowTimeScale = 1.000000`. As caixas avulsas Wheeler - Northstar, dMenu, dMenu NG, Wheeler - Quick Action Wheel Of Skyrim, Wheeler CTD-Fix e Dragonborn Reskin - Wheeler estão desativadas no perfil.

- [ ] Confirmar o carregamento de `wheeler.dll` e `AetheriusUIBridge.dll` no log do SKSE. Conferir o reskin e a escala de tempo ao abrir e fechar.
- [ ] Editar a roda em Inventário e Magia. Conferir armas, armadura, munição, tocha, pergaminhos, magias, poderes, gritos, comida, poções e venenos, inclusive a observação das ações pelo servidor.
- [ ] Com a roda aberta, remover do servidor uma magia, o último consumível e uma instância de equipamento. Após sincronizar o inventário, tentar ativar com os botões principal, secundário e especial. A roda deve indicar indisponibilidade e ignorar a ação.
- [ ] Com teclado e controle, testar chat, CEF e Tween antes e durante a abertura. Incluir Tween junto de Inventário e conferir que o inventário volta a aparecer quando a roda é forçada a fechar.
- [ ] Criar layouts diferentes em dois personagens. Trocar, deslogar, relogar e reiniciar o jogo. Conferir os JSONs individuais em `Documents\My Games\Skyrim Special Edition\Aetherius\wheeler`. Testar o mesmo save local com ambos os personagens.
- [ ] Testar um JSON com FormID ausente, tipo divergente e plugin leve. Testar arquivo inválido e arquivo acima de 256 KiB. Testar também sem identidade do servidor e sem bridge. A roda deve ficar bloqueada nesses dois últimos casos.
- [ ] Com a roda aberta, abrir a ficha `CharacterSheet` ou focar a busca do SkyUI. Verificar o fechamento e tentar reabrir com a caixa de texto ativa.
- [ ] Carregar um JSON que aponte para uma magia ou item alquímico sem efeito válido. Conferir que a entrada é ignorada e que as demais carregam.
- [ ] Conferir o fundo, os ícones Dragonborn e o log `po3_KeywordItemDistributor.log` após iniciar o jogo.


## Problemas encontrados

### Tela cinza após finalizar a criação

O HUD passa a ser exibido quando o RaceSexMenu fecha. O documento do HUD declara `color-scheme: dark` em `Platform/UI/aetheriusui/styles.css:2`. O elemento iframe criado em `client/aetherius-host.js:162–164` antes usava o esquema padrão. Quando os esquemas do iframe e do documento interno divergem, o Chromium pinta o canvas do documento com uma cor de fundo opaca. Como o HUD ocupa a tela inteira, esse plano ocultava o mundo quando o CEF ficava visível. [CSS Color Adjustment, W3C](https://www.w3.org/TR/css-color-adjust-1/#color-scheme-effect).

O host agora alinha os esquemas de cada iframe ao seu documento. O smoke com o renderer **CEF 108** e o HUD do pacote leu `#121212` antes da correção e a cor do fundo de teste, `#107fe7`, depois. Os testes do host passaram 7/7. O JavaScript e o manifesto foram reinstalados na caixa **AETHERIUS - NORTHSTAR UI CORE CEF TESTE**, com SHA-256 dos 289 arquivos conferido. O backup dos dois arquivos está em `C:\modOrganizer\_backup-northstar-chargen-gray-screen` e usa os mesmos caminhos relativos ao mod. A correção não exigiu recompilar binários nem reiniciar o servidor.

1. Abra o perfil **AETHERIUS - NORTHSTAR TESTE** e entre com **900001**. Como o personagem já foi criado, confira se o mundo e o HUD aparecem juntos depois do login. Abra e feche o console e confira se o mundo continua visível.
2. Com um personagem descartável novo, ou com o editor de aparência do painel quando disponível, finalize o editor e espere a reconexão automática. Confirme que o mundo continua visível com o HUD ativo e que o console pode ser aberto e fechado sem voltar a tela cinza.
3. Se a tela voltar, registre o horário local, tire uma captura com o console fechado e outra com o console aberto, e copie `skyrim-platform.log`, `AetheriusUIBridge.log` e `skse64.log` de `%USERPROFILE%\Documents\My Games\Skyrim Special Edition\SKSE`, além de `C:\Code\Aetherius - Servidor Local\logs\server.stdout.log`.

### Reconectar durante a criação

No teste das 11:39 de 28/11, a whitelist expulsou o perfil **900001** duas vezes porque faltava a tabela `users` no banco local. O stub local resolveu os kicks e o acesso seguinte passou na whitelist. O relato de perda de input ao clicar **Reconectar** com o editor ainda aberto fica como pendência conhecida. A linha vazia `JsEngine::JsEngine() - JavaScript error:` vem de um log incondicional de inicialização em `JsEngine.cpp:174–178` e também apareceu na sessão que completou a criação, seguida de `Script executed`.

## Restaurar

Para voltar à versão anterior à revisão do reskin, restaure o mod único e a camada-fonte do Wheeler do backup `C:\modOrganizer\_backup-northstar-20261128-105541-wheeler-reskin-review`. Retire as pastas atuais antes de copiar as anteriores para remover também os arquivos que entraram na revisão.

Para reverter a integração por personagem, feche o jogo e o MO2 e pare o servidor local. Restaure as caixas
`AETHERIUS - NORTHSTAR UI` e `AETHERIUS - NORTHSTAR UI CORE CEF TESTE` de
`C:\modOrganizer\_backup-northstar-20261128-104039-wheeler-integration\Mods`. O backup também contém
a DLL-fonte anterior e o `modlist.txt` do perfil. Restaure `character-sheet.cjs` do
`C:\Code\Aetherius - Servidor Local\_backup-northstar-20261128-104039-wheeler-integration` em
`runtime\server\gamemode\northstar` do servidor local.

Para desfazer apenas a instalação do Wheeler, feche o jogo e o MO2, mova a caixa `AETHERIUS - NORTHSTAR UI` para fora de `C:\modOrganizer\Mods` e recoloque a caixa e o `modlist.txt` salvos em `C:\modOrganizer\_backup-northstar-20261128-101643-wheeler`, seguindo os caminhos relativos `Mods` e `profiles` do backup.

1. Feche o jogo e o MO2 e pare o servidor local.
2. O backup do MO2 está em `C:\modOrganizer\_backup-northstar-20261128-101048`. Restaure o `modlist.txt` de `profiles\AETHERIUS - NORTHSTAR TESTE` desse backup para o diretório homônimo em `C:\modOrganizer\profiles`.
3. Mova para fora de `C:\modOrganizer\Mods` as caixas `AETHERIUS - NORTHSTAR UI`, `AETHERIUS - NORTHSTAR CLIENT TESTE` e `AETHERIUS - NORTHSTAR UI CORE CEF TESTE`. Copie de volta as duas primeiras a partir de `Mods` dentro do backup. A caixa CEF foi criada para esta rodada.
4. O backup do servidor está em `C:\Code\Aetherius - Servidor Local\_backup-northstar-20261128-101110`. Restaure `servidor-local.ps1` e, para cada linha de `changes.csv`, devolva o arquivo salvo ao mesmo caminho relativo quando `Existed=True`. Quando `Existed=False`, mova o arquivo novo para fora do runtime ou da cópia de código. O manifesto cobre os arquivos de código e runtime. O banco, o estado gerado durante os testes e os logs de cada rodada têm vida própria.
