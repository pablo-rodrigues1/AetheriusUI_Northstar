#pragma once

#include <stdexcept>
#include <string_view>
#include <nlohmann/json.hpp>

namespace Aetherius
{
    inline nlohmann::json ParseBounded(std::string_view value)
    {
        return nlohmann::json::parse(value, [](int depth, nlohmann::json::parse_event_t, nlohmann::json&) {
            if (depth > 24) throw std::runtime_error("JSON nesting limit");
            return true;
        });
    }
}
