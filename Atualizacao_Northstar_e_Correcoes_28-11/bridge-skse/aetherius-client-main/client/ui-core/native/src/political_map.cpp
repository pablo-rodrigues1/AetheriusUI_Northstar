#include "political_map.h"

#include <RE/Skyrim.h>
#include <SKSE/SKSE.h>
#include <nlohmann/json.hpp>
#include <spdlog/spdlog.h>

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <set>
#include <map>
#include <stdexcept>
#include <string>
#include <string_view>

namespace Aetherius::PoliticalMap
{
    namespace
    {
        using Json = nlohmann::json;
        using Movie = RE::GFxMovieView;
        using Value = RE::GFxValue;
        constexpr std::string_view kExtension = "MapExtension";
        constexpr std::string_view kRoot = "_root.MapMenuExtension_mc";
        constexpr std::size_t kMaxPacket = 16384;
        constexpr RE::FormID kTamriel = 0x3C;
        // The nine clip instance names in TamrielTacticalMap_mc.skyrim equal the server IDs.
        const std::map<std::string, std::string> kCapitals{
            { "haafingar", "Solitude" }, { "hjaalmarch", "Morthal" }, { "pale", "Dawnstar" },
            { "winterhold", "Winterhold" }, { "reach", "Markarth" }, { "whiterun", "Whiterun" },
            { "eastmarch", "Windhelm" }, { "falkreath", "Falkreath" }, { "rift", "Riften" }
        };

        // Owned exclusively by SKSE UI tasks.
        Json g_snapshot;
        RE::GPtr<Movie> g_movie;
        bool g_regionsLaidOut = false;

        Json ParseBounded(std::string_view value)
        {
            return Json::parse(value, [](int depth, Json::parse_event_t, Json&) {
                if (depth > 24) throw std::runtime_error("JSON nesting limit");
                return true;
            });
        }

        std::string EscapeHtml(std::string_view text)
        {
            std::string escaped;
            for (char c : text) {
                switch (c) {
                case '&': escaped += "&amp;"; break;
                case '<': escaped += "&lt;"; break;
                case '>': escaped += "&gt;"; break;
                case '"': escaped += "&quot;"; break;
                case '\'': escaped += "&#39;"; break;
                default: escaped += c; break;
                }
            }
            return escaped;
        }

        std::string Path(std::string_view member)
        {
            return std::string(kRoot) + "." + std::string(member);
        }


        struct MapBounds
        {
            double left, top, right, bottom;
        };

        bool ReadNumber(const Value& object, const char* member, double& number)
        {
            Value value;
            if (!object.GetMember(member, &value) || !value.IsNumber() || !std::isfinite(value.GetNumber()))
                return false;
            number = value.GetNumber();
            return true;
        }

        bool LocalPoint(Movie& movie, Value& parent, double& x, double& y)
        {
            Value point;
            movie.CreateObject(&point);
            point.SetMember("x", x);
            point.SetMember("y", y);
            return parent.Invoke("globalToLocal", nullptr, &point, 1) &&
                ReadNumber(point, "x", x) && ReadNumber(point, "y", y);
        }

        bool ClipBounds(Value& clip, Value& parent, MapBounds& bounds)
        {
            Value box;
            return clip.Invoke("getBounds", &box, &parent, 1) &&
                ReadNumber(box, "xMin", bounds.left) && ReadNumber(box, "yMin", bounds.top) &&
                ReadNumber(box, "xMax", bounds.right) && ReadNumber(box, "yMax", bounds.bottom);
        }

        Value SelectWorld(Movie& movie, const Value& province, std::string_view plugin, unsigned id)
        {
            Value worlds, selected;
            if (!province.GetMember("worlds", &worlds) || !worlds.IsArray())
                return {};
            for (std::uint32_t i = 0; i < worlds.GetArraySize(); ++i) {
                Value world, file, form;
                if (worlds.GetElement(i, &world) && world.IsObject() &&
                    world.GetMember("plugin", &file) && file.IsString() && plugin == file.GetString() &&
                    world.GetMember("id", &form) && form.IsString()) {
                    char* end = nullptr;
                    if (std::strtoul(form.GetString(), &end, 16) == id && *end == '\0') {
                        movie.CreateArray(&selected);
                        selected.PushBack(world);
                        break;
                    }
                }
            }
            return selected;
        }

