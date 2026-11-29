#include "chargen.h"
#include "host.h"
#include "chargen-policy.h"

#include <RE/Skyrim.h>
#include <SKSE/SKSE.h>
#include <nlohmann/json.hpp>
#include <spdlog/spdlog.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <thread>
#include <utility>
#include <cmath>
#include <string>
#include <string_view>

// windows.h troca PlaySound por PlaySoundA; aqui é o RE::PlaySound da CommonLib (sons nas telas).
#ifdef PlaySound
#undef PlaySound
#endif

namespace Aetherius::Chargen
{
    namespace
    {
        using json = nlohmann::json;
        constexpr auto handle = Host::View::Chargen;
        bool active = false;
        bool nativeDialogOpen = false;
        int selectedRaceIndex = -1;
        float cameraYaw = 0.0F;
        float cameraHeight = 0.0F;
        float cameraZoom = 0.0F;
        std::string fixedName;
        bool cancelable = false;

        // Diagnóstico do zoom (18/11): o que chegou da página e o que a câmera aplicou, uma linha
        // por abertura no AetheriusUIBridge.log ("chargen camera ...").
        struct CameraDiag
        {
            int commands = 0;
            int zooms = 0;
            int frames = 0;
            int applied = 0;
            const char* skip = "nenhum";
            float scale = 1.0F;
            float distance = 0.0F;
        } cameraDiag;

        // The game's chargen camera is aimed at the actor for the full screen.
        // Shift its position sideways while our two side panels are displayed.
        struct CameraOffset
        {
            static void Update(RE::TESCamera* camera)
            {
                auto* root = camera->cameraRoot.get();
                if (root && shadowed && root == shadowRoot && Near(root->local.translate, shownPosition) &&
                    root->local.rotate == shownRotation) {
                    root->local.translate = enginePosition;
                    root->local.rotate = engineRotation;
                }
                shadowed = false;

                original(camera);
                root = camera->cameraRoot.get();
                if (!active || !root)
                    return;
                if (++cameraDiag.frames == 1)
                    spdlog::info("AetheriusUI: chargen camera hook running");

                const auto engine = root->local.translate;
                const auto rotation = root->local.rotate;
                auto* player = RE::PlayerCharacter::GetSingleton();
                if (!player)
                    return;
                auto* model = player->Get3D(false);
                if (!model)
                    model = player->Get3D(true);
                if (!model) {
                    cameraDiag.skip = "sem modelo 3D";
                    return;
                }
                static const RE::BSFixedString headName("NPC Head [Head]");
                const auto* head = model->GetObjectByName(headName);
                auto target = head ? head->world.translate : player->GetPosition();
                if (!head)
                    target.z += 120.0F;

                const auto toHead = target - engine;
                const float distance = toHead.Length();
                if (distance < 1.0F) {
                    cameraDiag.skip = "camera na cabeca";
                    return;
                }
                const RE::NiPoint3 axes[3] = {
                    root->local.rotate * RE::NiPoint3{1.0F, 0.0F, 0.0F},
                    root->local.rotate * RE::NiPoint3{0.0F, 1.0F, 0.0F},
                    root->local.rotate * RE::NiPoint3{0.0F, 0.0F, 1.0F},
                };
                RE::NiPoint3 forward = axes[1];
                float best = 0.0F;
                for (const auto& axis : axes) {
                    const float alignment = axis.Dot(toHead) / distance;
                    if (std::abs(alignment) > std::abs(best)) {
                        best = alignment;
                        forward = axis;
                    }
                }
                if (best < 0.0F)
                    forward = -forward;
                const float depth = forward.Dot(toHead);
                if (depth < 1.0F) {
                    cameraDiag.skip = "cabeca atras da camera";
                    return;
                }
                auto right = forward.Cross(RE::NiPoint3{0.0F, 0.0F, 1.0F});
                if (right.Unitize() < 0.01F) {
                    cameraDiag.skip = "camera vertical";
                    return;
                }

                // Orbit around the actor and offset the framing into the open
                // center. Keep the unmodified engine transform in shadow state.
                RE::NiMatrix3 orbit;
                orbit.MakeZRotation(cameraYaw);
                const float scale = std::exp(-cameraZoom);
                ++cameraDiag.applied;
                cameraDiag.scale = scale;
                cameraDiag.distance = distance;
                const auto orbitPosition = target + orbit * (engine - target) * scale;
                const auto orbitRight = orbit * right;
                auto shown = orbitPosition + orbitRight * (depth * scale * 0.24F);
                shown.z += cameraHeight;
                root->local.translate = shown;
                root->local.rotate = orbit * rotation;
                RE::NiUpdateData update{};
                root->Update(update);
                enginePosition = engine;
                engineRotation = rotation;
                shownPosition = shown;
                shownRotation = root->local.rotate;
                shadowRoot = root;
                shadowed = true;
            }

