# Skyrim Platform e renderer CEF

| Arquivo | Destino | Por quê |
|---|---|---|
| `aetherius-server-main/skyrim-platform/src/tilted/ui_process/OverlayV8Handler.cpp` | `skyrim-platform/src/tilted/ui_process/` no `aetherius-server` | Números uint32 ≥ 2^31 chegavam negativos ao cliente (ator `0xFF000000` virava `-16777216`), e o painel F7 recusava toda ação com alvo. Ver a seção "Números uint32" em [`BASE-CEF.md`](../../docs/BASE-CEF.md). |
| `aetherius-server-main/skyrim-platform/src/tilted/ui_process/ProcessHandler.cpp` | idem | Isolamento dos iframes das views (HUD, loading, chargen, main) na página única do SP. Ver [`REVISAO-GEMINI-BASE-CEF-28-11.md`](../../docs/REVISAO-GEMINI-BASE-CEF-28-11.md). |
| `aetherius-client-main/client/meridian/SkyrimPlatform.ini` | `client/meridian/` no `aetherius-client` | `BackendName=tilted`: o CEF do próprio Skyrim Platform no lugar do Meridian. |
| `northstar-cef-renderer/CMakeLists.txt` | **não vai para o oficial** | Projeto avulso que compila só o renderer `SkyrimPlatformCEF.exe.hidden`, a partir do `aetherius-server` com a Northstar aplicada e da distribuição binária do CEF usada pelo SP. |

**Atenção:** a `SkyrimPlatformImpl.dll` **não** é recompilada. Uma tentativa anterior causou crash na inicialização (`BS::thread_pool<0>::submit_task`) e foi revertida. A repetição de teclas foi mitigada em `client/aetherius-host.js`. Não distribua nenhuma `SkyrimPlatformImpl*.dll` gerada localmente.

Build: fase 3 do [`INTEGRACAO.md`](../INTEGRACAO.md).