        bool DrawIslandMask(Value& map, Value& morrowind, Value& mask, const MapBounds& island)
        {
            constexpr auto name = "NorthstarSolstheimMask";
            if (!map.GetMember(name, &mask) && !map.CreateEmptyMovieClip(&mask, name))
                return false;
            if (!mask.IsDisplayObject())
                return false;

            mask.Invoke("clear");
            double x = 0, y = 0;
            if (!ReadNumber(morrowind, "_x", x) || !ReadNumber(morrowind, "_y", y))
                return false;
            const std::array fill{ Value(0.0) };
            if (!mask.Invoke("beginFill", fill))
                return false;
            const auto from = std::array{ Value(x + island.left), Value(y + island.top) };
            return mask.Invoke("moveTo", from) &&
                mask.Invoke("lineTo", std::array{ Value(x + island.right), Value(y + island.top) }) &&
                mask.Invoke("lineTo", std::array{ Value(x + island.right), Value(y + island.bottom) }) &&
                mask.Invoke("lineTo", std::array{ Value(x + island.left), Value(y + island.bottom) }) &&
                mask.Invoke("lineTo", from) && mask.Invoke("endFill");
        }

        bool FrameProvinces(Value& map, Value& skyrim, Value& morrowind, const MapBounds& island,
                            const MapBounds& viewport, Value::DisplayInfo& layout)
        {
            MapBounds bounds{};
            double x = 0, y = 0;
            if (!ClipBounds(skyrim, map, bounds) || !ReadNumber(morrowind, "_x", x) ||
                !ReadNumber(morrowind, "_y", y))
                return false;
            bounds.left = (std::min)(bounds.left, x + island.left);
            bounds.top = (std::min)(bounds.top, y + island.top);
            bounds.right = (std::max)(bounds.right, x + island.right);
            bounds.bottom = (std::max)(bounds.bottom, y + island.bottom);
            const auto scale = (std::min)((viewport.right - viewport.left) / (bounds.right - bounds.left),
                                        (viewport.bottom - viewport.top) / (bounds.bottom - bounds.top));
            if (!std::isfinite(scale) || scale <= 0)
                return false;
            layout.SetScale(scale * 100, scale * 100);
            layout.SetPosition((viewport.left + viewport.right - scale * (bounds.left + bounds.right)) / 2,
                               (viewport.top + viewport.bottom - scale * (bounds.top + bounds.bottom)) / 2);
            return true;
        }

        void HideOtherProvinces(const Value& map, const Value& emptyWorlds)
        {
            map.VisitMembers([&](const char* name, const Value& clip) {
                const std::string_view province(name);
                if (!clip.IsDisplayObject() || province == "skyrim" || province == "morrowind" ||
                    province == "NorthstarSolstheimMask")
                    return;
                auto hidden = clip;
                hidden.SetMember("_visible", false);
                if (emptyWorlds.IsArray())
                    hidden.SetMember("worlds", emptyWorlds);
            });
        }

        bool SetupTacticalTabs(Movie& movie, Value& root, const MapBounds& viewport);

        void HideRegionDetails(Value& screen)
        {
            // SetStats can make these clips visible again after hover.
            Value::DisplayInfo hidden;
            hidden.SetVisible(false);
            hidden.SetAlpha(0);
            for (const auto* name : {"LocStatsHolder_mc", "QuestsOngoingStatsHolder_mc", "QuestsCompletedStatsHolder_mc"}) {
                Value holder;
                if (screen.GetMember(name, &holder) && holder.IsDisplayObject())
                    holder.SetDisplayInfo(hidden);
            }
        }