            static void Install()
            {
                REL::Relocation<std::uintptr_t> vtable{RE::VTABLE_RaceSexCamera[0]};
                original = vtable.write_vfunc(0x2, Update);
            }

            static void Reset()
            {
                shadowed = false;
                shadowRoot = nullptr;
            }

            static bool Near(const RE::NiPoint3& a, const RE::NiPoint3& b)
            {
                return std::abs(a.x - b.x) < 0.01F && std::abs(a.y - b.y) < 0.01F && std::abs(a.z - b.z) < 0.01F;
            }

            static inline REL::Relocation<decltype(Update)> original;
            static inline RE::NiNode* shadowRoot = nullptr;
            static inline RE::NiPoint3 enginePosition{};
            static inline RE::NiMatrix3 engineRotation{};
            static inline RE::NiPoint3 shownPosition{};
            static inline RE::NiMatrix3 shownRotation{};
            static inline bool shadowed = false;
        };

        std::string Base64(std::string_view input)
        {
            constexpr char alphabet[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
            std::string result;
            result.reserve(((input.size() + 2) / 3) * 4);
            for (std::size_t i = 0; i < input.size(); i += 3) {
                const auto a = static_cast<unsigned char>(input[i]);
                const auto b = i + 1 < input.size() ? static_cast<unsigned char>(input[i + 1]) : 0;
                const auto c = i + 2 < input.size() ? static_cast<unsigned char>(input[i + 2]) : 0;
                result.push_back(alphabet[a >> 2]);
                result.push_back(alphabet[((a & 3U) << 4) | (b >> 4)]);
                result.push_back(i + 1 < input.size() ? alphabet[((b & 15U) << 2) | (c >> 6)] : '=');
                result.push_back(i + 2 < input.size() ? alphabet[c & 63U] : '=');
            }
            return result;
        }

        RE::GPtr<RE::RaceSexMenu> CurrentMenu()
        {
            auto* ui = RE::UI::GetSingleton();
            return ui && ui->IsMenuOpen(RE::RaceSexMenu::MENU_NAME) ? ui->GetMenu<RE::RaceSexMenu>() : nullptr;
        }

        bool ReadArray(RE::GFxMovieView* movie, const char* path, RE::GFxValue& array)
        {
            return movie && movie->GetVariable(&array, path) && array.IsArray();
        }

        RE::GFxValue Entry(const RE::GFxValue& array, std::uint32_t index)
        {
            RE::GFxValue result;
            if (array.IsArray() && index < array.GetArraySize())
                array.GetElement(index, &result);
            return result;
        }

        RE::GFxValue Member(const RE::GFxValue& object, const char* key)
        {
            RE::GFxValue result;
            if (object.IsObject())
                object.GetMember(key, &result);
            return result;
        }

        std::string Text(const RE::GFxValue& object, const char* key)
        {
            const auto value = Member(object, key);
            return value.IsString() ? value.GetString() : std::string{};
        }

        double Number(const RE::GFxValue& object, const char* key, double fallback = 0.0)
        {
            const auto value = Member(object, key);
            return value.IsNumber() ? value.GetNumber() : fallback;
        }

        json Snapshot(RE::RaceSexMenu* menu)
        {
            json result{{"type", "snapshot"}, {"races", json::array()}, {"categories", json::array()}, {"sliders", json::array()}};
            // Nome do personagem no site (o servidor troca o nome digitado por ele).
            if (!fixedName.empty())
                result["fixedName"] = fixedName;
            result["cancelable"] = cancelable;
            if (!menu || !menu->uiMovie)
                return result;
            auto* movie = menu->uiMovie.get();
            RE::GFxValue list;
            constexpr auto racesPath = "_root.RaceSexMenuBaseInstance.RaceSexPanelsInstance._SubList1.entryList";
            constexpr auto categoriesPath = "_root.RaceSexMenuBaseInstance.RaceSexPanelsInstance._CategoriesList.entryList";
            constexpr auto slidersPath = "_root.RaceSexMenuBaseInstance.RaceSexPanelsInstance._SubList2.entryList";
            if (ReadArray(movie, racesPath, list)) {
                for (std::uint32_t i = 0; i < list.GetArraySize() && i < 128; ++i) {
                    const auto entry = Entry(list, i);
                    result["races"].push_back({{"index", i}, {"name", Text(entry, "text")},
                                                {"description", Text(entry, "raceDescription")},
                                                {"selected", selectedRaceIndex >= 0 ? static_cast<int>(i) == selectedRaceIndex
                                                                                    : Number(entry, "equipState") > 0.0}});
                }
            }
            if (ReadArray(movie, categoriesPath, list)) {
                for (std::uint32_t i = 0; i < list.GetArraySize() && i < 32; ++i) {
                    const auto entry = Entry(list, i);
                    result["categories"].push_back({{"index", i}, {"name", Text(entry, "text")}, {"flag", Number(entry, "flag")}});
                }
            }
            if (ReadArray(movie, slidersPath, list)) {
                for (std::uint32_t i = 0; i < list.GetArraySize() && i < 512; ++i) {
                    const auto entry = Entry(list, i);
                    if (Text(entry, "callbackName").empty())
                        continue;
                    const auto sliderName = Text(entry, "text");
                    const auto callback = Text(entry, "callbackName");
                    const bool isPreset = callback.find("Preset") != std::string::npos ||
                                          sliderName.find("Preset") != std::string::npos ||
                                          sliderName.find("predefini") != std::string::npos;
                    const bool isSex = callback == "ChangeSex" || sliderName.find("Sex") != std::string::npos ||
                                       sliderName.find("sex") != std::string::npos || sliderName.find("Gender") != std::string::npos ||
                                       sliderName.find("Sexo") != std::string::npos;
                    result["sliders"].push_back({{"index", i}, {"name", sliderName},
                                                   {"flag", Number(entry, "filterFlag")},
                                                   {"isSex", isSex},
                                                   {"isPreset", isPreset},
                                                   {"min", Number(entry, "sliderMin")},
                                                   {"max", Number(entry, "sliderMax")},
                                                   {"step", Number(entry, "interval", 1.0)},
                                                   {"value", Number(entry, "position")}});
                }
            }
            if (auto* player = RE::PlayerCharacter::GetSingleton()) {
                result["name"] = player->GetName();
                if (auto* base = player->GetActorBase())
                    result["sex"] = base->GetSex() == RE::SEX::kFemale ? "female" : "male";
            }
            return result;
        }

        void SendState()
        {
            const auto menu = CurrentMenu();
            if (!menu || !Host::IsReady(handle))
                return;
            const auto data = Base64(Snapshot(menu.get()).dump());
            const auto script = std::string("window.dispatchEvent(new CustomEvent('aetherius-chargen-state',{detail:'") + data + "'}));";
            Host::Execute(handle, script.c_str());
        }

        void Invoke(RE::RaceSexMenu* menu, const char* callback, double value = 0, double id = 0, bool withArgs = true)
        {
            if (!menu || !menu->fxDelegate || !menu->uiMovie)
                return;
            // FxDelegate receives an AS2 response slot followed by callback arguments.
            std::array<RE::GFxValue, 3> args{RE::GFxValue{}, RE::GFxValue(value), RE::GFxValue(id)};
            menu->fxDelegate->Callback(menu->uiMovie.get(), callback, args.data(), withArgs ? 3U : 1U);
        }

        // Aetherius: comandos de edição do original (NaoTemJuju/Aetherius_Criacao_Personagem)
        // de volta. Eles só acionam os callbacks do RaceSexMenu vanilla que está aberto por
        // baixo, validados contra as listas do próprio SWF — o mesmo que o jogador já pode
        // fazer no menu vanilla.
        void FinishResult(std::int64_t id, const char* status)
        {
            if (!Host::Exists(handle)) return;
            const auto data = json{{"id", id}, {"status", status}}.dump();
            const auto script = std::string("window.dispatchEvent(new CustomEvent('aetherius-chargen-finish',{detail:") + data + "}));";
            Host::Execute(handle, script.c_str());
        }

        void Command(const json& request)
        {
            const auto menu = CurrentMenu();
            if (!request.is_object()) return;
            const bool finish = request.value("type", std::string{}) == "finish";
            const auto id = request.value("id", std::int64_t{0});
            if (!active || !menu || !menu->uiMovie) { if (finish) FinishResult(id, "rejected"); return; }
            const auto type = request.value("type", std::string{});
            if (!IsChargenCommand(type)) { SendState(); return; }
            if (type == "sound") {
                // Sons nas telas: só toca, sem mexer no menu nem devolver estado.
                if (const auto* editorId = ChargenSoundEditorId(request.value("sound", std::string{})))
                    RE::PlaySound(editorId);
            } else if (type == "snapshot") {
                SendState();
            } else if (type == "race") {
                RE::GFxValue list;
                if (!ReadArray(menu->uiMovie.get(), "_root.RaceSexMenuBaseInstance.RaceSexPanelsInstance._SubList1.entryList", list))
                    return;
                const auto index = request.value("index", -1);
                if (index >= 0 && index < static_cast<int>(list.GetArraySize())) {
                    Invoke(menu.get(), "ChangeRace", index);
                    selectedRaceIndex = index;
                    SendState();
                }
            } else if (type == "slider") {
                RE::GFxValue list;
                if (!ReadArray(menu->uiMovie.get(), "_root.RaceSexMenuBaseInstance.RaceSexPanelsInstance._SubList2.entryList", list))
                    return;
                const auto index = request.value("index", -1);
                if (index < 0 || index >= static_cast<int>(list.GetArraySize()))
                    return;
                auto entry = Entry(list, static_cast<std::uint32_t>(index));
                const auto callback = Text(entry, "callbackName");
                const auto value = request.value("value", 0.0);
                if (callback.empty() || callback.size() > 100 ||
                    !IsValidSliderValue(value, Number(entry, "sliderMin"), Number(entry, "sliderMax")))
                    return;
                Invoke(menu.get(), callback.c_str(), value, Number(entry, "sliderID"));
                // The SWF normally updates this after a slider drag; mirror that bookkeeping.
                entry.SetMember("position", RE::GFxValue(value));
                SendState();
            } else if (type == "camera") {
                const auto rotate = request.value("rotate", 0.0);
                const auto height = request.value("height", 0.0);
                const auto zoom = request.value("zoom", 0.0);
                if (!std::isfinite(rotate) || !std::isfinite(height) || !std::isfinite(zoom)) return;
                cameraYaw = std::remainder(cameraYaw + std::clamp(static_cast<float>(rotate), -15.0F, 15.0F) * 0.015F, 6.2831853F);
                cameraHeight = std::clamp(cameraHeight + std::clamp(static_cast<float>(height), -15.0F, 15.0F), -90.0F, 15.0F);
                cameraZoom = std::clamp(cameraZoom + std::clamp(static_cast<float>(zoom), -8.0F, 8.0F) * 0.07F, -1.1F, 0.60F);
                ++cameraDiag.commands;
                if (zoom != 0.0 && ++cameraDiag.zooms <= 3)
                    spdlog::info("AetheriusUI: chargen camera zoom {:.2f} -> {:.2f}", zoom, cameraZoom);
            } else if (type == "cancel") {
                // Reset de aparência: o cliente manda ao servidor a aparência de antes (não a editada) quando o
                // menu fechar. Primeiro o aviso, depois fecha (250 ms), para o aviso chegar antes do fechamento.
                if (!cancelable) return;
                cancelable = false;
                SendState();
                if (auto* source = SKSE::GetModCallbackEventSource()) {
                    SKSE::ModCallbackEvent event{};
                    event.eventName = "AetheriusUI.ChargenCancel";
                    event.strArg = "1";
                    event.numArg = 0.0F;
                    event.sender = nullptr;
                    source->SendEvent(&event);
                }
                spdlog::info("AetheriusUI: chargen cancelled by player");
                // Fecha pelo mesmo caminho do Finalizar (confirmar o nome). Fechar com kHide deixava a lista de
                // partes do rosto do NPC apontando para memória que o menu já tinha liberado, e o load da
                // reconexão crashava (scalable_aligned_free, 17/11 14:12).
                std::thread([]() {
                    std::this_thread::sleep_for(std::chrono::milliseconds(250));
                    SKSE::GetTaskInterface()->AddUITask([]() {
                        const auto menu = CurrentMenu();
                        if (!menu) return;
                        std::string name = fixedName;
                        if (!IsValidCharacterName(name)) {
                            auto* player = RE::PlayerCharacter::GetSingleton();
                            const char* current = player ? player->GetName() : nullptr;
                            name = current ? current : "";
                        }
                        if (!IsValidCharacterName(name)) {
                            spdlog::warn("AetheriusUI: chargen cancel without a valid name; editor stays open");
                            return;
                        }
                        menu->ChangeName(name.c_str());
                    });
                }).detach();
            } else if (type == "finish") {
                // Com nome do site, ele vale; o digitado só serve sem site (servidor de teste).
                const auto name = fixedName.empty() ? request.value("name", std::string{}) : fixedName;
                if (!IsValidCharacterName(name)) {
                    FinishResult(id, "rejected");
                    return;
                }
                // The CEF confirmation is the sole commit action. Keep
                // name edits local until the player confirms here.
                menu->ChangeName(name.c_str());
                FinishResult(id, "accepted");
            }
        }

        void __cdecl OnCommand(const char* payload)
        {
            if (!payload)
                return;
            const std::string input(payload);
            if (input.empty() || input.size() > 4096)
                return;
            try {
                const auto request = json::parse(input, [](int depth, json::parse_event_t, json&) { if (depth > 16) throw std::runtime_error("Chargen nesting limit"); return true; });
                if (auto* tasks = SKSE::GetTaskInterface())
                    tasks->AddUITask([request]() { try { Command(request); } catch (...) {
                        spdlog::warn("AetheriusUI: invalid chargen command");
                        if (request.is_object() && request.value("type", std::string{}) == "finish" && request.contains("id") && request["id"].is_number_integer())
                            FinishResult(request["id"].get<std::int64_t>(), "rejected");
                    } });
            } catch (...) {
                spdlog::warn("AetheriusUI: malformed character creator request");
            }
        }

        // Aetherius (05/11): no reset de aparência (personagem que já existe, nome fixo) o rosto da raça atual
        // abria invisível; o jogador precisava escolher outra raça e voltar. Faz o mesmo sozinho, em quadros
        // seguidos (o mesmo ChangeRace do clique), e devolve a raça original selecionada.
        // Reset de aparência (17/11): o rosto da raça atual aparece vazio ao abrir; trocar de raça e voltar
        // refaz a cabeça. Antes era uma tentativa só, logo na abertura — com a lista de raças do menu ainda
        // vazia ela desistia sem log — e as duas trocas podiam cair no mesmo frame. Agora uma thread espera a
        // lista (até 40 x 150 ms), troca para outra raça e volta 250 ms depois, sempre pela fila da UI.
        std::atomic<unsigned> faceGeneration{0};
        std::atomic<int> facePhase{0};  // 0 = esperando a lista, 1 = trocou para outra raça, 2 = terminou
        int faceRestoreIndex = -1;

        int CurrentRaceIndex(const RE::GFxValue& list)
        {
            const auto size = static_cast<int>(list.GetArraySize());
            for (int i = 0; i < size && i < 128; ++i)
                if (Number(Entry(list, static_cast<std::uint32_t>(i)), "equipState") > 0.0) return i;
            // Sem marca no menu: a raça do personagem, pelo nome.
            auto* player = RE::PlayerCharacter::GetSingleton();
            const auto* race = player ? player->GetRace() : nullptr;
            const char* name = race ? race->GetFullName() : nullptr;
            if (!name || !*name) return -1;
            for (int i = 0; i < size && i < 128; ++i)
                if (Text(Entry(list, static_cast<std::uint32_t>(i)), "text") == name) return i;
            return -1;
        }

        void FaceSwitchAway(unsigned generation)
        {
            if (faceGeneration.load() != generation || facePhase.load() != 0) return;
            const auto menu = CurrentMenu();
            if (!active || !menu || !menu->uiMovie) {
                facePhase = 2;
                spdlog::info("AetheriusUI: chargen face refresh skipped (menu closed)");
                return;
            }
            RE::GFxValue list;
            if (!ReadArray(menu->uiMovie.get(), "_root.RaceSexMenuBaseInstance.RaceSexPanelsInstance._SubList1.entryList", list))
                return;  // lista ainda não existe: a thread tenta de novo
            const auto size = static_cast<int>(list.GetArraySize());
            const int current = CurrentRaceIndex(list);
            if (size < 2 || current < 0) return;
            Invoke(menu.get(), "ChangeRace", current == 0 ? 1 : 0);
            spdlog::info("AetheriusUI: chargen face refresh switched away from race index {} ({} races)", current, size);
            faceRestoreIndex = current;
            facePhase = 1;
        }

        void FaceSwitchBack(unsigned generation)
        {
            if (faceGeneration.load() != generation || facePhase.load() != 1) return;
            facePhase = 2;
            const auto menu = CurrentMenu();
            if (!active || !menu) return;
            Invoke(menu.get(), "ChangeRace", faceRestoreIndex);
            selectedRaceIndex = faceRestoreIndex;
            SendState();
            spdlog::info("AetheriusUI: chargen face refreshed (race index {})", faceRestoreIndex);
        }

        void ScheduleFaceRefresh()
        {
            const unsigned generation = ++faceGeneration;
            facePhase = 0;
            faceRestoreIndex = -1;
            spdlog::info("AetheriusUI: chargen face refresh scheduled");
            std::thread([generation]() {
                using namespace std::chrono_literals;
                for (int attempt = 0; attempt < 40; ++attempt) {
                    std::this_thread::sleep_for(150ms);
                    if (faceGeneration.load() != generation) return;
                    const int phase = facePhase.load();
                    if (phase == 2) return;
                    if (phase == 1) {
                        std::this_thread::sleep_for(250ms);
                        SKSE::GetTaskInterface()->AddUITask([generation]() { FaceSwitchBack(generation); });
                        return;
                    }
                    SKSE::GetTaskInterface()->AddUITask([generation]() { FaceSwitchAway(generation); });
                }
                if (faceGeneration.load() == generation && facePhase.load() == 0)
                    spdlog::warn("AetheriusUI: chargen face refresh gave up (race list not ready)");
            }).detach();
        }

    }

