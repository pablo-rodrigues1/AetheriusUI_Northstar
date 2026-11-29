#include <algorithm>
#include <cmath>
#include <charconv>
#include <cstring> // AETHERIUS DMG-4: memcmp/memcpy
#include "ActionListener.h"
#include "formulas/TES5DamageFormula.h"
#include "aetherius_combat/NpcObservation.h"
#include "aetherius_combat/ClientCombatReport.h"
#include "AnimationSystem.h"
#include "ConditionsEvaluator.h"
#include "ConsoleCommands.h"
#include "aetherius_security/SecurityEvent.h"
#include "CropRegeneration.h"
#include "Exceptions.h"
#include "GetBaseActorValues.h"
#include "HitData.h"
#include "MathUtils.h"
#include "MovementValidation.h"
#include "MpObjectReference.h"
#include "MsgType.h"
#include "Overloaded.h"
#include "WorldState.h"
#include "libespm/IterateFields.h" // AETHERIUS DMG-4
#include "gamemode_events/AetheriusHitEvent.h"
#include "aetherius_combat/CombatProbe.h" // AETHERIUS DS-0b: dev-only, inert unless installed
#include "aetherius_diag/NpcGroundDiag.h" // Aetherius (25/11): diagnóstico temporário do N1
#include "gamemode_events/CustomEvent.h"
#include "gamemode_events/EatItemEvent.h"
#include "gamemode_events/UpdateAppearanceAttemptEvent.h"
#include "gamemode_events/UpdateEquipmentAttemptEvent.h"
#include "script_objects/EspmGameObject.h"
#include <fmt/format.h>
#include <fmt/ranges.h>
#include <spdlog/spdlog.h>
#include <chrono>
#include <deque>
#include <unordered_map>
#include <unordered_set>

#include "CustomPacketMessage.h"
#include "HostStartMessage.h"
#include "HostStopMessage.h"
#include "SpSnippet.h"
#include "TeleportMessage.h"
#include "UpdateAnimVariablesMessage.h"
#include "UpdateEquipmentMessage.h"

namespace {
constexpr uint32_t kGrip = 0x33ead6, kWard = 0x473f48;
constexpr auto kLordLease = std::chrono::seconds(1);
constexpr auto kLordRenewInterval = std::chrono::milliseconds(150);

uint32_t ParseLordCastNumber(const std::string& text)
{
  if (text.empty() || text.size() > 10) return 0;
  uint32_t value = 0;
  const char* end = text.data() + text.size();
  const auto result = std::from_chars(text.data(), end, value);
  return result.ec == std::errc{} && result.ptr == end ? value : 0;
}
constexpr auto kGripPullInterval = std::chrono::milliseconds(250);
constexpr float kGripReach = 600.f;
constexpr float kGripDrainRadius = 160.f;
constexpr float kGripStop = 112.f;
constexpr float kGripStep = 80.f;

bool IsAetheriusInvulnerable(const MpObjectReference& target);

bool IsCotvSpell(const WorldState& world, uint32_t id, uint32_t local)
{
  if ((id & 0xffffff) != local) return false;
  const auto& mapping = world.pluginIndexMapping;
  const auto index = mapping.GetEspmFileIndex(id);
  return index != PluginIndexMapping::kInvalidFileIndex &&
    index == mapping.GetEspmFileIndexByFilename("Curse of the Vampire.esp");
}

uint32_t LordSession(const MpActor& actor)
{
  if (!actor.IsVampireLordRace() || actor.IsDead() || actor.IsDisabled())
    return 0;
  const auto value = nlohmann::json::parse(
    actor.GetDynamicFields().GetValueDump("aetheriusVampireLord"), nullptr, false);
  if (!value.is_object() || value.value("phase", std::string{}) != "lord")
    return 0;
  const auto seq = value.find("seq");
  return seq != value.end() && seq->is_number_unsigned() ? seq->get<uint32_t>() : 0;
}

bool EquippedInHand(const MpActor& actor, const SpellCastData& cast)
{
  const auto eq = actor.GetEquipment();
  if (cast.castingSource == SpellType::Left)
    return eq.leftSpell == cast.spell;
  if (cast.castingSource == SpellType::Right)
    return eq.rightSpell == cast.spell;
  return false;
}

bool GripCanReach(const MpActor& caster, const MpActor& target)
{
  if (target.IsCreatedAsPlayer() || target.GetUserId() != Networking::InvalidUserId ||
      target.IsDead() || target.IsDisabled() || IsAetheriusInvulnerable(target) ||
      target.GetCellOrWorld() != caster.GetCellOrWorld()) return false;
  const auto offset = target.GetPos() - caster.GetPos();
  return std::abs(offset[2]) <= 96.f &&
    offset.SqrLength() <= kGripReach * kGripReach;
}

// DS-0d: copies fixed scalar state only; no lookup/loading/maximum calculation.
void ProbeRejectedHit(WorldState& world, const HitData& hit, const char* reason,
                      const MpActor* aggressor, const MpObjectReference* target)
{
  if (auto* probe = aetherius::combat::ActiveCombatProbe()) {
    probe->RecordRejection(reason, aggressor ? aggressor->GetFormId() : hit.aggressor,
      target ? target->GetFormId() : hit.target, hit.source, hit.projectile,
      probe->CaptureState(aggressor, world), probe->CaptureState(target, world),
      aetherius::combat::CombatProbeNowMs(),
      std::string_view(reason) == "WEAPON_NOT_EQUIPPED" ? aggressor : nullptr);
  }
}

bool ProbeHitPermission(bool allowed, WorldState& world, const HitData& hit,
                        const char* reason, const MpActor* aggressor,
                        const MpObjectReference* target)
{
  if (!allowed) ProbeRejectedHit(world, hit, reason, aggressor, target);
  return allowed;
}

// Aetherius SkyDeath: fase gravada pelo gamemode (systems/skydeath). Ferido,
// espírito ou morto não equipa, atira, conjura, fabrica nem usa console.
bool SkyDeathBlocksActions(MpActor* actor)
{
  if (!actor) {
    return false;
  }
  const auto state = nlohmann::json::parse(
    actor->GetDynamicFields().GetValueDump("skyDeath"), nullptr, false);
  if (!state.is_object()) {
    return false;
  }
  const auto phase = state.value("phase", std::string("ALIVE"));
  return phase == "GHOST" || phase == "DOWNED" || phase == "DEAD";
}

// Aetherius SkyDeath: golpe aceito (anfitrião, origem e distância já conferidos).
// O gamemode decide se ele segue: no ferido, o golpe final o leva ao cemitério.
bool SkyDeathAllowsHit(MpActor* aggressor, MpObjectReference* target)
{
  CustomEvent finishingHit(target->GetFormId(), "onSkyDeathHit",
                           "[" + std::to_string(aggressor->GetFormId()) + "]");
  return finishingHit.Fire(target->GetParent());
}

// Aetherius SkySocial: inventário travado enquanto o diário de trocas/roubos se recupera.
bool SkySocialInventoryLocked(MpActor* actor)
{
  if (!actor) {
    return false;
  }
  const auto professionLocked = nlohmann::json::parse(
    actor->GetDynamicFields().GetValueDump("aetheriusProfessionInventoryLocked"), nullptr, false);
  if (professionLocked.is_boolean() && professionLocked.get<bool>()) return true;
  const auto locked = nlohmann::json::parse(
    actor->GetDynamicFields().GetValueDump("skySocialInventoryLocked"), nullptr,
    false);
  return locked.is_boolean() && locked.get<bool>();
}

// Northstar (27/11): guarda das ações de item que vêm dos menus nativos (largar, guardar, pegar).
// O menu do jogo já moveu o item no cliente antes de o servidor responder; toda recusa reenvia o
// inventário real ao jogador (senão o item fica "fantasma" na tela) e vai ao log de segurança.
namespace {
constexpr size_t kItemActionsPerSecond = 20;
constexpr auto kItemActionWindow = std::chrono::seconds(1);
struct ItemActionWindow
{
  std::deque<std::chrono::steady_clock::time_point> accepted;
  std::chrono::steady_clock::time_point lastOverflowReport =
    std::chrono::steady_clock::time_point::min();
};
std::unordered_map<uint32_t, ItemActionWindow> g_itemActionTimes;

// A janela móvel conta apenas as ações admitidas pelo limitador.
bool ItemActionRateLimited(uint32_t actorId, bool& firstOverflow)
{
  const auto now = std::chrono::steady_clock::now();
  auto& window = g_itemActionTimes[actorId];
  while (!window.accepted.empty() &&
         now - window.accepted.front() >= kItemActionWindow) {
    window.accepted.pop_front();
  }
  firstOverflow = false;
  if (window.accepted.size() >= kItemActionsPerSecond) {
    firstOverflow = window.lastOverflowReport <= now - kItemActionWindow;
    if (firstOverflow) window.lastOverflowReport = now;
    return true;
  }
  window.accepted.push_back(now);
  if (g_itemActionTimes.size() > 4096) {
    std::erase_if(g_itemActionTimes, [&](const auto& kv) {
      const auto& old = kv.second;
      return old.lastOverflowReport <= now - kItemActionWindow &&
             (old.accepted.empty() || now - old.accepted.back() >= kItemActionWindow);
    });
  }
  return false;
}

// report=false (flood além da 1ª recusa da janela): nem log nem reenvio, para o flood não virar
// tráfego de inventário multiplicado; o inventário já foi reenviado na 1ª recusa.
void RejectItemAction(MpActor* actor, const char* action, const char* reason,
                      uint32_t baseId, uint32_t count, uint32_t target, bool report,
                      bool resync = true)
{
  if (!actor) return;
  if (report) {
    aetherius::security::Report(actor->GetParent(), actor->GetFormId(),
                                "item.rejected",
                                { { "action", action },
                                  { "reason", reason },
                                  { "baseId", baseId },
                                  { "count", count },
                                  { "target", target } });
  }
  if (resync) actor->SendInventoryUpdate();
}

// Ferido/espírito/morto (SkyDeath), inventário travado (SkySocial, profissão) ou flood.
// Devolve o motivo da recusa, ou nullptr se a ação pode seguir. O limite de frequência vale só
// para largar (cada item largado cria um objeto no mundo): o "pegar tudo" do baú nativo manda um
// TakeItem por tipo de item de uma vez, e pegar/guardar já exigem ocupar o baú e ter a quantidade.
const char* ItemActionBlockReason(MpActor* actor, bool& report, bool rateLimited)
{
  report = true;
  if (SkyDeathBlocksActions(actor)) return "skydeath";
  if (SkySocialInventoryLocked(actor)) return "inventory_locked";
  bool firstOverflow = false;
  if (rateLimited && ItemActionRateLimited(actor->GetFormId(), firstOverflow)) {
    report = firstOverflow;
    return "rate_limited";
  }
  return nullptr;
}
}

// Aetherius SkySocial: golpe em alguém do mesmo grupo é recusado antes dos scripts,
// dos efeitos e do golpe final do SkyDeath.
bool SkySocialAllowsHit(WorldState& worldState, MpActor* aggressor,
                        MpObjectReference* target, uint32_t source)
{
  CustomEvent socialHit(aggressor->GetFormId(), "onSkySocialHit",
                        "[" + std::to_string(target->GetFormId()) + "," +
                          std::to_string(source) + "]");
  return socialHit.Fire(&worldState);
}
}

namespace FormIdCasts {
uint32_t LongToNormal(uint64_t longFormId)
{
  return static_cast<uint32_t>(longFormId % 0x100000000);
}
}

MpActor* ActionListener::SendToNeighbours(uint32_t idx,
                                          Networking::UserId userId,
                                          Networking::PacketData data,
                                          size_t length, bool reliable)
{
  MpActor* myActor = partOne.serverState.ActorByUser(userId);
  // The old behavior is doing nothing in that case. This is covered by tests
  if (!myActor) {
    spdlog::warn("SendToNeighbours - No actor assigned to user");
    return nullptr;
  }

  MpForm* form = partOne.worldState.LookupFormByIdx(idx);
  MpActor* actor = form ? form->AsActor() : nullptr;
  if (!actor) {
    spdlog::error("SendToNeighbours - Target actor doesn't exist");
    return nullptr;
  }

  if (idx != myActor->GetIdx()) {
    // Possible fix for "players link to each other" bug
    // See also PartOne::SetUserActor
    Networking::UserId actorsOwningUserId =
      partOne.serverState.UserByActor(actor);
    if (actorsOwningUserId != Networking::InvalidUserId) {
      spdlog::error("SendToNeighbours - No permission to update actor {:x} "
                    "(already owned by user {})",
                    actor->GetFormId(), actorsOwningUserId);
      partOne.SendHostStop(userId, *actor);

      partOne.worldState.hosters.erase(actor->GetFormId());
      return nullptr;
    }

    auto it = partOne.worldState.hosters.find(actor->GetFormId());
    if (it == partOne.worldState.hosters.end() ||
        it->second != myActor->GetFormId()) {
      if (idx == 0) {
        spdlog::warn("SendToNeighbours - idx=0, <Message>::ReadJson or "
                     "similar is probably incorrect");
      }
      spdlog::error(
        "SendToNeighbours - No permission to update actor {:x} (not a hoster)",
        actor->GetFormId());
      partOne.SendHostStop(userId, *actor);
      return nullptr;
    }
  }

  for (auto listener : actor->GetActorListeners()) {
    auto targetuserId = partOne.serverState.UserByActor(listener);
    if (targetuserId != Networking::InvalidUserId) {
      partOne.GetSendTarget().Send(targetuserId, data, length, reliable);
    }
  }

  return actor;
}

MpActor* ActionListener::SendToNeighbours(uint32_t idx,
                                          const RawMessageData& rawMsgData,
                                          bool reliable)
{
  return SendToNeighbours(idx, rawMsgData.userId, rawMsgData.unparsed,
                          rawMsgData.unparsedLength, reliable);
}

void ActionListener::OnCustomPacket(const RawMessageData& rawMsgData,
                                    const CustomPacketMessage& msg)
{
  simdjson::dom::parser parser;
  auto content = parser.parse(msg.contentJsonDump).value();
  auto channel = content["channel"].get_string();
  if (!channel.error() && channel.value() == "aetherius.npc.observation") {
    OnNpcObservation(rawMsgData, msg.contentJsonDump); return;
  }
  if (!channel.error() && channel.value() == "aetherius.npc.observation.unavailable") {
    OnNpcObservationUnavailable(rawMsgData, msg.contentJsonDump); return;
  }
  for (auto& listener : partOne.GetListeners()) {
    listener->OnCustomPacket(rawMsgData.userId, content);
  }
}