        bool LayoutRegions(Movie& movie)
        {
            Value root, travel, tactical, skyrim, morrowind, tacticalSkyrim, tacticalMorrowind, redoran;
            if (!movie.GetVariable(&root, kRoot.data()) || !root.IsDisplayObject() ||
                !root.GetMember("TamrielMap", &travel) || !travel.IsDisplayObject() ||
                !root.GetMember("TamrielTacticalMap", &tactical) || !tactical.IsDisplayObject() ||
                !travel.GetMember("skyrim", &skyrim) || !skyrim.IsDisplayObject() ||
                !travel.GetMember("morrowind", &morrowind) || !morrowind.IsDisplayObject() ||
                !tactical.GetMember("skyrim", &tacticalSkyrim) || !tacticalSkyrim.IsDisplayObject() ||
                !tactical.GetMember("morrowind", &tacticalMorrowind) || !tacticalMorrowind.IsDisplayObject() ||
                !tacticalMorrowind.GetMember("redoran", &redoran) || !redoran.IsDisplayObject())
                return false;

            skyrim.SetMember("description", "");
            morrowind.SetMember("description", "");
            HideRegionDetails(root);
            Value selector;
            if (root.GetMember("RegionSelectorScreen", &selector) && selector.IsDisplayObject()) {
                HideRegionDetails(selector);
                Value description;
                if (selector.GetMember("description", &description) && description.IsDisplayObject())
                    description.SetMember("_visible", false);
            }

            auto skyrimWorld = SelectWorld(movie, skyrim, "Skyrim.esm", kTamriel);
            auto solstheimWorld = SelectWorld(movie, morrowind, "Dragonborn.esm", 0x800);
            if (!skyrimWorld.IsArray() || !solstheimWorld.IsArray())
                return false;

            // The original artwork groups the island under morrowind (redoran in the tactical view).
            // Rectangles in each Morrowind clip's coordinates enclose only the island contour.
            constexpr MapBounds travelIsland{ -236, -391, -140, -283 };
            constexpr MapBounds tacticalIsland{ -241, -359, -145, -250 };
            const auto frame = movie.GetVisibleFrameRect();
            // Reserve the top tactical controls and the bottom button prompts.
            MapBounds viewport{ frame.left + frame.Width() * 0.04, frame.top + frame.Height() * 0.13,
                                frame.right - frame.Width() * 0.04, frame.bottom - frame.Height() * 0.13 };
            Value::DisplayInfo travelLayout, tacticalLayout;
            if (!LocalPoint(movie, root, viewport.left, viewport.top) ||
                !LocalPoint(movie, root, viewport.right, viewport.bottom) ||
                !FrameProvinces(travel, skyrim, morrowind, travelIsland, viewport, travelLayout) ||
                !FrameProvinces(tactical, tacticalSkyrim, tacticalMorrowind, tacticalIsland, viewport, tacticalLayout))
                return false;

            Value travelMask, tacticalMask;
            if (!DrawIslandMask(travel, morrowind, travelMask, travelIsland) ||
                !DrawIslandMask(tactical, tacticalMorrowind, tacticalMask, tacticalIsland))
                return false;
            if (!morrowind.Invoke("setMask", nullptr, &travelMask, 1) ||
                !tacticalMorrowind.Invoke("setMask", nullptr, &tacticalMask, 1))
                return false;

            Value emptyWorlds;
            movie.CreateArray(&emptyWorlds);
            HideOtherProvinces(travel, emptyWorlds);
            HideOtherProvinces(tactical, Value{});
            tacticalMorrowind.VisitMembers([](const char* name, const Value& clip) {
                if (clip.IsDisplayObject() && std::string_view(name) != "redoran") {
                    auto hidden = clip;
                    hidden.SetMember("_visible", false);
                }
            });
            skyrim.SetMember("worlds", skyrimWorld);
            morrowind.SetMember("worlds", solstheimWorld);
            morrowind.SetMember("name", "Solstheim");
            Value option;
            if (solstheimWorld.GetElement(0, &option))
                option.SetMember("description", "");
            redoran.SetMember("name", "Solstheim");
            movie.SetVariable(Path("WorldOptionsHolder_mc.textField.text").c_str(), Value("Skyrim e Solstheim"));
            movie.SetVariable(Path("DescriptionHolder_mc.textField.text").c_str(), Value("Selecione uma região."));
            travel.SetDisplayInfo(travelLayout);
            tactical.SetDisplayInfo(tacticalLayout);
            if (!SetupTacticalTabs(movie, root, viewport))
                spdlog::warn("PoliticalMap: separadores táticos indisponíveis no filme MapExtension");
            return true;
        }

