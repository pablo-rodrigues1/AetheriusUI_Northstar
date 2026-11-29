#include "professions_native.h"
#include "professions_guard.h"

#include <RE/Skyrim.h>
#include <SKSE/SKSE.h>
#include <nlohmann/json.hpp>
#include <spdlog/spdlog.h>

#include <algorithm>
#include <atomic>
#include <charconv>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <mutex>
#include <string>
#include <string_view>
#include <thread>
#include <type_traits>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

// Northstar (27/11): ver professions_native.h e docs/PROFISSOES-PONTE.md (repositório Northstar).
namespace Aetherius::ProfessionsNative
{
    namespace
    {
        constexpr std::string_view kCatalogEvent = "AetheriusProfessions.Catalog";
        constexpr std::string_view kCatalogDoneEvent = "AetheriusProfessions.CatalogDone";
        constexpr const char* kReadyEvent = "AetheriusProfessions.Ready";
        constexpr const char* kSelectedEvent = "AetheriusProfessions.Selected";
        constexpr std::size_t kMaxParts = 64;
        constexpr std::size_t kMaxPartBytes = 32768;

        struct Recipe
        {
            std::string id;
            std::string out;
            std::uint16_t count = 1;
            std::vector<std::pair<std::string, std::int32_t>> inputs;
            std::string cobj;
        };

        // Partes recebidas (mod event, fora da thread do jogo): protegidas pelo lock.
        std::mutex g_incomingLock;
        std::vector<std::string> g_parts;

        // Estado aplicado ao Crafting Menu: só na thread do jogo (tarefas SKSE e callbacks do menu).
        struct Applied
        {
            bool active = false;
            bool waitingForMenu = false;
            std::uint64_t generation = 0;
            RE::BGSKeyword* bench = nullptr;
            RE::CraftingSubMenus::CraftingSubMenu* menu = nullptr;
            std::string profession;
            std::string pendingSelection;
            std::unordered_map<RE::BGSConstructibleObject*, RE::BGSKeyword*> savedBench;
            std::unordered_map<RE::BGSConstructibleObject*, RE::TESConditionItem*> savedConditions;
            std::unordered_map<RE::BGSConstructibleObject*, std::string> recipeOf;
        } g_applied;
        std::uint64_t g_catalogGeneration = 0;
        std::atomic<bool> g_workshopActive{ false };

        // COBJs criados em memória, reaproveitados entre aberturas (recipeId -> COBJ).
        std::unordered_map<std::string, RE::BGSConstructibleObject*> g_created;
        // Keyword que nenhuma bancada tem: tira a receita da lista sem apagá-la.
        RE::BGSKeyword* g_hiddenBench = nullptr;
        RE::FxDelegateHandler::CallbackFn* g_originalChooseItem = nullptr;
        RE::FxDelegateHandler::CallbackFn* g_originalCraftButtonPress = nullptr;

        // "Plugin.esp|0ABCDE" (stableFormKey do servidor) → forma do load order.
        template <class T>
        T* Lookup(std::string_view key)
        {
            const auto bar = key.find('|');
            if (bar == std::string_view::npos || bar == 0)
                return nullptr;
            const auto hex = key.substr(bar + 1);
            RE::FormID id = 0;
            const auto [end, ec] = std::from_chars(hex.data(), hex.data() + hex.size(), id, 16);
            if (ec != std::errc{} || end != hex.data() + hex.size())
                return nullptr;
            const auto handler = RE::TESDataHandler::GetSingleton();
            if (!handler)
                return nullptr;
            auto* form = handler->LookupForm(id, key.substr(0, bar));
            if constexpr (std::is_same_v<T, RE::TESForm>)
                return form;
            else if constexpr (std::is_same_v<T, RE::TESBoundObject>)
                return form ? skyrim_cast<T*>(form) : nullptr;
            else
                return handler->LookupForm<T>(id, key.substr(0, bar));
        }

        void SendModEvent(const char* name, const std::string& payload)
        {
            auto* source = SKSE::GetModCallbackEventSource();
            if (!source)
                return;
            SKSE::ModCallbackEvent event{};
            event.eventName = name;
            event.strArg = payload.c_str();
            event.numArg = 0.0F;
            event.sender = nullptr;
            source->SendEvent(&event);
        }

        void Restore()
        {
            for (auto& [cobj, bench] : g_applied.savedBench)
                cobj->benchKeyword = bench;
            for (auto& [cobj, head] : g_applied.savedConditions)
                cobj->conditions.head = head;
            g_applied = Applied{};
        }