void ActionListener::OnUpdateMovement(const RawMessageData& rawMsgData,
                                      const UpdateMovementMessage& msg)
{
  // Validate the Bat Form window against the owning player's normal movement
  // before SendToNeighbours broadcasts its raw packet.
  const auto userId = rawMsgData.userId;
  auto* owner = partOne.serverState.ActorByUser(userId);
  if (owner && owner->GetIdx() == msg.idx && owner->GetBatDashGuardToken()) {
    const auto& pluginIndices = owner->GetParent()->pluginIndexMapping;
    const auto& currentCell = owner->GetCellOrWorld();
    const auto place = msg.data.worldOrCell == currentCell.ToFormId(pluginIndices)
      ? currentCell : FormDesc{};
    const auto result = owner->CheckBatDashMovement(
      { msg.data.pos[0], msg.data.pos[1], msg.data.pos[2] }, place);
    if (result != MpActor::BatDashMovement::Allow) {
      if (result == MpActor::BatDashMovement::CorrectOwner) {
        const float inf = std::numeric_limits<float>::infinity();
        spdlog::info("[supernatural-power] bat dash bound rejected actor={:x}",
                     owner->GetFormId());
        MovementValidation::Validate(
          partOne, owner->GetPos(), owner->GetAngle(), owner->GetCellOrWorld(),
          { inf, inf, inf }, currentCell, userId, owner, pluginIndices);
      }
      return;
    }
  }

  if (!gripTargets.empty()) {
    auto* form = partOne.worldState.LookupFormByIdx(msg.idx);
    if (auto* target = form ? form->AsActor() : nullptr;
        target && HoldsGripTarget(*target)) {
      const auto hoster = partOne.worldState.hosters.find(target->GetFormId());
      auto* userActor = partOne.serverState.ActorByUser(userId);
      auto& lastUpdates = partOne.worldState.lastMovUpdateByIdx;
      if (userActor && hoster != partOne.worldState.hosters.end() &&
          hoster->second == userActor->GetFormId() && msg.idx < lastUpdates.size())
        lastUpdates[msg.idx] = std::chrono::system_clock::now();
      return;
    }
  }
  auto actor = SendToNeighbours(msg.idx, rawMsgData);
  if (actor) {
    bool teleportFlag = actor->GetTeleportFlag();
    actor->SetTeleportFlag(false);

    static const NiPoint3 kInfinityPos = {
      std::numeric_limits<float>::infinity(),
      std::numeric_limits<float>::infinity(),
      std::numeric_limits<float>::infinity()
    };

    auto& pluginIndexMapping = actor->GetParent()->pluginIndexMapping;

    const auto& currentPos = actor->GetPos();
    const auto& currentRot = actor->GetAngle();
    const auto& currentCellOrWorld = actor->GetCellOrWorld();

    if (!MovementValidation::Validate(
          partOne, currentPos, currentRot, currentCellOrWorld,
          teleportFlag
            ? kInfinityPos
            : NiPoint3{ msg.data.pos[0], msg.data.pos[1], msg.data.pos[2] },
          FormDesc::FromFormId(msg.data.worldOrCell, pluginIndexMapping),
          rawMsgData.userId, actor, pluginIndexMapping, &npcMovementCorrections,
          MovementValidation::NpcCorrections::Clock::now(), teleportFlag)) {
      if (auto* probe = aetherius::combat::ActiveCombatProbe()) {
        probe->RecordMovementAttempt(*actor, msg.data.pos, msg.data.worldOrCell, false, aetherius::combat::CombatProbeNowMs());
      }
      return;
    }

    if (!msg.data.isBlocking) {
      actor->IncreaseBlockCount();
    } else {
      actor->ResetBlockCount();
    }

    // Aetherius (25/11): diagnóstico temporário do N1 (NPC atravessando o chão). Só NPC hospedado;
    // registra o host quando a altura enviada salta >256 em <1 s. Lê, não muda nada.
    if (auto& npcDiag = aetherius::diag::NpcGroundDiag::Get(); npcDiag.Enabled()) {
      const auto hoster = partOne.worldState.hosters.find(actor->GetFormId());
      if (hoster != partOne.worldState.hosters.end() && !teleportFlag) {
        auto* hosterActor = partOne.serverState.ActorByUser(rawMsgData.userId);
        const auto& lastUpdates = partOne.worldState.lastMovUpdateByIdx;
        const bool hasLast = msg.idx < lastUpdates.size() && lastUpdates[msg.idx].has_value();
        npcDiag.OnHostedNpcMovement(
          actor->GetFormId(), actor->GetBaseId(), hoster->second, rawMsgData.userId,
          hosterActor ? hosterActor->GetProfileId() : -1, currentPos[2], msg.data.pos.data(),
          msg.data.worldOrCell, msg.data.runMode, msg.data.isInJumpState,
          hasLast ? *lastUpdates[msg.idx] : std::chrono::system_clock::time_point{}, hasLast);
      }
    }
    actor->SetPos(
      NiPoint3{ msg.data.pos[0], msg.data.pos[1], msg.data.pos[2] },
      SetPosMode::CalledByUpdateMovement);
    if (auto* probe = aetherius::combat::ActiveCombatProbe()) {
      probe->RecordMovementAttempt(*actor, msg.data.pos, msg.data.worldOrCell, true, aetherius::combat::CombatProbeNowMs());
      probe->RecordMovement(*actor, partOne.worldState, aetherius::combat::CombatProbeNowMs());
    }
    actor->SetAngle(
      NiPoint3{ msg.data.rot[0], msg.data.rot[1], msg.data.rot[2] },
      SetAngleMode::CalledByUpdateMovement);
    actor->SetAnimationVariableBool(
      AnimationVariableBool::kVariable_bInJumpState, msg.data.isInJumpState);
    actor->SetAnimationVariableBool(
      AnimationVariableBool::kVariable__skymp_isWeapDrawn,
      msg.data.isWeapDrawn);
    actor->SetAnimationVariableBool(
      AnimationVariableBool::kVariable_IsBlocking, msg.data.isBlocking);
    actor->SetAnimationVariableBool(
      AnimationVariableBool::kVariable_IsSneaking, msg.data.isSneaking);

    if (actor->GetBlockCount() == 5) {
      actor->SetIsBlockActive(false);
      actor->ResetBlockCount();
    }

    if (msg.data.runMode != "Standing") {
      actor->SetLastAnimEvent(std::nullopt);
    }

    if (partOne.worldState.lastMovUpdateByIdx.size() <= msg.idx) {
      auto newSize = static_cast<size_t>(msg.idx) + 1;
      partOne.worldState.lastMovUpdateByIdx.resize(newSize);
    }
    partOne.worldState.lastMovUpdateByIdx[msg.idx] =
      std::chrono::system_clock::now();
  }
}

void ActionListener::OnUpdateAnimation(const RawMessageData& rawMsgData,
                                       const UpdateAnimationMessage& msg)
{
  MpActor* myActor = partOne.serverState.ActorByUser(rawMsgData.userId);
  if (!myActor) {
    return;
  }

  auto targetActor = SendToNeighbours(msg.idx, rawMsgData);

  if (!targetActor) {
    return;
  }

  // AETHERIUS DS-0b: every animation the host accepted (own or hosted actor).
  if (auto* probe = aetherius::combat::ActiveCombatProbe()) {
    probe->RecordAnimation(targetActor->GetFormId(), msg.data.animEventName,
                           aetherius::combat::CombatProbeNowMs());
  }

  // DS-5b: SendToNeighbours already verified own actor or current hoster.
  targetActor->RecordCombatAnimation(msg.data,myActor->GetFormId());

  // Only process animation system and set last anim event for player's actor
  if (targetActor != myActor) {
    return;
  }

  partOne.animationSystem.Process(targetActor, msg.data);
  targetActor->SetLastAnimEvent(msg.data);
}

void ActionListener::OnUpdateAppearance(const RawMessageData& rawMsgData,
                                        const UpdateAppearanceMessage& msg)
{
  MpActor* actor = partOne.serverState.ActorByUser(rawMsgData.userId);
  if (!actor || !msg.data.has_value()) {
    return;
  }

  const bool isAllowed = actor->IsRaceMenuOpen();
  auto acceptedAppearance = msg.data.value();

  if (isAllowed) {
    // Re-editing a character is not a rename operation. Resolve the name from
    // the server's current appearance before persistence, events or broadcast.
    // Initial character creation (no prior appearance) still accepts its name.
    if (const auto previous = actor->GetAppearance()) {
      acceptedAppearance.name = previous->name;
    }
    actor->SetRaceMenuOpen(false);
    actor->SetAppearance(&acceptedAppearance);

    UpdateAppearanceMessage accepted;
    accepted.idx = actor->GetIdx(); // Never trust the client-supplied actor idx.
    accepted.data = acceptedAppearance;
    // Correct the editor owner's local name as well as neighbouring clients.
    partOne.GetSendTarget().Send(rawMsgData.userId, accepted, true);
    for (auto listener : actor->GetActorListeners()) {
      const auto userId = partOne.serverState.UserByActor(listener);
      if (userId != Networking::InvalidUserId && userId != rawMsgData.userId) {
        partOne.GetSendTarget().Send(userId, accepted, true);
      }
    }
  }

  UpdateAppearanceAttemptEvent updateAppearanceAttemptEvent(
    actor, acceptedAppearance, isAllowed);
  updateAppearanceAttemptEvent.Fire(actor->GetParent());
}

void ActionListener::OnUpdateEquipment(const RawMessageData& rawMsgData,
                                       const UpdateEquipmentMessage& msg)
{
  // Aetherius SkyDeath/SkySocial: ferido, espírito ou inventário em recuperação
  // não usa esta ação.
  if (SkyDeathBlocksActions(partOne.serverState.ActorByUser(rawMsgData.userId)) ||
      SkySocialInventoryLocked(partOne.serverState.ActorByUser(rawMsgData.userId))) {
    return;
  }

  MpActor* actor = partOne.serverState.ActorByUser(rawMsgData.userId);
  if (!actor) {
    return;
  }

  // AETHERIUS DMG-1 (A-17): o restante desta função valida e grava no ator do JOGADOR.
  // Um pacote com idx de NPC hospedado faria o equipamento do NPC ser gravado no jogador.
  // O cliente oficial não envia equipamento de hospedados (sendInputsService.sendEquipment).
  if (partOne.worldState.aetheriusCombatFixes.equipmentIdxGuard &&
      msg.idx != actor->GetIdx()) {
    spdlog::warn("ActionListener::OnUpdateEquipment {:x} - ignored update for "
                 "idx {} (not the sender's actor)",
                 actor->GetFormId(), msg.idx);
    return;
  }

  bool isAllowed = true;
  const auto actorFormId = actor->GetFormId();
  // Aetherius (10/11): cópia, para tirar itens que o servidor não conhece (ver abaixo).
  Equipment data = msg.data;
  const Inventory& equipmentInv = data.inv;
  actor->ExpireBoundWeapons();
  const auto appearance = actor->GetAppearance();
  const bool strippedBeastHands =
    appearance && appearance->raceId == Equipment::kWerewolfBeastRace &&
    data.ClearWerewolfHands(actor->GetParent());
  uint32_t leftSpell = data.leftSpell.value_or(0);
  uint32_t rightSpell = data.rightSpell.value_or(0);
  uint32_t voiceSpell = data.voiceSpell.value_or(0);
  uint32_t instantSpell = data.instantSpell.value_or(0);

  enum class SpellSlotId : size_t
  {
    Left = 0,
    Right,
    Voice,
    Instant,
    kCount
  };

  std::array<uint32_t, static_cast<size_t>(SpellSlotId::kCount)>
    spellIdsToRemove = {};

  if (leftSpell > 0 && !actor->IsSpellLearned(leftSpell)) {
    spdlog::warn("ActionListener::OnUpdateEquipment {:x} - rejected equipment "
                 "update: spell {:x} is not learned",
                 actorFormId, leftSpell);
    isAllowed = false;
    spellIdsToRemove[static_cast<size_t>(SpellSlotId::Left)] = leftSpell;
  }

  if (rightSpell > 0 && !actor->IsSpellLearned(rightSpell)) {
    spdlog::warn("ActionListener::OnUpdateEquipment {:x} - rejected equipment "
                 "update: spell {:x} is not learned",
                 actorFormId, rightSpell);
    isAllowed = false;
    spellIdsToRemove[static_cast<size_t>(SpellSlotId::Right)] = rightSpell;
  }

  if (voiceSpell > 0 && !actor->IsSpellLearned(voiceSpell)) {
    spdlog::warn("ActionListener::OnUpdateEquipment {:x} - rejected equipment "
                 "update: spell {:x} is not learned",
                 actorFormId, voiceSpell);
    isAllowed = false;
    spellIdsToRemove[static_cast<size_t>(SpellSlotId::Voice)] = voiceSpell;
  }

  if (instantSpell > 0 && !actor->IsSpellLearned(instantSpell)) {
    spdlog::warn("ActionListener::OnUpdateEquipment {:x} - rejected equipment "
                 "update: spell {:x} is not learned",
                 actorFormId, instantSpell);
    isAllowed = false;
    spellIdsToRemove[static_cast<size_t>(SpellSlotId::Instant)] = instantSpell;
  }

  std::vector<uint32_t> itemIdsToUnequip;

  // Aetherius (10/11): um item "vestido" no cliente que não existe no inventário do
  // servidor (ex.: Iron War Axe fantasma) fazia recusar a atualização INTEIRA, sempre; o
  // servidor congelava no equipamento antigo (UI mostrava armadura vestida que não estava,
  // e desequipar não fazia nada). Agora só esse item sai: o resto é aceito e o cliente
  // recebe UnequipItem dele. Vizinhos recebem a versão limpa, não o pacote do cliente.
  // Armas vinculadas (item 04 de 09/11): se todos os itens fora do inventário são uma
  // concessão ativa e válida, nada sai.
  bool strippedUnknown = false;
  std::vector<Inventory::Entry> strippedEntries;
  std::vector<uint32_t> itemIdsToReequip;
  if (!actor->AllowsBoundEquipment(equipmentInv)) {
    const auto& inventory = actor->GetInventory();
    auto& entries = data.inv.entries;
    // Com concessão de arma vinculada ativa, item desconhecido = pacote forjado ou fora da
    // concessão (outra variante, encantada, mão errada): recusa tudo, como no item 04, e a
    // arma válida continua equipada. Sem concessão, só o item desconhecido sai.
    const bool boundGrantActive = !actor->GetBoundWeaponGrants().empty();
    for (auto it = entries.begin(); it != entries.end();) {
      if (!inventory.HasItem(it->baseId) && boundGrantActive) {
        spdlog::warn(
          "ActionListener::OnUpdateEquipment {:x} - rejected equipment "
          "update: item {:x} is outside the active bound weapon grant",
          actorFormId, it->baseId);
        isAllowed = false;
        strippedUnknown = false;
        itemIdsToUnequip.clear();
        break;
      }
      if (!inventory.HasItem(it->baseId)) {
        spdlog::warn(
          "ActionListener::OnUpdateEquipment {:x} - ignoring equipped item "
          "{:x}: not in inventory (rest of the update kept)",
          actorFormId, it->baseId);
        itemIdsToUnequip.push_back(it->baseId);
        if (it->GetWorn() != Inventory::Worn::None) {
          strippedEntries.push_back(*it);
        }
        it = entries.erase(it);
        strippedUnknown = true;
      } else {
        ++it;
      }
    }

    // Aetherius (11/11): os itens desconhecidos vêm do save base do cliente (Iron Banded Cuirass,
    // Iron War Axe, Long Bow...) e, no login, entram por um instante no lugar do equipamento real.
    // Tirar só eles deixava o resto do pacote dizer "Iron Armor não vestida", e o servidor salvava
    // o jogador sem armadura. Um item que o jogador nem tem não pode desvestir nada: o que o
    // servidor tinha vestido no mesmo slot de armadura (ou na mão, para arma/flecha) continua
    // vestido e o cliente recebe EquipItem dele. Se o pacote já veste outro item CONHECIDO
    // naquele slot/mão, foi troca de verdade e nada é restaurado.
    auto* worldState = actor->GetParent();
    if (!strippedEntries.empty() && worldState && worldState->HasEspm()) {
      auto& browser = worldState->GetEspm().GetBrowser();
      auto typeOf = [&](uint32_t id) {
        return espm::GetRecordType(id, worldState);
      };
      auto isHandItem = [&](uint32_t id) {
        const auto t = typeOf(id);
        return t == espm::WEAP::kType || t == espm::AMMO::kType;
      };
      auto slotsOf = [&](uint32_t id) -> uint32_t {
        auto res = browser.LookupById(id);
        if (!res.rec || res.rec->GetType() != espm::ARMO::kType) {
          return 0;
        }
        auto armo = espm::GetData<espm::ARMO>(id, worldState);
        if (armo.bod2.present) {
          return armo.bod2.bodyPartFlags;
        }
        return armo.bodt.present ? armo.bodt.bodyPartFlags : 0;
      };

      uint32_t strippedSlots = 0;
      bool strippedHand = false;
      for (const auto& s : strippedEntries) {
        strippedSlots |= slotsOf(s.baseId);
        strippedHand = strippedHand || isHandItem(s.baseId);
      }

      const auto current = actor->GetEquipment().inv.entries;
      for (const auto& cur : current) {
        if (cur.GetWorn() == Inventory::Worn::None ||
            !inventory.HasItem(cur.baseId)) {
          continue;
        }
        const uint32_t curSlots = slotsOf(cur.baseId);
        const bool curHand = isHandItem(cur.baseId);
        const bool displaced = (curSlots & strippedSlots) != 0 ||
          (curHand && strippedHand);
        if (!displaced) {
          continue;
        }
        bool replacedByKnown = false;
        for (const auto& e : entries) {
          if (e.GetWorn() == Inventory::Worn::None) {
            continue;
          }
          if (e.baseId == cur.baseId ||
              (curSlots && (slotsOf(e.baseId) & curSlots)) ||
              (curHand && isHandItem(e.baseId) &&
               typeOf(e.baseId).ToUint32() == typeOf(cur.baseId).ToUint32() &&
               e.GetWorn() == cur.GetWorn())) {
            replacedByKnown = true;
            break;
          }
        }
        if (replacedByKnown) {
          continue;
        }
        auto same = std::find_if(entries.begin(), entries.end(), [&](const auto& e) {
          auto a = e, b = cur;
          a.SetWorn(Inventory::Worn::None);
          b.SetWorn(Inventory::Worn::None);
          return a.EqualExceptCount(b);
        });
        if (same != entries.end() && same->count > 1) {
          same->count -= 1;
          auto worn = cur;
          worn.count = 1;
          entries.push_back(worn);
        } else if (same != entries.end()) {
          same->SetWorn(cur.GetWorn());
        } else {
          entries.push_back(cur);
        }
        spdlog::warn("ActionListener::OnUpdateEquipment {:x} - keeping item {:x} "
                     "equipped: displaced only by an item not in inventory",
                     actorFormId, cur.baseId);
        itemIdsToReequip.push_back(cur.baseId);
      }
    }
  }

  // Aetherius W4 (26/11): o evento onUpdateEquipmentAttempt só observa DEPOIS do SetEquipment.
  // Sanitizar antes de validar slots/gravar/enviar, inclusive itens que já estavam vestidos.
  bool strippedBeastArmor = false;
  auto* beastWorld = actor->GetParent();
  const bool werewolf = actor->GetRaceId() == Equipment::kWerewolfBeastRace;
  const bool lord = actor->IsVampireLordRace();
  if ((werewolf || lord) && beastWorld && beastWorld->HasEspm()) {
    const auto& mapping = beastWorld->pluginIndexMapping;
    const bool hasDawnguard = mapping.GetEspmFileIndexByFilename("Dawnguard.esm") !=
      PluginIndexMapping::kInvalidFileIndex;
    const uint32_t lordArmor = lord && !werewolf && hasDawnguard
      ? FormDesc(0x11a84, "Dawnguard.esm").ToFormId(mapping) : 0;
    for (auto& entry : data.inv.entries) {
      if (entry.GetWorn() == Inventory::Worn::None) continue;
      const auto record = beastWorld->GetEspm().GetBrowser().LookupById(entry.baseId);
      if (!record.rec || record.rec->GetType() != espm::ARMO::kType ||
          (lordArmor && entry.baseId == lordArmor)) continue;
      entry.SetWorn(Inventory::Worn::None);
      itemIdsToUnequip.push_back(entry.baseId);
      strippedBeastArmor = true;
    }
    // Itens ilegais não podem ser restaurados pelo tratamento de equipamento fantasma.
    itemIdsToReequip.erase(std::remove_if(itemIdsToReequip.begin(), itemIdsToReequip.end(), [&](uint32_t id) {
      const auto record = beastWorld->GetEspm().GetBrowser().LookupById(id);
      return record.rec && record.rec->GetType() == espm::ARMO::kType && id != lordArmor;
    }), itemIdsToReequip.end());
  }

  if (isAllowed) {
    auto worldState = actor->GetParent();
    if (worldState) {
      uint32_t occupiedSlots = 0;
      // Track which item owns each bit so we can report conflicts
      std::array<uint32_t, 32> slotOwner = {};
      for (auto& entry : equipmentInv.entries) {
        if (entry.GetWorn() == Inventory::Worn::None) {
          continue;
        }
        auto lookupRes =
          worldState->GetEspm().GetBrowser().LookupById(entry.baseId);
        if (!lookupRes.rec || lookupRes.rec->GetType() != espm::ARMO::kType) {
          continue;
        }
        auto armoData = espm::GetData<espm::ARMO>(entry.baseId, worldState);
        uint32_t bodyPartFlags = 0;
        if (armoData.bod2.present) {
          bodyPartFlags = armoData.bod2.bodyPartFlags;
        } else if (armoData.bodt.present) {
          bodyPartFlags = armoData.bodt.bodyPartFlags;
        }
        if (bodyPartFlags == 0) {
          continue;
        }
        uint32_t overlap = occupiedSlots & bodyPartFlags;
        if (overlap) {
          // Collect all conflicting item IDs from slotOwner
          std::unordered_set<uint32_t> conflictingItems;
          conflictingItems.insert(entry.baseId);
          for (int bit = 0; bit < 32; ++bit) {
            if (overlap & (1u << bit)) {
              conflictingItems.insert(slotOwner[bit]);
            }
          }
          std::string conflictList;
          for (uint32_t id : conflictingItems) {
            if (!conflictList.empty()) {
              conflictList += ", ";
            }
            conflictList += fmt::format("{:x}", id);
          }
          std::string binaryStr(32, '0');
          for (int bit = 31; bit >= 0; --bit) {
            if (overlap & (1u << (31 - bit))) {
              binaryStr[bit] = '1';
            }
          }
          spdlog::warn(
            "ActionListener::OnUpdateEquipment {:x} - rejected equipment "
            "update: items [{}] share armor slot flags {:x} (0b{})",
            actorFormId, conflictList, overlap, binaryStr);
          isAllowed = false;
          for (uint32_t id : conflictingItems) {
            itemIdsToUnequip.push_back(id);
          }
          break;
        }
        for (int bit = 0; bit < 32; ++bit) {
          if (bodyPartFlags & (1u << bit)) {
            slotOwner[bit] = entry.baseId;
          }
        }
        occupiedSlots |= bodyPartFlags;
      }
    }
  }

  if (isAllowed) {
    // AETHERIUS D-P1: reconcile host poison; client feedback never triggers repeated owner projection.
    actor->ReconcileBoundWeapons(data);
    if (msg.idx != actor->GetIdx() || !actor->ReconcileWeaponPoisonEquipment(data)) {
      if (!strippedUnknown && !strippedBeastHands && !strippedBeastArmor) {
        SendToNeighbours(msg.idx, rawMsgData, true);
      } else {
        UpdateEquipmentMessage cleaned;
        cleaned.idx = actor->GetIdx();
        cleaned.data = data;
        for (auto listener : actor->GetActorListeners()) {
          const auto userId = partOne.serverState.UserByActor(listener);
          if (userId != Networking::InvalidUserId &&
              userId != rawMsgData.userId) {
            partOne.GetSendTarget().Send(userId, cleaned, true);
          }
        }
      }
      actor->SetEquipment(data);
    }
    if (strippedUnknown || strippedBeastArmor) {
      for (uint32_t itemId : itemIdsToUnequip) {
        SpSnippetObjectArgument itemArg;
        itemArg.formId = itemId;
        itemArg.type = "Form";
        std::vector<std::optional<
          std::variant<bool, double, std::string, SpSnippetObjectArgument>>>
          args;
        args.push_back(itemArg);
        args.push_back(false);
        args.push_back(true);
        SpSnippet("Actor", "UnequipItem", args, actor->GetFormId())
          .Execute(actor, SpSnippetMode::kNoReturnResult);
      }
      for (uint32_t itemId : itemIdsToReequip) {
        SpSnippetObjectArgument itemArg;
        itemArg.formId = itemId;
        itemArg.type = "Form";
        std::vector<std::optional<
          std::variant<bool, double, std::string, SpSnippetObjectArgument>>>
          args;
        args.push_back(itemArg);
        args.push_back(false);
        args.push_back(true);
        SpSnippet("Actor", "EquipItem", args, actor->GetFormId())
          .Execute(actor, SpSnippetMode::kNoReturnResult);
      }
    }
    // AETHERIUS DS-0b: accepted transition, as the host now holds it.
    if (auto* probe = aetherius::combat::ActiveCombatProbe()) {
      probe->RecordEquipment(actor->GetFormId(), actor->GetEquipment(),
                             aetherius::combat::CombatProbeNowMs());
    }
  } else {
    actor->SendInventoryUpdate();

    for (uint32_t spellId : spellIdsToRemove) {
      if (spellId == 0) {
        continue;
      }
      SpSnippetObjectArgument spellArg;
      spellArg.formId = spellId;
      spellArg.type = "Spell";
      std::vector<std::optional<
        std::variant<bool, double, std::string, SpSnippetObjectArgument>>>
        args;
      args.push_back(spellArg);
      SpSnippet("Actor", "RemoveSpell", args, actor->GetFormId())
        .Execute(actor, SpSnippetMode::kNoReturnResult);
    }

    // Calculate diff between current (server) equipment and new (rejected)
    // equipment. Items worn in the new set but not in the current set need
    // to be unequipped on the client to revert the unauthorized change.
    {
      const auto& currentEquip = actor->GetEquipment().inv;

      std::unordered_set<uint32_t> currentWornIds;
      for (const auto& entry : currentEquip.entries) {
        if (entry.GetWorn() != Inventory::Worn::None) {
          currentWornIds.insert(entry.baseId);
        }
      }

      for (const auto& entry : equipmentInv.entries) {
        if (entry.GetWorn() != Inventory::Worn::None &&
            currentWornIds.find(entry.baseId) == currentWornIds.end()) {
          spdlog::info(
            "ActionListener::OnUpdateEquipment {:x} - unequipping item {:x} "
            "(not in current equipment, unauthorized change)",
            actorFormId, entry.baseId);
          itemIdsToUnequip.push_back(entry.baseId);
        }
      }

      // TODO: consider doing EquipItem for items worn in current equipment
      // but not worn in the new equipment (client tried to unequip them)
    }

    for (uint32_t itemId : itemIdsToUnequip) {
      SpSnippetObjectArgument itemArg;
      itemArg.formId = itemId;
      itemArg.type = "Form";
      std::vector<std::optional<
        std::variant<bool, double, std::string, SpSnippetObjectArgument>>>
        args;
      args.push_back(itemArg);
      args.push_back(false);
      args.push_back(true);
      SpSnippet("Actor", "UnequipItem", args, actor->GetFormId())
        .Execute(actor, SpSnippetMode::kNoReturnResult);
    }
  }

  UpdateEquipmentAttemptEvent updateEquipmentAttemptEvent(actor, data,
                                                          isAllowed);
  updateEquipmentAttemptEvent.Fire(actor->GetParent());
}