        std::string WarTooltip(std::string_view id, const Json& snapshot)
        {
            const Json holdId = std::string(id);
            std::string wars;
            for (const auto& war : snapshot.at("wars")) {
                const auto& zone = war.at("zone");
                if (std::find(zone.begin(), zone.end(), holdId) == zone.end())
                    continue;
                if (!wars.empty())
                    wars += " | ";
                wars += kCapitals.at(war.at("attacker").get<std::string>()) + " × ";
                bool first = true;
                for (const auto& target : war.at("targets")) {
                    if (!first)
                        wars += ", ";
                    first = false;
                    wars += kCapitals.at(target.get<std::string>());
                }
            }
            if (!wars.empty())
                return "Zona Vermelha de Guerra · " + wars;
            return {};
        }


        constexpr std::array kTabLabels{ "Domínio", "Guerra", "Corrupção" };
        constexpr unsigned kNeutral = 0x777777;
        int g_paintedTab = -1;
        bool g_brightWar = false;

        int TacticalTab(Movie& movie)
        {
            Value active, index;
            if (!movie.GetVariable(&active, Path("TamrielTacticalMap._visible").c_str()) ||
                !active.IsBool() || !active.GetBool() ||
                !movie.GetVariable(&index, Path("iCurrentTacticalView").c_str()) || !index.IsNumber())
                return -1;
            const auto value = index.GetNumber();
            return value == 0 || value == 1 || value == 2 ? static_cast<int>(value) : -1;
        }

        void Tint(Value& clip, unsigned rgb)
        {
            using Color = RE::GRenderer::Cxform;
            Color color;
            if (!clip.GetCxform(&color))
                return;
            for (std::size_t channel = Color::kR; channel <= Color::kB; ++channel) {
                color.matrix[channel][Color::kMult] = 0;
                color.matrix[channel][Color::kAdd] = static_cast<float>((rgb >> ((2 - channel) * 8)) & 0xFF);
            }
            clip.SetCxform(color);
        }

        std::string Corruption(const std::string_view id, unsigned& color)
        {
            const auto layer = g_snapshot.find("corruption");
            if (layer == g_snapshot.end() || !layer->is_array())
                return "Sem rumores";
            const auto row = std::find_if(layer->begin(), layer->end(), [&](const Json& item) {
                return item.is_object() && item.contains("id") && item["id"].is_string() &&
                    item["id"].get_ref<const std::string&>() == id;
            });
            if (row == layer->end() || !row->contains("band") || !(*row)["band"].is_number_integer() ||
                !row->contains("curse") || !(*row)["curse"].is_string())
                return "Sem rumores";
            const auto band = (*row)["band"].get<int>();
            if (band < 1 || band > 4)
                return "Sem rumores";

            const auto& curse = (*row)["curse"].get_ref<const std::string&>();
            unsigned rgb;
            const char* rumor;
            if (curse == "vampire") {
                rgb = 0xd91932;
                rumor = "Rumores de sangue";
            } else if (curse == "werewolf") {
                rgb = 0xe99a16;
                rumor = "Uivos à noite";
            } else if (curse == "witch") {
                rgb = 0x522270;
                rumor = "Marcas de bruxaria";
            } else {
                return "Sem rumores";
            }
            constexpr std::array weights{ 35, 55, 75, 100 };
            const unsigned weight = weights[band - 1];
            color = 0;
            for (const auto shift : {16, 8, 0}) {
                const unsigned channel = ((rgb >> shift) & 0xFF) * weight + 0x77 * (100 - weight);
                color |= (channel / 100) << shift;
            }
            return rumor;
        }

