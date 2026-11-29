#pragma once

namespace Aetherius::ProfessionsNative
{
    // Northstar (27/11): ponte das profissões. O servidor manda o catálogo da profissão do jogador (até o
    // grau dele) para uma bancada CreateObject identificada pela keyword do COBJ; o skymp5-client
    // repassa em mod events (AetheriusProfessions.Catalog e
    // .CatalogDone). Enquanto o Crafting Menu daquela bancada estiver aberto:
    // - as receitas do catálogo aparecem nele (COBJ vanilla sem as condições de perk, ou COBJ criado em
    //   memória para os itens sem receita nativa); as outras receitas da bancada somem;
    // - "Criar" não fabrica nada: vira AetheriusProfessions.Selected {profession, recipeId} e o menu fecha;
    //   o cliente abre a oficina CEF com a receita, e o servidor valida tudo no craftingWorkshopBegin.
    // A bridge vincula a escolha à bancada do catálogo e restaura os COBJs ao fechar o menu
    // ou se a abertura expirar. Chamar no kDataLoaded.
    bool WorkshopActive();
    void EndWorkshop();
    void Install();
}