        RE::BGSConstructibleObject* CreateRecipe(const Recipe& recipe)
        {
            if (const auto it = g_created.find(recipe.id); it != g_created.end())
                return it->second;
            auto* output = Lookup<RE::TESForm>(recipe.out);
            if (!output) {
                spdlog::warn("ProfessionsNative: saída {} da receita {} não existe no load order", recipe.out, recipe.id);
                return nullptr;
            }
            auto* cobj = RE::IFormFactory::Create<RE::BGSConstructibleObject>();
            if (!cobj)
                return nullptr;
            cobj->createdItem = output;
            cobj->data.numConstructed = recipe.count;
            cobj->benchKeyword = g_hiddenBench;
            cobj->conditions.head = nullptr;
            for (const auto& [key, count] : recipe.inputs) {
                if (auto* item = Lookup<RE::TESBoundObject>(key); item && count > 0)
                    cobj->requiredItems.AddObjectToContainer(item, count, nullptr);
            }
            // O Crafting Menu percorre o array de COBJs do TESDataHandler.
            RE::TESDataHandler::GetSingleton()->GetFormArray<RE::BGSConstructibleObject>().push_back(cobj);
            g_created.emplace(recipe.id, cobj);
            return cobj;
        }

        void ApplyUnsafe(std::vector<std::string> parts, const std::string& requestId);

        // Na thread do jogo: aplica o catálogo recebido à bancada. Um pacote malformado não pode derrubar o jogo.
        void Apply(std::vector<std::string> parts, const std::string& requestId)
        {
            try {
                ApplyUnsafe(std::move(parts), requestId);
            } catch (const std::exception& e) {
                Restore();
                spdlog::warn("ProfessionsNative: catálogo recusado: {}", e.what());
            }
        }

        void ApplyUnsafe(std::vector<std::string> parts, const std::string& requestId)
        {
            if (auto* ui = RE::UI::GetSingleton(); ui && ui->IsMenuOpen(RE::CraftingMenu::MENU_NAME))
                return;
            Restore();
            std::string profession, station;
            std::vector<Recipe> recipes;
            for (const auto& part : parts) {
                const auto doc = nlohmann::json::parse(part, nullptr, false);
                if (!doc.is_object())
                    return spdlog::warn("ProfessionsNative: parte do catálogo inválida");
                const auto partProfession = doc.value("profession", profession);
                const auto partStation = doc.value("station", station);
                if ((!profession.empty() && partProfession != profession) ||
                    (!station.empty() && partStation != station))
                    return spdlog::warn("ProfessionsNative: partes do catálogo misturam profissões ou bancadas");
                profession = partProfession;
                station = partStation;
                for (const auto& r : doc.value("recipes", nlohmann::json::array())) {
                    if (!r.is_object() || !r.contains("id") || !r.contains("out"))
                        continue;
                    Recipe recipe;
                    recipe.id = r["id"].get<std::string>();
                    recipe.out = r["out"].at(0).get<std::string>();
                    recipe.count = static_cast<std::uint16_t>(std::clamp(r["out"].at(1).get<int>(), 1, 1000));
                    for (const auto& input : r.value("in", nlohmann::json::array()))
                        recipe.inputs.emplace_back(input.at(0).get<std::string>(), input.at(1).get<std::int32_t>());
                    if (r.contains("cobj") && r["cobj"].is_string())
                        recipe.cobj = r["cobj"].get<std::string>();
                    recipes.push_back(std::move(recipe));
                }
            }
            auto* bench = Lookup<RE::BGSKeyword>(station);
            if (!bench || profession.empty())
                return spdlog::warn("ProfessionsNative: catálogo sem bancada ({}) ou profissão", station);
            if (!g_hiddenBench)
                g_hiddenBench = RE::IFormFactory::Create<RE::BGSKeyword>();
            if (!g_hiddenBench)
                return;

            spdlog::info("ProfessionsNative: catálogo recebido: {} receitas, {} partes", recipes.size(), parts.size());
            std::unordered_map<RE::BGSConstructibleObject*, const Recipe*> allowed;
            for (const auto& recipe : recipes) {
                RE::BGSConstructibleObject* cobj = recipe.cobj.empty() ? nullptr : Lookup<RE::BGSConstructibleObject>(recipe.cobj);
                // Preserve COBJs de outras estações. Cada ID também precisa do seu próprio COBJ.
                if (!cobj || cobj->benchKeyword != bench || allowed.contains(cobj))
                    cobj = CreateRecipe(recipe);
                if (cobj)
                    allowed.emplace(cobj, &recipe);
            }

            g_applied.active = true;
            g_applied.waitingForMenu = true;
            g_applied.generation = ++g_catalogGeneration;
            g_applied.bench = bench;
            g_applied.profession = profession;
            for (auto* cobj : RE::TESDataHandler::GetSingleton()->GetFormArray<RE::BGSConstructibleObject>()) {
                if (!cobj)
                    continue;
                if (const auto it = allowed.find(cobj); it != allowed.end()) {
                    g_applied.savedBench.emplace(cobj, cobj->benchKeyword);
                    g_applied.savedConditions.emplace(cobj, cobj->conditions.head);
                    cobj->benchKeyword = bench;
                    // O grau da profissão substitui as perks vanilla (catálogo: professionRankReplacesVanillaPerkChecks).
                    cobj->conditions.head = nullptr;
                    g_applied.recipeOf.emplace(cobj, it->second->id);
                } else if (cobj->benchKeyword == bench) {
                    g_applied.savedBench.emplace(cobj, cobj->benchKeyword);
                    cobj->benchKeyword = g_hiddenBench;
                }
            }
            if (g_applied.recipeOf.empty()) {
                Restore();
                return spdlog::warn("ProfessionsNative: nenhum COBJ para {} na bancada {}", profession, station);
            }
            spdlog::info("ProfessionsNative: {} receitas de {} na bancada {} ({} criadas em memória no total)",
                         g_applied.recipeOf.size(), profession, station, g_created.size());
            std::thread([generation = g_applied.generation, tasks = SKSE::GetTaskInterface()] {
                std::this_thread::sleep_for(std::chrono::seconds(5));
                tasks->AddTask([generation] {
                    if (g_applied.generation == generation && g_applied.waitingForMenu)
                        Restore();
                });
            }).detach();
            SendModEvent(kReadyEvent, requestId);
        }