        void PaintTactical(Movie& movie)
        {
            const int tab = TacticalTab(movie);
            if (tab < 0) {
                g_paintedTab = -1;
                return;
            }
            const auto now = std::chrono::steady_clock::now().time_since_epoch();
            const bool bright = (std::chrono::duration_cast<std::chrono::milliseconds>(now).count() / 650) % 2 == 0;
            if (tab == g_paintedTab && (tab != 1 || bright == g_brightWar))
                return;

            // The SWF owns the navigation and hover states. Repaint only on a tab, snapshot or pulse change.
            for (std::size_t i = 0; i < kTabLabels.size(); ++i) {
                const auto tabPath = "ViewSelector_mc.NorthstarTab" + std::to_string(i) + ".label.textColor";
                movie.SetVariable(Path(tabPath).c_str(), Value(tab == static_cast<int>(i) ? 0xf4e4b8 : 0xbababa));
            }
            movie.SetVariable(Path("AllegianceHolder_mc.title.text").c_str(), Value(kTabLabels[tab]));
            if (tab == 0)
                movie.Invoke(Path("ShowAlliances").c_str(), nullptr, nullptr, 0);

            const auto paint = [&](Value clip, unsigned color, const char* tooltip, bool tint) {
                if (tint)
                    Tint(clip, color);
                clip.SetMember("faction", tooltip);
                double alpha = 0;
                if (ReadNumber(clip, "_alpha", alpha) && alpha == 90)
                    movie.SetVariable(Path("AllegianceHolder_mc.infoText.text").c_str(), Value(tooltip));
            };
            for (const auto& [id, capital] : kCapitals) {
                Value clip;
                if (!movie.GetVariable(&clip, Path("TamrielTacticalMap.skyrim." + id).c_str()) ||
                    !clip.IsDisplayObject())
                    continue;
                unsigned color = kNeutral;
                std::string tooltip = capital;
                if (tab == 2) {
                    tooltip = Corruption(id, color);
                } else if (!g_snapshot.is_null()) {
                    const auto& holds = g_snapshot.at("holds");
                    const auto hold = std::find_if(holds.begin(), holds.end(), [&](const Json& row) {
                        return row.at("id") == id;
                    });
                    if (tab == 0) {
                        color = std::strtoul(hold->at("color").get_ref<const std::string&>().c_str() + 1, nullptr, 16);
                        const auto& owner = hold->at("owner").get_ref<const std::string&>();
                        tooltip = g_snapshot.at("ownerNames").value(owner, kCapitals.at(owner));
                    } else {
                        const auto zone = g_snapshot.find("warZone");
                        const auto war = WarTooltip(id, g_snapshot);
                        if (zone == g_snapshot.end() ? !war.empty() :
                            std::find(zone->begin(), zone->end(), Json(id)) != zone->end()) {
                            color = bright ? 0xff1a1a : 0x961a1a;
                            tooltip = war;
                        } else {
                            tooltip = "Sem guerra";
                        }
                    }
                } else if (tab == 1) {
                    tooltip = "Sem guerra";
                }
                paint(clip, color, tooltip.c_str(), tab != 0 || !g_snapshot.is_null());
            }

            Value solstheim;
            if (movie.GetVariable(&solstheim, Path("TamrielTacticalMap.morrowind.redoran").c_str()) &&
                solstheim.IsDisplayObject())
                paint(solstheim, kNeutral, "Solstheim", tab != 0);
            g_paintedTab = tab;
            g_brightWar = bright;
        }

        class TacticalTabHandler final : public RE::GFxFunctionHandler
        {
        public:
            explicit TacticalTabHandler(int tab) : _tab(tab) {}

