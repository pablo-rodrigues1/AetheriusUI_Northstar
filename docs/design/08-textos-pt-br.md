# 8. Textos em pt-BR

[← Estados](07-estados.md) · [Índice](../DESIGN.md) · [Entrada e acessibilidade →](09-entrada-e-acessibilidade.md)

Toda a interface é em **português do Brasil**, inclusive textos nativos (traduções do SkyUI, Character Menu, Map Menu Extension e Show Player In Menus em `i18n/pt-BR/`) e rótulos do TAB.

## 8.1 Tom

- **Direto e curto.** Diga o que é e o que fazer. "Prepare todos os requisitos para começar."
- **Segunda pessoa implícita, sem "você" em excesso.** "Consultando sua Casa…", "Selecione um jogador".
- **Imersivo nos títulos e descrições, técnico nas mensagens.** A classe pode ter um lema ("Entre mundos e véus"); o erro diz exatamente o que falta.
- **Sem jargão de desenvolvedor** visível ao jogador: nada de "snapshot", "payload", "timeout", "CEF", "bridge". Use "dados", "pedido", "tempo esgotado", "atualizar".
- **Sem culpar o jogador.** "Faltam 2 Pano de linho." em vez de "Você não tem os itens".
- **Sem ponto de exclamação** e sem emoji.

## 8.2 Maiúsculas

| Onde | Regra | Exemplo |
|---|---|---|
| Título do workspace, rótulos do TAB | MAIÚSCULAS | CLASSE, PROFISSÕES, SOBRENATURAL |
| Sobretítulos, títulos de seção, rótulos pequenos | MAIÚSCULAS | REQUISITOS, RESULTADO, ESTÁGIO 02 / 06 |
| Botão principal | MAIÚSCULAS ou caixa de frase, consistente na tela | APLICAR ATRIBUTOS · Iniciar Fabricação |
| Botões secundários, links, campos, mensagens | Caixa de frase | Voltar às cidades, Motivo da alteração |
| Nomes próprios de itens, magias, receitas, classes | Como no jogo/servidor | Espada de Ferro, Invocar Lobo Espectral |
| Graus | Inicial maiúscula | Novato, Aprendiz, Adepto, Especialista, Mestre |

Acentos sempre, inclusive em maiúsculas (MISSÕES, ATENÇÃO). Nunca "TIER 1" com algarismo arábico se o padrão é romano: `TIER I`.

## 8.3 Glossário

| Use | Não use | Observação |
|---|---|---|
| Itens | Inventário (no botão do TAB) | O menu é o inventário; o botão diz ITENS |
| Magia | Feitiços (no TAB) | No grimório da classe, "feitiços" é aceito em texto corrido |
| Missões | Quests | — |
| Personagem | Character | Abre a ficha |
| Classe | Class | — |
| Grupo | Party | Raid = "grupo de raide" quando necessário |
| Casa / Casas | House | **Casa** é família nobre |
| Propriedade(s) | Residência no botão | **Propriedade** é imóvel do jogador |
| Profissão, grau | Tier (em texto corrido) | O selo visual `TIER I` é mantido nas oficinas |
| Bancada, oficina | Workbench, workshop | Bancada = objeto do mundo; oficina = tela do minijogo |
| Materiais de criação, Ferramentas necessárias, Preparação | Ingredientes (exceto culinária) | — |
| Fabricação / Criar | Craft | — |
| Atualizar | Refresh, Recarregar | — |
| Voltar / Fechar | Back / Close | ESC volta, TAB fecha |
| Staff | Admin (para o jogador) | Painel F7 |
| Diademas | Coins | Moeda da Loja |
| Indisponível | Unavailable, N/D | — |

Nomes de lugares seguem a versão oficial do jogo em inglês quando não há tradução consagrada na comunidade (Whiterun, Solitude, Haafingar).

## 8.4 Números, datas e unidades

- Milhar com ponto, decimal com vírgula: `3.480 / 5.200 XP`, `2,5 s`.
- Frações de progresso com espaços: `8 / 3`, `02 / 06`.
- Horário 24 h com fuso quando for do servidor: `Renova às 06:00 BRT`.
- Data `dd/mm/aaaa`: `01/11/2026`.
- Percentual com espaço fino ou sem espaço, consistente na tela: `+10%`.
- Contagens com plural correto ("1 disciplina", "2 disciplinas"); evite "disciplina(s)" em telas novas.

## 8.5 Mensagens do servidor

- O servidor envia o texto já em pt-BR. O cliente exibe sem reescrever.
- Formato: frase completa, ponto final, motivo + quando possível o próximo passo. "A sessão da oficina expirou. Interaja novamente com a bancada."
- Quantidades no motivo: "Faltam 2 Pano de linho." (número antes do item).
- Ao criar um código de erro novo no servidor, registre também a mensagem pt-BR correspondente.

## 8.6 Traduções nativas (SWF)

- Arquivos UTF-8 em `i18n/pt-BR/` no formato `$CHAVE<TAB>texto`. O `tools/build-mod.mjs` grava em `Interface/translations/` como UTF-16 LE com BOM e CRLF e confere se todas as chaves foram traduzidas.
- O jogo roda com `sLanguage` padrão (inglês); por isso os arquivos `*_english.txt` levam o texto em pt-BR.
- Toda chave nova num SWF próprio vai para o `i18n` correspondente; nunca escreva texto fixo em inglês no `.as`.
