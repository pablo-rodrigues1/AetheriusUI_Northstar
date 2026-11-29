cmake_minimum_required(VERSION 3.26)
project(AetheriusUIBridge LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 23)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
if(NOT DEFINED CMAKE_MSVC_RUNTIME_LIBRARY)
  set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>DLL")
endif()
set(COMMONLIB_SOURCE_DIR "" CACHE PATH "Pinned alandtse/CommonLibVR ng checkout")

if(COMMONLIB_SOURCE_DIR)
  set(BUILD_TESTS OFF CACHE BOOL "" FORCE)
  set(ENABLE_SKYRIM_SE ON CACHE BOOL "" FORCE)
  set(ENABLE_SKYRIM_AE ON CACHE BOOL "" FORCE)
  set(ENABLE_SKYRIM_VR OFF CACHE BOOL "" FORCE)
  add_subdirectory("${COMMONLIB_SOURCE_DIR}" commonlib)
else()
  find_package(CommonLibSSE CONFIG REQUIRED)
endif()
find_package(spdlog CONFIG REQUIRED)
find_package(nlohmann_json CONFIG REQUIRED)

add_library(AetheriusUIBridge SHARED src/main.cpp src/host.cpp src/chargen.cpp src/colorblind.cpp src/module_audit.cpp src/professions_native.cpp src/character_sheet.cpp src/political_map.cpp src/skyui_settings.cpp)
target_precompile_headers(AetheriusUIBridge PRIVATE <RE/Skyrim.h> <SKSE/SKSE.h>)
target_link_libraries(AetheriusUIBridge PRIVATE CommonLibSSE::CommonLibSSE spdlog::spdlog nlohmann_json::nlohmann_json)
target_compile_options(AetheriusUIBridge PRIVATE /W4 /permissive- /utf-8 /Zc:preprocessor)
set_target_properties(AetheriusUIBridge PROPERTIES
  PREFIX ""
  OUTPUT_NAME "AetheriusUIBridge"
  RUNTIME_OUTPUT_DIRECTORY "${CMAKE_CURRENT_BINARY_DIR}/dist/$<CONFIG>/Data/SKSE/Plugins"
  LIBRARY_OUTPUT_DIRECTORY "${CMAKE_CURRENT_BINARY_DIR}/dist/$<CONFIG>/Data/SKSE/Plugins")

add_custom_target(AetheriusUIAssets
  COMMAND ${CMAKE_COMMAND} -E make_directory "${CMAKE_CURRENT_BINARY_DIR}/dist/$<CONFIG>/Data/Platform/UI/aetheriusui"
  COMMAND ${CMAKE_COMMAND} -E copy_directory
          "${CMAKE_CURRENT_SOURCE_DIR}/../frontend"
          "${CMAKE_CURRENT_BINARY_DIR}/dist/$<CONFIG>/Data/Platform/UI/aetheriusui"
  VERBATIM)
add_dependencies(AetheriusUIBridge AetheriusUIAssets)
include(CTest)
if(BUILD_TESTING)
  add_executable(CharacterPresentationPolicyTests tests/native-chargen-policy.test.cpp)
  target_include_directories(CharacterPresentationPolicyTests PRIVATE src)
  add_test(NAME CharacterPresentationPolicyTests COMMAND CharacterPresentationPolicyTests)
  add_executable(LocalizedPresentationTests tests/native-localized-presentation.test.cpp)
  target_include_directories(LocalizedPresentationTests PRIVATE src)
  target_link_libraries(LocalizedPresentationTests PRIVATE nlohmann_json::nlohmann_json)
  target_compile_options(LocalizedPresentationTests PRIVATE /utf-8)
  add_test(NAME LocalizedPresentationTests COMMAND LocalizedPresentationTests)
  add_executable(ColorblindMatrixTests tests/native-colorblind.test.cpp)
  target_include_directories(ColorblindMatrixTests PRIVATE src)
  add_test(NAME ColorblindMatrixTests COMMAND ColorblindMatrixTests)
endif()

option(AETHERIUS_UI_INCLUDE_FIXTURES "Include test-only module adapters in the staged package" OFF)
if(AETHERIUS_UI_INCLUDE_FIXTURES)
  target_compile_definitions(AetheriusUIBridge PRIVATE AETHERIUS_UI_INCLUDE_FIXTURES=1)
  add_custom_target(AetheriusUITestFixtures
    COMMAND ${CMAKE_COMMAND} -E make_directory "${CMAKE_CURRENT_BINARY_DIR}/dist/$<CONFIG>/Data/Platform/UI/aetheriusui/test-fixtures"
    COMMAND ${CMAKE_COMMAND} -E copy_directory
            "${CMAKE_CURRENT_SOURCE_DIR}/../frontend/test-fixtures"
            "${CMAKE_CURRENT_BINARY_DIR}/dist/$<CONFIG>/Data/Platform/UI/aetheriusui/test-fixtures"
    VERBATIM)
  add_dependencies(AetheriusUIBridge AetheriusUITestFixtures)
endif()