            void Call(Params& args) override
            {
                if (!g_movie || args.movie != g_movie.get() || !g_regionsLaidOut)
                    return;
                const int current = TacticalTab(*g_movie);
                if (_tab >= 0 && current >= 0 && current != _tab) {
                    Value key;
                    const auto path = Path(current < _tab ? "rightKey" : "leftKey");
                    if (!g_movie->GetVariable(&key, path.c_str()) || !key.IsNumber())
                        return;
                    Value input[2];
                    g_movie->CreateObject(&input[0]);
                    input[0].SetMember("code", key);
                    input[0].SetMember("value", "keyDown");
                    const int steps = std::abs(current - _tab);
                    for (int i = 0; i < steps; ++i)
                        g_movie->Invoke(Path("handleInput").c_str(), nullptr, input, 2);
                }
                PaintTactical(*g_movie);
            }

        private:
            int _tab;
        };

        bool SetupTacticalTabs(Movie& movie, Value& root, const MapBounds& viewport)
        {
            Value view, fields, label, left, right;
            if (!root.GetMember("aTacticalViews", &view) || !view.IsArray() || view.GetArraySize() < kTabLabels.size() ||
                !root.GetMember("ViewSelector_mc", &fields) || !fields.IsDisplayObject() ||
                !fields.GetMember("textField", &label) || !label.IsDisplayObject() ||
                !fields.GetMember("leftButton", &left) || !left.IsDisplayObject() ||
                !fields.GetMember("rightButton", &right) || !right.IsDisplayObject())
                return false;

            Value format;
            movie.CreateObject(&format, "TextFormat");
            if (!format.IsObject())
                return false;
            format.SetMember("font", "$EverywhereFont");
            format.SetMember("align", "center");
            format.SetMember("size", 17.0);
            format.SetMember("bold", true);

            constexpr double width = 112;
            for (std::size_t i = 0; i < kTabLabels.size(); ++i) {
                Value tab, text, option, callback;
                const auto name = "NorthstarTab" + std::to_string(i);
                if ((!fields.GetMember(name.c_str(), &tab) && !fields.CreateEmptyMovieClip(&tab, name.c_str())) ||
                    !tab.IsDisplayObject() || !view.GetElement(static_cast<std::uint32_t>(i), &option) ||
                    !option.IsObject())
                    return false;
                tab.SetMember("_visible", false);
                const std::array args{ Value("label"), Value(1), Value(0.0), Value(0.0), Value(width), Value(26.0) };
                if ((!tab.GetMember("label", &text) && !tab.Invoke("createTextField", args)) ||
                    !tab.GetMember("label", &text) || !text.IsDisplayObject())
                    return false;
                tab.SetMember("_x", (static_cast<double>(i) - 1.5) * width);
                tab.SetMember("_y", -14.0);
                text.SetMember("selectable", false);
                text.SetMember("background", true);
                text.SetMember("backgroundColor", 0x181818);
                text.SetMember("text", kTabLabels[i]);
                text.Invoke("setTextFormat", nullptr, &format, 1);
                const auto handler = RE::make_gptr<TacticalTabHandler>(static_cast<int>(i));
                movie.CreateFunction(&callback, handler.get());
                if (!tab.SetMember("onPress", callback))
                    return false;
                option.SetMember("name", kTabLabels[i]);
            }

            const auto handler = RE::make_gptr<TacticalTabHandler>(-1);
            Value frameCallback;
            movie.CreateFunction(&frameCallback, handler.get());
            if (!root.SetMember("onEnterFrame", frameCallback))
                return false;
            for (std::size_t i = 0; i < kTabLabels.size(); ++i) {
                Value tab;
                if (fields.GetMember(("NorthstarTab" + std::to_string(i)).c_str(), &tab))
                    tab.SetMember("_visible", true);
            }
            fields.SetMember("_x", (viewport.left + viewport.right) / 2);
            fields.SetMember("_y", viewport.top - 32);
            left.SetMember("_x", -205.0);
            right.SetMember("_x", 175.0);
            label.SetMember("_visible", false);
            for (const auto* path : {"BountyHolder_mc._alpha", "SurvivalHolder_mc._alpha", "SeasonHolder_mc._alpha"})
                movie.SetVariable(Path(path).c_str(), Value(0.0));
            return true;
        }

