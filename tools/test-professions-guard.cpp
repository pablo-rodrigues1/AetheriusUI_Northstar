#include "../overlay/aetherius-client-main/client/ui-core/native/src/professions_guard.h"
#include <string_view>
using namespace Aetherius::ProfessionsNative;
static_assert(SuppressCraftingMenu(true, true));
static_assert(!SuppressCraftingMenu(false, true));
static_assert(!SuppressCraftingMenu(true, false));
static_assert(ConsumeCraftCallback(true, 0, false));
static_assert(ConsumeCraftCallback(false, 1, false));
static_assert(!ConsumeCraftCallback(false, 1, true));
static_assert(!ConsumeCraftCallback(false, 0, false));

constexpr auto tanningRack = "Skyrim.esm|07866A";
constexpr auto cookpot = "Skyrim.esm|0A5CB3";
constexpr auto oven = "HearthFires.esm|0117F7";
constexpr auto mill = "Skyrim.esm|09C6DE";

constexpr bool CanSelect(std::string_view requested, std::string_view opened, bool createsObjects = true)
{
    return MatchesCatalogBench(createsObjects, requested == opened);
}

static_assert(CanSelect(tanningRack, tanningRack));
static_assert(CanSelect(cookpot, cookpot));
static_assert(CanSelect(oven, oven));
static_assert(CanSelect(mill, mill));
static_assert(ConsumeCraftCallback(false, 2, CanSelect(tanningRack, cookpot)));
static_assert(ConsumeCraftCallback(false, 3, CanSelect(cookpot, tanningRack)));
static_assert(ConsumeCraftCallback(false, 4, CanSelect(cookpot, cookpot, false)));
static_assert(!ConsumeCraftCallback(false, 2, CanSelect(tanningRack, tanningRack)));
static_assert(!ConsumeCraftCallback(false, 3, CanSelect(cookpot, cookpot)));
static_assert(ConsumeCraftCallback(true, 2, CanSelect(tanningRack, tanningRack)));
static_assert(ConsumeCraftCallback(true, 3, CanSelect(cookpot, cookpot)));
int main() {}