void ActionListener::OnActivate(const RawMessageData& rawMsgData,
                                const ActivateMessage& msg)
{
  if (!partOne.HasEspm())
    throw std::runtime_error("No loaded esm or esp files are found");

  const auto ac = partOne.serverState.ActorByUser(rawMsgData.userId);
  if (!ac)
    throw std::runtime_error("Can't do this without Actor attached");

  auto it =
    partOne.worldState.hosters.find(static_cast<uint32_t>(msg.data.caster));
  auto hosterId = it == partOne.worldState.hosters.end() ? 0 : it->second;

  if (msg.data.caster != 0x14) {
    if (hosterId != ac->GetFormId()) {
      std::stringstream ss;
      ss << std::hex << "Bad hoster is attached to caster 0x"
         << msg.data.caster << ", expected 0x" << ac->GetFormId()
         << ", but found 0x" << hosterId;
      throw std::runtime_error(ss.str());
    }
  }

  auto targetPtr = std::dynamic_pointer_cast<MpObjectReference>(
    partOne.worldState.LookupFormById(static_cast<uint32_t>(msg.data.target)));
  if (!targetPtr)
    return;

  constexpr bool kDefaultProcessingOnlyFalse = false;
  targetPtr->Activate(
    msg.data.caster == 0x14 ? *ac
                            : partOne.worldState.GetFormAt<MpObjectReference>(
                                static_cast<uint32_t>(msg.data.caster)),
    kDefaultProcessingOnlyFalse, msg.data.isSecondActivation);
  if (hosterId) {
    auto actor =
      std::dynamic_pointer_cast<MpActor>(partOne.worldState.LookupFormById(
        static_cast<uint32_t>(msg.data.caster)));
    if (actor) {
      actor->EquipBestWeapon();
    }
  }
}

void ActionListener::OnPutItem(const RawMessageData& rawMsgData,
                               const PutItemMessage& msg)
{
  MpActor* actor = partOne.serverState.ActorByUser(rawMsgData.userId);
  if (!actor) {
    return;
  }

  auto worldState = actor->GetParent();
  if (!worldState) {
    return spdlog::error("No WorldState attached");
  }

  bool report = true;
  if (const char* reason = ItemActionBlockReason(actor, report, false)) {
    return RejectItemAction(actor, "put", reason, msg.baseId, msg.count, msg.target, report, report);
  }

  if (worldState->HasKeyword(msg.baseId, "SweetCantDrop")) {
    RejectItemAction(actor, "put", "sweet_cant_drop", msg.baseId, msg.count, msg.target, true);
    return spdlog::error("Attempt to put SweetCantDrop item {:x}",
                         actor->GetFormId());
  }

  Inventory::Entry entry;
  entry.baseId = msg.baseId;
  entry.count = msg.count;
  static_cast<Inventory::ExtraData&>(entry) =
    static_cast<const Inventory::ExtraData&>(msg);
  entry.SetWorn(Inventory::Worn::None);

  // Northstar: recusa (sem ocupar o baú, sem o item, ou veto do gamemode) reenvia o inventário.
  const auto before = actor->GetInventory().GetItemCount(msg.baseId);
  try {
    auto& ref = partOne.worldState.GetFormAt<MpObjectReference>(msg.target);
    ref.PutItem(*actor, entry);
  } catch (const std::exception&) {
    RejectItemAction(actor, "put", "invalid", msg.baseId, msg.count, msg.target, true);
    throw;
  }
  if (msg.count && actor->GetInventory().GetItemCount(msg.baseId) == before) {
    RejectItemAction(actor, "put", "vetoed", msg.baseId, msg.count, msg.target, false);
  }
}

void ActionListener::OnTakeItem(const RawMessageData& rawMsgData,
                                const TakeItemMessage& msg)
{
  MpActor* actor = partOne.serverState.ActorByUser(rawMsgData.userId);
  if (!actor) {
    return;
  }

  auto worldState = actor->GetParent();
  if (!worldState) {
    return spdlog::error("No WorldState attached");
  }

  bool report = true;
  if (const char* reason = ItemActionBlockReason(actor, report, false)) {
    return RejectItemAction(actor, "take", reason, msg.baseId, msg.count, msg.target, report, report);
  }

  if (worldState->HasKeyword(msg.baseId, "SweetCantDrop")) {
    RejectItemAction(actor, "take", "sweet_cant_drop", msg.baseId, msg.count, msg.target, true);
    return spdlog::error("Attempt to take SweetCantDrop item {:x}",
                         actor->GetFormId());
  }

  Inventory::Entry entry;
  entry.baseId = msg.baseId;
  entry.count = msg.count;
  static_cast<Inventory::ExtraData&>(entry) =
    static_cast<const Inventory::ExtraData&>(msg);

  const auto before = actor->GetInventory().GetItemCount(msg.baseId);
  try {
    auto& ref = partOne.worldState.GetFormAt<MpObjectReference>(msg.target);
    ref.TakeItem(*actor, entry);
  } catch (const std::exception&) {
    RejectItemAction(actor, "take", "invalid", msg.baseId, msg.count, msg.target, true);
    throw;
  }
  if (msg.count && actor->GetInventory().GetItemCount(msg.baseId) == before) {
    RejectItemAction(actor, "take", "vetoed", msg.baseId, msg.count, msg.target, false);
  }
}

void ActionListener::OnDropItem(const RawMessageData& rawMsgData,
                                const DropItemMessage& msg)
{
  uint32_t baseId = FormIdCasts::LongToNormal(msg.baseId);
  MpActor* ac = partOne.serverState.ActorByUser(rawMsgData.userId);
  if (!ac) {
    return spdlog::error("Unable to drop an item from user with id: {}.",
                         rawMsgData.userId);
  }

  auto worldState = ac->GetParent();
  if (!worldState) {
    return spdlog::error("No WorldState attached");
  }

  bool report = true;
  if (const char* reason = ItemActionBlockReason(ac, report, true)) {
    return RejectItemAction(ac, "drop", reason, baseId, msg.count, 0, report, report);
  }

  const auto before = ac->GetInventory().GetItemCount(baseId);
  if (before < msg.count || !worldState->GetEspm().GetBrowser().LookupById(baseId).rec) {
    return RejectItemAction(ac, "drop", "invalid", baseId, msg.count, 0, true);
  }

  if (worldState->HasKeyword(baseId, "SweetCantDrop")) {
    RejectItemAction(ac, "drop", "sweet_cant_drop", baseId, msg.count, 0, true);
    return spdlog::error("Attempt to drop SweetCantDrop item {:x}",
                         ac->GetFormId());
  }

  Inventory::Entry entry;
  entry.baseId = baseId;
  entry.count = msg.count;

  // Northstar: DropItem recusa em silêncio (ouro, veto do gamemode, item que não existe); quantidade
  // igual depois da chamada = recusa, e o cliente recebe o inventário real de volta.
  try {
    ac->DropItem(baseId, entry);
  } catch (const std::exception&) {
    RejectItemAction(ac, "drop", "invalid", baseId, msg.count, 0, true);
    throw;
  }
  if (msg.count && ac->GetInventory().GetItemCount(baseId) == before) {
    RejectItemAction(ac, "drop", "vetoed", baseId, msg.count, 0, false);
  }
}

void ActionListener::OnPlayerBowShot(const RawMessageData& rawMsgData,
                                     const PlayerBowShotMessage& msg)
{
  // Aetherius SkyDeath/SkySocial: ferido, espírito ou inventário em recuperação
  // não usa esta ação.
  if (SkyDeathBlocksActions(partOne.serverState.ActorByUser(rawMsgData.userId)) ||
      SkySocialInventoryLocked(partOne.serverState.ActorByUser(rawMsgData.userId))) {
    return;
  }

  MpActor* ac = partOne.serverState.ActorByUser(rawMsgData.userId);
  if (!ac) {
    return spdlog::error("Unable to shot from user with id: {}.",
                         rawMsgData.userId);
  }

  auto worldState = ac->GetParent();
  if (!worldState) {
    return;
  }

  auto ammoLookupRes =
    worldState->GetEspm().GetBrowser().LookupById(msg.ammoId);
  if (!ammoLookupRes.rec) {
    return spdlog::error("ActionListener::OnPlayerBowShot {:x} - unable to "
                         "find espm record for {:x}",
                         ac->GetFormId(), msg.ammoId);
  }

  if (ammoLookupRes.rec->GetType().ToString() != "AMMO") {
    return spdlog::error(
      "ActionListener::OnPlayerBowShot {:x} - unable to shot not an ammo {:x}",
      ac->GetFormId(), msg.ammoId);
  }

  ac->ExpireBoundWeapons();
  if (ac->IsBoundWeaponItem(msg.ammoId)) {
    if (!ac->ConsumeBoundAmmo(msg.ammoId)) return;
  } else {
    ac->RemoveItem(msg.ammoId, 1, nullptr);
  }

  // AETHERIUS DMG-3: guarda o disparo para o acerto que vier dele (ver BowShotLedger).
  const float power = std::isfinite(msg.power) ? std::clamp(msg.power, 0.f, 1.f) : 1.f;
  worldState->aetheriusBowShotLedger.RecordShot(ac->GetFormId(), msg.weaponId, msg.ammoId,
                                                power, std::chrono::steady_clock::now());
}

void ActionListener::OnFinishSpSnippet(const RawMessageData& rawMsgData,
                                       const FinishSpSnippetMessage& msg)
{
  MpActor* actor = partOne.serverState.ActorByUser(rawMsgData.userId);
  if (!actor) {
    throw std::runtime_error(
      "Unable to finish SpSnippet: No Actor found for user " +
      std::to_string(rawMsgData.userId));
  }

  actor->ResolveSnippet(
    static_cast<uint32_t>(msg.snippetIdx),
    SpSnippet::VarValueFromSpSnippetReturnValue(msg.returnValue));
}

