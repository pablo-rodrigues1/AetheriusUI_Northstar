#include "character_sheet.h"

#include <RE/Skyrim.h>
#include <SKSE/SKSE.h>
#include <nlohmann/json.hpp>
#include <spdlog/spdlog.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <chrono>
#include <thread>
#include <string>
#include <string_view>
#include <vector>

// Northstar (27/11): ver character_sheet.h e docs/CHARACTER-MENU.md (repositório Northstar).
// O Character Menu SE (github.com/jpsteel/skyrim-character-menu) preenche o SWF uma única vez, ao abrir
// (EventProcessor.cpp); nada aqui é desfeito depois. Caminhos e métodos: interface/charactersheet.swf.
namespace Aetherius::CharacterSheet
{
    namespace
    {
        constexpr std::string_view kMenuName = "CharacterSheet";
        constexpr const char* kOpenEvent = "AetheriusCharacter.Open";
        constexpr std::string_view kSheetEvent = "AetheriusCharacter.Sheet";
        constexpr const char* kRoot = "_root.CharacterSheet_mc";
        constexpr std::size_t kMaxSheetBytes = 16384;
        constexpr std::size_t kMaxFactions = 32;

        std::atomic<bool> g_open{ false };
        std::atomic<bool> g_uiPending{ false }, g_requestPending{ false };
        // Acessados somente na thread de UI. Expira ao perder a conexão para não
        // mostrar dados de outro personagem após um desligamento.
        std::string g_lastSheet;
        int g_level = 1;
        int g_xp = 0, g_xpNext = 200;
        std::chrono::steady_clock::time_point g_received{};

        void ApplyHud()
        {
            const auto now = std::chrono::steady_clock::now();
            static auto nextLog = std::chrono::steady_clock::time_point{};
            const bool logNow = now >= nextLog;
            if (logNow) nextLog = now + std::chrono::seconds(30);
            auto* ui = RE::UI::GetSingleton();
            auto menu = ui ? ui->GetMenu("lvlWidget") : nullptr;
            const bool fresh = g_received.time_since_epoch().count() != 0 && now - g_received <= std::chrono::seconds(20);
            if (!menu || !menu->uiMovie) {
                if (logNow) spdlog::info("CharacterSheet HUD: lvlWidget ausente, ficha válida={}", fresh);
                return;
            }
            if (!fresh) {
                menu->uiMovie->SetVariable("_root.northstarClassData", RE::GFxValue(""));
                if (logNow) spdlog::info("CharacterSheet HUD: ficha ausente ou expirada; widget restaurado");
                return;
            }
            if (ui->IsMenuOpen("Loading Menu")) return;
            const auto classData = std::to_string(g_xp) + "|" + std::to_string(g_xpNext) + "|" + std::to_string(g_level);
            const bool set = menu->uiMovie->SetVariable("_root.northstarClassData", RE::GFxValue(classData.c_str()));
            RE::GFxValue combat;
            menu->uiMovie->GetVariable(&combat, "_root.widget.lvl_Combat");
            const int combatValue = combat.IsNumber() && combat.GetNumber() != 0 ? 1 : 0;
            const auto data = classData + "|" + std::to_string(combatValue);
            RE::GFxValue arg(data.c_str());
            const bool invoked = menu->uiMovie->Invoke("widget.Update", nullptr, &arg, 1);
            RE::GFxValue shown;
            const bool found = menu->uiMovie->GetVariable(&shown, "_root.widget.lvl_Text.text");
            if (logNow) spdlog::info("CharacterSheet HUD: classe={} widget=true override={} invoke={} texto={}",
                g_level, set, invoked, found && shown.IsString() ? shown.GetString() : "<ausente>");
        }

        RE::GPtr<RE::GFxMovieView> Movie()
        {
            auto* ui = RE::UI::GetSingleton();
            auto menu = ui ? ui->GetMenu(kMenuName) : nullptr;
            return menu ? menu->uiMovie : nullptr;
        }

        void SendOpen()
        {
            auto* source = SKSE::GetModCallbackEventSource();
            if (!source)
                return;
            SKSE::ModCallbackEvent event{};
            event.eventName = kOpenEvent;
            event.strArg = "";
            event.numArg = 0.0F;
            event.sender = nullptr;
            source->SendEvent(&event);
        }

        void SetText(RE::GFxMovieView* movie, const std::string& path, const std::string& value)
        {
            movie->SetVariable(path.c_str(), RE::GFxValue(value.c_str()));
        }

        std::string GetText(RE::GFxMovieView* movie, const std::string& path)
        {
            RE::GFxValue value;
            return movie->GetVariable(&value, path.c_str()) && value.IsString() ? std::string(value.GetString()) : std::string();
        }