        // "Criar" no Crafting Menu: receita do catálogo vira a oficina CEF; o resto segue o jogo.
        void OnCraftSelected(const RE::FxDelegateArgs& a_args, RE::FxDelegateHandler::CallbackFn* original)
        {
            auto* menu = static_cast<RE::CraftingSubMenus::ConstructibleObjectMenu*>(a_args.GetHandler());
            const bool canSelect = g_applied.active && menu && menu == g_applied.menu;
            if (ConsumeCraftCallback(g_workshopActive.load(), g_applied.generation, canSelect))
                return;
            if (canSelect) {
                auto index = menu->currentIndex;
                if (a_args.GetArgCount() > 0 && a_args[0].IsNumber()) {
                    const auto value = a_args[0].GetNumber();
                    if (value >= 0 && value < menu->recipes.size() && std::trunc(value) == value)
                        index = static_cast<decltype(index)>(value);
                }
                if (index < menu->recipes.size()) {
                    auto* cobj = menu->recipes[index].constructibleObject;
                    if (const auto it = g_applied.recipeOf.find(cobj); it != g_applied.recipeOf.end()) {
                        g_applied.active = false;
                        g_applied.pendingSelection = nlohmann::json{ { "profession", g_applied.profession }, { "recipeId", it->second } }.dump();
                        spdlog::info("ProfessionsNative: {} escolheu {}", g_applied.profession, it->second);
                        if (auto* queue = RE::UIMessageQueue::GetSingleton())
                            queue->AddMessage(RE::CraftingMenu::MENU_NAME, RE::UI_MESSAGE_TYPE::kHide, nullptr);
                        return;
                    }
                }
                // Índice não reconhecido não pode cair no crafting vanilla.
                spdlog::warn("ProfessionsNative: callback de criação sem receita reconhecida; bloqueado");
                return;
            }
            if (original)
                original(a_args);
        }

        // O SWF e o jogo registram duas entradas para a ação de criação.
        class CraftCallbackProxy final : public RE::FxDelegateHandler::CallbackProcessor
        {
        public:
            explicit CraftCallbackProxy(RE::FxDelegateHandler::CallbackProcessor* a_inner) : inner(a_inner) {}

            void Process(const RE::GString& a_methodName, RE::FxDelegateHandler::CallbackFn* a_method) override
            {
                const std::string_view name(a_methodName.data());
                if (name == "ChooseItem") {
                    g_originalChooseItem = a_method;
                    inner->Process(a_methodName, [](const RE::FxDelegateArgs& args) { OnCraftSelected(args, g_originalChooseItem); });
                    return;
                }
                if (name == "CraftButtonPress") {
                    g_originalCraftButtonPress = a_method;
                    inner->Process(a_methodName, [](const RE::FxDelegateArgs& args) { OnCraftSelected(args, g_originalCraftButtonPress); });
                    return;
                }
                inner->Process(a_methodName, a_method);
            }

        private:
            RE::FxDelegateHandler::CallbackProcessor* inner;
        };

        struct AcceptHook
        {
            static void thunk(RE::CraftingSubMenus::ConstructibleObjectMenu* a_menu, RE::FxDelegateHandler::CallbackProcessor* a_cbReg)
            {
                CraftCallbackProxy proxy(a_cbReg);
                func(a_menu, &proxy);
            }
            static inline REL::Relocation<decltype(thunk)> func;
        };