        void Apply()
        {
            auto* ui = RE::UI::GetSingleton();
            auto menu = ui && ui->IsMenuOpen(kExtension) ? ui->GetMenu(kExtension) : nullptr;
            auto movie = menu ? menu->uiMovie : nullptr;
            if (movie.get() != g_movie.get()) {
                g_regionsLaidOut = false;
                g_movie = movie;
            }
            g_paintedTab = -1;
            if (!movie)
                return;
            if (!g_regionsLaidOut)
                g_regionsLaidOut = LayoutRegions(*movie);
            if (g_regionsLaidOut)
                PaintTactical(*movie);
        }

        bool PlayLocationTimeline(const std::string& message)
        {
            auto* ui = RE::UI::GetSingleton();
            auto hud = ui ? ui->GetMenu<RE::HUDMenu>() : nullptr;
            auto movie = hud ? hud->uiMovie : nullptr;
            if (!movie)
                return false;

            Value root, anchor, animation, textBase, text;
            if (!movie->GetVariable(&root, "_root.HUDMovieBaseInstance") || !root.IsDisplayObject() ||
                !root.GetMember("LocationLockBase", &anchor) || !anchor.IsDisplayObject() ||
                !anchor.GetMember("LocationNameBase", &animation) || !animation.IsDisplayObject() ||
                !animation.GetMember("LocationTextBase", &textBase) || !textBase.IsDisplayObject() ||
                !textBase.GetMember("LocationTextInstance", &text) || !text.IsDisplayObject())
                return false;

            // Norden's SetLocationName is empty. Play its retained discovery animation directly.
            const auto frame = movie->GetVisibleFrameRect();
            const auto formatted = "<p align='center'>" + EscapeHtml(message) + "</p>";
            text.SetMember("textAutoSize", "shrink");
            text.SetMember("_width", frame.Width() * 0.8);
            const Value args[]{ Value(formatted.c_str()), Value(true) };
            if (!text.Invoke("SetText", nullptr, args, 2))
                text.SetMember("text", message.c_str());
            const Value firstFrame(1.0);
            animation.Invoke("gotoAndPlay", nullptr, &firstFrame, 1);

            Value center, bounds;
            movie->CreateObject(&center);
            center.SetMember("x", frame.left + frame.Width() * 0.5);
            center.SetMember("y", frame.top + frame.Height() * 0.1);
            if (root.Invoke("globalToLocal", nullptr, &center, 1) &&
                textBase.Invoke("getBounds", &bounds, &root, 1)) {
                Value x, y, left, right, top, anchorX, anchorY;
                if (center.GetMember("x", &x) && center.GetMember("y", &y) &&
                    bounds.GetMember("xMin", &left) && bounds.GetMember("xMax", &right) &&
                    bounds.GetMember("yMin", &top) && anchor.GetMember("_x", &anchorX) &&
                    anchor.GetMember("_y", &anchorY) && x.IsNumber() && y.IsNumber() &&
                    left.IsNumber() && right.IsNumber() && top.IsNumber() && anchorX.IsNumber() && anchorY.IsNumber()) {
                    anchor.SetMember("_x", anchorX.GetNumber() + x.GetNumber() - (left.GetNumber() + right.GetNumber()) / 2);
                    anchor.SetMember("_y", anchorY.GetNumber() + y.GetNumber() - top.GetNumber());
                }
            }
            return true;
        }

        void Announce(const std::string& message)
        {
            if (PlayLocationTimeline(message))
                return;
            auto* queue = RE::UIMessageQueue::GetSingleton();
            auto* strings = RE::InterfaceStrings::GetSingleton();
            if (!queue || !strings)
                return;
            auto* data = static_cast<RE::HUDData*>(queue->CreateUIMessageData(strings->hudData));
            if (!data)
                return;
            data->text = message.c_str();
            data->type = RE::HUD_MESSAGE_TYPE::kLocationDiscovery;
            data->discovery = RE::MARKER_TYPE::kNone;
            data->show = true;
            queue->AddMessage(RE::HUDMenu::MENU_NAME, RE::UI_MESSAGE_TYPE::kUpdate, data);
        }

