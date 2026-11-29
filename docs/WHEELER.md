# Wheeler na Northstar

O patch parte do fork [ZombiesYard/wheeler](https://github.com/ZombiesYard/wheeler), commit
`e8f98c112dd64d3f0bc626fe06da0f4547d4c113`. O diff, a licença e os créditos do fork estão em
[mod-src-src/wheeler](../mod-src-src/wheeler/). A cópia de build fica em
`C:\Code\_deps\wheeler-northstar`.

## Ativação

Os três caminhos de ativação verificam a disponibilidade atual antes de chamar a ação do item.
Armas e armaduras verificam a instância. Poções, comida, venenos e outros itens exigem quantidade
positiva. Feitiços e poderes usam `HasSpell`. Gritos usam `HasShout`. O Wheeler ignora a ação indisponível e o desenho
consulta o inventário atualizado no quadro seguinte.

As ações usam o equipamento nativo. A sincronização e a decisão final sobre itens e magias cabem ao
servidor. O teste em jogo deve conferir `UpdateEquipment` e `OnEquip`, inclusive recusas.

## Persistência

O cliente pede `charactersheet:wheelerIdentity` para o ator atual. O gamemode devolve a `characterKey`
do mesmo `identity.lookup` do Gameplay Core usado pela ficha. O cliente confere o ator e o identificador
da requisição e limpa a identidade na troca ou desconexão. O IPC `AetheriusHostIn` leva a identidade
e o estado de foco à bridge. O export `AetheriusUIBridge_GetWheelerStateV1` devolve uma leitura sincronizada
da identidade, geração e permissão de abrir a roda.

O JSON fica em `Documents\My Games\Skyrim Special Edition\Aetherius\wheeler\<id>.json`, usando a
pasta Documentos resolvida pelo Windows. O nome é a codificação hexadecimal da chave estável completa.
Por exemplo, `profile:900001` usa `70726f66696c653a393030303031.json`. Na troca ou no logout, o Wheeler
grava o layout anterior, limpa a roda e carrega o arquivo do novo personagem. Também grava ao fechar
a roda. Sem identidade ativa, a roda fica vazia e bloqueada. O co-save do SKSE é ignorado.

A gravação substitui o arquivo por meio de um temporário no mesmo diretório. O carregamento aceita até
256 KiB e resolve cada item pelo plugin de origem e FormID local, inclusive ESL. Entradas com tipos
incompatíveis ou forms ausentes são descartadas, assim como magias e itens alquímicos sem um efeito
válido. Forms dinâmicos sem plugin ficam restritos à sessão.
Um arquivo com estrutura inválida carrega rodas vazias padrão. A ativação de equipamento exige
que o ID da instância em uso ainda exista no inventário.

## Foco e menus

O cliente publica `sp.storage.aetheriusUiFocused` e o foco do navegador do Skyrim Platform, que
abrange digitação no chat CEF. O Wheeler bloqueia abertura e fecha a roda quando aparece foco, quando
vence o sinal da bridge, quando abre Tween, CharacterSheet ou outro menu conflitante, ou quando
`ControlMap::textEntryCount` indica que uma caixa de texto está ativa. Inventário e Magia permitem
edição se estiverem livres de focos e menus conflitantes. Sem a bridge, o Wheeler fica bloqueado.

## Pacote e teste

A camada Wheeler inclui dMenu, dMenu NG, Wheeler, CTD-Fix e Dragonborn Reskin. A revisão incorporou
568 arquivos de `C:\modOrganizer\Mods\Dragonborn Reskin - Wheeler` por cima do Wheeler base. A única
edição nos arquivos do reskin foi `SlowTimeScale = 1.000000` no `Styles.ini`. Os arquivos de recursos e
os sete `DBWR_*_KID.ini` foram conferidos byte a byte. O jogo recebe `wheeler.dll` pelo mod
único e recebe `AetheriusUIBridge.dll` e `skymp5-client.js` pela caixa CEF de teste. O servidor precisa
do `character-sheet.cjs` do overlay para responder à consulta de identidade.

Use o [teste em lote](TESTE-EM-LOTE.md#wheeler) para conferir o carregamento e o comportamento em jogo.

## Build local de 28/11/2026

| Verificação | Resultado |
|---|---|
| Wheeler Release x64 | `C:\Code\_deps\build-wheeler-northstar\src\Release\wheeler.dll` (2.047.488 bytes). Log `C:\Code\_deps\wheeler-build-reskin-review.log`. Os três exports SKSE foram conferidos. O fork não tem alvos CTest. |
| Bridge Release x64 | `C:\Code\_deps\build-bridge-northstar\dist\Release\Data\SKSE\Plugins\AetheriusUIBridge.dll` (1.057.280 bytes). Log `C:\Code\_deps\bridge-wheeler-build.log`. CTest 3/3 e export Wheeler conferido. |
| Cliente | Webpack compilou `skymp5-client.js` (3.038.434 bytes). Log `C:\Code\_deps\client-wheeler-build.log`. Host CEF 6/6. A suíte legada teve 183/190 com as mesmas sete falhas do oficial puro em Teleport2, BrowserService, PTT e F6. |
| Gamemode | Ficha e roteador 15/15, incluindo o contrato de identidade do Wheeler. |
| Perfil de teste | Mod único com 1.428 arquivos e 21 conflitos de conteúdo. O houseCARL confirmou o vencedor dos 691 recursos do Wheeler, do Styles.ini, da DLL e dos sete INIs do KID no perfil de teste. |

O gamemode de identidade foi instalado no servidor local de teste, com cópia anterior em
`C:\Code\Aetherius - Servidor Local\_backup-northstar-20261128-104039-wheeler-integration`.
O backup das caixas e do perfil está em `C:\modOrganizer\_backup-northstar-20261128-104039-wheeler-integration`.
O carregamento no SKSE 1.6.1170 e o comportamento em jogo seguem no checklist.

## Revisão do reskin

- [Styles.ini, linha 4](../mod-src/Wheeler%20-%20Northstar/SKSE/Plugins/wheeler/Styles.ini#L4) aplica apenas `SlowTimeScale = 1.000000`. As opções `UseGeometricPrimitiveForBackgroundTexture` e `BlurOnOpen` têm o valor `false` do reskin.
- [Patch, linhas 752 e 774](../mod-src-src/wheeler/northstar.patch#L752) bloqueia texto em edição e usa o nome de menu `CharacterSheet`.
- [Patch, linhas 514 e 548](../mod-src-src/wheeler/northstar.patch#L514) rejeita SPEL/ALCH sem `GetCostliestEffectItem()` ou `baseEffect` ao restaurar o JSON.

`po3_KeywordItemDistributor.dll` vence pela caixa **Keyword Item Distributor (KID)**, habilitada no
perfil de teste. A validação estática dos sete INIs encontrou 326 regras. No original, a regra da
flecha élfica em `DBWR_AMMO_KID.ini:14` usa `Weapon`, mas o houseCARL resolveu o FormID como
`Ammunition`. Em `DBWR_ARMR_KID.ini:21`, dois filtros do Book Of Shadows omitem o separador usado
entre FormID e plugin. `DBWR_WEAP_KID.ini:46` contém um rótulo sem comentário, e a linha 218 contém
um EditorID com espaços cuja correspondência ainda precisa ser verificada em jogo. Os INIs
instalados mantêm o conteúdo original. A aplicação das keywords será visível no log do KID após
abrir o jogo.

Backup da reinstalação do reskin em
`C:\modOrganizer\_backup-northstar-20261128-105541-wheeler-reskin-review`.
