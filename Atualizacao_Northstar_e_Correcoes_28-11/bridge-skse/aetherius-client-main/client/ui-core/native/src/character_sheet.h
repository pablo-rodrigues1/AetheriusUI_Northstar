#pragma once

namespace Aetherius::CharacterSheet
{
    // Northstar (27/11): ficha da Aetherius no Character Menu SE (menu "CharacterSheet").
    // Ao abrir, avisa o cliente (AetheriusCharacter.Open); a ficha do servidor chega em
    // AetheriusCharacter.Sheet e é escrita por cima do que o mod calculou: classe escolhida, condição
    // sobrenatural e facções da Aetherius no topo da aba Facções. Só exibição. Chamar no kDataLoaded.
    void Install();
}
