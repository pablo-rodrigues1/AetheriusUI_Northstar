#include <RE/Skyrim.h>
#include <SKSE/SKSE.h>
#include "game_text.h"
#include "localized_presentation.h"
#include "chargen-policy.h"
#include <nlohmann/json.hpp>
#include <spdlog/sinks/basic_file_sink.h>
#include <spdlog/spdlog.h>


#include <memory>
#include <string>
#include <string_view>
#include <deque>
#include <cstring>
#include <charconv>
#include <cmath>
#include <atomic>
#include <chrono>
#include <filesystem>

// windows.h troca PlaySound por PlaySoundA; aqui é o RE::PlaySound da CommonLib (sons nas telas).
#ifdef PlaySound
#undef PlaySound
#endif
#include <unordered_map>
#include <unordered_set>
#include <vector>
#include <algorithm>
#include "chargen.h"
#include "host.h"
#include "bounded_json.h"
#include "module_audit.h"
#include "colorblind.h"
#include "professions_native.h"
#include "professions_guard.h"
#include "character_sheet.h"
#include "political_map.h"
#include "skyui_settings.h"

namespace
{
    void CloseMainView();
    void SyncHudVisibility();
    using json = nlohmann::json;
    constexpr auto kPluginName = "AetheriusUIBridge";
    constexpr auto kMaxBridgeBytes = 18U * 1024U;
    namespace Host = Aetherius::Host;
    constexpr auto g_mainView = Host::View::Main;
    constexpr auto g_hudView = Host::View::Hud;
    constexpr auto g_loadingView = Host::View::Loading;
    bool g_loading = false;
    std::string_view g_pendingTweenModule;
    std::string g_sessionPacket;
    bool g_mainActive = false;
    bool g_workshopRestoredCursor = false;
    std::deque<std::string> g_pendingPackets;
    std::size_t g_pendingBytes = 0;
    bool g_mainReady = false;
    bool g_sessionLive = false;
    std::string g_mapRequest;
    std::atomic<std::uint32_t> g_mapGeneration{0};
    bool g_skyUISettingsEnabled = true;

    std::string StringField(const json& object, const char* field)
    {
        const auto found = object.find(field);
        return found != object.end() && found->is_string() ? found->get<std::string>() : std::string{};
    }

    using Aetherius::ParseBounded;

    void InitializeLogging()
    {
        if (auto directory = SKSE::log::log_directory()) {
            auto sink = std::make_shared<spdlog::sinks::basic_file_sink_mt>((*directory / "AetheriusUIBridge.log").string(), true);
            auto logger = std::make_shared<spdlog::logger>(kPluginName, sink);
            logger->flush_on(spdlog::level::info);
            spdlog::set_default_logger(logger);
        }
    }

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

    // Aetherius: algum menu do jogo (ou de mod) aberto que o radial não pode cobrir.
    // Com o Skyrim Souls RE baú, comércio, diário/MCM, gazua, livro etc. não pausam o
    // jogo, então GameIsPaused() sozinho deixava o TAB do radial roubar o "Cancelar"
    // desses menus. Olha as flags (o Souls só tira kPausesGame), um campo de texto
    // ativo e, de reforço, os nomes.
    bool HasBlockingMenuOpen()
    {
        auto* ui = RE::UI::GetSingleton();
        if (!ui) return true;
        if (auto* controls = RE::ControlMap::GetSingleton(); controls && controls->GetRuntimeData().textEntryCount > 0)
            return true;
        using Flag = RE::UI_MENU_FLAGS;
        for (const auto& menu : ui->menuStack) {
            if (!menu) continue;
            if (Host::HasFocus(g_mainView) && menu == ui->GetMenu(RE::CursorMenu::MENU_NAME)) continue;
            if (menu->menuFlags.any(Flag::kPausesGame, Flag::kUsesMenuContext, Flag::kModal, Flag::kUsesCursor,
                                    Flag::kUpdateUsesCursor, Flag::kInventoryItemMenu, Flag::kApplicationMenu,
                                    Flag::kFreezeFrameBackground, Flag::kTopmostRenderedMenu)) {
                static RE::IMenu* lastLogged = nullptr;
                if (lastLogged != menu.get()) {
                    lastLogged = menu.get();
                    for (const auto& [name, entry] : ui->menuMap)
                        if (entry.menu == menu) { spdlog::info("AetheriusUI: radial bloqueado pelo menu aberto '{}'", name.c_str()); break; }
                }
                return true;
            }
        }
        for (const auto* name : {"Console", "Main Menu", "Loading Menu", "Dialogue Menu", "RaceSex Menu", "Fader Menu",
                                 "MapMenu", "InventoryMenu", "MagicMenu", "ContainerMenu", "BarterMenu", "GiftMenu",
                                 "FavoritesMenu", "Journal Menu", "StatsMenu", "LevelUp Menu", "Lockpicking Menu",
                                 "Book Menu", "Sleep/Wait Menu", "Training Menu", "Tutorial Menu", "MessageBoxMenu",
                                 "Crafting Menu", "TweenMenu", "CustomMenu", "Mod Manager Menu", "Credits Menu"}) {
            if (ui->IsMenuOpen(name))
                return true;
        }
        return false;
    }

    bool CanOpenInCurrentGameState()
    {
        const auto ui = RE::UI::GetSingleton();
        const auto player = RE::PlayerCharacter::GetSingleton();
        if (!ui || !player || !player->Is3DLoaded() || ui->GameIsPaused())
            return false;
        return !HasBlockingMenuOpen();
    }

    // Aetherius (06/11): o HUD de fome/sede/frio ficava por cima de todo menu (inclusive o carregamento):
    // só escondia em alguns menus e só voltava na próxima atualização do servidor. Agora cada abertura/
    // fechamento de menu e da UI reavalia: aparece só no jogo livre, com estado recebido e sem a UI aberta.
    bool g_hudHasState = false;
    bool g_hudShown = false;
    void SyncHudVisibility()
    {
        const bool uiOpen = g_mainActive || Aetherius::Chargen::IsActive();
        const bool visible = g_hudHasState && !uiOpen && CanOpenInCurrentGameState();
        if (visible == g_hudShown) return;
        g_hudShown = visible;
        if (visible) Host::Show(g_hudView); else Host::Hide(g_hudView);
    }

    void SendModEvent(const char* name, const std::string& payload)
    {
        if (payload.size() > kMaxBridgeBytes || !SKSE::GetModCallbackEventSource())
            return;
        SKSE::ModCallbackEvent event{};
        event.eventName = name;
        event.strArg = payload.c_str();
        event.numArg = 0.0F;
        event.sender = nullptr;
        SKSE::GetModCallbackEventSource()->SendEvent(&event);
    }