    void OnReady()
    {
        Host::Execute(handle, "window.__aetheriusChargenSound=true;");
        SKSE::GetTaskInterface()->AddUITask([]() { Open(); });
    }

    void OnMessage(const char* payload)
    {
        if (Host::HasFocus(handle)) OnCommand(payload);
    }

    void Open()
    {
        const auto menu = CurrentMenu();
        if (!menu)
            return;
        if (!Host::Exists(handle)) Host::Create(handle, "chargen.html");
        if (!Host::IsReady(handle)) return;
        if (active) {
            SendState();
            return;
        }
        if (!Host::SetFocus(handle, true)) return;
        Host::Show(handle);
        active = true;
        CameraOffset::Reset();
        nativeDialogOpen = false;
        selectedRaceIndex = -1;
        cameraYaw = 0.0F;
        cameraHeight = 0.0F;
        cameraZoom = 0.0F;
        cameraDiag = {};
        // Keep the vanilla movie alive for its callbacks, but hide its artwork.
        if (menu->uiMovie)
            menu->uiMovie->SetVariable("_root.RaceSexMenuBaseInstance._alpha", RE::GFxValue(0.0), RE::GFxMovie::SetVarType::kNormal);
        Host::Execute(handle, "window.dispatchEvent(new Event('aetherius-chargen-open'));");
        SendState();
        // Nome fixo = personagem que já existe (reset de aparência pelo painel).
        // Sempre (17/11): antes só com nome do site, e sem ele o rosto ficava vazio no reset de aparência.
        ScheduleFaceRefresh();
    }

