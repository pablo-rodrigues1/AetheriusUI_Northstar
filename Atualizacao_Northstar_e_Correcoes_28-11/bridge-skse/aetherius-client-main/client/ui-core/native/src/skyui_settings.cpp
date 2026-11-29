#include "skyui_settings.h"

#include <array>
#include <atomic>
#include <chrono>
#include <memory>
#include <string>

namespace Aetherius::SkyUISettings
{
    namespace
    {
        using Clock = std::chrono::steady_clock;
        using namespace std::chrono_literals;

        constexpr std::size_t kOverrideSlots = 128;
        constexpr auto kLoadPhase = "_global.skyui.util.ConfigManager._loadPhase";
        constexpr auto kSetKeys = "_global.skyui.util.ConfigManager.setExternalOverrideKeys";
        constexpr auto kSetValues = "_global.skyui.util.ConfigManager.setExternalOverrideValues";

        enum class MenuKind { Item, Magic, Crafting };

        struct Menu
        {
            const char* name;
            MenuKind kind = MenuKind::Item;
            std::atomic_uint64_t generation{0};
        };

        Menu g_menus[] = {
            {"InventoryMenu"}, {"MagicMenu", MenuKind::Magic}, {"ContainerMenu"},
            {"BarterMenu"}, {"GiftMenu"}, {"Crafting Menu", MenuKind::Crafting},
        };

        struct Overrides
        {
            std::array<std::string, kOverrideSlots> keys;
            std::array<std::string, kOverrideSlots> values;
            bool fromPapyrus = false;
        };

        struct OpenMenu
        {
            Menu& menu;
            std::uint64_t generation;
            Clock::time_point opened;
            Overrides overrides;
            unsigned attempts = 0;
        };

        Overrides ReadOverrides()
        {
            auto* data = RE::TESDataHandler::GetSingleton();
            auto* vm = RE::BSScript::Internal::VirtualMachine::GetSingleton();
            auto* policy = vm ? vm->GetObjectHandlePolicy() : nullptr;
            auto* quest = data ? data->LookupForm<RE::TESQuest>(0x80A, "SkyUI_SE.esp") : nullptr;
            if (!policy || !quest) return {};

            RE::BSTSmartPointer<RE::BSScript::Object> script;
            const auto handle = policy->GetHandleForObject(quest->GetFormType(), quest);
            if (!vm->FindBoundObject(handle, "SKI_SettingsManager", script) || !script) return {};

            const auto* keyVar = script->GetVariable("_overrideKeys");
            const auto* valueVar = script->GetVariable("_overrideValues");
            if (!keyVar || !valueVar || !keyVar->IsArray() || !valueVar->IsArray()) return {};
            const auto keys = keyVar->GetArray();
            const auto values = valueVar->GetArray();
            if (!keys || !values || keys->size() != kOverrideSlots || values->size() != kOverrideSlots) return {};

            Overrides overrides;
            for (std::uint32_t i = 0; i < kOverrideSlots; ++i) {
                const auto& key = (*keys)[i];
                const auto& value = (*values)[i];
                if (key.IsString()) overrides.keys[i] = key.GetString();
                if (value.IsString()) overrides.values[i] = value.GetString();
            }
            overrides.fromPapyrus = true;
            return overrides;
        }

        bool MenuInitialized(RE::GFxMovieView& movie, MenuKind kind)
        {
            // The handlers are installed by InitExtensions / Initialize, after wiring the lists.
            if (kind == MenuKind::Crafting) {
                return movie.IsAvailable("_root.Menu.ExitMenuRect.onPress") &&
                       movie.IsAvailable("_root.Menu._platform");
            }
            if (!movie.IsAvailable("_root.Menu_mc.exitMenuRect.onMouseDown") ||
                !movie.IsAvailable("_root.Menu_mc._platform")) return false;
            if (kind != MenuKind::Magic) return true;

            // Norden hides the magic menu clip for its first nine enterFrame callbacks.
            RE::GFxValue frameLimit;
            if (!movie.GetVariable(&frameLimit, "_global.MagicMenu.TIMER_B") || !frameLimit.IsNumber()) return true;
            RE::GFxValue frames;
            return movie.GetVariable(&frames, "_global.MagicMenu.TIMER_A") &&
                   frames.IsNumber() && frames.GetNumber() > frameLimit.GetNumber();
        }