void ActionListener::OnEquip(const RawMessageData& rawMsgData,
                             const OnEquipMessage& msg)
{
  // Aetherius SkyDeath/SkySocial: ferido, espírito ou inventário em recuperação
  // não usa esta ação.
  if (SkyDeathBlocksActions(partOne.serverState.ActorByUser(rawMsgData.userId)) ||
      SkySocialInventoryLocked(partOne.serverState.ActorByUser(rawMsgData.userId))) {
    return;
  }

  MpActor* actor = partOne.serverState.ActorByUser(rawMsgData.userId);
  if (!actor) {
    throw std::runtime_error(
      "Unable to finish SpSnippet: No Actor found for user " +
      std::to_string(rawMsgData.userId));
  }

  std::ignore = actor->OnEquip(msg.baseId);
}

void ActionListener::OnConsoleCommand(const RawMessageData& rawMsgData,
                                      const ConsoleCommandMessage& msg)
{
  // Aetherius SkyDeath/SkySocial: ferido, espírito ou inventário em recuperação
  // não usa esta ação.
  if (SkyDeathBlocksActions(partOne.serverState.ActorByUser(rawMsgData.userId)) ||
      SkySocialInventoryLocked(partOne.serverState.ActorByUser(rawMsgData.userId))) {
    return;
  }

  MpActor* me = partOne.serverState.ActorByUser(rawMsgData.userId);
  if (me) {
    // Aetherius (19/11): comandos que criam ou somem com coisas no mundo só para quem o servidor
    // autorizou. Antes a recusa era só uma exceção no log do servidor; agora vai para o log de
    // segurança com o comando e os argumentos (item e quantidade no additem), e para aqui.
    std::string lowered = msg.data.commandName;
    std::transform(lowered.begin(), lowered.end(), lowered.begin(),
                   [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    const bool adminCommand = lowered == "additem" || lowered == "placeatme" ||
      lowered == "disable" || lowered == "mp";
    const bool allowed = partOne.worldState.enableConsoleCommandsForAll ||
      me->GetConsoleCommandsAllowedFlag();
    if (adminCommand && !allowed) {
      nlohmann::json args = nlohmann::json::array();
      for (size_t i = 0; i < msg.data.args.size() && i < 8; i++) {
        const auto& a = msg.data.args[i];
        if (std::holds_alternative<int64_t>(a)) args.push_back(std::get<int64_t>(a));
        else if (std::holds_alternative<std::string>(a)) args.push_back(std::get<std::string>(a).substr(0, 120));
      }
      aetherius::security::Report(&partOne.worldState, me->GetFormId(), "console.unauthorized",
                                  { { "command", lowered }, { "args", args } });
      return;
    }
    std::vector<ConsoleCommands::Argument> consoleArgs;
    consoleArgs.resize(msg.data.args.size());
    for (size_t i = 0; i < msg.data.args.size(); i++) {
      consoleArgs[i] = ConsoleCommands::Argument(msg.data.args[i]);
    }
    ConsoleCommands::Execute(*me, msg.data.commandName, consoleArgs);
  }
}

void ActionListener::OnCraftItem(const RawMessageData& rawMsgData,
                                 const CraftItemMessage& msg)
{
  // Aetherius SkyDeath/SkySocial: ferido, espírito ou inventário em recuperação
  // não usa esta ação.
  if (SkyDeathBlocksActions(partOne.serverState.ActorByUser(rawMsgData.userId)) ||
      SkySocialInventoryLocked(partOne.serverState.ActorByUser(rawMsgData.userId))) {
    return;
  }

  craftService->OnCraftItem(rawMsgData, msg.data.craftInputObjects,
                            msg.data.workbench, msg.data.resultObjectId);
}

void ActionListener::OnHostAttempt(const RawMessageData& rawMsgData,
                                   const HostMessage& msg)
{
  uint32_t remoteId = FormIdCasts::LongToNormal(msg.remoteId);

  MpActor* me = partOne.serverState.ActorByUser(rawMsgData.userId);
  if (!me) {
    throw std::runtime_error("Unable to host without actor attached");
  }

  auto& remote = partOne.worldState.GetFormAt<MpObjectReference>(remoteId);

  auto user = partOne.serverState.UserByActor(remote.AsActor());
  if (user != Networking::InvalidUserId) {
    return;
  }

  auto& hoster = partOne.worldState.hosters[remoteId];
  const uint32_t prevHoster = hoster;

  auto remoteIdx = remote.GetIdx();

  std::optional<std::chrono::system_clock::time_point> lastRemoteUpdate;
  if (partOne.worldState.lastMovUpdateByIdx.size() > remoteIdx) {
    lastRemoteUpdate = partOne.worldState.lastMovUpdateByIdx[remoteIdx];
  }

  const auto hostResetTimeout = std::chrono::seconds(2);

  if (hoster == 0 || !lastRemoteUpdate ||
      std::chrono::system_clock::now() - *lastRemoteUpdate >
        hostResetTimeout) {
    partOne.GetLogger().debug("Hoster changed from {0:x} to {1:x}", prevHoster,
                             me->GetFormId());
    if (prevHoster != me->GetFormId()) npcMovementCorrections.Reset(remoteId);
    hoster = me->GetFormId();
    remote.UpdateHoster(hoster);

    // Prevents too fast host switch
    // Aetherius (FIX-1010 do GameplayCore): o vetor só cresce em OnUpdateMovement;
    // hospedar uma forma que ainda não mandou movimento escrevia além do fim
    // (corrupção do heap nativo, crash 0xC0000005 no V8).
    if (partOne.worldState.lastMovUpdateByIdx.size() <= remoteIdx) {
      partOne.worldState.lastMovUpdateByIdx.resize(
        static_cast<size_t>(remoteIdx) + 1);
    }
    partOne.worldState.lastMovUpdateByIdx[remoteIdx] =
      std::chrono::system_clock::now();

    auto remoteAsActor = remote.AsActor();
    if (remoteAsActor) {
      remoteAsActor->EquipBestWeapon();
    }

    uint64_t longFormId = remote.GetFormId();
    if (remoteAsActor && longFormId < 0xff000000) {
      longFormId += 0x100000000;
    }

    HostStartMessage message;
    message.target = longFormId;
    partOne.GetSendTarget().Send(rawMsgData.userId, message, true);

    // Otherwise, health percentage would remain unsynced until someone hits
    // npc
    auto formId = remote.GetFormId();
    partOne.worldState.SetTimer(std::chrono::seconds(1))
      .Then([this, formId](Viet::Void) {
        // Check if form is still here
        auto& remote = partOne.worldState.GetFormAt<MpActor>(formId);

        auto changeForm = remote.GetChangeForm();

        ChangeValuesMessage msg;
        msg.idx = remote.GetIdx();
        msg.data.health = changeForm.actorValues.healthPercentage;
        msg.data.magicka = changeForm.actorValues.magickaPercentage;
        msg.data.stamina = changeForm.actorValues.staminaPercentage;
        remote.GetActorToSendTo().SendToUser(msg, true);
      });

    auto& prevHosterForm = partOne.worldState.LookupFormById(prevHoster);
    if (MpActor* prevHosterActor =
          prevHosterForm ? prevHosterForm->AsActor() : nullptr) {
      auto prevHosterUser = partOne.serverState.UserByActor(prevHosterActor);
      if (prevHosterUser != Networking::InvalidUserId &&
          prevHosterUser != rawMsgData.userId) {
        HostStopMessage message;
        message.target = longFormId;
        partOne.GetSendTarget().Send(prevHosterUser, message, true);
      }
    }
  }
}

void ActionListener::OnCustomEvent(const RawMessageData& rawMsgData,
                                   const CustomEventMessage& msg)
{
  auto ac = partOne.serverState.ActorByUser(rawMsgData.userId);
  if (!ac) {
    return;
  }
  // Renewal references an admitted cast in a hand and can never open a new cast.
  if (msg.eventName == "_aetheriusLordSustain") {
    if (msg.argsJsonDumps.size() != 3 || msg.argsJsonDumps[0].size() != 1) return;
    const char slot = msg.argsJsonDumps[0][0];
    if (slot != '0' && slot != '1') return;
    const int32_t hand = slot - '0';
    const auto spell = ParseLordCastNumber(msg.argsJsonDumps[1]);
    const auto clientCastId = ParseLordCastNumber(msg.argsJsonDumps[2]);
    if (!clientCastId || (!IsCotvSpell(partOne.worldState, spell, kGrip) &&
                         !IsCotvSpell(partOne.worldState, spell, kWard))) return;
    const LordHand key{ac->GetFormId(), hand};
    const auto it = lordCasts.find(key);
    if (it == lordCasts.end() || it->second.message.data.spell != spell ||
        it->second.caster.lock().get() != ac ||
        (it->second.clientCastId && it->second.clientCastId != clientCastId)) {
      NotifyLordCastEnded(*ac, rawMsgData.userId, spell, hand, clientCastId);
      return;
    }
    auto& cast = it->second;
    cast.clientCastId = clientCastId;
    const auto now = CastClock::now();
    if (!IsLiveLordCast(cast, *ac, now)) {
      StopLordCast(key);
    } else if (now >= cast.expires - kLordLease + kLordRenewInterval) {
      cast.expires = now + kLordLease;
    }
    return;
  }
  // Revocation-only owner message; it cannot open, prolong or change a grant.
  if (msg.eventName == "_aetheriusBoundRelease") {
    if (msg.argsJsonDumps.size() != 1 || msg.argsJsonDumps[0].size() > 16) return;
    const auto id = nlohmann::json::parse(msg.argsJsonDumps[0], nullptr, false);
    if (id.is_number_unsigned() && id.get<uint64_t>() > 0 &&
        id.get<uint64_t>() <= UINT32_MAX) ac->ClearBoundWeapons(id.get<uint32_t>());
    return;
  }
  if (msg.eventName.empty() || msg.eventName[0] != '_') {
    return;
  }

  nlohmann::json jsonArray = nlohmann::json::array();

  for (auto& arg : msg.argsJsonDumps) {
    jsonArray.push_back(nlohmann::json::parse(arg));
  }

  const std::string jsonArrayDump = jsonArray.dump();

  for (auto& listener : partOne.GetListeners()) {
    CustomEvent customEvent(ac->GetFormId(), msg.eventName, jsonArrayDump);
    listener->OnMpApiEvent(customEvent);
  }
}

void ActionListener::OnChangeValues(const RawMessageData& rawMsgData,
                                    const ChangeValuesMessage& msg)
{
  MpActor* actor = partOne.serverState.ActorByUser(rawMsgData.userId);
  if (!actor) {
    return spdlog::error(
      "ActionListener::OnChangeValues - no Actor attached to userId {}",
      rawMsgData.userId);
  }

  if (actor->ShouldSkipRestoration()) {
    return;
  }

  const auto now = std::chrono::steady_clock::now();
  const float timeAfterRegeneration = CropPeriodAfterLastRegen(
    actor->GetDurationOfAttributesPercentagesUpdate(now).count());

  const auto& currentValues = actor->GetActorValues();

  ChangeValuesMessage outMsg;
  outMsg.idx = actor->GetIdx();
  bool sendOutMsg = false;

  auto process = [&](espm::ActorValue av, std::optional<float> inputVal,
                     float currentVal, std::optional<float>& outVal) {
    if (!inputVal.has_value()) {
      return;
    }
    if (av == espm::ActorValue::Magicka && actor->IsVeilMagickaSyncPending())
      return;

    if (MathUtils::IsNearlyEqual(currentVal, *inputVal)) {
      return;
    }

    float newVal = *inputVal;
    // DEV attributes and Magicka reject nonfinite percentages. Veil Magicka
    // can have a zero maximum, so stale or legacy clients may report NaN.
    if ((actor->HasDevAttributes() || av == espm::ActorValue::Magicka) && !std::isfinite(newVal)) {
      outVal = currentVal; sendOutMsg = true; return;
    }

    if (av == espm::ActorValue::Health) {
      newVal = CropHealthRegeneration(newVal, timeAfterRegeneration, actor);
    } else if (av == espm::ActorValue::Magicka) {
      newVal = CropMagickaRegeneration(newVal, timeAfterRegeneration, actor);
    } else if (av == espm::ActorValue::Stamina) {
      // Aetherius (19/11): stamina também limitada à regeneração que o servidor calcula quando
      // aetheriusCombat.fixes.staminaAuthority está ligado (antes só com DEV-A1). Desligado, o
      // valor acima do permitido ainda é registrado no log de segurança, sem corrigir.
      const float cropped = CropStaminaRegeneration(newVal, timeAfterRegeneration, actor);
      if (actor->HasDevAttributes() || partOne.worldState.aetheriusCombatFixes.staminaAuthority)
        newVal = cropped;
      else if (*inputVal - cropped > 0.10f)
        aetherius::security::Report(&partOne.worldState, actor->GetFormId(), "values.above_regen",
          { { "av", "stamina" }, { "reported", *inputVal }, { "allowed", cropped }, { "current", currentVal }, { "applied", false } });
    }
    // Aetherius (19/11): cliente dizendo ter bem mais vida/magicka do que a regeneração permite
    // (mais de 10% do máximo acima). O servidor já corta; o registro é para a staff.
    if (av != espm::ActorValue::Stamina && *inputVal - newVal > 0.10f) {
      aetherius::security::Report(&partOne.worldState, actor->GetFormId(), "values.above_regen",
        { { "av", av == espm::ActorValue::Health ? "health" : "magicka" }, { "reported", *inputVal },
          { "allowed", newVal }, { "current", currentVal }, { "applied", true } });
    }

    if (!MathUtils::IsNearlyEqual(newVal, *inputVal)) {
      outVal = newVal;
      sendOutMsg = true;
    }

    // Aetherius SkyDeath: vida informada pelo cliente (queda, afogamento,
    // regeneração) passa pelo gancho de NetSetPercentages, como o dano.
    if (av == espm::ActorValue::Health) {
      ActorValues updated = actor->GetActorValues();
      updated.healthPercentage = newVal;
      actor->NetSetPercentages(
        updated, nullptr, std::vector<espm::ActorValue>{ espm::ActorValue::Health });
      // AETHERIUS DS-0b: accepted client-reported health change.
      if (auto* probe = aetherius::combat::ActiveCombatProbe()) {
        probe->RecordHealth(actor->GetFormId(), currentVal, *inputVal,
                            actor->GetActorValues().healthPercentage,
                            aetherius::combat::CombatProbeNowMs());
      }
      return;
    }

    actor->SetPercentage(av, newVal);
  };

  process(espm::ActorValue::Health, msg.data.health,
          currentValues.healthPercentage, outMsg.data.health);
  process(espm::ActorValue::Magicka, msg.data.magicka,
          currentValues.magickaPercentage, outMsg.data.magicka);
  process(espm::ActorValue::Stamina, msg.data.stamina,
          currentValues.staminaPercentage, outMsg.data.stamina);

  if (sendOutMsg) {
    actor->SendToUser(outMsg, true);
  }
}

namespace {

bool IsUnarmedAttack(const uint32_t sourceFormId)
{
  return sourceFormId == 0x1f4;
}

// AETHERIUS DMG-4: primeiro campo de 32 bits de um subrecord (formId convertido para global).
uint32_t ReadRecordFormField(WorldState& worldState, const espm::LookupResult& lookup,
                             const char* fieldType, uint32_t offset)
{
  if (!lookup.rec) {
    return 0;
  }
  uint32_t raw = 0;
  espm::IterateFields_(
    lookup.rec,
    [&](const char* type, uint32_t size, const char* data) {
      if (raw == 0 && !std::memcmp(type, fieldType, 4) && size >= offset + 4) {
        std::memcpy(&raw, data + offset, 4);
      }
    },
    worldState.GetEspmCache());
  return raw ? lookup.ToGlobalId(raw) : 0;
}

// AETHERIUS DMG-4: o atacante tem empunhado (mão, Equipment do servidor) um item com este
// encantamento? Vale o encantamento da instância (arma encantada pelo jogador) e o do record
// (EITM do WEAP, ex.: cajado). NPC sem Equipment confiável cai no inventário do servidor.
bool WieldsEnchantment(WorldState& worldState, const MpActor& aggressor,
                       const Equipment& equipment, uint32_t enchantmentId, bool isNpc)
{
  auto& browser = worldState.GetEspm().GetBrowser();
  const auto carries = [&](const Inventory::Entry& entry) {
    if (entry.enchantmentId.value_or(0) == enchantmentId) {
      return true;
    }
    const auto lookup = browser.LookupById(entry.baseId);
    return lookup.rec && lookup.rec->GetType() == espm::WEAP::kType &&
      ReadRecordFormField(worldState, lookup, "EITM", 0) == enchantmentId;
  };
  for (const auto& entry : equipment.inv.entries) {
    if (entry.count > 0 && entry.GetWorn() != Inventory::Worn::None && carries(entry)) {
      return true;
    }
  }
  if (isNpc) {
    for (const auto& entry : aggressor.GetInventory().entries) {
      if (entry.count > 0 && carries(entry)) {
        return true;
      }
    }
  }
  return false;
}

// AETHERIUS DMG-4: ENCH de concentração (ENIT.castType == 2), ex.: cajado de Flames.
bool IsConcentrationEnchantment(WorldState& worldState, const espm::LookupResult& lookup)
{
  if (!lookup.rec || lookup.rec->GetType() != espm::ENCH::kType) {
    return false;
  }
  uint32_t castType = 0;
  espm::IterateFields_(
    lookup.rec,
    [&](const char* type, uint32_t size, const char* data) {
      if (!std::memcmp(type, "ENIT", 4) && size >= 12) {
        std::memcpy(&castType, data + 8, 4);
      }
    },
    worldState.GetEspmCache());
  return castType == 2;
}

float CalculateCurrentHealthPercentage(const MpActor& actor, float damage,
                                       float healthPercentage,
                                       float* outBaseHealth)
{
  const float baseHealth = actor.GetMaximumValues().health; // AETHERIUS DEV-A1

  if (outBaseHealth) {
    *outBaseHealth = baseHealth;
  }

  const float damagePercentage = damage / baseHealth;
  const float currentHealthPercentage = healthPercentage - damagePercentage;

  /// TODO add check for nan and inf!
  return currentHealthPercentage <= 0.f ? 0.f : currentHealthPercentage;
}

// Aetherius (09/11): Absorb Health (Vampiric Bolt e afins). O servidor é dono da vida, então a cura do
// conjurador sai daqui: no máximo o absorb do feitiço, a vida que o alvo de fato perdeu e a vida máxima
// do conjurador. Sem cura para si mesmo, alvo já sem vida, conjurador morto ou ferido/espírito.
void ApplySpellHealthAbsorb(WorldState& worldState, MpActor& caster,
                            MpActor& target, uint32_t spellId, float damage,
                            float targetBefore, float targetAfter,
                            float targetMaxHealth)
{
  if (&caster == &target || damage <= 0.f || targetBefore <= 0.f ||
      caster.IsDead() || SkyDeathBlocksActions(&caster)) {
    return;
  }
  float absorb = 0.f;
  try {
    absorb = TES5DamageFormula::SpellHealthAbsorb(&worldState, spellId, caster, target);
  } catch (const std::exception& error) {
    spdlog::warn("ApplySpellHealthAbsorb - spell {:x}: {}", spellId,
                 error.what());
    return;
  }
  const float dealt = (targetBefore - targetAfter) * targetMaxHealth;
  const float heal = std::min({ absorb, damage, dealt });
  if (!std::isfinite(heal) || heal <= 0.f) {
    return;
  }
  auto casterValues = caster.GetChangeForm().actorValues;
  const float casterMax = caster.GetMaximumValues().health;
  if (!(casterMax > 0.f) || casterValues.healthPercentage >= 1.f) {
    return;
  }
  casterValues.healthPercentage =
    std::min(1.f, casterValues.healthPercentage + heal / casterMax);
  static const auto kHealthOnly =
    std::vector<espm::ActorValue>{ espm::ActorValue::Health };
  caster.NetSetPercentages(casterValues, nullptr, kHealthOnly, spellId);
  spdlog::info("OnSpellHit - caster {:x} absorbed {} health with spell {:x}",
               caster.GetFormId(), heal, spellId);
}

float GetReach(const MpActor& actor, const uint32_t source,
               float reachHotfixMult)
{
  auto espmProvider = actor.GetParent();
  if (IsUnarmedAttack(source)) {
    uint32_t raceId = actor.GetRaceId();
    return reachHotfixMult *
      espm::GetData<espm::RACE>(raceId, espmProvider).unarmedReach;
  }
  auto weapDNAM = espm::GetData<espm::WEAP>(source, espmProvider).weapDNAM;
  float fCombatDistance =
    espm::GetData<espm::GMST>(espm::GMST::kFCombatDistance, espmProvider)
      .value;
  float weaponReach = weapDNAM ? weapDNAM->reach : 0;
  return reachHotfixMult * weaponReach * fCombatDistance;
}

NiPoint3 RotateZ(const NiPoint3& point, float angle)
{
  static const float kPi = std::acos(-1.f);
  static const float kAngleToRadians = kPi / 180.f;
  float cos = std::cos(angle * kAngleToRadians);
  float sin = std::sin(angle * kAngleToRadians);

  return { point.x * cos - point.y * sin, point.x * sin + point.y * cos,
           point.z };
}

float GetSqrDistanceToBounds(const MpActor& actor, const MpActor& target)
{
  // TODO(#491): Figure out where to take the missing reach component
  constexpr float kPatch = 15.f;

  auto bounds = actor.GetBounds();
  auto targetBounds = target.GetBounds();

  // "Y" is "face" of character
  const float angleZ = 90.f - target.GetAngle().z;
  float direction = actor.GetAngle().z;

  // vector from target to the actor
  NiPoint3 position = actor.GetPos() - target.GetPos();
  position += RotateZ(
    NiPoint3(kPatch + bounds.pos2[1], 0.f, 0.f + bounds.pos2[2]), direction);

  NiPoint3 pos = RotateZ(position, angleZ);

  bool isProjectionInside[3] = {
    (targetBounds.pos1[0] <= pos.x && pos.x <= targetBounds.pos2[0]),
    (targetBounds.pos1[1] <= pos.y && pos.y <= targetBounds.pos2[1]),
    (targetBounds.pos1[2] <= pos.z && pos.z <= targetBounds.pos2[2])
  };

  NiPoint3 nearestCorner = {
    pos[0] > 0 ? 0.f + targetBounds.pos2[0] : 0.f + targetBounds.pos1[0],
    pos[1] > 0 ? 0.f + targetBounds.pos2[1] : 0.f + targetBounds.pos1[1],
    pos[2] > 0 ? 0.f + targetBounds.pos2[2] : 0.f + targetBounds.pos1[2],
  };

  return NiPoint3(isProjectionInside[0] ? 0.f : pos.x - nearestCorner.x,
                  isProjectionInside[1] ? 0.f : pos.y - nearestCorner.y,
                  isProjectionInside[2] ? 0.f : pos.z - nearestCorner.z)
    .SqrLength();
}

bool IsBowOrCrossbowShot(const HitData& hitData, WorldState* worldState)
{
  if (!worldState || !worldState->HasEspm()) {
    return false;
  }

  if (hitData.isBashAttack) {
    return false;
  }

  auto sourceLookupRes =
    worldState->GetEspm().GetBrowser().LookupById(hitData.source);
  if (!sourceLookupRes.rec) {
    return false;
  }

  auto source = espm::Convert<espm::WEAP>(sourceLookupRes.rec);
  if (!source) {
    return false;
  }

  auto weapDNAM = source->GetData(worldState->GetEspmCache()).weapDNAM;

  if (weapDNAM->animType != espm::WEAP::AnimType::Bow &&
      weapDNAM->animType != espm::WEAP::AnimType::Crossbow) {
    return false;
  }

  return true;
}

bool IsDistanceValid(const MpActor& actor, const MpActor& targetActor,
                     const HitData& hitData)
{
  float sqrDistance = GetSqrDistanceToBounds(actor, targetActor);

  // TODO: fix bounding boxes for creatures such as chicken, mudcrab, etc
  float reachPveHotfixMult =
    (actor.GetBaseId() <= 0x7 && targetActor.GetBaseId() <= 0x7)
    ? 1.f
    : std::numeric_limits<float>::infinity();

  float reach = GetReach(actor, hitData.source, reachPveHotfixMult);

  // For bow/crossbow shots we don't want to check melee radius
  if (IsBowOrCrossbowShot(hitData, actor.GetParent())) {
    constexpr float kExteriorCellWidthUnits = 4096.f;
    reach = kExteriorCellWidthUnits * 2;
  }

  return reach * reach > sqrDistance;
}

bool CanHit(const MpActor& actor, const HitData& hitData,
            const std::chrono::duration<float>& timePassed)
{
  WorldState* espmProvider = actor.GetParent();
  auto weapDNAM =
    espm::GetData<espm::WEAP>(hitData.source, espmProvider).weapDNAM;

  if (weapDNAM) {
    float speedMult = weapDNAM->speed;
    return timePassed.count() >= (1.1 * (1 / speedMult)) -
      (1.1 * (1 / speedMult) * (speedMult <= 0.75 ? 0.45 : 0.3));
  }

  throw std::runtime_error(
    fmt::format("Cannot get weapon speed from source: {0:x}", hitData.source));
}

bool ShouldBeBlocked(const MpActor& aggressor, const MpActor& target)
{
  NiPoint3 targetViewDirection = target.GetViewDirection();
  NiPoint3 aggressorDirection = aggressor.GetPos() - target.GetPos();
  if (targetViewDirection * aggressorDirection <= 0) {
    return false;
  }
  float angle =
    std::acos((targetViewDirection * aggressorDirection) /
              (targetViewDirection.Length() * aggressorDirection.Length()));
  return angle < 1;
}
}

void ActionListener::OnHit(const RawMessageData& rawMsgData,
                           const HitMessage& msg)
{
  MpActor* myActor = partOne.serverState.ActorByUser(rawMsgData.userId);

  if (!myActor) {
    ProbeRejectedHit(partOne.worldState, msg.data, "NO_USER_ACTOR", nullptr, nullptr);
    return spdlog::error(
      "ActionListener::OnHit - no Actor attached to userId {}",
      rawMsgData.userId);
  }

  // Aetherius DS-7: each hit carries a per-connection number; a number that
  // already arrived is the same hit again and must not apply twice. Hits
  // without a number (old clients) are rejected.
  UserInfo* userInfo = partOne.serverState.userInfo[rawMsgData.userId].get();
  if (!msg.data.hitSeq) {
    ProbeRejectedHit(partOne.worldState, msg.data, "NO_HIT_SEQ", nullptr, nullptr);
    if (userInfo && !userInfo->warnedMissingHitSeq) {
      userInfo->warnedMissingHitSeq = true;
      spdlog::warn("ActionListener::OnHit - userId {} sends hits without "
                   "hitSeq (outdated client); its hits are rejected",
                   rawMsgData.userId);
    }
    return;
  }
  if (userInfo) {
    const auto result = userInfo->hitSequences.Accept(*msg.data.hitSeq);
    if (result != HitSequenceWindow::Result::Accepted) {
      ProbeRejectedHit(partOne.worldState, msg.data,
                       result == HitSequenceWindow::Result::Duplicate
                         ? "DUPLICATE_HIT_SEQ"
                         : "STALE_HIT_SEQ",
                       nullptr, nullptr);
      return spdlog::debug("ActionListener::OnHit - userId {} hitSeq {} "
                           "already received or too old",
                           rawMsgData.userId, *msg.data.hitSeq);
    }
  }

  MpActor* aggressor = nullptr;

  HitData hitData = msg.data;
  if (hitData.aggressor == 0x14) {
    aggressor = myActor;
    hitData.aggressor = aggressor->GetFormId();
  } else {
    aggressor = &partOne.worldState.GetFormAt<MpActor>(hitData.aggressor);
    auto it = partOne.worldState.hosters.find(hitData.aggressor);
    if (it == partOne.worldState.hosters.end() ||
        it->second != myActor->GetFormId()) {
      spdlog::error("SendToNeighbours - No permission to send OnHit with "
                    "aggressor actor {:x}",
                    aggressor->GetFormId());
      ProbeRejectedHit(partOne.worldState, hitData, "NO_HOST_PERMISSION", aggressor, nullptr);
      return;
    }
  }

  if (hitData.target == 0x14) {
    hitData.target = myActor->GetFormId();
  }

  MpForm* targetForm = partOne.worldState.LookupFormById(hitData.target).get();
  MpObjectReference* targetRef =
    targetForm ? targetForm->AsObjectReference() : nullptr;
  if (!targetRef) {
    ProbeRejectedHit(partOne.worldState, hitData, "TARGET_NOT_FOUND", aggressor, nullptr);
    spdlog::error("ActionListener::OnHit - MpObjectReference not found for "
                  "hitData.target {:x}",
                  hitData.target);
    return;
  }

  const FormDesc& aggressorCellOrWorld = aggressor->GetCellOrWorld();
  const FormDesc& targetCellOrWorld = targetRef->GetCellOrWorld();

  if (aggressorCellOrWorld != targetCellOrWorld) {
    ProbeRejectedHit(partOne.worldState, hitData, "DIFFERENT_CELL", aggressor, targetRef);
    const PluginIndexMapping& pluginIndexMapping = partOne.worldState.pluginIndexMapping;
    spdlog::error(
      "ActionListener::OnHit - aggressor and targetRef are in different cells "
      "or world. Aggressor: {:x}, targetRef: {:x}, cellOrWorld of aggressor: "
      "{:x}, cellOrWorld of targetRef: {:x}",
      aggressor->GetFormId(), targetRef->GetFormId(),
      aggressorCellOrWorld.ToFormId(pluginIndexMapping),
      targetCellOrWorld.ToFormId(pluginIndexMapping));
    return;
  }

  // TODO: repair IsDistanceValid instead
  if (!IsBowOrCrossbowShot(hitData, &partOne.worldState)) {
    const NiPoint3& aggressorPos = aggressor->GetPos();
    const NiPoint3& targetPos = targetRef->GetPos();
    constexpr float kExteriorCellWidthUnits = 4096.f;
    if ((aggressorPos - targetPos).SqrLength() >
        kExteriorCellWidthUnits * kExteriorCellWidthUnits) {
      ProbeRejectedHit(partOne.worldState, hitData, "TOO_DISTANT", aggressor, targetRef);
      spdlog::error("ActionListener::OnHit - aggressor and targetRef are too "
                    "distant. Aggressor: {:x}, targetRef: {:x}",
                    aggressor->GetFormId(), targetRef->GetFormId());
      return;
    }
  }

  if (aggressor->IsDead()) {
    ProbeRejectedHit(partOne.worldState, hitData, "AGGRESSOR_DEAD", aggressor, targetRef);
    spdlog::debug(fmt::format("{:x} actor is dead and can't attack. "
                              "requesting respawn in order to fix death state",
                              aggressor->GetFormId()));
    aggressor->RespawnWithDelay(true);
    return;
  }

  auto sourceInEspm =
    partOne.GetEspm().GetBrowser().LookupById(hitData.source);

  // Managed grip damage comes exclusively from the host loop.
  const auto& mapping = partOne.worldState.pluginIndexMapping;
  const bool isGripCloak = (hitData.source & 0xffffff) == 0xe7da &&
    mapping.GetEspmFileIndex(hitData.source) == mapping.GetEspmFileIndexByFilename("Dawnguard.esm");
  if (IsCotvSpell(partOne.worldState, hitData.source, kGrip) ||
      (isGripCloak && aggressor->IsCreatedAsPlayer())) return;

  const bool isSourceSpell =
    sourceInEspm.rec && sourceInEspm.rec->GetType() == espm::SPEL::kType;

  const auto equipment = aggressor->GetEquipment();

  // AETHERIUS DMG-1: duas fontes mágicas que hoje são perdidas, cada uma opt-in.
  // A-01: NPC (sem usuário; hoster já conferido acima) não tem magia no Equipment do
  //       servidor. Aceita SPEL da lista do record (NPC_/RACE SPLO, MpActor::IsSpellLearned),
  //       o que cobre atronachs invocados e magos inimigos.
  // A-06: pergaminho (SCRL) que o atacante possui vira fonte mágica; antes caía no ramo de
  //       arma e lançava exceção em CanHit. O consumo do pergaminho continua fora do servidor.
  const auto& combatFixes = partOne.worldState.aetheriusCombatFixes;
  bool npcKnowsSpell = false;
  if (combatFixes.npcSpells && isSourceSpell &&
      partOne.serverState.UserByActor(aggressor) == Networking::InvalidUserId) {
    try {
      npcKnowsSpell = aggressor->IsSpellLearned(hitData.source);
    } catch (const std::exception& e) {
      spdlog::warn("ActionListener::OnHit - spell list of {:x} unreadable: {}",
                   aggressor->GetFormId(), e.what());
    }
  }
  // DMG-1b: com spellHitCadence o acerto exige o uso recente (que já gastou o pergaminho,
  // possivelmente o último), então a posse é conferida no SpellCast; sem a cadência, na bolsa.
  const bool isOwnedScroll = combatFixes.scrolls && sourceInEspm.rec &&
    sourceInEspm.rec->GetType() == espm::SCRL::kType &&
    (combatFixes.spellHitCadence || aggressor->GetInventory().HasItem(hitData.source));

  // AETHERIUS DMG-4 (magicItems): cajado e arma encantada mandam o acerto mágico com o ENCH como
  // fonte. Sem a opção, o servidor não tinha caminho para isso (o cliente nem enviava); com ela,
  // vale se o atacante empunha um item com esse encantamento.
  if (combatFixes.magicItems && sourceInEspm.rec &&
      sourceInEspm.rec->GetType() == espm::ENCH::kType) {
    const bool isNpc =
      partOne.serverState.UserByActor(aggressor) == Networking::InvalidUserId;
    if (!WieldsEnchantment(partOne.worldState, *aggressor, equipment, hitData.source, isNpc)) {
      ProbeRejectedHit(partOne.worldState, hitData, "ENCHANTMENT_NOT_WIELDED", aggressor, targetRef);
      return;
    }
    if (!ProbeHitPermission(SkySocialAllowsHit(partOne.worldState, aggressor, targetRef,
                            hitData.source), partOne.worldState, hitData, "SKYSOCIAL_DENIED", aggressor, targetRef) ||
        !ProbeHitPermission(SkyDeathAllowsHit(aggressor, targetRef), partOne.worldState, hitData, "SKYDEATH_DENIED", aggressor, targetRef)) {
      return;
    }
    OnSpellHit(aggressor, targetRef, hitData);
    return;
  }

  if ((isSourceSpell &&
       (equipment.IsSpellEquipped(hitData.source) || npcKnowsSpell)) ||
      isOwnedScroll) {
    if (!ProbeHitPermission(SkySocialAllowsHit(partOne.worldState, aggressor, targetRef,
                            hitData.source), partOne.worldState, hitData, "SKYSOCIAL_DENIED", aggressor, targetRef) ||
        !ProbeHitPermission(SkyDeathAllowsHit(aggressor, targetRef), partOne.worldState, hitData, "SKYDEATH_DENIED", aggressor, targetRef)) {
      return;
    }
    OnSpellHit(aggressor, targetRef, hitData);
    return;
  }

  const bool isUnarmed = IsUnarmedAttack(hitData.source);

  if (aggressor->IsBoundWeaponItem(hitData.source) &&
      !aggressor->AllowsBoundHit(hitData.source)) {
    ProbeRejectedHit(partOne.worldState, hitData, "BOUND_GRANT_INACTIVE", aggressor, targetRef);
    return;
  }

  // AETHERIUS DMG-2 (A-20): Equipment.inv traz o inventário inteiro do cliente; HasItem
  // aceitava golpe com qualquer arma da bolsa. Com requireWornWeapon, só a arma vestida.
  bool sourceUsable = equipment.inv.HasItem(hitData.source);
  if (sourceUsable && !isUnarmed &&
      partOne.worldState.aetheriusCombatFixes.requireWornWeapon) {
    sourceUsable = std::any_of(
      equipment.inv.entries.begin(), equipment.inv.entries.end(),
      [&](const Inventory::Entry& e) {
        return e.baseId == hitData.source && e.count > 0 &&
          e.GetWorn() != Inventory::Worn::None;
      });
    if (!sourceUsable) {
      ProbeRejectedHit(partOne.worldState, hitData, "WEAPON_NOT_WORN", aggressor, targetRef);
      return;
    }
  }

  if (sourceUsable || isUnarmed) {
    if (!ProbeHitPermission(SkySocialAllowsHit(partOne.worldState, aggressor, targetRef,
                            hitData.source), partOne.worldState, hitData, "SKYSOCIAL_DENIED", aggressor, targetRef) ||
        !ProbeHitPermission(SkyDeathAllowsHit(aggressor, targetRef), partOne.worldState, hitData, "SKYDEATH_DENIED", aggressor, targetRef)) {
      return;
    }
    OnWeaponHit(aggressor, targetRef, hitData, isUnarmed);
    return;
  }

  ProbeRejectedHit(partOne.worldState, hitData, "WEAPON_NOT_EQUIPPED", aggressor, targetRef);
  if (aggressor->GetInventory().HasItem(hitData.source) == false) {
    spdlog::debug("{:x} actor has no {:x} weapon and can't attack",
                  hitData.aggressor, hitData.source);
  }

  spdlog::debug("{:x} weapon is not equipped by {:x} actor and cannot be used",
                hitData.source, hitData.aggressor);
}

void ActionListener::OnUpdateAnimVariables(
  const RawMessageData& rawMsgData, const UpdateAnimVariablesMessage& msg)
{
  const MpActor* myActor = partOne.serverState.ActorByUser(rawMsgData.userId);
  if (!myActor) {
    throw std::runtime_error("Unable to change values without Actor attached");
  }

  // Índices do grafo humano não representam o grafo das feras. O servidor
  // também recusa clientes antigos que ainda enviem esse bloco na forma.
  const auto appearance = myActor->GetAppearance();
  if (myActor->IsVampireLordRace() ||
      (appearance && appearance->raceId == Equipment::kWerewolfBeastRace)) {
    return;
  }

  SendToNeighbours(myActor->idx, rawMsgData);
}

void ActionListener::OnSpellCast(const RawMessageData& rawMsgData,
                                 const SpellCastMessage& msg)
{
  // Aetherius SkyDeath/SkySocial: ferido, espírito ou inventário em recuperação
  // não usa esta ação.
  if (!msg.data.interruptCast &&
      (SkyDeathBlocksActions(partOne.serverState.ActorByUser(rawMsgData.userId)) ||
       SkySocialInventoryLocked(partOne.serverState.ActorByUser(rawMsgData.userId)))) {
    return;
  }

  MpActor* myActor = partOne.serverState.ActorByUser(rawMsgData.userId);

  if (!myActor) {
    throw std::runtime_error("Unable to change values without Actor attached");
  }

  MpActor* caster = nullptr;

  SpellCastData spellCastData = msg.data;

  if (IsCotvSpell(partOne.worldState, spellCastData.spell, kGrip) ||
      IsCotvSpell(partOne.worldState, spellCastData.spell, kWard)) {
    if (spellCastData.caster == 0x14 || spellCastData.caster == myActor->GetFormId()) {
      spellCastData.caster = myActor->GetFormId();
      OnLordCast(*myActor, rawMsgData.userId, std::move(spellCastData));
    }
    return;
  }

  if (spellCastData.interruptCast &&
      spellCastData.caster != myActor->GetFormId()) {
    return;
  }

  if (spellCastData.caster == 0x14 ||
      spellCastData.caster == myActor->GetFormId()) {
    caster = myActor;
    spellCastData.caster = caster->GetFormId();
  } else {
    caster = &partOne.worldState.GetFormAt<MpActor>(spellCastData.caster);
    const auto it = partOne.worldState.hosters.find(spellCastData.caster);

    if (it == partOne.worldState.hosters.end() ||
        it->second != myActor->GetFormId()) {
      spdlog::error(
        "SendToNeighbours - No permission to send OnSpellCast with "
        "caster actor {:x}",
        caster->GetFormId());
      return;
    }
  }

  if (spellCastData.target == 0x14) {
    spellCastData.target = myActor->GetFormId();
  }

  if (!spellCastData.interruptCast && caster->IsDead()) {
    spdlog::info(fmt::format("{:x} actor is dead and can't spell cast. "
                             "requesting respawn in order to fix death state",
                             caster->GetFormId()));
    caster->RespawnWithDelay(true);
    return;
  }

  const auto equipment = caster->GetEquipment();

  // AETHERIUS DMG-1b (A-06): o uso de um pergaminho chega como SpellCast com o ID do SCRL
  // (o TESSpellCastEvent do jogo traz o ScrollItem). Com fixes.scrolls, o uso vale se o
  // pergaminho estiver na bolsa; o servidor gasta 1 abaixo, e só então abre a janela de acerto.
  bool isScrollCast = false;
  if (partOne.worldState.aetheriusCombatFixes.scrolls) {
    const auto scrollLookup =
      partOne.worldState.GetEspm().GetBrowser().LookupById(spellCastData.spell);
    isScrollCast = scrollLookup.rec &&
      scrollLookup.rec->GetType() == espm::SCRL::kType;
  }

  if (!spellCastData.interruptCast && isScrollCast) {
    if (!caster->GetInventory().HasItem(spellCastData.spell)) {
      spdlog::info("ActionListener::OnSpellCast - scroll {0:x} not "
                   "found in inventory of {1:x}",
                   spellCastData.spell, caster->GetFormId());
      return;
    }
  } else if (!spellCastData.interruptCast && equipment.IsSpellEquipped(spellCastData.spell) == false) {
    spdlog::info("ActionListener::OnSpellCast - spell {0:x} not "
                 "found in equipment",
                 spellCastData.spell);
    return;
  }

  // Aetherius SkySocial: conjuração já autenticada (dono e magia equipada). Magias de
  // cura são resolvidas pelo gamemode, que pode redirecionar para um aliado do grupo.
  const auto socialMaximum = caster->GetMaximumValues();
  const std::string socialArgs = "[" + std::to_string(spellCastData.spell) +
    "," + std::to_string(spellCastData.target) + "," +
    (spellCastData.interruptCast ? "true" : "false") + "," +
    (spellCastData.isDualCasting ? "true" : "false") + "," +
    std::to_string(spellCastData.castingSource) + "," +
    std::to_string(socialMaximum.magicka) + "]";
  CustomEvent socialCast(caster->GetFormId(), "onSkySocialSpellCast",
                         socialArgs);
  // A interrupção autenticada é limpeza, inclusive após desequipar/morrer.
  // O gamemode recebe o fim, mas não pode vetar o encerramento visual.
  if (!socialCast.Fire(&partOne.worldState) && !spellCastData.interruptCast) {
    return;
  }

  if (!spellCastData.interruptCast &&
      !caster->OpenBoundWeaponCast(spellCastData.spell, spellCastData.castingSource,
                                  spellCastData.isDualCasting)) return;
  // Aetherius (19/11): o acerto desta magia usa o multiplicador de conjuração dupla se foi dupla.
  if (!spellCastData.interruptCast)
    aetherius::combat::NoteSpellCast(caster->GetFormId(), spellCastData.spell, spellCastData.isDualCasting);

  SendToNeighbours(myActor->idx, rawMsgData, true);

  if (spellCastData.interruptCast) {
    return;
  }

  // AETHERIUS DMG-1b: pergaminho gasto pelo servidor (o jogo já tirou 1 da bolsa local; o
  // SendInventoryUpdate de RemoveItem reenvia o inventário inteiro, como no disparo de flecha).
  if (isScrollCast) {
    caster->RemoveItem(spellCastData.spell, 1, nullptr);
  }

  // AETHERIUS DMG-2: cast aceito (dono, magia equipada, SkySocial) abre a janela de acertos.
  partOne.worldState.aetheriusSpellHitLedger.RecordCast(
    caster->GetFormId(), spellCastData.spell, std::chrono::steady_clock::now());

  auto& browser = partOne.worldState.GetEspm().GetBrowser();

  const std::array<VarValue, 1> args{ VarValue(
    std::make_shared<EspmGameObject>(
      browser.LookupById(spellCastData.spell))) };

  caster->SendPapyrusEvent("OnSpellCast", args.data(), args.size());

  const auto targetRef = std::dynamic_pointer_cast<MpObjectReference>(
    partOne.worldState.LookupFormById(spellCastData.target));

  if (!targetRef) {
    spdlog::info(
      "ActionListener::OnSpellCast - MpObjectReference not found for "
      "spellCastData.target {:x}",
      spellCastData.target);
    return;
  }

  // TODO: apply magic effects if this is not a fireball-like spell.
  // Previous attempt was not successful, so it was deleted.
}

bool ActionListener::IsLiveLordCast(const LordCast& cast, MpActor& caster,
                                   CastClock::time_point now) const
{
  return now < cast.expires && partOne.serverState.ActorByUser(cast.user) == &caster &&
    cast.profile == caster.GetProfileId() && cast.cell == caster.GetCellOrWorld() &&
    LordSession(caster) == cast.session && EquippedInHand(caster, cast.message.data) &&
    !SkyDeathBlocksActions(&caster) && !SkySocialInventoryLocked(&caster);
}

void ActionListener::RelayLordCast(LordCast& cast, const MpActor& caster, bool stopped)
{
  const auto send = [&](Networking::UserId user, const SpellCastMessage& msg) {
    if (partOne.serverState.IsConnected(user))
      partOne.GetSendTarget().Send(user, msg, true);
  };
  if (stopped) {
    auto end = cast.message;
    end.data.interruptCast = true;
    for (auto user : cast.viewers) send(user, end);
    return;
  }
  for (auto* observer : caster.GetActorListeners()) {
    const auto user = partOne.serverState.UserByActor(observer);
    if (user != Networking::InvalidUserId && user != cast.user &&
        cast.viewers.insert(user).second) send(user, cast.message);
  }
}

void ActionListener::NotifyLordCastEnded(const MpActor& owner, Networking::UserId user,
                                         uint32_t spell, int32_t hand, uint32_t clientCastId)
{
  if (!clientCastId || partOne.serverState.ActorByUser(user) != &owner ||
      !partOne.serverState.IsConnected(user)) return;
  partOne.SendCustomPacket(user, nlohmann::json{
    {"customPacketType", "aetheriusLordCastEnded"}, {"actor", owner.GetFormId()},
    {"spell", spell}, {"hand", hand}, {"castId", clientCastId},
  }.dump());
}

void ActionListener::StopLordCast(const LordHand& hand, bool notifyOwner)
{
  const auto it = lordCasts.find(hand);
  if (it == lordCasts.end()) return;
  auto cast = std::move(it->second);
  lordCasts.erase(it);
  if (cast.targetId) gripTargets.erase(cast.targetId);
  const auto form = cast.caster.lock();
  if (auto* caster = form ? form->AsActor() : nullptr) {
    RelayLordCast(cast, *caster, true);
    if (notifyOwner)
      NotifyLordCastEnded(*caster, cast.user, cast.message.data.spell, hand.second, cast.clientCastId);
  }
}

void ActionListener::ClearLordCasts(uint32_t actorId)
{
  StopLordCast({actorId, SpellType::Left});
  StopLordCast({actorId, SpellType::Right});
}

void ActionListener::OnLordCast(MpActor& owner, Networking::UserId user, SpellCastData cast)
{
  if (cast.castingSource != SpellType::Left && cast.castingSource != SpellType::Right)
    return;
  const LordHand hand{owner.GetFormId(), cast.castingSource};
  const auto now = CastClock::now();
  auto prior = lordCasts.find(hand);
  if (cast.interruptCast) {
    if (prior != lordCasts.end() && prior->second.message.data.spell == cast.spell)
      StopLordCast(hand, false); // The owner already released this cast.
    return;
  }

  const auto session = LordSession(owner);
  if (!session || !owner.IsCreatedAsPlayer() || owner.IsRaceMenuOpen() ||
      !EquippedInHand(owner, cast) ||
      !owner.IsSpellLearned(cast.spell)) return;
  if (prior != lordCasts.end() && prior->second.message.data.spell == cast.spell &&
      IsLiveLordCast(prior->second, owner, now)) return;
  StopLordCast(hand);

  auto& world = partOne.worldState;
  const bool grip = IsCotvSpell(world, cast.spell, kGrip);
  const auto target = grip ? world.FindLoadedForm(cast.target).lock() : nullptr;
  if (grip) {
    auto* npc = target ? target->AsActor() : nullptr;
    if (!npc || !GripCanReach(owner, *npc) || HoldsGripTarget(*npc) ||
        !(owner.GetViewDirection() * (npc->GetPos() - owner.GetPos()) > 0) ||
        std::find(npc->GetActorListeners().begin(), npc->GetActorListeners().end(), &owner) ==
          npc->GetActorListeners().end() ||
        !SkySocialAllowsHit(world, &owner, npc, cast.spell) ||
        !SkyDeathAllowsHit(&owner, npc)) return;
  }

  if (grip) {
    const auto stale = gripTargets.find(cast.target);
    if (stale != gripTargets.end()) StopLordCast(stale->second);
  }
  auto social = CustomEvent(owner.GetFormId(), "onSkySocialSpellCast",
    nlohmann::json::array({cast.spell, grip ? cast.target : owner.GetFormId(),
      false, false, cast.castingSource, owner.GetMaximumValues().magicka}).dump());
  if (!social.Fire(&world)) return;
  // Preserve the original Self visual on observers. The NPC selected by the
  // host lives only inside the lease and is never passed to native spell replay.
  const auto targetId = grip ? cast.target : 0u;
  cast.target = owner.GetFormId();
  cast.isDualCasting = false;
  SpellCastMessage presentation;
  presentation.data = std::move(cast);
  auto& active = lordCasts.emplace(hand, LordCast{
    std::move(presentation), world.FindLoadedForm(owner.GetFormId()), target, targetId,
    user, owner.GetProfileId(), session, 0, owner.GetCellOrWorld(), now + kLordLease,
    now, now + std::chrono::seconds(1), {}
  }).first->second;
  if (targetId) gripTargets.emplace(targetId, hand);
  RelayLordCast(active, owner, false);
}

bool ActionListener::HoldsGripTarget(const MpActor& target) const
{
  if (target.IsCreatedAsPlayer() || target.GetUserId() != Networking::InvalidUserId)
    return false;
  const auto claim = gripTargets.find(target.GetFormId());
  if (claim == gripTargets.end()) return false;
  const auto it = lordCasts.find(claim->second);
  if (it == lordCasts.end() || it->second.target.lock().get() != &target) return false;
  const auto form = it->second.caster.lock();
  auto* caster = form ? form->AsActor() : nullptr;
  return caster && IsLiveLordCast(it->second, *caster, CastClock::now());
}

void ActionListener::TickLordCasts()
{
  const auto now = CastClock::now();
  for (auto it = lordCasts.begin(); it != lordCasts.end();) {
    const auto key = it->first;
    auto& cast = (it++)->second;
    if (now < cast.nextPull) continue;
    cast.nextPull = now + kGripPullInterval;
    const auto form = cast.caster.lock();
    auto* caster = form ? form->AsActor() : nullptr;
    if (!caster || !IsLiveLordCast(cast, *caster, now)) {
      StopLordCast(key);
      continue;
    }
    if (cast.targetId) {
      const auto target = cast.target.lock();
      auto* npc = target ? target->AsActor() : nullptr;
      if (!npc || partOne.worldState.FindLoadedForm(npc->GetFormId()).lock() != target ||
          !GripCanReach(*caster, *npc)) {
        StopLordCast(key);
        continue;
      }
      try {
        PullWithGrip(cast, *caster, *npc, now);
      } catch (const std::exception& error) {
        spdlog::warn("Vampiric Grip {:x}: {}", npc->GetFormId(), error.what());
        StopLordCast(key);
        continue;
      }
    }
    RelayLordCast(cast, *caster, false);
  }
}

float ActionListener::ApplyBloodWard(MpActor& target, float damage) const
{
  if (damage <= 0.f) return damage;
  const auto now = CastClock::now();
  for (int hand : {SpellType::Left, SpellType::Right}) {
    const auto it = lordCasts.find({target.GetFormId(), hand});
    if (it != lordCasts.end() && it->second.caster.lock().get() == &target &&
        IsCotvSpell(partOne.worldState, it->second.message.data.spell, kWard) &&
        IsLiveLordCast(it->second, target, now))
      return std::max(0.f, damage - 100.f); // COTV WardPower magnitude, once per hit.
  }
  return damage;
}

void ActionListener::PullWithGrip(LordCast& cast, MpActor& caster, MpActor& target,
                                  CastClock::time_point now)
{
  const auto spell = cast.message.data.spell;
  if (!SkySocialAllowsHit(partOne.worldState, &caster, &target, spell) ||
      !SkyDeathAllowsHit(&caster, &target)) return;

  const auto offset = caster.GetPos() - target.GetPos();
  const auto distance = std::hypot(offset[0], offset[1]);
  if (distance > kGripStop) {
    const float fraction = std::min(kGripStep, distance - kGripStop) / distance;
    const NiPoint3 pos = target.GetPos() + NiPoint3{offset[0] * fraction, offset[1] * fraction, 0.f};
    target.SetPos(pos, SetPosMode::CalledByUpdateMovement);
    const auto& angle = target.GetAngle();
    TeleportMessage pull;
    pull.idx = target.GetIdx();
    pull.pos = {pos[0], pos[1], pos[2]};
    pull.rot = {angle[0], angle[1], angle[2]};
    pull.worldOrCell = target.GetCellOrWorld().ToFormId(partOne.worldState.pluginIndexMapping);
    for (auto* observer : target.GetActorListeners()) {
      const auto user = partOne.serverState.UserByActor(observer);
      if (user != Networking::InvalidUserId) partOne.GetSendTarget().Send(user, pull, true);
    }
  }
  if (now < cast.nextDrain) return;
  cast.nextDrain = now + std::chrono::seconds(1);
  if ((caster.GetPos() - target.GetPos()).SqrLength() > kGripDrainRadius * kGripDrainRadius)
    return;

  const float maxHealth = target.GetMaximumValues().health;
  if (!std::isfinite(maxHealth) || maxHealth <= 0.f) return;
  auto values = target.GetActorValues();
  const float before = values.healthPercentage;
  values.healthPercentage = std::max(0.f, before - 5.f / maxHealth); // Dawnguard 00E7DA.
  const std::vector<espm::ActorValue> healthOnly{espm::ActorValue::Health};
  target.NetSetPercentages(values, &caster, healthOnly, spell);
  const float removed = std::clamp(
    (before - target.GetActorValues().healthPercentage) * maxHealth, 0.f, 5.f);
  if (removed > 0.f) caster.RestoreActorValue(espm::ActorValue::Health, removed);
}

void ActionListener::OnUnknown(const RawMessageData& rawMsgData)
{
  spdlog::warn("ActionListener::OnUnknown - Got unhandled message");
}

namespace {
// Aetherius: modo invulnerável do painel da staff. O gamemode grava no ator
// "aetheriusInvulnerableUntil" (epoch em ms) e renova a cada poucos segundos
// enquanto o modo estiver ativo; sem renovação (staff saiu, servidor caiu) a
// proteção vence sozinha. Golpes de arma e magia nesse alvo não causam dano.
bool IsAetheriusInvulnerable(const MpObjectReference& target)
{
  const auto& dump =
    target.GetDynamicFields().GetValueDump("aetheriusInvulnerableUntil");
  if (dump == "null") {
    return false;
  }
  double until = 0.0;
  try {
    const auto value = nlohmann::json::parse(dump);
    if (!value.is_number()) {
      return false;
    }
    until = value.get<double>();
  } catch (...) {
    return false;
  }
  const double now = std::chrono::duration<double, std::milli>(
                       std::chrono::system_clock::now().time_since_epoch())
                       .count();
  return until > now;
}

// AETHERIUS DS-0b: copies an accepted hit into the development probe. Called
// only when the probe is installed; reads host state, changes nothing.
void ProbeAcceptedHit(aetherius::combat::CombatProbe& probe, WorldState& world,
                      const MpActor& aggressor, const MpActor& target,
                      const HitData& hit, bool clientBlocked, bool magic,
                      float damage, float healthBefore, float healthCandidate, float maximumHealth)
{
  using Family = aetherius::combat::CombatProbe::Family;
  aetherius::combat::CombatProbe::HitInput input;
  input.aggressor = aggressor.GetFormId();
  input.target = target.GetFormId();
  input.source = hit.source;
  input.projectile = hit.projectile;
  input.family = magic ? Family::Magic
    : IsUnarmedAttack(hit.source)
    ? Family::Unarmed
    : (IsBowOrCrossbowShot(hit, &world) ? Family::Ranged : Family::Melee);
  input.power = hit.isPowerAttack;
  input.sneak = hit.isSneakAttack;
  input.bash = hit.isBashAttack;
  input.blocked = hit.isHitBlocked;
  input.clientBlocked = clientBlocked;
  input.damage = damage;
  if (!magic) input.cadence = probe.LatestCadence(aggressor.GetFormId());
  input.targetMaximumHealth = maximumHealth;
  input.healthBefore = healthBefore;
  input.healthCandidate = healthCandidate;
  // Effective value after NetSetPercentages and its hooks (SkyDeath).
  input.healthAfter = target.GetActorValues().healthPercentage;
  input.aggressorBlockActive = aggressor.IsBlockActive();
  input.aggressorIsBlocking = aggressor.GetAnimationVariableBool("IsBlocking");
  input.targetBlockActive = target.IsBlockActive();
  input.targetIsBlocking = target.GetAnimationVariableBool("IsBlocking");
  input.aggressorSneaking = aggressor.GetAnimationVariableBool("IsSneaking");
  input.aggressorState = probe.CaptureState(&aggressor, world);
  input.targetState = probe.CaptureState(&target, world);
  probe.RecordHit(input, aetherius::combat::CombatProbeNowMs());
}
}

void ActionListener::OnSpellHit(MpActor* aggressor,
                                MpObjectReference* targetRef,
                                const HitData& hitData)
{
  // Aetherius SkySocial: magia de cura não entra no caminho de dano.
  CustomEvent socialSpellHit(aggressor->GetFormId(), "onSkySocialSpellHit",
                             "[" + std::to_string(hitData.source) + "," +
                               std::to_string(targetRef ? targetRef->GetFormId() : 0) +
                               "]");
  if (!socialSpellHit.Fire(&partOne.worldState)) {
    ProbeRejectedHit(partOne.worldState, hitData, "SKYSOCIAL_SPELL_DENIED", aggressor, targetRef);
    return;
  }

  // AETHERIUS DMG-2 (A-09/A-21): cadência por (agressor, feitiço, alvo) e, para magia de mão
  // de jogador, acerto só depois de um cast aceito, um acerto por alvo por cast.
  if (partOne.worldState.aetheriusCombatFixes.spellHitCadence && targetRef) {
    bool concentration = false;
    bool rune = false; // TargetLocation (runas) dispara muito depois do cast
    const auto lookup = partOne.GetEspm().GetBrowser().LookupById(hitData.source);
    if (const auto* spel = espm::Convert<espm::SPEL>(lookup.rec)) {
      const auto data = spel->GetData(partOne.worldState.GetEspmCache());
      concentration = data.spellItem &&
        data.spellItem->castType == espm::SPEL::CastType::Concentration;
      rune = data.spellItem &&
        data.spellItem->delivery == espm::SPEL::Delivery::TargetLocation;
    } else if (IsConcentrationEnchantment(partOne.worldState, lookup)) {
      concentration = true; // DMG-4: cajado de concentração, magnitude por segundo
    }
    const auto eq = aggressor->GetEquipment();
    const bool handSpell = eq.leftSpell.value_or(0) == hitData.source ||
      eq.rightSpell.value_or(0) == hitData.source;
    // DMG-1b: pergaminho de jogador também exige o uso (SpellCast) que o gastou.
    const bool isScroll = lookup.rec && lookup.rec->GetType() == espm::SCRL::kType;
    const bool requireCast = (handSpell || isScroll) && !rune &&
      partOne.serverState.UserByActor(aggressor) != Networking::InvalidUserId;
    const auto verdict = partOne.worldState.aetheriusSpellHitLedger.AcceptHit(
      aggressor->GetFormId(), hitData.source, targetRef->GetFormId(),
      concentration, requireCast, std::chrono::steady_clock::now());
    if (verdict != aetherius::combat::SpellHitLedger::Result::Accepted) {
      ProbeRejectedHit(partOne.worldState, hitData,
                       verdict == aetherius::combat::SpellHitLedger::Result::NoRecentCast
                         ? "SPELL_NO_RECENT_CAST"
                         : verdict == aetherius::combat::SpellHitLedger::Result::TooFast
                         ? "SPELL_HIT_TOO_FAST"
                         : "SPELL_ALREADY_HIT_THIS_CAST",
                       aggressor, targetRef);
      return;
    }
  }

  SendPapyrusOnHitEvent(aggressor, targetRef, hitData);

  auto* targetActorPtr = targetRef ? targetRef->AsActor() : nullptr;
  if (!targetActorPtr) {
    ProbeRejectedHit(partOne.worldState, hitData, "TARGET_NOT_ACTOR", aggressor, targetRef);
    return; // Not an actor, damage calculation is not needed
  }

  // AETHERIUS DMG-2 (A-22): golpe em cadáver não gera dano, evento de acerto nem desgaste.
  if (partOne.worldState.aetheriusCombatFixes.rejectDeadTargets && targetActorPtr->IsDead()) {
    ProbeRejectedHit(partOne.worldState, hitData, "TARGET_DEAD", aggressor, targetRef);
    return;
  }

  if (IsAetheriusInvulnerable(*targetActorPtr)) {
    ProbeRejectedHit(partOne.worldState, hitData, "TARGET_INVULNERABLE", aggressor, targetRef);
    spdlog::info("OnSpellHit - Target {:x} is invulnerable (staff mode)",
                 targetActorPtr->GetFormId());
    return;
  }

  auto targetActorValues = targetActorPtr->GetChangeForm().actorValues;
  const float probeHealthBefore = targetActorValues.healthPercentage; // AETHERIUS DS-0b

  SpellCastData spellCastData{ aggressor->GetFormId(),
                               targetActorPtr->GetFormId(),
                               hitData.source,
                               false,
                               false,
                               SpellType::Left };

  // Aetherius (09/11): erro no cálculo (record ausente, plugin trocado) recusa só este impacto, antes
  // de gravar a vida, e fica no log; dano NaN/infinito também é recusado.
  float damage = 0.f;
  try {
    damage =
      partOne.CalculateDamage(*aggressor, *targetActorPtr, spellCastData);
  } catch (const std::exception& error) {
    ProbeRejectedHit(partOne.worldState, hitData, "SPELL_DAMAGE_ERROR", aggressor, targetRef);
    spdlog::error("OnSpellHit - spell {:x} from {:x} on {:x} rejected: {}",
                  hitData.source, aggressor->GetFormId(),
                  targetActorPtr->GetFormId(), error.what());
    return;
  }
  if (!std::isfinite(damage)) {
    ProbeRejectedHit(partOne.worldState, hitData, "SPELL_DAMAGE_INVALID", aggressor, targetRef);
    spdlog::warn("OnSpellHit - spell {:x} from {:x} on {:x}: invalid damage",
                 hitData.source, aggressor->GetFormId(),
                 targetActorPtr->GetFormId());
    return;
  }
  damage = ApplyBloodWard(*targetActorPtr, std::max(0.f, damage));

  float probeMaximumHealth = 0; // DS-0d: reuse the existing maximum calculation
  targetActorValues.healthPercentage = CalculateCurrentHealthPercentage(
    *targetActorPtr, damage, targetActorValues.healthPercentage, &probeMaximumHealth);

  static const auto kHealthAvFilter =
    std::vector<espm::ActorValue>{ espm::ActorValue::Health };

  targetActorPtr->NetSetPercentages(targetActorValues, aggressor,
                                    kHealthAvFilter, hitData.source);
  ApplySpellHealthAbsorb(partOne.worldState, *aggressor, *targetActorPtr,
                         hitData.source, damage, probeHealthBefore,
                         targetActorValues.healthPercentage,
                         probeMaximumHealth);
  // Aetherius (19/11, fixes.spellStamina): magias de gelo e de dano de stamina tiram stamina do
  // alvo (report: "nenhum feitiço drena o vigor do alvo"). O servidor só aplicava a vida.
  if (partOne.worldState.aetheriusCombatFixes.spellStamina && damage > 0.f) {
    float stamina = 0.f;
    try {
      stamina = TES5DamageFormula::SpellStaminaDamage(&partOne.worldState, hitData.source, *aggressor, *targetActorPtr);
    } catch (const std::exception& e) {
      spdlog::warn("OnSpellHit - stamina of spell {:x}: {}", hitData.source, e.what());
    }
    const float maxStamina = targetActorPtr->GetMaximumValues().stamina;
    if (std::isfinite(stamina) && stamina > 0.f && maxStamina > 0.f) {
      auto values = targetActorPtr->GetActorValues();
      values.staminaPercentage = std::max(0.f, values.staminaPercentage - stamina / maxStamina);
      static const auto kStaminaAvFilter = std::vector<espm::ActorValue>{ espm::ActorValue::Stamina };
      targetActorPtr->NetSetPercentages(values, aggressor, kStaminaAvFilter, hitData.source);
    }
  }
  if (auto* probe = aetherius::combat::ActiveCombatProbe()) { // AETHERIUS DS-0b
    ProbeAcceptedHit(*probe, partOne.worldState, *aggressor, *targetActorPtr,
                     hitData, hitData.isHitBlocked, true, damage,
                     probeHealthBefore, targetActorValues.healthPercentage, probeMaximumHealth);
  }

  spdlog::info("OnSpellHit - Target {0:x} is hit by {1:x} spell on {2} "
               "damage. By caster: {3:x})",
               spellCastData.target, spellCastData.spell, damage,
               spellCastData.caster);
}

void ActionListener::OnWeaponHit(MpActor* aggressor,
                                 MpObjectReference* targetRef, HitData hitData,
                                 [[maybe_unused]] bool isUnarmed)
{
  const auto currentHitTime = std::chrono::steady_clock::now();
  const bool probeClientBlocked = hitData.isHitBlocked; // AETHERIUS DS-0b
  if (hitData.isBashAttack && aggressor->HasVampireStrength()) {
    hitData.isBashAttack = aggressor->GetCombatAttackEvidence().Confirm(
      aetherius::combat::ds5b::AttackEvidence::Kind::Bash,
      aggressor->GetFormId(), aggressor->GetNpcGeneration(), currentHitTime);
  }

  SendPapyrusOnHitEvent(aggressor, targetRef, hitData);

  auto* targetActorPtr = targetRef ? targetRef->AsActor() : nullptr;
  if (!targetActorPtr) {
    ProbeRejectedHit(partOne.worldState, hitData, "TARGET_NOT_ACTOR", aggressor, targetRef);
    return; // Not an actor, damage calculation is not needed
  }

  // AETHERIUS DMG-2 (A-22): golpe em cadáver não gera dano, evento de acerto nem desgaste.
  if (partOne.worldState.aetheriusCombatFixes.rejectDeadTargets && targetActorPtr->IsDead()) {
    ProbeRejectedHit(partOne.worldState, hitData, "TARGET_DEAD", aggressor, targetRef);
    return;
  }

  auto& targetActor = *targetActorPtr;

  if (IsAetheriusInvulnerable(targetActor)) {
    ProbeRejectedHit(partOne.worldState, hitData, "TARGET_INVULNERABLE", aggressor, targetRef);
    spdlog::info("OnWeaponHit - Target {:x} is invulnerable (staff mode)",
                 targetActor.GetFormId());
    return;
  }

  const auto lastHitTimeAnyTarget = aggressor->GetLastHitTime(std::nullopt);
  const std::chrono::duration<float> timePassedAnyTarget =
    currentHitTime - lastHitTimeAnyTarget;

  if (auto* probe = aetherius::combat::ActiveCombatProbe()) {
    const auto lookup = aggressor->GetParent()->GetEspm().GetBrowser().LookupById(hitData.source);
    const auto* weapon = espm::Convert<espm::WEAP>(lookup.rec);
    const auto speed = weapon ? weapon->GetData(aggressor->GetParent()->GetEspmCache()).weapDNAM : nullptr;
    probe->RecordAttackAttempt(aggressor->GetFormId(), speed ? speed->speed : 0, speed != nullptr,
      timePassedAnyTarget.count() * 1000.f, lastHitTimeAnyTarget != std::chrono::steady_clock::time_point{}, currentHitTime);
  }
  constexpr float kSplashTimeWindow = 0.1f;
  constexpr size_t kMaxSplashTargets = 4;

  // Splash attack detection. Non-vanilla feature, fixes anticheat-vs-mod
  // issues
  const bool isSplash = timePassedAnyTarget.count() < kSplashTimeWindow;

  if (isSplash) {
    spdlog::info("Splash attack detected from aggressor {:x} to target {:x}",
                 aggressor->GetFormId(), targetActor.GetFormId());

    // Check if THIS specific target was hit recently
    auto lastHitSpecific = aggressor->GetLastHitTime(targetActor.GetFormId());
    std::chrono::duration<float> timeSinceSpecific =
      currentHitTime - lastHitSpecific;

    // If the specific target was hit faster than the splash window
    if (timeSinceSpecific.count() < kSplashTimeWindow) {
      ProbeRejectedHit(partOne.worldState, hitData, "SPLASH_TARGET_COOLDOWN", aggressor, targetRef);
      spdlog::warn("Splash attack from {:x} to {:x} ignored, target hit "
                   "too recently",
                   aggressor->GetFormId(), targetActor.GetFormId());
      return;
    }

    if (aggressor->CountRecentHits(std::chrono::duration<float>(
          kSplashTimeWindow)) >= kMaxSplashTargets) {
      ProbeRejectedHit(partOne.worldState, hitData, "SPLASH_TARGET_LIMIT", aggressor, targetRef);
      spdlog::warn("Splash attack from {:x} to {:x} ignored, too many "
                   "targets hit recently",
                   aggressor->GetFormId(), targetActor.GetFormId());
      return;
    }
  } else if (!CanHit(*aggressor, hitData, timePassedAnyTarget)) {
    ProbeRejectedHit(partOne.worldState, hitData, "ATTACK_COOLDOWN", aggressor, targetRef);
    WorldState* espmProvider = targetActor.GetParent();
    auto weapDNAM =
      espm::GetData<espm::WEAP>(hitData.source, espmProvider).weapDNAM;
    float expectedAttackTime = (1.1 * (1 / weapDNAM->speed)) -
      (1.1 * (1 / weapDNAM->speed) * (weapDNAM->speed <= 0.75 ? 0.45 : 0.3));
    spdlog::debug(
      "OnWeaponHit - Target {0:x} is not available for attack due to fast "
      "attack speed. Weapon: {1:x}. Elapsed time: {2}. Expected attack time: "
      "{3}",
      hitData.target, hitData.source, timePassedAnyTarget.count(),
      expectedAttackTime);
    return;
  }

  // AETHERIUS DMG-2 (A-23): o IsDistanceValid acima está desligado (caixas de criatura) e só
  // valia o teto de 4096 u do OnHit. Com fixes.meleeReach, golpe corpo a corpo precisa estar a até
  // alcance da arma (GetReach: WEAP.reach × fCombatDistance, ou RACE.unarmedReach) + folga,
  // medido centro a centro nas posições do servidor. Folga maior para NPC (caixas grandes).
  if (partOne.worldState.aetheriusCombatFixes.meleeReach &&
      !IsBowOrCrossbowShot(hitData, aggressor->GetParent())) {
    const bool playerAggressor =
      partOne.serverState.UserByActor(aggressor) != Networking::InvalidUserId;
    const float limit = GetReach(*aggressor, hitData.source, 1.f) +
      (playerAggressor ? 512.f : 1024.f);
    if ((aggressor->GetPos() - targetActor.GetPos()).SqrLength() > limit * limit) {
      ProbeRejectedHit(partOne.worldState, hitData, "OUT_OF_REACH", aggressor, targetRef);
      spdlog::debug("OnWeaponHit - {:x} out of reach of {:x} (limit {})",
                    targetActor.GetFormId(), aggressor->GetFormId(), limit);
      return;
    }
  }

  // if (IsDistanceValid(*aggressor, targetActor, hitData) == false) {
  //   float distance =
  //     std::sqrt(GetSqrDistanceToBounds(*aggressor, targetActor));

  //   // TODO: fix bounding boxes for creatures such as chicken, mudcrab, etc
  //   float reachPveHotfixMult =
  //     (aggressor->GetBaseId() <= 0x7 && targetActor.GetBaseId() <= 0x7)
  //     ? 1.f
  //     : std::numeric_limits<float>::infinity();

  //   float reach = GetReach(*aggressor, hitData.source, reachPveHotfixMult);
  //   uint32_t aggressorId = aggressor->GetFormId();
  //   uint32_t targetId = targetActor.GetFormId();
  //   spdlog::debug(
  //     fmt::format("{:x} actor can't reach {:x} target because distance {} is
  //     "
  //                 "greater then first actor attack radius {}",
  //                 aggressorId, targetId, distance, reach));
  //   return;
  // }

  ActorValues currentActorValues = targetActor.GetChangeForm().actorValues;

  float healthPercentage = currentActorValues.healthPercentage;

  if (targetActor.IsBlockActive()) {
    if (ShouldBeBlocked(*aggressor, targetActor)) {
      bool isRemoteBowAttack = false;

      auto sourceLookupResult =
        targetActor.GetParent()->GetEspm().GetBrowser().LookupById(
          hitData.source);
      if (sourceLookupResult.rec &&
          sourceLookupResult.rec->GetType() == espm::WEAP::kType) {
        auto weapData =
          espm::GetData<espm::WEAP>(hitData.source, targetActor.GetParent());
        if (weapData.weapDNAM) {
          if (weapData.weapDNAM->animType == espm::WEAP::AnimType::Bow ||
              weapData.weapDNAM->animType == espm::WEAP::AnimType::Crossbow) {
            if (!hitData.isBashAttack) {
              isRemoteBowAttack = true;
            }
          }
        }
      }

      bool isBlockingByShield = false;

      auto targetActorEquipmentEntries =
        targetActor.GetEquipment().inv.entries;
      for (auto& entry : targetActorEquipmentEntries) {
        if (entry.GetWorn() != Inventory::Worn::None) {
          auto res =
            targetActor.GetParent()->GetEspm().GetBrowser().LookupById(
              entry.baseId);
          if (res.rec && res.rec->GetType() == espm::ARMO::kType) {
            auto data =
              espm::GetData<espm::ARMO>(entry.baseId, targetActor.GetParent());
            bool isShield = data.equipSlotId > 0;
            if (isShield) {
              isBlockingByShield = isShield;
            }
          }
        }
      }

      if (!isRemoteBowAttack || isBlockingByShield) {
        hitData.isHitBlocked = true;
      }
    }
  }

  // AETHERIUS DMG-3 (A-04): as flags isPowerAttack/isSneakAttack vêm do cliente do atacante.
  // Ataque forte só vale com a animação de power attack aceita pelo host há até 1,5 s, do mesmo
  // hoster e geração (AttackEvidence do DS-5b, já gravada em OnUpdateAnimation). Animação
  // desconhecida (mods direcionais) vira golpe convencional, como decidido no ADR D5/Q7.
  if (partOne.worldState.aetheriusCombatFixes.powerAttackEvidence && hitData.isPowerAttack) {
    uint32_t owner = 0;
    if (aggressor->IsCreatedAsPlayer()) {
      owner = aggressor->GetFormId();
    } else if (const auto it = partOne.worldState.hosters.find(aggressor->GetFormId());
               it != partOne.worldState.hosters.end()) {
      owner = it->second;
    }
    if (!owner ||
        !aggressor->GetCombatAttackEvidence().Confirm(
          aetherius::combat::ds5b::AttackEvidence::Kind::Power, owner,
          aggressor->GetNpcGeneration(), currentHitTime)) {
      hitData.isPowerAttack = false;
    }
  }
  if (partOne.worldState.aetheriusCombatFixes.ignoreClientSneak) {
    hitData.isSneakAttack = false;
  }

  // AETHERIUS DMG-3 (A-15/A-05): acerto de arco/besta de jogador consome um disparo
  // registrado pelo PlayerBowShot; a força da puxada escala o dano como no motor.
  float drawFactor = 1.f;
  if (partOne.worldState.aetheriusCombatFixes.bowShotLedger && !hitData.isBashAttack &&
      IsBowOrCrossbowShot(hitData, aggressor->GetParent()) &&
      partOne.serverState.UserByActor(aggressor) != Networking::InvalidUserId) {
    const auto* shot = partOne.worldState.aetheriusBowShotLedger.ConsumeShot(
      aggressor->GetFormId(), hitData.source, currentHitTime);
    if (!shot) {
      ProbeRejectedHit(partOne.worldState, hitData, "NO_MATCHING_SHOT", aggressor, targetRef);
      return;
    }
    drawFactor = std::clamp(shot->power,
                            partOne.worldState.aetheriusCombatFixes.arrowMinPower, 1.f);
  }

  float damage = partOne.CalculateDamage(*aggressor, targetActor, hitData) * drawFactor;
  damage = aggressor->ApplyVampireStrength(damage, hitData.source, hitData.isBashAttack);
  damage = damage < 0.f ? 0.f : damage;
  float outBaseHealth = 0.f;
  currentActorValues.healthPercentage = CalculateCurrentHealthPercentage(
    targetActor, damage, healthPercentage, &outBaseHealth);

  currentActorValues.healthPercentage =
    currentActorValues.healthPercentage < 0.f
    ? 0.f
    : currentActorValues.healthPercentage;

  targetActor.NetSetPercentages(
    currentActorValues, aggressor,
    std::vector<espm::ActorValue>{ espm::ActorValue::Health }, hitData.source);
  aggressor->SetLastHitTime(targetActor.GetFormId(), currentHitTime);
  {
    AetheriusHitEvent hitEvent(aggressor->GetFormId(), targetActor.GetFormId(),
                               hitData.source, hitData.isHitBlocked,
                               hitData.isBashAttack, damage);
    hitEvent.Fire(&partOne.worldState);
  }
  if (auto* probe = aetherius::combat::ActiveCombatProbe()) { // AETHERIUS DS-0b
    ProbeAcceptedHit(*probe, partOne.worldState, *aggressor, targetActor,
                     hitData, probeClientBlocked, false, damage,
                     healthPercentage, currentActorValues.healthPercentage, outBaseHealth);
  }
  // AETHERIUS D-P1: accepted physical hit; damage calculation above is untouched.
  if (partOne.worldState.aetheriusWeaponPoison) {
    aggressor->ApplyWeaponPoisonHit(targetActor, hitData.source, hitData.isHitBlocked,
      hitData.isBashAttack, currentActorValues.healthPercentage <= 0.f);
  }

  spdlog::debug(
    "OnWeaponHit - Target {0:x} is hit by {1} damage. Percentage was: {3}, "
    "percentage now: {2}, base health: {4})",
    hitData.target, damage, currentActorValues.healthPercentage,
    healthPercentage, outBaseHealth);
}

void ActionListener::SendPapyrusOnHitEvent(MpActor* aggressor,
                                           MpObjectReference* target,
                                           const HitData& hitData)
{
  auto& browser = partOne.worldState.GetEspm().GetBrowser();
  std::array<VarValue, 7> args;
  args[0] = VarValue(aggressor->ToGameObject()); // akAggressor
  args[1] = VarValue(std::make_shared<EspmGameObject>(
    browser.LookupById(hitData.source)));    // akSource
  args[2] = VarValue::None();                // akProjectile
  args[3] = VarValue(hitData.isPowerAttack); // abPowerAttack
  args[4] = VarValue(hitData.isSneakAttack); // abSneakAttack
  args[5] = VarValue(hitData.isBashAttack);  // abBashAttack
  args[6] = VarValue(hitData.isHitBlocked);  // abHitBlocked
  target->SendPapyrusEvent("OnHit", args.data(), args.size());
}

void ActionListener::OnNpcObservation(const RawMessageData& raw, const std::string& dump)
{
  uint32_t actorId = 0, level = 0, version = 0;
  uint32_t candidates = std::numeric_limits<uint32_t>::max();
  FormDesc key;
  uint64_t generation = 0;
  auto record = [&](const char* reason) {
    if (auto* probe = aetherius::combat::ActiveCombatProbe())
      probe->RecordNpcReport(actorId, version == 1 ? key : FormDesc{}, level, generation,
        reason, aetherius::combat::CombatProbeNowMs(), version, version == 2 ? key : FormDesc{}, candidates);
  };
  if (dump.size() > 1024) { record("INVALID_PACKET_SIZE"); return; }
  size_t keys = 0;
  const auto p = nlohmann::json::parse(dump, [&](int, nlohmann::json::parse_event_t event, nlohmann::json&) {
    if (event == nlohmann::json::parse_event_t::key) ++keys;
    return true;
  }, false);
  auto uint = [&](const char* field, uint64_t max) {
    return p.contains(field) && p[field].is_number_unsigned() && p[field].get<uint64_t>() <= max;
  };
  if (p.is_object() && uint("v", 2) && p["v"] != 0) version = p["v"].get<uint32_t>();
  const auto* field = version == 2 ? "race" : "base";
  if (!p.is_object() || p.size() != 6 || keys != 6 || !version ||
      p.value("channel", nlohmann::json()) != "aetherius.npc.observation" ||
      !uint("actor", std::numeric_limits<uint32_t>::max()) || !uint("level", 65535) || p["level"] == 0 ||
      !uint("generation", 9007199254740991ull) || p["generation"] == 0 ||
      !p.contains(field) || !p[field].is_string()) { record("INVALID_PACKET"); return; }
  actorId = p["actor"].get<uint32_t>(); level = p["level"].get<uint32_t>(); generation = p["generation"].get<uint64_t>();
  auto* myActor = partOne.serverState.ActorByUser(raw.userId);
  const auto ref = partOne.worldState.LookupFormById(actorId);
  auto* actor = ref ? ref->AsActor() : nullptr;
  if (!myActor) { record("NO_SESSION_ACTOR"); return; }
  if (!actor || actor->IsCreatedAsPlayer()) { record("NOT_AN_NPC"); return; }
  if (partOne.serverState.UserByActor(actor) != Networking::InvalidUserId) { record("ACTOR_OWNED_BY_USER"); return; }
  const auto hoster = partOne.worldState.hosters.find(actorId);
  if (hoster == partOne.worldState.hosters.end() || hoster->second != myActor->GetFormId()) { record("NOT_CURRENT_HOSTER"); return; }
  if (actor->IsDead()) { record("NPC_DEAD"); return; }
  const auto text = p[field].get<std::string>();
  const auto* invalidKey = version == 2 ? "INVALID_RACE_KEY" : "INVALID_BASE_KEY";
  const auto colon = text.find(':');
  if (colon == std::string::npos || colon == 0 || colon > 6 || text.size() > 268 ||
      text.find_first_of("/\\") != std::string::npos ||
      !std::all_of(text.begin(), text.begin() + colon, [](unsigned char c) { return std::isxdigit(c); }) ||
      text.find(':', colon + 1) != std::string::npos || text.find('\0') != std::string::npos) { record(invalidKey); return; }
  try { key = FormDesc::FromString(text); }
  catch (const std::exception&) { record(invalidKey); return; }
  if (key.file.empty() || !key.shortFormId || key.shortFormId > 0xffffff) { record(invalidKey); return; }
  const char* reason;
  try { reason = version == 2 ? actor->AdoptNpcRaceObservation(key, level, generation, &candidates)
                            : actor->AdoptNpcObservation(key, level, generation); }
  catch (const std::out_of_range&) { record(version == 2 ? "RACE_PLUGIN_ABSENT" : "BASE_PLUGIN_ABSENT"); return; }
  record(reason);
}

// DS-0g-fix2: diagnostic evidence only. Never adopts or writes actor state.
void ActionListener::OnNpcObservationUnavailable(const RawMessageData& raw, const std::string& dump)
{
  uint32_t actorId = 0;
  uint64_t generation = 0;
  std::string reason;
  auto record = [&](const char* result) {
    if (auto* probe = aetherius::combat::ActiveCombatProbe())
      probe->RecordNpcUnavailable(actorId, generation, reason, result, aetherius::combat::CombatProbeNowMs());
  };
  if (dump.size() > 1024) { record("INVALID_PACKET_SIZE"); return; }
  size_t keys = 0;
  const auto p = nlohmann::json::parse(dump, [&](int, nlohmann::json::parse_event_t event, nlohmann::json&) {
    if (event == nlohmann::json::parse_event_t::key) ++keys;
    return true;
  }, false);
  auto uint = [&](const char* key, uint64_t max) {
    return p.contains(key) && p[key].is_number_unsigned() && p[key].get<uint64_t>() <= max;
  };
  if (!p.is_object() || p.size() != 5 || keys != 5 ||
      p.value("channel", nlohmann::json()) != "aetherius.npc.observation.unavailable" ||
      !uint("v", 1) || p["v"] != 1 || !uint("actor", std::numeric_limits<uint32_t>::max()) ||
      !uint("generation", 9007199254740991ull) || p["generation"] == 0 ||
      !p.contains("reason") || !p["reason"].is_string()) { record("INVALID_PACKET"); return; }
  actorId = p["actor"].get<uint32_t>(); generation = p["generation"].get<uint64_t>();
  const auto reportedReason = p["reason"].get<std::string>();
  if (!aetherius::npc::IsUnavailableReason(reportedReason)) { record("INVALID_REASON"); return; }
  reason = reportedReason; // Only the closed vocabulary reaches the probe.
  auto* myActor = partOne.serverState.ActorByUser(raw.userId);
  const auto ref = partOne.worldState.LookupFormById(actorId);
  auto* actor = ref ? ref->AsActor() : nullptr;
  if (!myActor) { record("NO_SESSION_ACTOR"); return; }
  if (!actor || actor->IsCreatedAsPlayer()) { record("NOT_AN_NPC"); return; }
  if (partOne.serverState.UserByActor(actor) != Networking::InvalidUserId) { record("ACTOR_OWNED_BY_USER"); return; }
  const auto hoster = partOne.worldState.hosters.find(actorId);
  if (hoster == partOne.worldState.hosters.end() || hoster->second != myActor->GetFormId()) { record("NOT_CURRENT_HOSTER"); return; }
  if (actor->IsDead()) { record("NPC_DEAD"); return; }
  if (!actor->NeedsNpcObservation()) { record("NOT_AN_OBSERVABLE_NPC"); return; }
  if (generation != actor->GetNpcGeneration()) { record("STALE_GENERATION"); return; }
  record("ACCEPTED");
}