        class ModEventSink final : public RE::BSTEventSink<SKSE::ModCallbackEvent>
        {
        public:
            RE::BSEventNotifyControl ProcessEvent(const SKSE::ModCallbackEvent* a_event,
                                                  RE::BSTEventSource<SKSE::ModCallbackEvent>*) override
            {
                if (!a_event)
                    return RE::BSEventNotifyControl::kContinue;
                const std::string_view name(a_event->eventName.c_str());
                if (name == kCatalogEvent) {
                    const std::string_view part(a_event->strArg.c_str());
                    const auto seq = static_cast<std::size_t>(a_event->numArg);
                    if (seq < kMaxParts && part.size() <= kMaxPartBytes) {
                        std::scoped_lock lock(g_incomingLock);
                        if (seq == 0)
                            g_parts.clear();
                        if (g_parts.size() <= seq)
                            g_parts.resize(seq + 1);
                        g_parts[seq] = part;
                    }
                } else if (name == kCatalogDoneEvent) {
                    std::vector<std::string> parts;
                    {
                        std::scoped_lock lock(g_incomingLock);
                        parts.swap(g_parts);
                    }
                    const auto total = static_cast<std::size_t>(a_event->numArg);
                    if (total == 0 || parts.size() != total)
                        return spdlog::warn("ProfessionsNative: catálogo incompleto ({} de {})", parts.size(), total), RE::BSEventNotifyControl::kContinue;
                    SKSE::GetTaskInterface()->AddTask(
                        [parts = std::move(parts), requestId = std::string(a_event->strArg.c_str())]() mutable {
                            Apply(std::move(parts), requestId);
                        });
                }
                return RE::BSEventNotifyControl::kContinue;
            }
        } g_modEventSink;

        class MenuSink final : public RE::BSTEventSink<RE::MenuOpenCloseEvent>
        {
        public:
            RE::BSEventNotifyControl ProcessEvent(const RE::MenuOpenCloseEvent* a_event,
                                                  RE::BSTEventSource<RE::MenuOpenCloseEvent>*) override
            {
                // Fechou o Crafting Menu: as receitas voltam ao que eram (o catálogo vale só para aquela abertura).
                if (a_event && a_event->menuName == RE::CraftingMenu::MENU_NAME) {
                    if (a_event->opening && g_applied.waitingForMenu) {
                        auto* ui = RE::UI::GetSingleton();
                        auto menu = ui ? ui->GetMenu<RE::CraftingMenu>() : RE::GPtr<RE::CraftingMenu>{};
                        auto* submenu = menu ? menu->GetCraftingSubMenu() : nullptr;
                        auto* furniture = submenu ? submenu->furniture : nullptr;
                        if (furniture && MatchesCatalogBench(
                                furniture->workBenchData.benchType == RE::TESFurniture::WorkBenchData::BenchType::kCreateObject,
                                furniture->HasKeyword(g_applied.bench))) {
                            g_applied.menu = submenu;
                            g_applied.waitingForMenu = false;
                        } else {
                            // O menu pode já ter montado a lista. Feche antes de liberar os callbacks.
                            g_applied.active = false;
                            g_applied.waitingForMenu = false;
                            spdlog::warn("ProfessionsNative: Crafting Menu abriu fora da bancada do catálogo");
                            if (auto* queue = RE::UIMessageQueue::GetSingleton())
                                queue->AddMessage(RE::CraftingMenu::MENU_NAME, RE::UI_MESSAGE_TYPE::kHide, nullptr);
                        }
                    } else if (!a_event->opening && g_applied.generation != 0) {
                        SKSE::GetTaskInterface()->AddTask([generation = g_applied.generation] {
                            if (g_applied.generation == generation) {
                                auto selection = std::move(g_applied.pendingSelection);
                                Restore();
                                // A oficina só pode pedir foco depois que o menu nativo fechou.
                                if (!selection.empty()) {
                                    g_workshopActive = true;
                                    SendModEvent(kSelectedEvent, selection);
                                }
                            }
                        });
                    }
                }
                return RE::BSEventNotifyControl::kContinue;
            }
        } g_menuSink;
    }

    bool WorkshopActive() { return g_workshopActive.load(); }
    void EndWorkshop() { g_workshopActive = false; }

    void Install()
    {
        REL::Relocation<std::uintptr_t> vtable{ RE::VTABLE_CraftingSubMenus__ConstructibleObjectMenu[0] };
        AcceptHook::func = vtable.write_vfunc(0x1, AcceptHook::thunk);
        if (auto* events = SKSE::GetModCallbackEventSource())
            events->AddEventSink(&g_modEventSink);
        if (auto* ui = RE::UI::GetSingleton())
            ui->AddEventSink(&g_menuSink);
        spdlog::info("ProfessionsNative: instalado");
    }
}