        void TryDeliver(const std::shared_ptr<OpenMenu>& request);

        void QueueUI(const std::shared_ptr<OpenMenu>& request)
        {
            SKSE::GetTaskInterface()->AddUITask([request] { TryDeliver(request); });
        }

        void TryDeliver(const std::shared_ptr<OpenMenu>& request)
        {
            const auto& [menu, generation, opened, overrides, attempts] = *request;
            if (menu.generation != generation) return;
            if (menu.kind == MenuKind::Magic && attempts == 0)
                spdlog::info("SkyUI config: MagicMenu first UI task");

            auto* ui = RE::UI::GetSingleton();
            const auto movie = ui && ui->IsMenuOpen(menu.name) ? ui->GetMovieView(menu.name) : nullptr;
            RE::GFxValue phase;
            if (movie && movie->GetVariable(&phase, kLoadPhase) && phase.IsNumber()) {
                if (phase.GetNumber() == 2) return;  // LOAD_PAPYRUS: already delivered.
                if (phase.GetNumber() == 1 && MenuInitialized(*movie, menu.kind)) {
                    std::array<RE::GFxValue, kOverrideSlots> keys;
                    std::array<RE::GFxValue, kOverrideSlots> values;
                    for (std::size_t i = 0; i < kOverrideSlots; ++i) {
                        keys[i].SetString(overrides.keys[i].c_str());
                        values[i].SetString(overrides.values[i].c_str());
                    }
                    if (menu.kind == MenuKind::Magic) spdlog::info("SkyUI config: MagicMenu invoking override keys");
                    const bool keysSent = movie->Invoke(kSetKeys, nullptr, keys.data(), kOverrideSlots);
                    if (keysSent && menu.kind == MenuKind::Magic)
                        spdlog::info("SkyUI config: MagicMenu invoking override values");
                    const bool sent = keysSent && movie->Invoke(kSetValues, nullptr, values.data(), kOverrideSlots);
                    if (sent) {
                        spdlog::info("SkyUI config: {} delivered ({}; {} ms)", menu.name,
                            overrides.fromPapyrus ? "Papyrus overrides" : "config.txt defaults",
                            std::chrono::duration_cast<std::chrono::milliseconds>(Clock::now() - opened).count());
                        return;
                    }
                    spdlog::warn("SkyUI config: {} did not accept overrides", menu.name);
                    return;
                }
            }

            if (++request->attempts >= 120 || Clock::now() - opened >= 1200ms) {
                spdlog::debug("SkyUI config: {} did not become ready before the bridge deadline", menu.name);
                return;
            }
            // The UI queue drains to empty. Hop through the game queue to retry after UI advances.
            SKSE::GetTaskInterface()->AddTask([request] { QueueUI(request); });
        }
    }

    void OnMenuEvent(const RE::MenuOpenCloseEvent& event)
    {
        for (auto& menu : g_menus) {
            if (event.menuName != menu.name) continue;
            const auto generation = ++menu.generation;
            if (event.opening) {
                const auto opened = Clock::now();
                SKSE::GetTaskInterface()->AddTask([&menu, generation, opened] {
                    if (menu.generation != generation) return;
                    if (menu.kind == MenuKind::Magic)
                        spdlog::info("SkyUI config: MagicMenu reading Papyrus overrides");
                    auto request = std::make_shared<OpenMenu>(menu, generation, opened, ReadOverrides());
                    QueueUI(request);
                });
            }
            return;
        }
    }
}
