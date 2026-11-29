#include "MpChangeForms.h"
#include "TestUtils.hpp"
#include <catch2/catch_all.hpp>

#include "MpObjectReference.h"
#include "PartOne.h"
#include <stdexcept>

PartOne& GetPartOne();

// Northstar (27/11): guarda das ações de item vindas dos menus nativos (ActionListener.cpp).
namespace {
constexpr uint32_t kIronDagger = 0x0001397E;
constexpr uint32_t kGuardActor = 0xfffe2700;
constexpr uint32_t kRateLimitActor = 0xfffe2701;
constexpr uint32_t kMissingTarget = 0xfffe2702;
constexpr uint32_t kMissingBase = 0xfffe2703;

bool SentSetInventory(PartOne& partOne)
{
  for (auto& m : partOne.Messages()) {
    if (m.j.contains("t") && m.j["t"] == MsgType::SetInventory) return true;
  }
  return false;
}

MpActor& PrepareActor(PartOne& partOne, uint32_t count,
                      uint32_t actorId = kGuardActor)
{
  DoConnect(partOne, 0);
  partOne.CreateActor(actorId, { 1, 2, 3 }, 0, 0x3c);
  partOne.SetUserActor(0, actorId);
  MpActor& ac = partOne.worldState.GetFormAt<MpActor>(actorId);
  ac.RemoveAllItems();
  ac.AddItem(kIronDagger, count);
  partOne.Tick();
  partOne.Messages().clear();
  return ac;
}

void Drop(PartOne& partOne, uint32_t count, uint32_t baseId = kIronDagger)
{
  DoMessage(partOne, 0,
            nlohmann::json{ { "t", MsgType::DropItem },
                            { "baseId", baseId },
                            { "count", count } });
}

void Transfer(PartOne& partOne, MsgType type)
{
  DoMessage(partOne, 0, { { "t", type },
                          { "baseId", kIronDagger },
                          { "count", 1 },
                          { "target", kMissingTarget } });
}
}

TEST_CASE("Northstar: ferido (SkyDeath) não larga item e recebe o inventário real",
          "[NorthstarItemGuard]")
{
  auto& partOne = GetPartOne();
  MpActor& ac = PrepareActor(partOne, 1);
  ac.SetPropertyValueDump("skyDeath", R"({"phase":"DOWNED"})", false, false);
  partOne.Messages().clear();

  Drop(partOne, 1);
  partOne.Tick();

  REQUIRE(ac.GetInventory().GetItemCount(kIronDagger) == 1);
  REQUIRE(SentSetInventory(partOne));

  ac.SetPropertyValueDump("skyDeath", R"({"phase":"ALIVE"})", false, false);
  partOne.DestroyActor(kGuardActor);
  DoDisconnect(partOne, 0);
}

TEST_CASE("Northstar: inventário travado (SkySocial) não larga item",
          "[NorthstarItemGuard]")
{
  auto& partOne = GetPartOne();
  MpActor& ac = PrepareActor(partOne, 1);
  ac.SetPropertyValueDump("skySocialInventoryLocked", "true", false, false);
  partOne.Messages().clear();

  Drop(partOne, 1);
  partOne.Tick();

  REQUIRE(ac.GetInventory().GetItemCount(kIronDagger) == 1);
  REQUIRE(SentSetInventory(partOne));

  ac.SetPropertyValueDump("skySocialInventoryLocked", "false", false, false);
  partOne.DestroyActor(kGuardActor);
  DoDisconnect(partOne, 0);
}

TEST_CASE("Northstar: largar mais do que tem não cria item e ressincroniza",
          "[NorthstarItemGuard]")
{
  auto& partOne = GetPartOne();
  MpActor& ac = PrepareActor(partOne, 1);

  REQUIRE_NOTHROW(Drop(partOne, 5));
  partOne.Tick();

  REQUIRE(ac.GetInventory().GetItemCount(kIronDagger) == 1);
  REQUIRE(SentSetInventory(partOne));

  partOne.DestroyActor(kGuardActor);
  DoDisconnect(partOne, 0);
}

TEST_CASE("Northstar: no máximo 20 itens largados por segundo",
          "[NorthstarItemGuard]")
{
  auto& partOne = GetPartOne();
  MpActor& ac = PrepareActor(partOne, 30, kRateLimitActor);

  for (int i = 0; i < 20; ++i) {
    Drop(partOne, 1);
  }
  partOne.Tick();
  REQUIRE(ac.GetInventory().GetItemCount(kIronDagger) == 10);

  partOne.Messages().clear();
  Drop(partOne, 1);
  partOne.Tick();
  REQUIRE(SentSetInventory(partOne));

  partOne.Messages().clear();
  for (int i = 0; i < 4; ++i) {
    Drop(partOne, 1);
  }
  partOne.Tick();
  REQUIRE(ac.GetInventory().GetItemCount(kIronDagger) == 10);
  REQUIRE_FALSE(SentSetInventory(partOne));

  partOne.DestroyActor(kRateLimitActor);
  DoDisconnect(partOne, 0);
}

TEST_CASE("Northstar: largar item sem record ressincroniza sem consumir",
          "[NorthstarItemGuard]")
{
  auto& partOne = GetPartOne();
  MpActor& ac = PrepareActor(partOne, 1);
  ac.AddItem(kMissingBase, 1);
  partOne.Tick();
  partOne.Messages().clear();
  REQUIRE(ac.GetInventory().GetItemCount(kMissingBase) == 1);

  REQUIRE_NOTHROW(Drop(partOne, 1, kMissingBase));
  partOne.Tick();
  REQUIRE(ac.GetInventory().GetItemCount(kMissingBase) == 1);
  REQUIRE(SentSetInventory(partOne));

  partOne.DestroyActor(kGuardActor);
  DoDisconnect(partOne, 0);
}

TEST_CASE("Northstar: guardar ou pegar ressincroniza quando a ação é recusada",
          "[NorthstarItemGuard]")
{
  auto& partOne = GetPartOne();
  MpActor& ac = PrepareActor(partOne, 1);
  const auto type = GENERATE(MsgType::PutItem, MsgType::TakeItem);

  ac.SetPropertyValueDump("skySocialInventoryLocked", "true", false, false);
  partOne.Messages().clear();
  REQUIRE_NOTHROW(Transfer(partOne, type));
  partOne.Tick();
  REQUIRE(ac.GetInventory().GetItemCount(kIronDagger) == 1);
  REQUIRE(SentSetInventory(partOne));

  ac.SetPropertyValueDump("skySocialInventoryLocked", "false", false, false);
  partOne.Messages().clear();
  REQUIRE_THROWS_AS(Transfer(partOne, type), std::runtime_error);
  partOne.Tick();
  REQUIRE(ac.GetInventory().GetItemCount(kIronDagger) == 1);
  REQUIRE(SentSetInventory(partOne));

  partOne.DestroyActor(kGuardActor);
  DoDisconnect(partOne, 0);
}
