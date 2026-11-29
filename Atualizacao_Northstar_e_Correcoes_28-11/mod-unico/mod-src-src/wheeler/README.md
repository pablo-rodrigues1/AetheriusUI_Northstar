# Wheeler para a Northstar

Base [ZombiesYard/wheeler](https://github.com/ZombiesYard/wheeler/tree/e8f98c112dd64d3f0bc626fe06da0f4547d4c113).
Licença BSD de três cláusulas, com [créditos do projeto](CREDITS.md) e [aviso original](LICENSE).

Em PowerShell, com Visual Studio 18, CMake e vcpkg:

```powershell
git clone https://github.com/ZombiesYard/wheeler C:/Code/_deps/wheeler-northstar
git -C C:/Code/_deps/wheeler-northstar checkout --detach e8f98c112dd64d3f0bc626fe06da0f4547d4c113
git -C C:/Code/_deps/wheeler-northstar apply '<raiz-do-repositorio>/mod-src-src/wheeler/northstar.patch'
git clone https://github.com/D7ry/CommonLibSSE-NG C:/Code/_deps/wheeler-commonlib-d7
git -C C:/Code/_deps/wheeler-commonlib-d7 checkout --detach 88161ebbbd95331bca794cdb9f5f6fa34515793d
$env:CommonLibSSEPath_NG = 'C:/Code/_deps/wheeler-commonlib-d7'
$env:VCPKG_ROOT = 'C:/Code/_deps/vcpkg'
cmake -S C:/Code/_deps/wheeler-northstar -B C:/Code/_deps/build-wheeler-northstar -G 'Visual Studio 18 2026' -A x64 "-DCMAKE_TOOLCHAIN_FILE=$env:VCPKG_ROOT/scripts/buildsystems/vcpkg.cmake" -DVCPKG_TARGET_TRIPLET=x64-windows-static-md -DCompiledPluginsPath=C:/Code/_deps -DCOPY_OUTPUT=OFF
cmake --build C:/Code/_deps/build-wheeler-northstar --config Release --parallel 4
```

O fork usa APIs específicas do CommonLib de dTry e o construtor de fontes do ImGui 1.89.
O patch fixa ImGui em 1.89.9. O build gera `src/Release/wheeler.dll`. Os fontes da bridge,
cliente e gamemode ficam em `overlay/` e seguem [o build da base CEF](../../../../docs/BASE-CEF.md).
