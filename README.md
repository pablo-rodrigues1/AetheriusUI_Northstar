# AetheriusUI Northstar

Interface do servidor de roleplay **Aetherius** (Skyrim Together / SkyMP) com o visual do **Norden UI**, a fonte **Sovngarde** e textos em **pt-BR**. A Northstar segue a política **nativo primeiro**: inventário, magia, favoritos, baús, mapa, ficha do personagem e criação nas bancadas usam os menus do próprio jogo (SWF), e os painéis que precisam de lógica do servidor (Classe, Sobrenatural, Profissões, Grupo, Casas, Loja, painel adm) ficam no CEF do Skyrim Platform com o mesmo visual.

A Northstar **substitui** o [AetheriusUI_Core](https://github.com/pablo-rodrigues1/AetheriusUI_Core), que está obsoleto.

> **Estado (29/11/2026): versão 0.9.0.** Implementada e testada num servidor local; os próximos testes serão feitos no servidor oficial. Veja o [guia de integração](docs/INTEGRACAO.md).

## ⚠️ O mod único é obrigatório

A Northstar só funciona com o mod **"AETHERIUS - NORTHSTAR UI"** instalado no modpack (MO2). Ele reúne, num único mod, os arquivos de interface, a `AetheriusUIBridge.dll`, o renderer do CEF, o `skymp5-client.js` e os módulos CEF.

1. Baixe `AETHERIUS-NORTHSTAR-UI-0.9.0.zip` em [**Releases**](https://github.com/pablo-rodrigues1/AetheriusUI_Northstar/releases).
2. Confira o hash com o `SHA256SUMS.txt` do mesmo release.
3. No MO2, use **Instalar mod** com o zip e ative o mod no perfil, na posição indicada em [docs/MOD-UNICO.md](docs/MOD-UNICO.md).
4. Remova ou desative os mods que ele substitui (Meridian UI, Prisma UI, Untarnished Baseline e o antigo pacote do UI Core), conforme [docs/MODS.md](docs/MODS.md) e [docs/PERFIS-MO2.md](docs/PERFIS-MO2.md).

Os arquivos de terceiros dentro do mod são publicados **com autorização dos autores**. Créditos e links em [docs/LICENCAS-MOD-UNICO.md](docs/LICENCAS-MOD-UNICO.md) e [docs/MODS.md](docs/MODS.md).

## O que tem neste repositório

| Pasta | Conteúdo |
|---|---|
| [`Atualizacao_Northstar_e_Correcoes_28-11/`](Atualizacao_Northstar_e_Correcoes_28-11/README.md) | **Entrega para integração**: código completo (cliente, bridge SKSE, Skyrim Platform, servidor), patches contra o oficial v0.51.0, binários compilados com SHA-256, o mod único completo, SWFs e ícones próprios com as fontes, catálogos e configs, testes e auditoria de segredos e licenças. Comece pelo [README da pasta](Atualizacao_Northstar_e_Correcoes_28-11/README.md) e pelo [ARQUIVOS.md](Atualizacao_Northstar_e_Correcoes_28-11/ARQUIVOS.md). |
| [`docs/`](docs/) | Documentação técnica e de decisões de cada área (mapa, ficha, profissões, coleta, mod único, perfis do MO2, protocolo, integração). |
| [`docs/DESIGN.md`](docs/DESIGN.md) | **Guia de design** completo para replicar o padrão: filosofia, cores, tipografia, ícones, layout, componentes, estados, textos, entrada e acessibilidade, com antes e depois. |
| [`templates/`](templates/) | Template CEF mínimo, template SWF mínimo e o [checklist de conformidade](templates/CHECKLIST.md). |
| [`tools/`](tools/) | Scripts: montar o mod único (`build-mod.mjs`), montar a pasta de integração (`montar-integracao.mjs`), recolorir para o Norden, gerar a lista de receitas e prévias. |
| [`AGENTS.md`](AGENTS.md) | Instruções para qualquer IA criar uma interface no padrão Northstar. |

## Guias principais

- [Guia de integração](docs/INTEGRACAO.md): ordem de aplicação no servidor e no cliente oficiais, builds, flags, verificação por fase, checklist de testes, riscos e reversão.
- [Protocolo](docs/PROTOCOLO.md): bridge, eventos, pacotes cliente↔servidor e o contrato de autoridade do servidor.
- [Guia de design](docs/DESIGN.md) e [checklist](templates/CHECKLIST.md).
- [Mod único](docs/MOD-UNICO.md), [mods do pacote](docs/MODS.md) e [perfis do MO2](docs/PERFIS-MO2.md).

## Documentação do ecossistema

- Acervo de informações do Aetherius: [02-sistemas/northstar](https://github.com/pablo-rodrigues1/AETHERIUS-ACERVO-DE-INFORMACOES/blob/main/02-sistemas/northstar/README.md).
- Gameplay Core: [docs/ui-integration/NORTHSTAR.md](https://github.com/mercurius17/AetheriusGameplayCore/blob/main/docs/ui-integration/NORTHSTAR.md).

## Segurança

O servidor continua sendo a autoridade de itens, receitas, graus, materiais e permissões: a interface só exibe e envia intenções. Nenhum segredo, token ou configuração local está neste repositório; veja a [auditoria](Atualizacao_Northstar_e_Correcoes_28-11/AUDITORIA-SEGREDOS-E-LICENCAS.md).