        void ApplyClass(RE::GFxMovieView* movie, const nlohmann::json& cls)
        {
            const std::string base = std::string(kRoot) + ".InfoHolder.attrClass";
            const auto name = cls.value("name", std::string());
            SetText(movie, base + ".info.text", name);
            SetText(movie, base + ".descTitle", name);
            SetText(movie, base + ".description", cls.value("description", std::string()));
            SetText(movie, base + ".spec", cls.value("specialization", std::string()));
            const int level = std::clamp(cls.value("level", 1), 1, 40);
            const double percent = std::clamp(cls.value("progressPercent", 0.0), 0.0, 100.0);
            SetText(movie, std::string(kRoot) + ".LevelMeter.LevelNumberLabel.text", std::to_string(level));
            RE::GFxValue frame(140.0 - std::round(percent));
            movie->Invoke((std::string(kRoot) + ".LevelMeter.LevelProgressBar.gotoAndStop").c_str(), nullptr, &frame, 1);
        }

        // Facções da Aetherius no topo + as que o mod já mostrou (lidas dos clipes), num SetFactions novo.
        void ApplyFactions(RE::GFxMovieView* movie, const nlohmann::json& factions)
        {
            const std::string root(kRoot);
            // Título escolhido pelo jogador (SetPlayerTitle do mod), para restaurar depois.
            RE::GFxValue titleVisible;
            movie->GetVariable(&titleVisible, (root + ".MenuHeader.playerTitleRank._visible").c_str());
            const auto titleRank = titleVisible.IsBool() && titleVisible.GetBool() ? GetText(movie, root + ".MenuHeader.playerTitleRank.text") : std::string();
            const auto titleFaction = GetText(movie, root + ".MenuHeader.playerTitleFaction.text");
            RE::GFxValue connectorVisible;
            movie->GetVariable(&connectorVisible, (root + ".MenuHeader.playerTitleConnector._visible").c_str());
            const bool titleRankOnly = connectorVisible.IsBool() && !connectorVisible.GetBool();

            // Textos guardados até o Invoke: GFxValue de string só aponta para eles.
            std::vector<std::string> keep;
            keep.reserve(kMaxFactions * 3);
            RE::GFxValue list;
            movie->CreateArray(&list);
            auto push = [&](std::string name, std::string rank, bool rankOnly, const RE::GFxValue& id) {
                if (list.GetArraySize() >= kMaxFactions)
                    return;
                RE::GFxValue entry;
                movie->CreateObject(&entry);
                keep.push_back(std::move(name));
                entry.SetMember("factionName", RE::GFxValue(keep.back().c_str()));
                keep.push_back(std::move(rank));
                entry.SetMember("rank", RE::GFxValue(keep.back().c_str()));
                entry.SetMember("rankDisplayOnly", RE::GFxValue(rankOnly));
                entry.SetMember("id", id);
                list.PushBack(entry);
            };
            for (const auto& f : factions) {
                if (!f.is_object())
                    continue;
                keep.push_back(f.value("icon", std::string()));
                push(f.value("name", std::string()), f.value("rank", std::string()), f.value("rankOnly", false), RE::GFxValue(keep.back().c_str()));
            }
            RE::GFxValue clips;
            if (movie->GetVariable(&clips, (root + ".aFactionClipsContainer").c_str()) && clips.IsArray()) {
                for (std::uint32_t i = 0; i < clips.GetArraySize(); ++i) {
                    RE::GFxValue clip, name, rank, rankOnly, icon, frame;
                    if (!clips.GetElement(i, &clip) || !clip.IsDisplayObject())
                        continue;
                    clip.GetMember("factionName", &name);
                    clip.GetMember("rank", &rank);
                    clip.GetMember("rankOnly", &rankOnly);
                    if (clip.GetMember("icon", &icon))
                        icon.GetMember("_currentframe", &frame);
                    push(name.IsString() ? name.GetString() : "", rank.IsString() ? rank.GetString() : "",
                         rankOnly.IsBool() && rankOnly.GetBool(), frame.IsNumber() ? frame : RE::GFxValue(1.0));
                }
            }
            // SetFactions do SWF acrescenta clipes sem limpar a lista: começa vazia.
            RE::GFxValue empty;
            movie->CreateArray(&empty);
            movie->SetVariable((root + ".aFactionClipsContainer").c_str(), empty);
            movie->Invoke((root + ".SetFactions").c_str(), nullptr, &list, 1);
            if (list.GetArraySize() > 0)
                movie->SetVariable((root + ".MenuHeader.playerTitleRank._visible").c_str(), RE::GFxValue(true));
            if (!titleRank.empty()) {
                RE::GFxValue args[3]{ RE::GFxValue(titleRank.c_str()), RE::GFxValue(titleFaction.c_str()), RE::GFxValue(titleRankOnly) };
                movie->Invoke((root + ".SetPlayerTitle").c_str(), nullptr, args, 3);
            }
        }

