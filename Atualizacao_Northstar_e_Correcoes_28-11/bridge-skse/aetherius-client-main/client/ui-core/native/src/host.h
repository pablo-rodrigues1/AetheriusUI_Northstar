#pragma once

#include <string_view>

namespace Aetherius::Host
{
    enum class View { Main, Hud, Loading, Chargen, Count };
    using Message = void (*)(View, std::string_view op, std::string_view name, const char* arg);

    void Install(Message receiver);
    void Reset();
    void Create(View view, const char* page);
    void Destroy(View view);
    bool Exists(View view);
    bool IsReady(View view);
    bool HasFocus(View view);
    bool SetFocus(View view, bool value);
    void Show(View view);
    void Hide(View view);
    void Execute(View view, std::string_view script);
}
