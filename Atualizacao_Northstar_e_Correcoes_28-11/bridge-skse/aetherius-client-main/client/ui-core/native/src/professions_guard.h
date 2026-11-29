#pragma once
#include <cstdint>
namespace Aetherius::ProfessionsNative {
    constexpr bool SuppressCraftingMenu(bool workshop, bool focused) { return workshop && focused; }
    constexpr bool MatchesCatalogBench(bool createsObjects, bool hasCatalogKeyword) {
        return createsObjects && hasCatalogKeyword;
    }
    constexpr bool ConsumeCraftCallback(bool workshop, std::uint64_t generation, bool canSelect) {
        return workshop || (generation != 0 && !canSelect);
    }
}
