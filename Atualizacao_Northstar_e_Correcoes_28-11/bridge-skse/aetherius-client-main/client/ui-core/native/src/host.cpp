#include "host.h"
#include "bounded_json.h"

#include <array>
#include <cstdint>
#include <cstring>
#include <mutex>
#include <optional>
#include <string>
#include <nlohmann/json.hpp>
#include <spdlog/spdlog.h>
#include <Windows.h>

namespace Aetherius::Host
{
    namespace
    {
        using Json = nlohmann::json;
        using Callback = void (*)(const std::uint8_t*, std::uint32_t, void*);
        using Subscribe = std::uint32_t (*)(const char*, Callback, void*);
        using Send = void (*)(const char*, const std::uint8_t*, std::uint32_t);
        constexpr std::array names{ "main", "hud", "loading", "chargen" };
        constexpr auto maxInputBytes = 128U * 1024U;

        struct State
        {
            std::uint32_t id = 0;
            bool ready = false;
        };

        std::array<State, names.size()> states;
        std::mutex stateMutex;
        std::optional<View> focused;
        std::uint32_t nextId = 0;
        Send sendToPlatform = nullptr;
        Message onMessage = nullptr;
        std::string wheelerCharacter;
        std::uint64_t wheelerGeneration = 0;
        ULONGLONG wheelerHeartbeat = 0;
        bool wheelerBlocked = true;

        bool IsCharacterKey(std::string_view key)
        {
            const auto colon = key.find(':');
            if (colon == key.npos) return false;
            const auto prefix = key.substr(0, colon);
            const auto id = key.substr(colon + 1);
            return (prefix == "character" || prefix == "profile") && !id.empty() && id.size() <= 64 &&
                   id.find_first_not_of("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-") == id.npos;
        }

        std::size_t Index(View view) { return static_cast<std::size_t>(view); }

        void Emit(Json message)
        {
            if (!sendToPlatform) return;
            try {
                const auto text = message.dump(-1, ' ', false, Json::error_handler_t::replace);
                sendToPlatform("AetheriusHost", reinterpret_cast<const std::uint8_t*>(text.data()),
                               static_cast<std::uint32_t>(text.size()));
            } catch (const std::exception& error) {
                spdlog::warn("AetheriusUI: Skyrim Platform IPC send failed: {}", error.what());
            }
        }

        void SetVisible(View view, bool value)
        {
            std::lock_guard lock(stateMutex);
            const auto index = Index(view);
            if (const auto id = states[index].id)
                Emit({{"op", "visible"}, {"view", names[index]}, {"id", id}, {"value", value}});
        }

        void Receive(const std::uint8_t* bytes, std::uint32_t length, void*)
        {
            if (!bytes || length == 0 || length > maxInputBytes) return;
            SKSE::GetTaskInterface()->AddTask([text = std::string(reinterpret_cast<const char*>(bytes), length)] {
                try {
                    const auto envelope = ParseBounded(text);
                    if (!envelope.is_object()) return;
                    const auto op = envelope.value("op", std::string{});
                    if (op == "wheeler") {
                        auto key = envelope.value("characterKey", std::string{});
                        if (!IsCharacterKey(key)) key.clear();
                        const auto blocked = envelope.value("blocked", true);
                        std::lock_guard lock(stateMutex);
                        if (key != wheelerCharacter) {
                            wheelerCharacter = std::move(key);
                            ++wheelerGeneration;
                        }
                        wheelerBlocked = blocked;
                        wheelerHeartbeat = GetTickCount64();
                        return;
                    }
                    if (op == "reset") {
                        onMessage(View::Count, op, {}, "");
                        return;
                    }
                    if (op != "ready" && op != "call") return;
                    const auto name = envelope.value("view", std::string{});
                    const auto it = std::find(names.begin(), names.end(), name);
                    if (it == names.end()) return;
                    const auto index = static_cast<std::size_t>(it - names.begin());
                    const auto view = static_cast<View>(index);
                    {
                        std::lock_guard lock(stateMutex);
                        auto& state = states[index];
                        if (!state.id || state.id != envelope.value("id", 0U)) return;
                        if (op == "ready") {
                            if (state.ready) return;
                            state.ready = true;
                        } else if (!state.ready) {
                            return;
                        }
                    }
                    onMessage(view, op, envelope.value("name", std::string{}),
                              envelope.value("arg", std::string{}).c_str());
                } catch (const std::exception& error) {
                    spdlog::warn("AetheriusUI: invalid Skyrim Platform IPC message: {}", error.what());
                }
            });
        }
    }