    // Aetherius (26/11, FPS dos menus): o FocusState era reenviado a cada mensagem da página (cada
    // som, cada pedido), e cada um vira mod event + JS no client. Agora só quando muda ou, como
    // refresh para quem assinou depois, no máximo uma vez por segundo.
    std::atomic<int> g_focusSent{ -1 };
    std::atomic<long long> g_focusSentAtMs{ 0 };
    long long NowMs()
    {
        return std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now().time_since_epoch()).count();
    }

    void NotifyFocus(bool focused)
    {
        g_focusSent = focused ? 1 : 0;
        g_focusSentAtMs = NowMs();
        SendModEvent("AetheriusUI.FocusState", focused ? "true" : "false");
    }

    void RefreshFocus(bool focused)
    {
        if (g_focusSent.load() != (focused ? 1 : 0) || NowMs() - g_focusSentAtMs.load() >= 1000)
            NotifyFocus(focused);
    }

    // Sons nas telas (26/11): a página pede "presentation/sound" sem sessionId. Tocar aqui, no motor
    // (RE::PlaySound, como os menus vanilla), evita dois mod events, o JS do client e uma chamada
    // Papyrus por som; o hover chega a ~11 por segundo. Preferências: AetheriusUI.SoundPrefs (client).
    std::atomic<bool> g_uiSoundsOn{ true };
    std::atomic<bool> g_uiSoundsHover{ true };
    long long g_lastUiSoundMs = 0;  // só na task do jogo

    // nullptr = não é pedido de som; "" = pedido de som que não toca nada.
    const char* PageSoundRequest(const json& parsed)
    {
        const auto module = parsed.find("moduleId");
        const auto action = parsed.find("action");
        if (module == parsed.end() || action == parsed.end() || !module->is_string() || !action->is_string() ||
            module->get_ref<const std::string&>() != "presentation" || action->get_ref<const std::string&>() != "sound" ||
            parsed.contains("sessionId"))
            return nullptr;
        const auto payload = parsed.find("payload");
        if (payload == parsed.end() || !payload->is_object()) return "";
        const auto sound = payload->find("sound");
        if (sound == payload->end() || !sound->is_string()) return "";
        const auto* id = Aetherius::Chargen::ChargenSoundEditorId(sound->get_ref<const std::string&>());
        return id ? id : "";
    }

    void PlayPageSound(const char* editorId)
    {
        if (!editorId || !*editorId || !g_uiSoundsOn.load()) return;
        if (!g_uiSoundsHover.load() && std::string_view(editorId) == "UISkillsFocus") return;
        SKSE::GetTaskInterface()->AddTask([editorId]() {
            const auto now = NowMs();
            if (now - g_lastUiSoundMs < 20) return;
            g_lastUiSoundMs = now;
            RE::PlaySound(editorId);
        });
    }

    void CloseMainView()
    {
        const bool wasActive = g_mainActive || Host::HasFocus(g_mainView);
        if (wasActive) Aetherius::ProfessionsNative::EndWorkshop();
        g_mainActive = false;
        if (Host::HasFocus(g_mainView))
            Host::SetFocus(g_mainView, false);
        if (std::exchange(g_workshopRestoredCursor, false)) {
            auto* ui = RE::UI::GetSingleton();
            auto* queue = RE::UIMessageQueue::GetSingleton();
            if (ui && queue && ui->IsMenuOpen(RE::CursorMenu::MENU_NAME))
                queue->AddMessage(RE::CursorMenu::MENU_NAME, RE::UI_MESSAGE_TYPE::kHide, nullptr);
        }
        Host::Execute(g_mainView, "window.AetheriusUI&&window.AetheriusUI.nativeFocusChanged(false);");
        Host::Hide(g_mainView);
        if (wasActive)
            NotifyFocus(false);
        SyncHudVisibility();
    }

    bool PlayerInBeastForm()
    {
        const auto* player = RE::PlayerCharacter::GetSingleton();
        auto* data = RE::TESDataHandler::GetSingleton();
        const auto* race = player ? player->GetRace() : nullptr;
        return race && data &&
            (race == data->LookupForm<RE::TESRace>(0xCDD84, "Skyrim.esm") ||
             race == data->LookupForm<RE::TESRace>(0x283A, "Dawnguard.esm"));
    }

    // W2: ARTO não é RFCT/Papyrus VisualEffect. Referências e efeito são locais a este cliente.
    // Aetherius (27/11): crash no ritual (lock inc em 0x9). No 1.6.1170 o retorno de ApplyArtObject
    // não é um ModelReferenceEffect* confiável (veio 9); guardá-lo num NiPointer incrementava a
    // contagem num endereço inválido. O efeito é finito (<= 3,5 s) e, para encerrar antes, a ponte
    // procura na lista de efeitos do jogo pelo ator e pela arte, sem guardar ponteiro nenhum.
    std::unordered_set<RE::FormID> g_veilRunes;

    RE::BGSArtObject* VeilRuneArt()
    {
        auto* data = RE::TESDataHandler::GetSingleton();
        return data ? data->LookupForm<RE::BGSArtObject>(0x00E, "MasterSpellsRunes.esp") : nullptr;
    }

    void FinishVeilRunes(RE::FormID onlyActor)
    {
        auto* art = VeilRuneArt();
        auto* lists = RE::ProcessLists::GetSingleton();
        if (!art || !lists) return;
        lists->ForEachModelEffect([&](RE::ModelReferenceEffect* effect) {
            if (effect && effect->artObject == art && !effect->finished) {
                const auto target = effect->target.get();
                if (target && (onlyActor == 0 ? g_veilRunes.contains(target->GetFormID()) : target->GetFormID() == onlyActor))
                    effect->finished = true;
            }
            return RE::BSContainer::ForEachResult::kContinue;
        });
    }

    void StopVeilRunes()
    {
        FinishVeilRunes(0);
        g_veilRunes.clear();
    }

    void VeilRune(RE::FormID actorId, float duration)
    {
        if (g_veilRunes.contains(actorId)) {
            FinishVeilRunes(actorId);
            g_veilRunes.erase(actorId);
        }
        if (duration <= 0 || !std::isfinite(duration)) return;
        auto* actor = RE::TESForm::LookupByID<RE::Actor>(actorId);
        auto* art = VeilRuneArt();
        if (!actor || !actor->Is3DLoaded() || actor->IsDead() || !art) return;
        // Finito: expira mesmo se o cliente parar de enviar os heartbeats/stop ao carregar um save.
        actor->ApplyArtObject(art, (std::min)(duration, 3.5F));
        g_veilRunes.insert(actorId);
    }

    // Aetherius (27/11): na forma de fera a página bloqueia só o inventário e os feitiços
    // (os favoritos, o mapa e o resto do radial seguem liberados). Avisa antes de abrir.
    void SyncBeastForm()
    {
        if (!g_mainReady) return;
        Host::Execute(g_mainView, PlayerInBeastForm()
            ? "window.AetheriusUI&&window.AetheriusUI.setBeastForm&&window.AetheriusUI.setBeastForm(true);"
            : "window.AetheriusUI&&window.AetheriusUI.setBeastForm&&window.AetheriusUI.setBeastForm(false);");
    }

    void OpenMainView()
    {
        SyncBeastForm();
        if (!g_sessionLive) return;
        if (Host::HasFocus(g_mainView)) {
            g_mainActive = true;
            NotifyFocus(true);
            Host::Execute(g_mainView, "window.AetheriusUI&&window.AetheriusUI.nativeFocusChanged(true);");
            return;
        }
        if (!g_mainReady || !CanOpenInCurrentGameState()) return;
        Host::Show(g_mainView);
        if (Host::SetFocus(g_mainView, true)) {
            g_mainActive = true;
            Host::Execute(g_mainView, "window.AetheriusUI&&window.AetheriusUI.nativeFocusChanged(true);");
            NotifyFocus(true);
            SyncHudVisibility();
        } else {
            Host::Hide(g_mainView);
            spdlog::warn("AetheriusUI: CEF focus unavailable");
        }
    }

    void OpenTweenModule(std::string_view module)
    {
        if (!g_mainReady || !g_sessionLive || !CanOpenInCurrentGameState()) return;
        Host::Execute(g_mainView, "window.AetheriusUI?.openFromTween(" + json(module).dump() + ");");
    }

    void __cdecl OnSendEnvelope(const char* rawPayload)
    {
        if (!rawPayload)
            return;
        const auto length = strnlen_s(rawPayload, kMaxBridgeBytes + 1);
        if (length > kMaxBridgeBytes) return;
        const std::string payload(rawPayload, length);
        if (payload.empty() || payload.size() > kMaxBridgeBytes)
            return;
        try {
            const auto parsed = ParseBounded(payload);
            if (!parsed.is_object() || parsed.value("protocolVersion", 0) != 1 ||
                !parsed.contains("kind") || parsed.value("kind", std::string{}) != "request")
                return;
            // No browser payload or untrusted log text is recorded here.
            if (const auto* sound = PageSoundRequest(parsed)) {
                PlayPageSound(sound);
                return;
            }
        } catch (...) {
            return;
        }
        SKSE::GetTaskInterface()->AddTask([payload]() {
            // Refresh from the CEF host focus owner before the request.
            // The client may have subscribed after the original TAB notification.
            RefreshFocus(Host::HasFocus(g_mainView));
            SendModEvent("AetheriusUI.FromView", payload);
        });
    }

    void __cdecl OnSetFocus(const char* rawPayload)
    {
        if (!rawPayload)
            return;
        bool focused = false;
        try {
            if (strnlen_s(rawPayload, 6) > 5) return;
            focused = ParseBounded(rawPayload).get<bool>();
        } catch (...) {
            return;
        }
        SKSE::GetTaskInterface()->AddTask([focused]() {
            if (focused)
                OpenMainView();
            else
                CloseMainView();
        });
    }

    void DispatchToView(Host::View handle, const char* eventName, const std::string& packet)
    {
        if (packet.size() > kMaxBridgeBytes)
            return;
        const auto encoded = Base64(packet);
        const auto script = std::string("window.dispatchEvent(new CustomEvent('") + eventName + "',{detail:'" + encoded + "'}));";
        Host::Execute(handle, script.c_str());
    }

    void VisualResult(const std::string& id, bool ok, const char* status, const char* reason = "")
    {
        if (id.empty()) return;
        const auto script = std::string("window.dispatchEvent(new CustomEvent('aetherius-native-visual',{detail:") +
            json{{"requestId", id}, {"ok", ok}, {"status", status}, {"reason", reason}}.dump() + "}));";
        Host::Execute(g_mainView, script.c_str());
    }

    // Aetherius: textos do jogo podem vir em cp1252 (tradução) e o json só aceita UTF-8.
    std::string GameText(const char* raw, std::size_t limit = 180)
    {
        if (!raw) return {};
        // Scan before truncating UTF-8 so a byte limit never creates an invalid
        // trailing sequence and accidentally changes the detected encoding.
        return Aetherius::Presentation::DecodeGameText(std::string_view(raw, strnlen_s(raw, 16384)), limit);
    }

    std::string EffectDescription(const RE::EffectSetting* mgef, float magnitude, float duration, float area = 0)
    {
        std::string text = GameText(mgef->magicItemDescription.c_str(), 600), out;
        const auto round = [](float v) { return std::to_string(static_cast<long long>(std::lround(v))); };
        for (std::size_t i = 0; i < text.size();) {
            if (text[i] != '<') { out.push_back(text[i++]); continue; }
            const auto end = text.find('>', i);
            if (end == std::string::npos) break;
            const auto tag = text.substr(i + 1, end - i - 1);
            if (tag == "mag") out += round(magnitude);
            else if (tag == "dur") out += round(duration);
            else if (tag == "area") out += round(area);
            // Aetherius (12/11): o jogo também aceita o valor direto na marca ("<50>%", usado pelo
            // Artificer traduzido) e <Global=EditorID>. Antes as duas sumiam e sobrava só o "%".
            else if (!tag.empty() && tag.size() <= 12 && tag.find_first_not_of("0123456789.") == std::string::npos) out += tag;
            else if (tag.starts_with("Global=")) {
                const auto* global = RE::TESForm::LookupByEditorID<RE::TESGlobal>(tag.substr(7));
                if (global) out += round(global->value);
            }
            i = end + 1;
        }
        return out;
    }

    // Aetherius (12/11): efeito sem descrição no plugin (ex.: AETHERIUS - SOBREVIVENCIA) mostrava a caixa
    // vazia. Para os modificadores de atributo monta uma frase com o atributo e a força; "Regeneração" e
    // resistências são porcentagens no jogo.
    std::string FallbackEffectDescription(const RE::EffectSetting* mgef, float magnitude)
    {
        // Placeholders COTV visíveis têm magnitude zero e DNAM vazio; os textos
        // das SPELs não chegam à descrição da linha de Efeitos Ativos.
        if (auto* data = RE::TESDataHandler::GetSingleton()) {
            struct VampireText { RE::FormID local; const char* text; };
            static constexpr VampireText vampire[] = {
                { 0x283507, "Seu corpo vampírico é imune a venenos e doenças e não precisa respirar." },
                { 0x0B6939, "Você não regenera vida naturalmente. Comida, poções de cura e magia de cura não restauram sua vida; beba sangue para se recuperar." },
                { 0x5622B3, "Sob a luz direta do sol, você perde 5 pontos de vida por segundo. Procure abrigo da luz solar." },
                { 0x083F26, "Sob a luz direta do sol, você perde 5 pontos de vida por segundo. Procure abrigo da luz solar." },
            };
            for (const auto& entry : vampire)
                if (data->LookupForm(entry.local, "Curse of the Vampire.esp") == mgef) return entry.text;
        }
        using AV = RE::ActorValue;
        using Archetype = RE::EffectSetting::Archetype;
        const auto archetype = mgef->data.archetype;
        if (archetype != Archetype::kValueModifier && archetype != Archetype::kPeakValueModifier &&
            archetype != Archetype::kDualValueModifier) return {};
        if (!std::isfinite(magnitude) || magnitude == 0.F) return {};
        struct Name { AV av; const char* text; bool percent; };
        static constexpr Name names[] = {
            { AV::kHealth, "a vida máxima", false }, { AV::kMagicka, "a magia máxima", false },
            { AV::kStamina, "o vigor máximo", false }, { AV::kHealRate, "a regeneração de vida", true },
            { AV::kMagickaRate, "a regeneração de magia", true }, { AV::kStaminaRate, "a regeneração de vigor", true },
            { AV::kCarryWeight, "a capacidade de carga", false }, { AV::kSpeedMult, "a velocidade de movimento", true },
            { AV::kDamageResist, "a armadura", false }, { AV::kResistMagic, "a resistência a magia", true },
            { AV::kResistFire, "a resistência ao fogo", true }, { AV::kResistFrost, "a resistência ao gelo", true },
            { AV::kResistShock, "a resistência a choque", true }, { AV::kPoisonResist, "a resistência a veneno", true },
            { AV::kResistDisease, "a resistência a doenças", true }, { AV::kWeaponSpeedMult, "a velocidade de ataque", true },
        };
        for (const auto& name : names) {
            if (name.av != mgef->data.primaryAV) continue;
            // O jogo aplica o efeito "detrimental" subtraindo a força; a tela já mostra o sinal.
            const bool lower = magnitude < 0.F || mgef->IsDetrimental();
            // Aetherius (24/11): WeaponSpeedMult é um multiplicador (0,2 = 20%); sem o ×100 o texto dizia "em 0%".
            const float shown = name.av == AV::kWeaponSpeedMult ? std::fabs(magnitude) * 100.F : std::fabs(magnitude);
            const auto amount = std::to_string(static_cast<long long>(std::lround(shown)));
            return std::string(lower ? "Reduz " : "Aumenta ") + name.text + " em " + amount + (name.percent ? "%." : ".");
        }
        return {};
    }

    std::string SpellDescription(RE::SpellItem* spell)
    {
        RE::BSString own;
        spell->GetDescription(own, spell);
        auto text = GameText(own.c_str(), 2400);
        if (!text.empty()) return text;
        std::unordered_set<std::string> seen;
        for (const auto* effect : spell->effects) {
            const auto* base = effect ? effect->baseEffect : nullptr;
            if (!base || base->data.flags.any(RE::EffectSetting::EffectSettingData::Flag::kHideInUI)) continue;
            const auto line = EffectDescription(base, effect->effectItem.magnitude,
                static_cast<float>(effect->effectItem.duration), static_cast<float>(effect->effectItem.area));
            if (line.empty() || !seen.insert(line).second) continue;
            if (!text.empty()) text += "\n";
            text += line;
            if (text.size() >= 2400) break;
        }
        return text;
    }

    // Aetherius (27/11): "por 24 minutos". O texto do efeito de várias comidas (FoodFortifyHealth etc.)
    // não tem <dur>, e o jogo não acrescenta a duração: a descrição dizia só "aumenta em 18 pontos".
    std::string DurationText(std::uint32_t seconds)
    {
        const auto plural = [](std::uint32_t n, const char* one, const char* many) { return std::to_string(n) + " " + (n == 1 ? one : many); };
        if (seconds >= 3600 && seconds % 3600 == 0) return plural(seconds / 3600, "hora", "horas");
        if (seconds >= 3600) return plural(seconds / 3600, "hora", "horas") + " e " + plural((seconds % 3600) / 60, "minuto", "minutos");
        if (seconds >= 60 && seconds % 60 == 0) return plural(seconds / 60, "minuto", "minutos");
        return plural(seconds, "segundo", "segundos");
    }

    bool NeedsDuration(const RE::Effect* effect)
    {
        const auto* base = effect ? effect->baseEffect : nullptr;
        if (!base || effect->effectItem.duration <= 1 || base->data.flags.any(RE::EffectSetting::EffectSettingData::Flag::kNoDuration)) return false;
        const std::string_view raw(base->magicItemDescription.c_str() ? base->magicItemDescription.c_str() : "");
        return raw.find("<dur>") == std::string_view::npos && raw.find("<Dur>") == std::string_view::npos;
    }

    std::string WithDuration(std::string line, std::uint32_t seconds)
    {
        while (!line.empty() && (line.back() == ' ' || line.back() == '\n' || line.back() == '\r')) line.pop_back();
        if (!line.empty() && line.back() == '.') line.pop_back();
        return line + " por " + DurationText(seconds) + ".";
    }

    // Aetherius (16/11): poções, venenos, comida e pergaminhos mostram os efeitos como o jogo
    // ("Restaura 30 de magia por segundo durante 10 segundos"). Antes a caixa ficava vazia.
    std::string MagicItemEffects(RE::MagicItem* item)
    {
        bool durations = false;
        for (const auto* effect : item->effects)
            if (effect && effect->baseEffect && !effect->baseEffect->data.flags.any(RE::EffectSetting::EffectSettingData::Flag::kHideInUI) && NeedsDuration(effect))
                durations = true;
        std::string text;
        if (!durations) {
            RE::BSString generated;
            RE::MagicSystem::GetMagicItemDescription(generated, item, "", "");
            text = GameText(generated.c_str(), 2400);
            if (!text.empty()) return text;
        }
        std::unordered_set<std::string> seen;
        for (const auto* effect : item->effects) {
            const auto* base = effect ? effect->baseEffect : nullptr;
            if (!base || base->data.flags.any(RE::EffectSetting::EffectSettingData::Flag::kHideInUI)) continue;
            auto line = EffectDescription(base, effect->effectItem.magnitude,
                static_cast<float>(effect->effectItem.duration), static_cast<float>(effect->effectItem.area));
            if (line.find_first_not_of(" \t\r\n") == std::string::npos) line = FallbackEffectDescription(base, effect->effectItem.magnitude);
            if (!line.empty() && NeedsDuration(effect)) line = WithDuration(line, effect->effectItem.duration);
            if (line.empty() || !seen.insert(line).second) continue;
            if (!text.empty()) text += "\n";
            text += line;
            if (text.size() >= 2400) break;
        }
        return text;
    }

    json ItemDescription(RE::TESForm* form, RE::EnchantmentItem* extra)
    {
        if (auto* potion = form->As<RE::AlchemyItem>()) return json{{"description", ""}, {"enchantmentDescription", MagicItemEffects(potion)}};
        if (auto* scroll = form->As<RE::ScrollItem>()) return json{{"description", ""}, {"enchantmentDescription", MagicItemEffects(scroll)}};
        RE::TESEnchantableForm* enchantable = nullptr;
        RE::TESDescription* description = nullptr;
        if (auto* armor = form->As<RE::TESObjectARMO>()) { enchantable = armor; description = armor; }
        else if (auto* weapon = form->As<RE::TESObjectWEAP>()) { enchantable = weapon; description = weapon; }
        else throw std::runtime_error("Item não é arma, vestuário, poção ou pergaminho.");
        RE::BSString own;
        description->GetDescription(own, form);
        auto* enchantment = extra ? extra : enchantable->formEnchanting;
        std::string text;
        if (enchantment) {
            // Use Skyrim's localized effect descriptions and magnitude formatting.
            // The ENCH is explicit for an ExtraEnchantment; never take the first
            // inventory entry sharing this base form (copies may differ).
            RE::BSString generated;
            RE::MagicSystem::GetMagicItemDescription(generated, enchantment, "", "");
            text = GameText(generated.c_str(), 2400);
            if (text.empty()) {
                std::unordered_set<std::string> seen;
                for (const auto* effect : enchantment->effects) {
                    const auto* base = effect ? effect->baseEffect : nullptr;
                    if (!base || base->data.flags.any(RE::EffectSetting::EffectSettingData::Flag::kHideInUI)) continue;
                    const auto line = EffectDescription(base, effect->effectItem.magnitude,
                        static_cast<float>(effect->effectItem.duration), static_cast<float>(effect->effectItem.area));
                    if (line.empty() || !seen.insert(line).second) continue;
                    if (!text.empty()) text += "\n";
                    text += line;
                    if (text.size() >= 2400) break;
                }
            }
        }
        return json{{"description", GameText(own.c_str(), 2400)}, {"enchantmentDescription", text}};
    }

    // Aetherius: efeitos ativos do jogador como o menu de magia do jogo mostra (sem os
    // ocultos/inativos). Só leitura local: o servidor não conhece efeitos aplicados no cliente.
    json ActiveEffects()
    {
        auto effects = json::array();
        auto* player = RE::PlayerCharacter::GetSingleton();
        auto* target = player ? player->AsMagicTarget() : nullptr;
        auto* list = target ? target->GetActiveEffectList() : nullptr;
        if (!list) return effects;
        std::unordered_map<std::string, std::size_t> index;
        for (auto* effect : *list) {
            if (!effect || effects.size() >= 128) continue;
            if (effect->flags.any(RE::ActiveEffect::Flag::kInactive, RE::ActiveEffect::Flag::kDispelled)) continue;
            const auto* mgef = effect->GetBaseObject();
            if (!mgef || mgef->data.flags.any(RE::EffectSetting::EffectSettingData::Flag::kHideInUI)) continue;
            const auto spellId = effect->spell ? effect->spell->GetFormID() : 0U;
            char key[32];
            std::snprintf(key, sizeof(key), "%x:%x", spellId, mgef->GetFormID());
            const bool permanent = mgef->data.flags.any(RE::EffectSetting::EffectSettingData::Flag::kNoDuration) || effect->duration <= 0.F;
            const double remaining = permanent ? -1.0 : (std::max)(0.0, static_cast<double>(effect->duration - effect->elapsedSeconds));
            const bool noMagnitude = mgef->data.flags.any(RE::EffectSetting::EffectSettingData::Flag::kNoMagnitude);
            const auto magnitude = std::isfinite(effect->magnitude) ? static_cast<double>(effect->magnitude) : 0.0;
            if (const auto found = index.find(key); found != index.end()) {
                // Mesmo efeito da mesma origem (ex.: mão dupla): uma linha, maior força e tempo.
                auto& row = effects[found->second];
                if (!noMagnitude && magnitude != 0.0) row["magnitude"] = (std::max)(row["magnitude"].is_number() ? row["magnitude"].get<double>() : 0.0, magnitude);
                if (!permanent && row["remaining"].is_number()) row["remaining"] = (std::max)(row.value("remaining", 0.0), remaining);
                continue;
            }
            auto name = GameText(mgef->GetFullName());
            const auto source = effect->spell ? GameText(effect->spell->GetFullName()) : std::string{};
            if (name.empty()) name = source;
            if (name.empty()) continue;
            index.emplace(key, effects.size());
            effects.push_back({
                {"key", key}, {"name", name}, {"source", source},
                {"detrimental", mgef->IsDetrimental()},
                // Efeito de script sem força própria (ex.: Momentum de Ahzidal) vem com 0: mostra "—".
                {"magnitude", noMagnitude || magnitude == 0.0 ? json(nullptr) : json(magnitude)},
                {"remaining", permanent ? json(nullptr) : json(remaining)},
                {"description", [&]() { auto text = EffectDescription(mgef, effect->magnitude, effect->duration);
                    return text.find_first_not_of(" \t\r\n") == std::string::npos ? FallbackEffectDescription(mgef, effect->magnitude) : text; }()},
            });
        }
        return effects;
    }

    void HandleVisual(const json& request)
    {
        const auto action = StringField(request, "action"), id = StringField(request, "requestId");
        if (id.size() > 64 || id.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-") != std::string::npos) return;
        try {
            if (action == "mapCancel") {
                if (g_mapRequest == id) {
                    g_mapRequest.clear();
                    ++g_mapGeneration;
                    if (!RE::UI::GetSingleton()->IsMenuOpen(RE::MapMenu::MENU_NAME)) OpenMainView();
                }
                return;
            }
            if (action == "mapOpen") {
                const bool focused = Host::HasFocus(g_mainView);
                spdlog::info("AetheriusUI: native map requested; CEF focus={} cached active={}", focused, g_mainActive);
                auto* controls = RE::ControlMap::GetSingleton();
                if (!CanOpenInCurrentGameState() || !controls || !controls->IsMenuControlsEnabled() || !g_mapRequest.empty())
                    throw std::runtime_error("O mapa não pode ser aberto no estado atual do jogo.");
                for (const auto* menu : {"InventoryMenu", "MagicMenu", "ContainerMenu", "BarterMenu", "Crafting Menu", "Book Menu", "Journal Menu", "Sleep/Wait Menu", "TweenMenu"})
                    if (RE::UI::GetSingleton()->IsMenuOpen(menu)) throw std::runtime_error("Feche o outro menu antes de abrir o mapa.");
                g_mapRequest = id;
                const auto generation = ++g_mapGeneration;
                // A committed native transition may close the radial without
                // its AbortSignal cancelling the MapMenu that replaces it.
                VisualResult(id, true, "committed");
                CloseMainView();
                SKSE::GetTaskInterface()->AddUITask([id, generation]() {
                    if (g_mapGeneration.load() != generation) return;
                    auto* queue = RE::UIMessageQueue::GetSingleton();
                    if (!queue) { SKSE::GetTaskInterface()->AddTask([id]() { VisualResult(id, false, "failed", "Fila de menus do Skyrim indisponível."); if (g_mapRequest == id) g_mapRequest.clear(); }); return; }
                    queue->AddMessage(RE::MapMenu::MENU_NAME, RE::UI_MESSAGE_TYPE::kShow, nullptr);
                    spdlog::info("AetheriusUI: native MapMenu show queued");
                });
                return;
            }
            if (action == "spellDescription") {
                if (!Host::HasFocus(g_mainView)) throw std::runtime_error("UI fechada.");
                const auto key = StringField(request, "key");
                if (key.empty() || key.size() > 8 || key.find_first_not_of("0123456789abcdefABCDEF") != std::string::npos)
                    throw std::runtime_error("Feitiço inválido.");
                const auto formId = static_cast<RE::FormID>(std::stoul(key, nullptr, 16));
                auto* spell = RE::TESForm::LookupByID<RE::SpellItem>(formId);
                if (!spell) throw std::runtime_error("Record de feitiço indisponível.");
                const auto script = std::string("window.dispatchEvent(new CustomEvent('aetherius-native-visual',{detail:") +
                    json{{"requestId", id}, {"ok", true}, {"status", "ready"}, {"description", SpellDescription(spell)}}.dump(-1, ' ', false, json::error_handler_t::replace) + "}));";
                Host::Execute(g_mainView, script.c_str());
                return;
            }
            if (action == "itemDescription") {
                if (!Host::HasFocus(g_mainView)) throw std::runtime_error("UI fechada.");
                const auto key = StringField(request, "key"), extraKey = StringField(request, "enchantmentKey");
                const auto validKey = [](const std::string& value) { return !value.empty() && value.size() <= 8 && value.find_first_not_of("0123456789abcdefABCDEF") == std::string::npos; };
                if (!validKey(key) || (!extraKey.empty() && !validKey(extraKey))) throw std::runtime_error("Item ou encantamento inválido.");
                auto* form = RE::TESForm::LookupByID(static_cast<RE::FormID>(std::stoul(key, nullptr, 16)));
                auto* extra = extraKey.empty() ? nullptr : RE::TESForm::LookupByID<RE::EnchantmentItem>(static_cast<RE::FormID>(std::stoul(extraKey, nullptr, 16)));
                if (!form || (!extraKey.empty() && !extra)) throw std::runtime_error("Record do item ou encantamento indisponível.");
                auto result = ItemDescription(form, extra);
                result["requestId"] = id; result["ok"] = true; result["status"] = "ready";
                const auto script = std::string("window.dispatchEvent(new CustomEvent('aetherius-native-visual',{detail:") +
                    result.dump(-1, ' ', false, json::error_handler_t::replace) + "}));";
                Host::Execute(g_mainView, script.c_str());
                return;
            }
            if (action == "activeEffects") {
                if (!Host::HasFocus(g_mainView)) throw std::runtime_error("UI fechada.");
                const auto script = std::string("window.dispatchEvent(new CustomEvent('aetherius-native-visual',{detail:") +
                    json{{"requestId", id}, {"ok", true}, {"status", "ready"}, {"effects", ActiveEffects()}}.dump(-1, ' ', false, json::error_handler_t::replace) + "}));";
                Host::Execute(g_mainView, script.c_str());
                return;
            }
            VisualResult(id, false, "unsupported", "Prévia 3D indisponível no navegador CEF.");
        } catch (const std::exception& error) {
            // Only expose our fixed product errors; JSON/renderer exceptions may contain payloads or paths.
            const std::string_view reason = error.what();
            std::string message = action == "mapOpen" ? "O mapa não pode ser aberto no estado atual do jogo." : "Modelo indisponível para este item.";
            for (const auto* allowed : { "UI fechada.", "Renderer de modelos nativos indisponível.",
                "Selecione novamente um item confirmado pelo servidor.", "Token de modelo inválido.",
                "Este item não possui modelo de inventário disponível.", "O renderer não conseguiu carregar este modelo.",
                "A seleção do modelo foi alterada." }) {
                if (reason == allowed) { message = allowed; break; }
            }
            VisualResult(id, false, "failed", message.c_str());
        }
    }

    void __cdecl OnNativeVisual(const char* raw)
    {
        if (!raw || strnlen_s(raw, 2049) > 2048) return;
        try {
            auto request = ParseBounded(raw);
            if (!request.is_object()) return;
            SKSE::GetTaskInterface()->AddTask([request = std::move(request)]() { HandleVisual(request); });
        } catch (...) { /* Reject malformed local presentation requests. */ }
    }

    // Aetherius: os favoritos da UI ficam no servidor; aqui eles viram favoritos do próprio
    // Skyrim (ExtraHotkey nos itens, MagicFavorites nas magias), que é o que o menu do jogo
    // e mods como All Geared Up Derivative leem para pendurar as armas no corpo.
    void MirrorFavorites(const std::vector<std::pair<std::string, bool>>& rows)
    {
        auto* player = RE::PlayerCharacter::GetSingleton();
        auto* changes = player ? player->GetInventoryChanges() : nullptr;
        auto* magic = RE::MagicFavorites::GetSingleton();
        // Aetherius (perf): índice form -> entrada montado uma vez; antes cada favorito varria a entryList inteira (O(n·m)).
        std::unordered_map<RE::TESForm*, RE::InventoryEntryData*> entryByForm;
        if (changes && changes->entryList) {
            for (auto* entry : *changes->entryList) {
                if (entry && entry->object) entryByForm.try_emplace(entry->object, entry);
            }
        }
        bool changed = false;
        for (const auto& [id, wanted] : rows) {
            const bool ability = id.starts_with("ability:");
            if (!ability && !id.starts_with("native:")) continue;
            const auto hex = std::string_view(id).substr(id.find(':') + 1);
            std::uint32_t formID = 0;
            const auto parsed = std::from_chars(hex.data(), hex.data() + hex.size(), formID, 16);
            if (parsed.ec != std::errc{} || !formID || (parsed.ptr != hex.data() + hex.size() && *parsed.ptr != ':')) continue;
            auto* form = RE::TESForm::LookupByID(formID);
            if (!form) continue;
            if (ability) {
                if (!magic) continue;
                const bool has = std::find(magic->spells.begin(), magic->spells.end(), form) != magic->spells.end();
                if (wanted && !has) magic->SetFavorite(form);
                else if (!wanted && has) magic->RemoveFavorite(form);
                changed |= wanted != has;
                continue;
            }
            if (!changes) continue;
            const auto found = entryByForm.find(form);
            if (found == entryByForm.end()) continue;
            auto* entry = found->second;
            const bool has = entry->IsFavorited();
            if (wanted && !has) {
                auto* list = entry->extraLists && !entry->extraLists->empty() ? entry->extraLists->front() : nullptr;
                changes->SetFavorite(entry, list);
            } else if (!wanted && has) {
                changes->RemoveFavorite(entry, entry->GetFavoriteExtraList());
            }
            changed |= wanted != has;
        }
        // Favorito marcado por código não dispara evento nenhum: o Immersive Equipment Displays
        // só mostrava a arma no corpo depois que o jogador andava. IED.Evaluate reavalia na hora.
        if (changed && player) {
            if (auto* vm = RE::BSScript::Internal::VirtualMachine::GetSingleton()) {
                RE::BSTSmartPointer<RE::BSScript::IStackCallbackFunctor> callback;
                vm->DispatchStaticCall("IED", "Evaluate", RE::MakeFunctionArguments(static_cast<RE::Actor*>(player)), callback);
            }
        }
    }

    void RouteClientPacket(std::string packet)
    {
        if (packet.empty() || packet.size() > kMaxBridgeBytes)
            return;
        json parsed;
        try {
            parsed = ParseBounded(packet);
        } catch (...) {
            return;
        }
        if (!parsed.is_object())
            return;

        if (StringField(parsed, "type") == "session") {
            g_sessionLive = true;
            // Nome do personagem no site, para a tela de criação (o servidor usa esse nome).
            const auto characterName = StringField(parsed, "characterName");
            SKSE::GetTaskInterface()->AddUITask([characterName]() { Aetherius::Chargen::SetFixedName(characterName); });
            spdlog::info("AetheriusUI: client session delivered (main ready={})", g_mainReady);
            // Aetherius (06/11): no servidor não existe save local. F5/F9 (quicksave/quickload) levavam o
            // jogador para o single player mesmo com o Quickload sem tecla no controlmap: tira o handler
            // do jogo que trata as duas teclas. Uma vez por execução; o Main Menu continua igual.
            static bool quickSaveLoadRemoved = false;
            if (!quickSaveLoadRemoved) {
                SKSE::GetTaskInterface()->AddUITask([]() {
                    if (quickSaveLoadRemoved) return;
                    auto* controls = RE::MenuControls::GetSingleton();
                    if (!controls || !controls->quickSaveLoadHandler) return;
                    controls->RemoveHandler(controls->quickSaveLoadHandler);
                    quickSaveLoadRemoved = true;
                    spdlog::info("AetheriusUI: quicksave/quickload (F5/F9) disabled");
                });
            }
        }

        // Reset de aparência (17/11): o cliente diz se a criação aberta pode ser cancelada.
        if (StringField(parsed, "type") == "chargenCancelable") {
            const bool value = parsed.contains("cancelable") && parsed["cancelable"].is_boolean() && parsed["cancelable"].get<bool>();
            SKSE::GetTaskInterface()->AddUITask([value]() { Aetherius::Chargen::SetCancelable(value); });
            return;
        }

        if (StringField(parsed, "type") == "disconnect") {
            g_sessionPacket.clear();
            g_pendingTweenModule = {};
            StopVeilRunes();
            g_sessionLive = false;
            SKSE::GetTaskInterface()->AddUITask([]() { Aetherius::Chargen::Close(); Aetherius::Chargen::SetFixedName({}); Aetherius::Chargen::SetCancelable(false); });
            g_pendingPackets.clear();
            g_pendingBytes = 0;
            g_mapRequest.clear();
            ++g_mapGeneration;
            CloseMainView();
            DispatchToView(g_hudView, "aetherius-hud-state", json{{"type", "hud"}, {"source", "server"}, {"state", json::object()}}.dump());
        }
        if (StringField(parsed, "type") == "session") g_sessionPacket = packet;
        if (!g_mainReady) {
            if (StringField(parsed, "type") == "session") {
                g_pendingPackets.clear();
                g_pendingBytes = 0;
            }
            if (g_pendingPackets.size() < 128 && g_pendingBytes + packet.size() <= 512U * 1024U) {
                g_pendingBytes += packet.size();
                g_pendingPackets.push_back(std::move(packet));
            } else spdlog::warn("AetheriusUI: pre-ready queue limit reached");
            return;
        }

        // RouteClientPacket runs on the game thread via the SKSE task queue.
        // Read raw local names before V8 can replace Windows-1252 bytes with U+FFFD.
        // LookupByID observes plugin/STRINGS and runtime DSD winners; no cross-frame
        // pointers or cache (including for FF references) are retained.
        // Aetherius (perf): nomes e carryWeight mudam o mesmo `parsed`; um único dump() no fim.
        bool mutatedPacket = false;
        try {
            if (Aetherius::Presentation::ProjectLocalizedNames(parsed, [](std::uint32_t id) {
                const auto* form = RE::TESForm::LookupByID(id);
                return form ? GameText(form->GetName()) : std::string{};
            })) {
                mutatedPacket = true;
            }
        } catch (...) { parsed = ParseBounded(packet); mutatedPacket = false; }
        // Aetherius (12/11): o servidor não conhece a capacidade de carga (manda carryWeight null) e o
        // rodapé mostrava "245,3/—". O valor é o do próprio jogo (ActorValue CarryWeight do jogador).
        try {
            auto* summary = parsed.contains("envelope") && parsed["envelope"].is_object() &&
                StringField(parsed["envelope"], "moduleId") == "inventory" && parsed["envelope"].contains("payload") &&
                parsed["envelope"]["payload"].is_object() && parsed["envelope"]["payload"].contains("summary") &&
                parsed["envelope"]["payload"]["summary"].is_object() ? &parsed["envelope"]["payload"]["summary"] : nullptr;
            auto* player = RE::PlayerCharacter::GetSingleton();
            if (summary && summary->contains("carryWeight") && (*summary)["carryWeight"].is_null() && player) {
                const auto carry = player->AsActorValueOwner()->GetActorValue(RE::ActorValue::kCarryWeight);
                if (std::isfinite(carry) && carry > 0.F) {
                    (*summary)["carryWeight"] = std::round(static_cast<double>(carry) * 10.0) / 10.0;
                    mutatedPacket = true;
                }
            }
        } catch (...) { /* sem capacidade: o rodapé continua com "—" */ }
        if (mutatedPacket) {
            try {
                const auto serialized = parsed.dump();
                if (serialized.size() <= kMaxBridgeBytes) packet = serialized;
                else parsed = ParseBounded(packet); // retain a deliverable original packet
            } catch (...) { parsed = ParseBounded(packet); }
        }
        const auto envelope = parsed.value("envelope", json::object());
        if (envelope.is_object() && StringField(envelope, "kind") == "response" &&
            (StringField(envelope, "moduleId") == "inventory" || StringField(envelope, "moduleId") == "spells")) {
            const auto payload = envelope.value("payload", json::object());
            std::vector<std::pair<std::string, bool>> rows;
            if (payload.is_object() && payload.contains("items") && payload["items"].is_array()) {
                for (const auto& row : payload["items"])
                    if (row.is_object() && row.contains("favorite") && row["favorite"].is_boolean() && rows.size() < 512)
                        rows.emplace_back(StringField(row, "id"), row["favorite"].get<bool>());
            }
            // Resposta de favoritar/desfavoritar: estado novo direto (vale também na aba FAVORITOS).
            if (payload.is_object() && payload.contains("favoriteChange") && payload["favoriteChange"].is_object()) {
                const auto& change = payload["favoriteChange"];
                if (change.contains("favorite") && change["favorite"].is_boolean())
                    rows.emplace_back(StringField(change, "id"), change["favorite"].get<bool>());
            }
            if (!rows.empty())
                SKSE::GetTaskInterface()->AddTask([rows = std::move(rows)]() { MirrorFavorites(rows); });
        }
        if (envelope.is_object() && StringField(envelope, "moduleId") == "hud" &&
            (StringField(envelope, "kind") == "snapshot" || StringField(envelope, "kind") == "event")) {
            const auto hudPacket = json{{"type", "hud"}, {"source", "server"}, {"state", envelope.value("payload", json::object())}};
            DispatchToView(g_hudView, "aetherius-hud-state", hudPacket.dump());
            g_hudHasState = true;
            SyncHudVisibility();
            return;
        }

        if (StringField(parsed, "type") == "hud" && StringField(parsed, "source") == "server") {
            DispatchToView(g_hudView, "aetherius-hud-state", packet);
            return;
        }
        DispatchToView(g_mainView, "aetherius-ui-message", packet);
    }

    // "x,y,z" (inteiros ou decimais) do AdminToolsService.
    bool ParseMapPin(std::string_view text, float (&out)[3])
    {
        for (int i = 0; i < 3; ++i) {
            const auto comma = i < 2 ? text.find(',') : text.size();
            if (comma == std::string_view::npos) return false;
            const auto part = text.substr(0, comma);
            const auto [end, ec] = std::from_chars(part.data(), part.data() + part.size(), out[i]);
            if (ec != std::errc{} || end != part.data() + part.size() || !std::isfinite(out[i]) || std::fabs(out[i]) > 1.0e6F)
                return false;
            text.remove_prefix(i < 2 ? comma + 1 : comma);
        }
        return true;
    }

    // Marcador personalizado do jogador: o mapa e a bússola seguem a referência em
    // PlayerCharacter::playerMapMarker. Sem marcador no mundo atual, cria um XMarker persistente.
    bool PlaceMapPin(const RE::NiPoint3& point, std::string& error)
    {
        auto* player = RE::PlayerCharacter::GetSingleton();
        if (!player || !player->Is3DLoaded()) { error = "Jogador ainda não carregado."; return false; }
        auto* world = player->GetWorldspace();
        if (!world) { error = "Saia para o mundo aberto para marcar o mapa."; return false; }
        auto& info = player->GetInfoRuntimeData();
        auto marker = info.playerMapMarker.get();
        if (marker && marker->GetWorldspace() != world) marker.reset();
        if (!marker) {
            auto* base = RE::TESForm::LookupByID<RE::TESBoundObject>(0x3B); // XMarker
            if (!base) { error = "XMarker ausente."; return false; }
            marker = player->PlaceObjectAtMe(base, true);
            if (!marker) { error = "Não foi possível criar o marcador."; return false; }
            info.playerMapMarker = marker->CreateRefHandle();
        }
        marker->SetPosition(point);
        return true;
    }

    // Aetherius (13/11): equipa UMA cópia específica do item. O EquipItemEx do Papyrus só recebe o
    // form e o jogo escolhe a cópia sem extras: clicar na adaga refinada equipava a comum. O servidor
    // manda o refino (ExtraHealth) e a mão; aqui se acha a lista de extras certa e equipa ela.
    // text = "<descritor SkyMP>|<health ou vazio para a cópia comum>", slotArg 0 auto, 1 dir., 2 esq.
#ifdef GetObject
#undef GetObject // windows.h troca por GetObjectA e quebra BGSDefaultObjectManager::GetObject
#endif
    void EquipInstance(const std::string& text, int slotArg)
    {
        const auto bar = text.find('|');
        if (bar == std::string::npos) return;
        const std::string desc = text.substr(0, bar), healthText = text.substr(bar + 1);
        std::optional<float> health;
        RE::TESBoundObject* object = nullptr;
        try {
            if (!healthText.empty()) health = std::stof(healthText);
            const auto colon = desc.find(':');
            const auto id = static_cast<RE::FormID>(std::stoul(desc.substr(0, colon), nullptr, 16));
            RE::TESForm* form = nullptr;
            if (colon == std::string::npos) form = RE::TESForm::LookupByID(id);
            else if (auto* data = RE::TESDataHandler::GetSingleton()) form = data->LookupForm(id & 0xFFFFFF, desc.substr(colon + 1));
            object = form ? form->As<RE::TESBoundObject>() : nullptr;
        } catch (...) {
            object = nullptr;
        }
        auto* player = RE::PlayerCharacter::GetSingleton();
        auto* changes = player ? player->GetInventoryChanges() : nullptr;
        auto* equip = RE::ActorEquipManager::GetSingleton();
        if (!object || !changes || !changes->entryList || !equip) {
            spdlog::warn("AetheriusUI: equip instance '{}' sem form/inventário", text);
            return;
        }
        RE::ExtraDataList* chosen = nullptr;
        bool found = false;
        for (auto* entry : *changes->entryList) {
            if (!entry || entry->object != object) continue;
            if (entry->extraLists) {
                for (auto* list : *entry->extraLists) {
                    if (!list) continue;
                    const auto* h = list->GetByType<RE::ExtraHealth>();
                    const bool match = health ? (h && std::fabs(h->health - *health) < 0.01F) : !h;
                    if (match) { chosen = list; found = true; break; }
                }
            }
            break;
        }
        // Cópia comum sem lista própria: nullptr é a cópia padrão (sem extras) para o jogo.
        if (health && !found) {
            spdlog::warn("AetheriusUI: equip instance '{}' — cópia com esse refino não está no inventário", text);
            return;
        }
        const RE::BGSEquipSlot* slot = nullptr;
        if (slotArg == 1 || slotArg == 2)
            if (auto* dom = RE::BGSDefaultObjectManager::GetSingleton())
                slot = dom->GetObject<RE::BGSEquipSlot>(slotArg == 1 ? RE::DEFAULT_OBJECT::kRightHandEquip : RE::DEFAULT_OBJECT::kLeftHandEquip);
        // Com OUTRA cópia do mesmo item naquele lugar, o jogo trata o pedido como "já equipado" e
        // ignora: tira essa cópia antes (na mesma fila, então a ordem se mantém).
        const bool left = slotArg == 2;
        auto wornHere = [&](RE::ExtraDataList* list) {
            return list && (left ? list->HasType<RE::ExtraWornLeft>() : list->HasType<RE::ExtraWorn>() || (slotArg == 0 && list->HasType<RE::ExtraWornLeft>()));
        };
        int removed = 0;
        for (auto* entry : *changes->entryList) {
            if (!entry || entry->object != object || !entry->extraLists) continue;
            for (auto* list : *entry->extraLists)
                if (list != chosen && wornHere(list)) {
                    equip->UnequipObject(player, object, list, 1, slot, true, false, true, false, nullptr);
                    ++removed;
                }
            break;
        }
        equip->EquipObject(player, object, chosen, 1, slot, true, false, true, false);
        spdlog::info("AetheriusUI: equip instance '{}' slot {} lista {} (tirou {} outra(s) cópia(s))", text, slotArg, chosen ? "própria" : "padrão", removed);
        // Diagnóstico: o que ficou vestido meio segundo depois.
        std::thread([object, left]() {
            std::this_thread::sleep_for(std::chrono::milliseconds(500));
            SKSE::GetTaskInterface()->AddTask([object, left]() {
                auto* p = RE::PlayerCharacter::GetSingleton();
                auto* inv = p ? p->GetInventoryChanges() : nullptr;
                if (!inv || !inv->entryList) return;
                for (auto* entry : *inv->entryList) {
                    if (!entry || entry->object != object) continue;
                    std::string worn;
                    if (entry->extraLists)
                        for (auto* list : *entry->extraLists) {
                            if (!list || !(list->HasType<RE::ExtraWorn>() || list->HasType<RE::ExtraWornLeft>())) continue;
                            const auto* h = list->GetByType<RE::ExtraHealth>();
                            worn += fmt::format("[{}{} health={}] ", list->HasType<RE::ExtraWorn>() ? "dir" : "", list->HasType<RE::ExtraWornLeft>() ? "esq" : "", h ? h->health : 0.0F);
                        }
                    spdlog::info("AetheriusUI: equip instance depois: {}", worn.empty() ? "nenhuma cópia vestida" : worn);
                    break;
                }
            });
        }).detach();
    }

    class ModEventSink final : public RE::BSTEventSink<SKSE::ModCallbackEvent>
    {
    public:
        RE::BSEventNotifyControl ProcessEvent(const SKSE::ModCallbackEvent* event,
                                              RE::BSTEventSource<SKSE::ModCallbackEvent>*) override
        {
            if (event && event->eventName == "AetheriusUI.SoundPrefs") {
                // bit 1: sons das telas; bit 2: som de passar o mouse (opções do skymp5-client).
                const auto bits = static_cast<int>(event->numArg);
                g_uiSoundsOn = (bits & 1) != 0;
                g_uiSoundsHover = (bits & 2) != 0;
                return RE::BSEventNotifyControl::kContinue;
            }
            if (event && event->eventName == "AetheriusUI.VeilRune") {
                const std::string text(event->strArg.c_str(), strnlen_s(event->strArg.c_str(), 9));
                RE::FormID id = 0;
                const auto [end, ec] = std::from_chars(text.data(), text.data() + text.size(), id, 16);
                if (!text.empty() && text.size() <= 8 && ec == std::errc{} && end == text.data() + text.size()) {
                    const float duration = event->numArg;
                    SKSE::GetTaskInterface()->AddTask([id, duration]() { VeilRune(id, duration); });
                }
                return RE::BSEventNotifyControl::kContinue;
            }
            if (event && event->eventName == "AetheriusAdmin.MapPin") {
                // Aetherius: aba Spawns do painel da staff (ação spawn.pin).
                float pos[3]{};
                const std::string text(event->strArg.c_str(), strnlen_s(event->strArg.c_str(), 64));
                const bool parsed = ParseMapPin(text, pos);
                SKSE::GetTaskInterface()->AddTask([parsed, point = RE::NiPoint3{ pos[0], pos[1], pos[2] }]() {
                    std::string error = parsed ? "" : "Coordenadas inválidas.";
                    const bool ok = parsed && PlaceMapPin(point, error);
                    if (const auto events = SKSE::GetModCallbackEventSource()) {
                        SKSE::ModCallbackEvent reply{};
                        reply.eventName = "AetheriusAdmin.MapPinState";
                        reply.strArg = error.c_str();
                        reply.numArg = ok ? 1.0F : 0.0F;
                        reply.sender = nullptr;
                        events->SendEvent(&reply);
                    }
                    spdlog::info("AetheriusUI: map pin {} ({}, {}, {}) {}", ok, point.x, point.y, point.z, error);
                });
                return RE::BSEventNotifyControl::kContinue;
            }
            if (event && event->eventName == "AetheriusUI.EquipInstance") {
                const std::string text(event->strArg.c_str(), strnlen_s(event->strArg.c_str(), 320));
                const int slotArg = static_cast<int>(event->numArg + 0.5F);
                SKSE::GetTaskInterface()->AddTask([text, slotArg]() { EquipInstance(text, slotArg); });
                return RE::BSEventNotifyControl::kContinue;
            }
            if (event && event->eventName == "AetheriusUI.ApplyPotion") {
                // Aetherius (06/11): poção usada pelo inventário da UI. O servidor já tirou 1 do inventário;
                // aqui só os efeitos, na hora: sem EquipItem (sem animação de beber, sem "equipada" e sem
                // fechar o inventário/a pose da bolsa). strArg = descritor do SkyMP ("<hex>:<plugin>" ou "<hex>").
                const std::string desc(event->strArg.c_str(), strnlen_s(event->strArg.c_str(), 300));
                SKSE::GetTaskInterface()->AddTask([desc]() {
                    RE::AlchemyItem* potion = nullptr;
                    try {
                        const auto colon = desc.find(':');
                        const auto id = static_cast<RE::FormID>(std::stoul(desc.substr(0, colon), nullptr, 16));
                        if (colon == std::string::npos) {
                            potion = RE::TESForm::LookupByID<RE::AlchemyItem>(id);
                        } else if (auto* data = RE::TESDataHandler::GetSingleton()) {
                            potion = data->LookupForm<RE::AlchemyItem>(id & 0xFFFFFF, desc.substr(colon + 1));
                        }
                    } catch (...) {
                        potion = nullptr;
                    }
                    auto* player = RE::PlayerCharacter::GetSingleton();
                    auto* caster = player ? player->GetMagicCaster(RE::MagicSystem::CastingSource::kInstant) : nullptr;
                    if (!potion || !caster) {
                        spdlog::warn("AetheriusUI: potion '{}' not applied (form or caster missing)", desc);
                        return;
                    }
                    caster->CastSpellImmediate(potion, false, player, 1.0F, false, 0.0F, player);
                    if (auto* sound = potion->data.consumptionSound; sound)
                        if (auto* audio = RE::BSAudioManager::GetSingleton())
                            audio->Play(static_cast<RE::BSISoundDescriptor*>(sound));
                    spdlog::info("AetheriusUI: potion '{}' applied", desc);
                });
                return RE::BSEventNotifyControl::kContinue;
            }
            if (event && event->eventName == "AetheriusAdmin.FreeCamera") {
                // Aetherius: câmera livre do modo de atendimento do painel da staff (o "tfc" do
                // console). O cliente pede pelo AdminToolsService; a resposta traz o estado real.
                const bool wanted = event->numArg > 0.5F;
                SKSE::GetTaskInterface()->AddTask([wanted]() {
                    auto* camera = RE::PlayerCamera::GetSingleton();
                    if (camera && camera->IsInFreeCameraMode() != wanted)
                        camera->ToggleFreeCameraMode(false);
                    const bool active = camera && camera->IsInFreeCameraMode();
                    if (const auto events = SKSE::GetModCallbackEventSource()) {
                        SKSE::ModCallbackEvent reply{};
                        reply.eventName = "AetheriusAdmin.FreeCameraState";
                        reply.strArg = "";
                        reply.numArg = active ? 1.0F : 0.0F;
                        reply.sender = nullptr;
                        events->SendEvent(&reply);
                    }
                    spdlog::info("AetheriusUI: free camera {} (requested {})", active, wanted);
                });
                return RE::BSEventNotifyControl::kContinue;
            }
            if (event) {
                constexpr std::string_view prefix = "AetheriusTween_";
                const std::string_view name(event->eventName.c_str());
                if (name.starts_with(prefix)) {
                    const auto requested = name.substr(prefix.size());
                    constexpr std::string_view modules[] = { "class", "party", "house", "professions", "properties", "shop", "supernatural" };
                    for (const auto module : modules) {
                        if (module != requested) continue;
                        SKSE::GetTaskInterface()->AddTask([module]() {
                            auto* ui = RE::UI::GetSingleton();
                            if (ui && ui->IsMenuOpen(RE::TweenMenu::MENU_NAME)) g_pendingTweenModule = module;
                            else OpenTweenModule(module);
                        });
                        break;
                    }
                    return RE::BSEventNotifyControl::kContinue;
                }
            }
            if (!event || event->eventName != "AetheriusUI.ToView")
                return RE::BSEventNotifyControl::kContinue;
            const auto length = strnlen_s(event->strArg.c_str(), kMaxBridgeBytes + 1);
            if (length > kMaxBridgeBytes) return RE::BSEventNotifyControl::kContinue;
            const std::string payload(event->strArg.c_str(), length);
            if (payload.size() > kMaxBridgeBytes)
                return RE::BSEventNotifyControl::kContinue;
            SKSE::GetTaskInterface()->AddTask([payload]() { RouteClientPacket(payload); });
            return RE::BSEventNotifyControl::kContinue;
        }
    } g_modEventSink;

    void ConfigureNativeMenus()
    {
        std::error_code error;
        const auto ini = std::filesystem::absolute(L"Data/SKSE/Plugins/AetheriusUIBridge.ini", error);
        const auto readFlag = [&](const wchar_t* key, const wchar_t* fallback) {
            if (error) return fallback[0] == L'1';
            wchar_t value[8]{};
            GetPrivateProfileStringW(L"NativeMenus", key, fallback, value, std::size(value), ini.c_str());
            return std::wstring_view(value) == L"1";
        };
        g_skyUISettingsEnabled = readFlag(L"EnableSkyUISettings", L"1");
        const bool enablePreview = readFlag(L"EnableLegacyNordenItemPreview", L"0");
        spdlog::info("Native menus: SkyUI settings={}, legacy Norden preview={}", g_skyUISettingsEnabled, enablePreview);

        // Opt-in diagnostic for the old transform. SkyUI uses separate inventory/magic
        // settings and assigns an absolute scale, so leave the engine settings alone by default.
        auto* inis = RE::INISettingCollection::GetSingleton();
        if (!inis) return;
        struct PreviewSetting
        {
            const char* key;
            float offset;
            float multiplier;
            RE::Setting* setting = nullptr;
            float candidate = 0.0F;
        };
        PreviewSetting settings[] = {
            {"fInventory3DItemPosXWide:Interface", 53.0F, 1.0F},
            {"fInventory3DItemPosZWide:Interface", -45.0F, 1.0F},
            {"fInventory3DItemPosScaleWide:Interface", 0.0F, 0.6F},
            {"fInventory3DItemPosX:Interface", 53.0F, 1.0F},
            {"fInventory3DItemPosZ:Interface", -45.0F, 1.0F},
            {"fInventory3DItemPosScale:Interface", 0.0F, 0.6F},
        };
        bool valid = true;
        for (auto& entry : settings) {
            entry.setting = inis->GetSetting(entry.key);
            if (!entry.setting || entry.setting->GetType() != RE::Setting::Type::kFloat) {
                spdlog::info("Native menu preview: {} unavailable", entry.key);
                valid = false;
                continue;
            }
            const auto base = entry.setting->data.f;
            entry.candidate = base * entry.multiplier + entry.offset;
            spdlog::info("Native menu preview: {} base={} legacy={}", entry.key, base, entry.candidate);
            if (!std::isfinite(base) || !std::isfinite(entry.candidate) ||
                (entry.multiplier != 1.0F && entry.candidate <= 0.0F)) valid = false;
        }
        if (!enablePreview) return;
        if (!valid) {
            spdlog::warn("Native menu preview: legacy transform skipped because at least one setting is invalid");
            return;
        }
        for (const auto& entry : settings) entry.setting->data.f = entry.candidate;
        spdlog::info("Native menu preview: legacy transform applied");
    }

    class MenuSink final : public RE::BSTEventSink<RE::MenuOpenCloseEvent>
    {
    public:
        RE::BSEventNotifyControl ProcessEvent(const RE::MenuOpenCloseEvent* event,
                                              RE::BSTEventSource<RE::MenuOpenCloseEvent>*) override
        {
            if (!event)
                return RE::BSEventNotifyControl::kContinue;
            if (!event->opening && event->menuName == RE::CursorMenu::MENU_NAME) {
                SKSE::GetTaskInterface()->AddTask([]() {
                    if (!g_mainActive || !Host::HasFocus(g_mainView) ||
                        !Aetherius::ProfessionsNative::WorkshopActive()) return;
                    auto* ui = RE::UI::GetSingleton();
                    auto* queue = RE::UIMessageQueue::GetSingleton();
                    // Skyrim can hide CursorMenu when the suppressed Crafting Menu closes.
                    // Skyrim Platform gates CEF mouse movement on CursorMenu being open.
                    if (!ui || !queue || ui->IsMenuOpen(RE::CursorMenu::MENU_NAME)) return;
                    g_workshopRestoredCursor = true;
                    queue->AddMessage(RE::CursorMenu::MENU_NAME, RE::UI_MESSAGE_TYPE::kShow, nullptr);
                    spdlog::info("AetheriusUI: CursorMenu restaurado para a oficina CEF");
                });
            }
            if (event->opening && event->menuName == RE::MagicMenu::MENU_NAME)
                spdlog::info("MagicMenu: open event received (SkyUI settings={})", g_skyUISettingsEnabled);
            if (g_skyUISettingsEnabled) Aetherius::SkyUISettings::OnMenuEvent(*event);
            if (event->opening && event->menuName == RE::InventoryMenu::MENU_NAME) {
                const auto name = event->menuName;
                SKSE::GetTaskInterface()->AddTask([name]() {
                    if (!PlayerInBeastForm()) return;
                    CloseMainView();
                    if (auto* queue = RE::UIMessageQueue::GetSingleton())
                        queue->AddMessage(name, RE::UI_MESSAGE_TYPE::kHide, nullptr);
                });
            }
            // Northstar: as constelações (StatsMenu) não são acessíveis ao jogador.
            if (event->opening && event->menuName == RE::StatsMenu::MENU_NAME) {
                SKSE::GetTaskInterface()->AddTask([]() {
                    if (auto* queue = RE::UIMessageQueue::GetSingleton())
                        queue->AddMessage(RE::StatsMenu::MENU_NAME, RE::UI_MESSAGE_TYPE::kHide, nullptr);
                });
            }
            // O menuStack só reflete o evento depois deste callback: reavalia numa task.
            SKSE::GetTaskInterface()->AddTask([]() { SyncHudVisibility(); });
            if (event->menuName == RE::LoadingMenu::MENU_NAME) {
                const bool opening = event->opening;
                SKSE::GetTaskInterface()->AddTask([opening]() {
                    g_loading = opening;
                    if (opening) Host::Show(g_loadingView); else Host::Hide(g_loadingView);
                });
            }
            if (event->menuName == RE::RaceSexMenu::MENU_NAME) {
                const bool opening = event->opening;
                SKSE::GetTaskInterface()->AddTask([opening]() {
                    if (opening) CloseMainView();
                    SKSE::GetTaskInterface()->AddUITask([opening]() {
                        if (opening) Aetherius::Chargen::Open();
                        else Aetherius::Chargen::Close(true);
                    });
                });
            } else if (event->menuName == RE::MessageBoxMenu::MENU_NAME || event->menuName == RE::Console::MENU_NAME) {
                SKSE::GetTaskInterface()->AddUITask([opening = event->opening]() {
                    if (opening) Aetherius::Chargen::OnMessageBoxOpened();
                    else Aetherius::Chargen::OnMessageBoxClosed();
                });
            }
            if (!event->opening && event->menuName == RE::TweenMenu::MENU_NAME) {
                SKSE::GetTaskInterface()->AddTask([]() {
                    const auto module = std::exchange(g_pendingTweenModule, {});
                    if (!module.empty()) OpenTweenModule(module);
                });
            }
            if (!event->opening) return RE::BSEventNotifyControl::kContinue;
            if (event->menuName == RE::MapMenu::MENU_NAME) {
                SKSE::GetTaskInterface()->AddTask([]() {
                    const auto id = std::exchange(g_mapRequest, {});
                    if (id.empty()) return;
                    VisualResult(id, true, "opened");
                    spdlog::info("AetheriusUI: native MapMenu opening confirmed");
                });
            }
            // A própria animação da bancada pode reabrir o Crafting Menu durante a oficina.
            // Feche apenas esse menu, mantendo a oficina e seu foco até o jogador sair.
            if (event->menuName == RE::CraftingMenu::MENU_NAME &&
                Aetherius::ProfessionsNative::SuppressCraftingMenu(Aetherius::ProfessionsNative::WorkshopActive(), g_mainActive || Host::HasFocus(g_mainView))) {
                spdlog::info("ProfessionsNative: Crafting Menu suprimido durante oficina CEF");
                if (auto* queue = RE::UIMessageQueue::GetSingleton())
                    queue->AddMessage(RE::CraftingMenu::MENU_NAME, RE::UI_MESSAGE_TYPE::kHide, nullptr);
                return RE::BSEventNotifyControl::kContinue;
            }
            // Aetherius: menu do jogo abrindo por cima (livro lido pela UI, caixa do veneno,
            // baú/comércio/gazua por script...) fecha o radial em vez de ficar atrás dele.
            for (const auto* menu : {"Console", "Main Menu", "Loading Menu", "Dialogue Menu", "RaceSex Menu", "Fader Menu",
                                     "Book Menu", "MessageBoxMenu", "ContainerMenu", "BarterMenu", "GiftMenu",
                                     "Lockpicking Menu", "Sleep/Wait Menu", "Training Menu", "Crafting Menu",
                                     "Journal Menu", "MagicMenu", "StatsMenu", "LevelUp Menu", "FavoritesMenu",
                                     "TweenMenu", "Tutorial Menu", "Mod Manager Menu"}) {
                if (event->menuName == menu) {
                    SKSE::GetTaskInterface()->AddTask([]() {
                        ++g_mapGeneration;
                        const auto id = std::exchange(g_mapRequest, {});
                        if (!id.empty()) VisualResult(id, false, "failed", "A abertura do mapa foi interrompida por outro menu.");
                        CloseMainView();
                        SyncHudVisibility();
                    });
                    break;
                }
            }
            return RE::BSEventNotifyControl::kContinue;
        }
    } g_menuSink;

    void OnHostMessage(Host::View view, std::string_view op, std::string_view name, const char* arg)
    {
        if (op == "reset") {
            SKSE::GetTaskInterface()->AddUITask([] {
                CloseMainView();
                Aetherius::Chargen::Close();
                Host::Reset();
                g_mainReady = false;
                g_hudShown = false;
#ifdef AETHERIUS_UI_INCLUDE_FIXTURES
                Host::Create(g_mainView, "index.html?fixtures");
#else
                Host::Create(g_mainView, "index.html");
#endif
                Host::Create(g_hudView, "hud.html");
                Host::Create(g_loadingView, "loading.html");
                if (g_loading) Host::Show(g_loadingView);
                Aetherius::Chargen::Open();
            });
            return;
        }
        if (view == Host::View::Chargen) {
            if (op == "ready") Aetherius::Chargen::OnReady();
            else if (op == "call" && name == "aetheriusChargen") Aetherius::Chargen::OnMessage(arg);
            return;
        }
        if (view != g_mainView) return;
        if (op == "ready") {
            g_mainReady = true;
            Host::Execute(g_mainView, "window.AetheriusUI?.nativeFocusChanged(false);");
            auto packets = std::exchange(g_pendingPackets, {});
            g_pendingBytes = 0;
            if (packets.empty() && !g_sessionPacket.empty()) RouteClientPacket(g_sessionPacket);
            for (auto& packet : packets) RouteClientPacket(std::move(packet));
            SyncHudVisibility();
            SendModEvent("AetheriusUI.Ready", "1");
            spdlog::info("AetheriusUI: CEF principal pronto");
            return;
        }
        if (op != "call" || !g_mainReady) return;
        if (name == "aetheriusUiSend") OnSendEnvelope(arg);
        else if (name == "aetheriusUiSetFocus") OnSetFocus(arg);
        else if (name == "aetheriusUiVisual") OnNativeVisual(arg);
    }

    constexpr SKSE::PluginVersionData MakePluginVersionData()
    {
        SKSE::PluginVersionData version{};
        version.pluginVersion = 1;
        version.PluginName(kPluginName);
        version.AuthorName("Aetherius RP");
        version.UsesAddressLibrary();
        version.UsesUpdatedStructs();
        version.CompatibleVersions({ REL::Version(1, 6, 1170, 0) });
        return version;
    }
}