    void Close(bool menuClosing)
    {
        if (!Host::Exists(handle))
            return;
        if (active && !menuClosing) {
            const auto menu = CurrentMenu();
            if (menu && menu->uiMovie)
                menu->uiMovie->SetVariable("_root.RaceSexMenuBaseInstance._alpha", RE::GFxValue(100.0), RE::GFxMovie::SetVarType::kNormal);
        }
        if (active)
            spdlog::info("AetheriusUI: chargen camera summary: {} comandos ({} de zoom), zoom final {:.2f}, hook {} quadros / {} aplicados (pulou: {}), escala {:.2f}, distancia {:.0f}",
                cameraDiag.commands, cameraDiag.zooms, cameraZoom, cameraDiag.frames, cameraDiag.applied, cameraDiag.skip, cameraDiag.scale, cameraDiag.distance);
        active = false;
        ++faceGeneration;  // cancela a recarga do rosto em andamento
        CameraOffset::Reset();
        nativeDialogOpen = false;
        selectedRaceIndex = -1;
        cameraYaw = 0.0F;
        cameraHeight = 0.0F;
        cameraZoom = 0.0F;
        if (Host::HasFocus(handle))
            Host::SetFocus(handle, false);
        Host::Destroy(handle);
    }

    void OnMessageBoxOpened()
    {
        if (!active || !Host::Exists(handle))
            return;
        nativeDialogOpen = true;
        if (Host::HasFocus(handle))
            Host::SetFocus(handle, false);
    }

    void OnMessageBoxClosed()
    {
        if (!nativeDialogOpen)
            return;
        nativeDialogOpen = false;
        if (!active || !Host::Exists(handle) || !CurrentMenu())
            return;
        Host::SetFocus(handle, true);
    }

    bool IsActive() { return active; }

    void SetCancelable(bool value)
    {
        cancelable = value;
        if (active)
            SendState();
    }

    void SetFixedName(std::string name)
    {
        fixedName = IsValidCharacterName(name) ? std::move(name) : std::string{};
        if (active)
            SendState();
    }

    void InstallCameraHook()
    {
        CameraOffset::Install();
        spdlog::info("AetheriusUI: chargen camera framing hook installed");
    }
}