    extern "C" __declspec(dllexport) bool AetheriusUIBridge_GetWheelerStateV1(
        char* character, std::uint32_t capacity, std::uint64_t* generation)
    {
        if (!character || !generation || capacity == 0) return false;
        std::lock_guard lock(stateMutex);
        *generation = wheelerGeneration;
        character[0] = 0;
        if (wheelerCharacter.empty() || wheelerCharacter.size() >= capacity) return false;
        std::memcpy(character, wheelerCharacter.c_str(), wheelerCharacter.size() + 1);
        return !focused && !wheelerBlocked && GetTickCount64() - wheelerHeartbeat <= 2000;
    }

    void Install(Message receiver)
    {
        const auto platform = GetModuleHandleW(L"SkyrimPlatform.dll");
        if (!platform) {
            spdlog::error("AetheriusUI: SkyrimPlatform.dll indisponível. As telas usam o jogo nativo.");
            return;
        }
        const auto subscribe = reinterpret_cast<Subscribe>(GetProcAddress(platform, "SkyrimPlatform_IpcSubscribe"));
        const auto send = reinterpret_cast<Send>(GetProcAddress(platform, "SkyrimPlatform_IpcSend"));
        if (!subscribe || !send) {
            spdlog::error("AetheriusUI: Skyrim Platform sem exports IPC. As telas usam o jogo nativo.");
            return;
        }
        try {
            onMessage = receiver;
            sendToPlatform = send;
            subscribe("AetheriusHostIn", &Receive, nullptr);
            spdlog::info("AetheriusUI: Skyrim Platform IPC registrado");
        } catch (const std::exception& error) {
            sendToPlatform = nullptr;
            spdlog::error("AetheriusUI: falha ao registrar IPC: {}", error.what());
        }
    }

    void Reset()
    {
        std::lock_guard lock(stateMutex);
        states = {};
        focused.reset();
        Emit({{"op", "clear"}});
    }

    void Create(View view, const char* page)
    {
        std::lock_guard lock(stateMutex);
        const auto index = Index(view);
        if (focused == view) focused.reset();
        states[index] = {++nextId, false};
        Emit({{"op", "create"}, {"view", names[index]}, {"id", nextId}, {"page", page}});
    }

    void Destroy(View view)
    {
        std::lock_guard lock(stateMutex);
        const auto index = Index(view);
        if (const auto id = states[index].id)
            Emit({{"op", "destroy"}, {"view", names[index]}, {"id", id}});
        states[index] = {};
        if (focused == view) focused.reset();
    }

    bool Exists(View view)
    {
        std::lock_guard lock(stateMutex);
        return states[Index(view)].id != 0;
    }

    bool IsReady(View view)
    {
        std::lock_guard lock(stateMutex);
        return states[Index(view)].ready;
    }

    bool HasFocus(View view)
    {
        std::lock_guard lock(stateMutex);
        return focused == view;
    }

    bool SetFocus(View view, bool value)
    {
        std::lock_guard lock(stateMutex);
        const auto index = Index(view);
        if (!states[index].ready || (value && focused && focused != view)) return false;
        if (value) focused = view;
        else if (focused == view) focused.reset();
        Emit({{"op", "focus"}, {"view", names[index]}, {"id", states[index].id}, {"value", value}});
        return true;
    }

    void Show(View view) { SetVisible(view, true); }
    void Hide(View view) { SetVisible(view, false); }

    void Execute(View view, std::string_view script)
    {
        std::lock_guard lock(stateMutex);
        const auto index = Index(view);
        if (const auto id = states[index].id)
            Emit({{"op", "exec"}, {"view", names[index]}, {"id", id}, {"script", script}});
    }
}