        void Apply(const std::string& payload)
        {
            try {
                const auto sheet = nlohmann::json::parse(payload);
                if (sheet.contains("class") && sheet["class"].is_object()) {
                    const auto& cls = sheet["class"];
                    const int level = std::clamp(cls.value("level", 1), 1, 40);
                    if (g_received.time_since_epoch().count() == 0 || level != g_level)
                        spdlog::info("CharacterSheet HUD: ficha de classe recebida nível {}", level);
                    g_level = level;
                    const auto safeXp = [](double value) { return static_cast<int>(std::clamp(std::isfinite(value) ? value : 0.0, 0.0, 1000000000.0)); };
                    g_xp = safeXp(cls.value("currentXp", 0.0));
                    g_xpNext = safeXp(cls.value("nextLevelXp", 200.0));
                    if (g_level == 40) g_xp = g_xpNext = 1;
                    else if (g_xpNext == 0) g_xpNext = 1;
                    g_received = std::chrono::steady_clock::now();
                    g_lastSheet = payload;
                    ApplyHud();
                }
                if (!g_open) return;
                auto movie = Movie();
                if (!movie) return;
                if (sheet.contains("class") && sheet["class"].is_object())
                    ApplyClass(movie.get(), sheet["class"]);
                if (sheet.contains("condition") && sheet["condition"].is_string())
                    SetText(movie.get(), std::string(kRoot) + ".InfoHolder.race.condition", sheet["condition"].get<std::string>());
                if (sheet.contains("factions") && sheet["factions"].is_array() && !sheet["factions"].empty())
                    ApplyFactions(movie.get(), sheet["factions"]);
            } catch (const std::exception& e) {
                spdlog::warn("CharacterSheet: ficha recusada: {}", e.what());
            }
        }

        class MenuSink final : public RE::BSTEventSink<RE::MenuOpenCloseEvent>
        {
        public:
            RE::BSEventNotifyControl ProcessEvent(const RE::MenuOpenCloseEvent* a_event,
                                                  RE::BSTEventSource<RE::MenuOpenCloseEvent>*) override
            {
                if (a_event && a_event->menuName == kMenuName) {
                    g_open = a_event->opening;
                    if (a_event->opening) {
                        SKSE::GetTaskInterface()->AddUITask([] {
                            if (!g_lastSheet.empty() && std::chrono::steady_clock::now() - g_received <= std::chrono::seconds(20))
                                Apply(g_lastSheet);
                        });
                        SKSE::GetTaskInterface()->AddTask([]() { SendOpen(); });
                    }
                }
                return RE::BSEventNotifyControl::kContinue;
            }
        } g_menuSink;

        class ModEventSink final : public RE::BSTEventSink<SKSE::ModCallbackEvent>
        {
        public:
            RE::BSEventNotifyControl ProcessEvent(const SKSE::ModCallbackEvent* a_event,
                                                  RE::BSTEventSource<SKSE::ModCallbackEvent>*) override
            {
                if (!a_event || std::string_view(a_event->eventName.c_str()) != kSheetEvent)
                    return RE::BSEventNotifyControl::kContinue;
                std::string payload(a_event->strArg.c_str());
                if (payload.size() <= kMaxSheetBytes)
                    SKSE::GetTaskInterface()->AddUITask([payload = std::move(payload)]() { Apply(payload); });
                return RE::BSEventNotifyControl::kContinue;
            }
        } g_modEventSink;
    }

    void Install()
    {
        if (auto* ui = RE::UI::GetSingleton())
            ui->AddEventSink(&g_menuSink);
        if (auto* events = SKSE::GetModCallbackEventSource())
            events->AddEventSink(&g_modEventSink);
        // O STB reescreve o widget a cada 200 ms. Reaplicação limitada e
        // coalescida na fila de UI; pedidos à ficha a cada 5 s via serviço existente.
        std::thread([] {
            auto nextRequest = std::chrono::steady_clock::now();
            for (;;) {
                std::this_thread::sleep_for(std::chrono::milliseconds(50));
                auto* tasks = SKSE::GetTaskInterface();
                if (!tasks) continue;
                if (!g_uiPending.exchange(true))
                    tasks->AddUITask([] { ApplyHud(); g_uiPending = false; });
                if (std::chrono::steady_clock::now() >= nextRequest) {
                    nextRequest = std::chrono::steady_clock::now() + std::chrono::seconds(5);
                    if (!g_requestPending.exchange(true))
                        tasks->AddTask([] { SendOpen(); g_requestPending = false; });
                }
            }
        }).detach();
        spdlog::info("CharacterSheet: instalado");
    }
}
