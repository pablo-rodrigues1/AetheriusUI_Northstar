#pragma once

namespace RE
{
    class MenuOpenCloseEvent;
}

namespace Aetherius::SkyUISettings
{
    void OnMenuEvent(const RE::MenuOpenCloseEvent& event);
}