        class MenuSink final : public RE::BSTEventSink<RE::MenuOpenCloseEvent>
        {
        public:
            RE::BSEventNotifyControl ProcessEvent(const RE::MenuOpenCloseEvent* event,
                                                  RE::BSTEventSource<RE::MenuOpenCloseEvent>*) override
            {
                if (!event)
                    return RE::BSEventNotifyControl::kContinue;
                const bool map = event->menuName == RE::MapMenu::MENU_NAME;
                const bool extension = event->menuName == kExtension;
                if (map || extension) {
                    const bool request = map && event->opening;
                    SKSE::GetTaskInterface()->AddTask([request] {
                        if (request) {
                            SKSE::ModCallbackEvent open{ "AetheriusPoliticalMap.Open", "", 0.0F, nullptr };
                            SKSE::GetModCallbackEventSource()->SendEvent(&open);
                        }
                        // The extension initializes its fields during its own menu-open event.
                        SKSE::GetTaskInterface()->AddUITask(Apply);
                    });
                }
                return RE::BSEventNotifyControl::kContinue;
            }
        } g_menuSink;

        class ModSink final : public RE::BSTEventSink<SKSE::ModCallbackEvent>
        {
        public:
            RE::BSEventNotifyControl ProcessEvent(const SKSE::ModCallbackEvent* event,
                                                  RE::BSTEventSource<SKSE::ModCallbackEvent>*) override
            {
                if (!event)
                    return RE::BSEventNotifyControl::kContinue;
                const std::string_view name(event->eventName.c_str());
                const std::string_view payload(event->strArg.c_str());
                if (name == "AetheriusPoliticalMap.Clear") {
                    SKSE::GetTaskInterface()->AddUITask([] { g_snapshot = nullptr; Apply(); });
                } else if (name == "AetheriusPoliticalMap.Snapshot" && payload.size() <= kMaxPacket) {
                    SKSE::GetTaskInterface()->AddUITask([text = std::string(payload)] {
                        try {
                            auto next = ParseBounded(text);
                            if (!next.is_object() || !next.contains("rev") || !next.at("rev").is_number_integer())
                                return;
                            if (!g_snapshot.is_null() && next.at("rev") < g_snapshot.at("rev"))
                                return;
                            // Build tooltips before caching so malformed data cannot affect menu events.
                            if (!next.at("holds").is_array() || next.at("holds").size() != kCapitals.size() ||
                                !next.at("wars").is_array() || !next.at("ownerNames").is_object())
                                return;
                            if (next.contains("warZone") && !next.at("warZone").is_array())
                                return;
                            std::set<std::string> seen;
                            for (const auto& hold : next.at("holds")) {
                                const auto id = hold.at("id").get<std::string>();
                                if (!kCapitals.contains(id) || !seen.insert(id).second)
                                    return;
                                const auto color = hold.at("color").get<std::string>();
                                if (color.size() != 7 || color[0] != '#' ||
                                    color.find_first_not_of("0123456789abcdefABCDEF", 1) != std::string::npos)
                                    return;
                                next.at("ownerNames").value(hold.at("owner").get<std::string>(), std::string{});
                                WarTooltip(id, next);
                            }
                            g_snapshot = std::move(next);
                            Apply();
                        } catch (const std::exception& error) {
                            spdlog::warn("PoliticalMap: snapshot recusado: {}", error.what());
                        }
                    });
                } else if (name == "AetheriusPoliticalMap.Announce" && !payload.empty() && payload.size() <= 480) {
                    SKSE::GetTaskInterface()->AddUITask([text = std::string(payload)] { Announce(text); });
                }
                return RE::BSEventNotifyControl::kContinue;
            }
        } g_modSink;
    }

    void Install()
    {
        if (auto* ui = RE::UI::GetSingleton())
            ui->AddEventSink(&g_menuSink);
        if (auto* events = SKSE::GetModCallbackEventSource())
            events->AddEventSink(&g_modSink);
    }
}
