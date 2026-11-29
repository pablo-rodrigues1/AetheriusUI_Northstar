# Template SWF mínimo (Scaleform, ActionScript 2)

Menu nativo de exemplo no padrão Northstar: painel único quase preto com filete de 1 px, título em caixa alta, losango de grau, lista com seleção no estilo Norden, linha de retorno com o motivo do servidor e fonte Sovngarde via `$EverywhereFont`. Leia antes o [guia de design](../../docs/DESIGN.md), principalmente [Filosofia](../../docs/design/01-filosofia.md) (quando usar SWF) e [Componentes 6.14](../../docs/design/06-componentes.md#614-equivalência-no-swf).

O repositório **não traz binários**: o `.swf` é gerado na sua máquina a partir destes fontes.

| Arquivo | O que é |
|---|---|
| `scripts/frame_1/DoAction.as` | Código AS2 do quadro 1 (desenho, textos, lista, API chamada pela bridge) |
| `make-base-swf.py` | Gera um SWF 8 vazio (palco 1280×720, 30 qps) com um `DoAction` no quadro 1, byte a byte, sem depender de arquivos de terceiros |

## Pré-requisitos

- Python 3.8+.
- [JPEXS Free Flash Decompiler (FFDec)](https://github.com/jindrapetrik/jpexs-decompiler), versão 20 ou mais nova (testado com 26.5.0), e Java 8+.

## Build

```sh
cd templates/swf-minimo
python make-base-swf.py build/base.swf
java -jar <pasta-do-ffdec>/ffdec-cli.jar -importScript build/base.swf build/northstar_exemplo.swf scripts
```

No Windows também funciona `ffdec-cli.exe -importScript …`. O FFDec compila o `.as` e troca o `DoAction` do quadro 1. Saída esperada: um `northstar_exemplo.swf` de ~4 KB.

Conferência (decompila de volta e mostra o script):

```sh
java -jar <pasta-do-ffdec>/ffdec-cli.jar -export script build/check build/northstar_exemplo.swf
```

O arquivo `build/check/scripts/frame_1/DoAction.as` deve ter o mesmo código (as cores aparecem em decimal). Acentos (`Enviando…`, `disponível`) precisam sair intactos: salve o `.as` em UTF-8.

Coloque o SWF em `Interface/northstar_exemplo.swf` do seu mod (ou em `mod-src/Interface/` para entrar no mod único). Adicione `build/` ao `.gitignore`: o SWF gerado não é versionado.

### Por que script de quadro e não classe AS2

O `-importScript` substitui scripts que já existem no SWF. Um script de quadro é o caminho mais simples a partir de um SWF vazio. Para menus maiores, organize o código em várias funções no mesmo quadro, ou parta de um SWF que já tenha classes (`__Packages/...`) e edite-as com `-importScript` no mesmo caminho exportado pelo `-export script`.

### Editando um SWF de outro mod

Para mudar um SWF existente (ex.: o `lvlWidget.swf` do STB, o `faction_icons.swf` do Character Menu SE):

1. `-export script` para obter os `.as` com os caminhos certos.
2. Edite só o necessário e guarde o `.as` legível no repositório (como `mod-src-src/stb-widget/lvlWidget.as`).
3. `-importScript original.swf novo.swf pasta-scripts`.
4. Exporte de novo e compare: apenas o script alterado pode mudar.
5. Respeite a licença do mod original. O SWF alterado vai para o mod único, **não** para este repositório.

## API do menu (chamada pela bridge)

| Função AS2 | Quem chama | Efeito |
|---|---|---|
| `SetData(kicker, titulo, numeral, itens)` | bridge, com dados do servidor | `itens` = `"id|Nome|Detalhe;id|Nome|Detalhe"`. Monta a lista e seleciona o primeiro. |
| `SetFeedback(texto, ehErro)` | bridge, com a resposta do servidor | Mostra a mensagem do servidor (vermelho se erro) e libera novo envio. |
| `MoveSelection(delta)` | bridge (setas, D-pad) | Move a seleção (−1/+1). |
| `Confirm()` | bridge (Enter, botão A) ou clique | Envia `skse.SendModEvent("NorthstarExemplo_Confirm", id, 0)` e mostra "Enviando…". |

O menu nunca altera estado de jogo. A intenção vai à bridge → cliente → servidor; o resultado volta por `SetFeedback`.

## Lado SKSE (referência)

Trecho em C++ com CommonLibSSE-NG mostrando como a bridge registra e abre o menu, envia dados e recebe a intenção. **É uma referência para adaptar**, não um plugin completo: integre à sua bridge, compile e teste em jogo. Os padrões (`Invoke` em thread de UI, `ModCallbackEvent`) são os mesmos usados em `ui-core/native/src/character_sheet.cpp`.

```cpp
class NorthstarExemploMenu final : public RE::IMenu
{
public:
    static constexpr const char* MENU_NAME = "NorthstarExemploMenu";
    static constexpr const char* FILE_NAME = "northstar_exemplo";   // Interface/northstar_exemplo.swf

    NorthstarExemploMenu()
    {
        RE::BSScaleformManager::GetSingleton()->LoadMovieEx(this, FILE_NAME, [](RE::GFxMovieDef*) {});
        depthPriority = 3;
        menuFlags.set(RE::UI_MENU_FLAGS::kPausesGame, RE::UI_MENU_FLAGS::kUsesCursor,
                      RE::UI_MENU_FLAGS::kUsesMenuContext);
        inputContext = Context::kMenuMode;
    }

    static RE::IMenu* Create() { return new NorthstarExemploMenu(); }
};

// No kDataLoaded:
RE::UI::GetSingleton()->Register(NorthstarExemploMenu::MENU_NAME, NorthstarExemploMenu::Create);

// Abrir (ex.: ao receber o evento do botão do TAB):
RE::UIMessageQueue::GetSingleton()->AddMessage(NorthstarExemploMenu::MENU_NAME, RE::UI_MESSAGE_TYPE::kShow, nullptr);

// Enviar dados do servidor (sempre na thread de UI):
void ApplySnapshot(std::string kicker, std::string title, std::string numeral, std::string items)
{
    SKSE::GetTaskInterface()->AddUITask([=]() {
        auto menu = RE::UI::GetSingleton()->GetMenu(NorthstarExemploMenu::MENU_NAME);
        if (!menu || !menu->uiMovie) return;                  // fechou antes da resposta
        RE::GFxValue args[4]{ kicker.c_str(), title.c_str(), numeral.c_str(), items.c_str() };
        menu->uiMovie->Invoke("_root.SetData", nullptr, args, 4);
    });
}

// Receber a intenção do SWF:
class ExemploSink final : public RE::BSTEventSink<SKSE::ModCallbackEvent>
{
    RE::BSEventNotifyControl ProcessEvent(const SKSE::ModCallbackEvent* e,
                                          RE::BSTEventSource<SKSE::ModCallbackEvent>*) override
    {
        if (e && e->eventName == "NorthstarExemplo_Confirm") {
            // Repasse e->strArg ao cliente/servidor. NÃO crie item nem altere estado aqui.
        }
        return RE::BSEventNotifyControl::kContinue;
    }
};
// SKSE::GetModCallbackEventSource()->AddEventSink(new ExemploSink());
```

Teclado/controle: no `ProcessMessage`/handler de entrada do menu, traduza ↑/↓ em `_root.MoveSelection(-1|1)`, Enter/A em `_root.Confirm()` e ESC/B em fechar o menu (`kHide`).

## Botão no TAB

Crie `Interface/tweenoptions/northstar-exemplo.json` (ver [Ícones 4.1](../../docs/design/04-icones.md#41-botões-do-tab-tween-menu-overhaul--tweenmenuswf-do-norden)):

```json
{ "skseName": "NorthstarExemploMenu", "menuName": "EXEMPLO", "icon": "aetherius_exemplo", "priority": 70, "category": "bottom" }
```

O quadro `aetherius_exemplo` precisa existir no `tweenmenu.swf` do mod único; crie-o como descrito em [Novo ícone no TAB](../../docs/design/04-icones.md#novo-ícone-no-tab).

## Conferência visual

Sem o jogo, o SWF não roda o script (a exportação de quadro do FFDec mostra o palco vazio). Confira em jogo: painel centralizado, filete visível, textos em Sovngarde (se aparecer outra fonte, falta `embedFonts` ou o `fontconfig.txt` do mod único), seleção contornada, acentos corretos. Depois passe pelo [checklist](../CHECKLIST.md).