extern "C" __declspec(dllexport) constinit auto SKSEPlugin_Version = MakePluginVersionData();

extern "C" __declspec(dllexport) bool SKSEPlugin_Query(const SKSE::QueryInterface* skse, SKSE::PluginInfo* info)
{
    info->infoVersion = SKSE::PluginInfo::kVersion;
    info->name = kPluginName;
    info->version = 1;
    return !skse->IsEditor() && skse->RuntimeVersion() == REL::Version(1, 6, 1170, 0);
}

SKSEPluginLoad(const SKSE::LoadInterface* skse)
{
    if (skse->IsEditor() || skse->RuntimeVersion() != REL::Version(1, 6, 1170, 0))
        return false;
    InitializeLogging();
    SKSE::Init(skse, false);
    if (const auto events = SKSE::GetModCallbackEventSource())
        events->AddEventSink(&g_modEventSink);
    return SKSE::GetMessagingInterface()->RegisterListener([](SKSE::MessagingInterface::Message* message) {
        if (message->type == SKSE::MessagingInterface::kDataLoaded) {
            Host::Install(&OnHostMessage);
            ConfigureNativeMenus();
            if (const auto ui = RE::UI::GetSingleton())
                ui->AddEventSink(&g_menuSink);
            Aetherius::Chargen::InstallCameraHook();
            Aetherius::Colorblind::Install();
            Aetherius::ProfessionsNative::Install(); // Northstar: menu de criação nativo das profissões
            Aetherius::PoliticalMap::Install();
            Aetherius::CharacterSheet::Install();    // Northstar: ficha da Aetherius no Character Menu SE
            Aetherius::ModuleAudit::Start();
        } else if (message->type == SKSE::MessagingInterface::kPreLoadGame) {
            StopVeilRunes();
            SKSE::GetTaskInterface()->AddTask([]() { CloseMainView(); });
            SKSE::GetTaskInterface()->AddUITask([]() { Aetherius::Chargen::Close(); });
        }
    });
}
