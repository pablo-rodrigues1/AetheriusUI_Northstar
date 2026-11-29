#include "colorblind.h"
#include "colorblind_matrix.h"

#include <d3d11.h>
#include <d3dcompiler.h>
#include <wrl/client.h>

#include <nlohmann/json.hpp>

#pragma comment(lib, "d3dcompiler.lib")

// Aetherius (13/11): filtro de daltonismo. Fica no Present da swap chain porque:
// - pega a imagem final: mundo, ENB (perfil QUALIDADE) e a interface do CEF, que compõe
//   antes do fim do quadro (BeforeRendererEnd);
// - funciona igual no perfil PERFORMANCE, que não tem ENB.
// Nenhuma referência ao backbuffer sobrevive ao quadro (ResizeBuffers exige isso).

namespace Aetherius::Colorblind
{
    namespace
    {
        using Microsoft::WRL::ComPtr;
        using PresentFn = HRESULT(STDMETHODCALLTYPE*)(IDXGISwapChain*, UINT, UINT);

        PresentFn g_originalPresent = nullptr;
        std::array<float, 12> g_rows{};  // 3 float4 (linhas da matriz)
        bool g_failed = false;

        ComPtr<ID3D11Device> g_device;
        ComPtr<ID3D11VertexShader> g_vs;
        ComPtr<ID3D11PixelShader> g_ps;
        ComPtr<ID3D11Buffer> g_constants;
        ComPtr<ID3D11Texture2D> g_copy;
        ComPtr<ID3D11ShaderResourceView> g_copyView;
        UINT g_width = 0, g_height = 0;
        DXGI_FORMAT g_format = DXGI_FORMAT_UNKNOWN;

        constexpr char kShader[] = R"(
cbuffer Correction : register(b0) { float4 row0; float4 row1; float4 row2; };
Texture2D<float4> frame : register(t0);
void VS(uint id : SV_VertexID, out float4 pos : SV_Position)
{
    float2 uv = float2((id << 1) & 2, id & 2);
    pos = float4(uv * float2(2, -2) + float2(-1, 1), 0, 1);
}
float4 PS(float4 pos : SV_Position) : SV_Target
{
    float4 c = frame.Load(int3(pos.xy, 0));
    float3 o = float3(dot(row0.xyz, c.rgb), dot(row1.xyz, c.rgb), dot(row2.xyz, c.rgb));
    return float4(saturate(o), c.a);
}
)";

        DXGI_FORMAT ViewFormat(DXGI_FORMAT a_format)
        {
            switch (a_format) {
            case DXGI_FORMAT_R8G8B8A8_TYPELESS: return DXGI_FORMAT_R8G8B8A8_UNORM;
            case DXGI_FORMAT_B8G8R8A8_TYPELESS: return DXGI_FORMAT_B8G8R8A8_UNORM;
            case DXGI_FORMAT_R10G10B10A2_TYPELESS: return DXGI_FORMAT_R10G10B10A2_UNORM;
            case DXGI_FORMAT_R16G16B16A16_TYPELESS: return DXGI_FORMAT_R16G16B16A16_FLOAT;
            default: return a_format;
            }
        }

        bool Compile(const char* a_entry, const char* a_target, ComPtr<ID3DBlob>& a_out)
        {
            ComPtr<ID3DBlob> errors;
            const HRESULT hr = D3DCompile(kShader, sizeof(kShader) - 1, "AetheriusColorblind", nullptr, nullptr, a_entry, a_target,
                                          D3DCOMPILE_OPTIMIZATION_LEVEL3, 0, &a_out, &errors);
            if (FAILED(hr)) {
                spdlog::error("AetheriusUI: filtro de daltonismo — shader {} não compilou: {}", a_entry,
                              errors ? static_cast<const char*>(errors->GetBufferPointer()) : "sem detalhes");
                return false;
            }
            return true;
        }

        void Reset()
        {
            g_vs.Reset(); g_ps.Reset(); g_constants.Reset(); g_copy.Reset(); g_copyView.Reset(); g_device.Reset();
            g_width = g_height = 0; g_format = DXGI_FORMAT_UNKNOWN;
        }

        bool EnsurePipeline(ID3D11Device* a_device)
        {
            if (g_device.Get() == a_device && g_ps) return true;
            Reset();
            ComPtr<ID3DBlob> vs, ps;
            if (!Compile("VS", "vs_5_0", vs) || !Compile("PS", "ps_5_0", ps)) return false;
            if (FAILED(a_device->CreateVertexShader(vs->GetBufferPointer(), vs->GetBufferSize(), nullptr, &g_vs)) ||
                FAILED(a_device->CreatePixelShader(ps->GetBufferPointer(), ps->GetBufferSize(), nullptr, &g_ps)))
                return false;
            D3D11_BUFFER_DESC cb{};
            cb.ByteWidth = sizeof(g_rows);
            cb.Usage = D3D11_USAGE_IMMUTABLE;
            cb.BindFlags = D3D11_BIND_CONSTANT_BUFFER;
            D3D11_SUBRESOURCE_DATA init{ g_rows.data(), 0, 0 };
            if (FAILED(a_device->CreateBuffer(&cb, &init, &g_constants))) return false;
            g_device = a_device;
            return true;
        }

        bool EnsureCopy(ID3D11Device* a_device, const D3D11_TEXTURE2D_DESC& a_back)
        {
            if (g_copy && g_width == a_back.Width && g_height == a_back.Height && g_format == a_back.Format) return true;
            g_copy.Reset(); g_copyView.Reset();
            D3D11_TEXTURE2D_DESC desc = a_back;
            desc.MipLevels = 1;
            desc.ArraySize = 1;
            desc.Usage = D3D11_USAGE_DEFAULT;
            desc.BindFlags = D3D11_BIND_SHADER_RESOURCE;
            desc.CPUAccessFlags = 0;
            desc.MiscFlags = 0;
            if (FAILED(a_device->CreateTexture2D(&desc, nullptr, &g_copy))) return false;
            D3D11_SHADER_RESOURCE_VIEW_DESC view{};
            view.Format = ViewFormat(a_back.Format);
            view.ViewDimension = D3D11_SRV_DIMENSION_TEXTURE2D;
            view.Texture2D.MipLevels = 1;
            if (FAILED(a_device->CreateShaderResourceView(g_copy.Get(), &view, &g_copyView))) { g_copy.Reset(); return false; }
            g_width = a_back.Width; g_height = a_back.Height; g_format = a_back.Format;
            return true;
        }

        // Estado do pipeline que o passe muda; tudo volta como estava depois do Draw.
        struct StateBackup
        {
            ID3D11DeviceContext* ctx;
            ID3D11RenderTargetView* rtvs[D3D11_SIMULTANEOUS_RENDER_TARGET_COUNT]{};
            ID3D11DepthStencilView* dsv = nullptr;
            D3D11_VIEWPORT viewports[D3D11_VIEWPORT_AND_SCISSORRECT_OBJECT_COUNT_PER_PIPELINE]{};
            UINT viewportCount = D3D11_VIEWPORT_AND_SCISSORRECT_OBJECT_COUNT_PER_PIPELINE;
            ID3D11RasterizerState* rasterizer = nullptr;
            ID3D11BlendState* blend = nullptr;
            float blendFactor[4]{};
            UINT sampleMask = 0;
            ID3D11DepthStencilState* depth = nullptr;
            UINT stencilRef = 0;
            ID3D11InputLayout* layout = nullptr;
            D3D11_PRIMITIVE_TOPOLOGY topology = D3D11_PRIMITIVE_TOPOLOGY_UNDEFINED;
            ID3D11VertexShader* vs = nullptr;
            ID3D11PixelShader* ps = nullptr;
            ID3D11GeometryShader* gs = nullptr;
            ID3D11HullShader* hs = nullptr;
            ID3D11DomainShader* ds = nullptr;
            ID3D11ShaderResourceView* srv = nullptr;
            ID3D11Buffer* cb = nullptr;

            explicit StateBackup(ID3D11DeviceContext* a_ctx) : ctx(a_ctx)
            {
                ctx->OMGetRenderTargets(D3D11_SIMULTANEOUS_RENDER_TARGET_COUNT, rtvs, &dsv);
                ctx->RSGetViewports(&viewportCount, viewports);
                ctx->RSGetState(&rasterizer);
                ctx->OMGetBlendState(&blend, blendFactor, &sampleMask);
                ctx->OMGetDepthStencilState(&depth, &stencilRef);
                ctx->IAGetInputLayout(&layout);
                ctx->IAGetPrimitiveTopology(&topology);
                ctx->VSGetShader(&vs, nullptr, nullptr);
                ctx->PSGetShader(&ps, nullptr, nullptr);
                ctx->GSGetShader(&gs, nullptr, nullptr);
                ctx->HSGetShader(&hs, nullptr, nullptr);
                ctx->DSGetShader(&ds, nullptr, nullptr);
                ctx->PSGetShaderResources(0, 1, &srv);
                ctx->PSGetConstantBuffers(0, 1, &cb);
            }

            ~StateBackup()
            {
                ctx->OMSetRenderTargets(D3D11_SIMULTANEOUS_RENDER_TARGET_COUNT, rtvs, dsv);
                ctx->RSSetViewports(viewportCount, viewports);
                ctx->RSSetState(rasterizer);
                ctx->OMSetBlendState(blend, blendFactor, sampleMask);
                ctx->OMSetDepthStencilState(depth, stencilRef);
                ctx->IASetInputLayout(layout);
                ctx->IASetPrimitiveTopology(topology);
                ctx->VSSetShader(vs, nullptr, 0);
                ctx->PSSetShader(ps, nullptr, 0);
                ctx->GSSetShader(gs, nullptr, 0);
                ctx->HSSetShader(hs, nullptr, 0);
                ctx->DSSetShader(ds, nullptr, 0);
                ctx->PSSetShaderResources(0, 1, &srv);
                ctx->PSSetConstantBuffers(0, 1, &cb);
                for (auto* p : rtvs) if (p) p->Release();
                for (IUnknown* p : std::initializer_list<IUnknown*>{ dsv, rasterizer, blend, depth, layout, vs, ps, gs, hs, ds, srv, cb })
                    if (p) p->Release();
            }
        };

        void Apply(IDXGISwapChain* a_swapChain)
        {
            ComPtr<ID3D11Texture2D> back;
            if (FAILED(a_swapChain->GetBuffer(0, IID_PPV_ARGS(&back)))) return;
            D3D11_TEXTURE2D_DESC desc{};
            back->GetDesc(&desc);
            if (desc.SampleDesc.Count != 1) return;  // backbuffer com MSAA: CopyResource não serve
            ComPtr<ID3D11Device> device;
            back->GetDevice(&device);
            ComPtr<ID3D11DeviceContext> ctx;
            device->GetImmediateContext(&ctx);
            if (!EnsurePipeline(device.Get()) || !EnsureCopy(device.Get(), desc)) {
                g_failed = true;
                spdlog::error("AetheriusUI: filtro de daltonismo desligado (falha ao criar recursos do D3D11, formato {})", static_cast<int>(desc.Format));
                return;
            }
            D3D11_RENDER_TARGET_VIEW_DESC rtvDesc{};
            rtvDesc.Format = ViewFormat(desc.Format);
            rtvDesc.ViewDimension = D3D11_RTV_DIMENSION_TEXTURE2D;
            ComPtr<ID3D11RenderTargetView> rtv;
            if (FAILED(device->CreateRenderTargetView(back.Get(), &rtvDesc, &rtv))) return;

            ctx->CopyResource(g_copy.Get(), back.Get());
            StateBackup backup(ctx.Get());
            ID3D11RenderTargetView* target = rtv.Get();
            ctx->OMSetRenderTargets(1, &target, nullptr);
            const D3D11_VIEWPORT viewport{ 0.0F, 0.0F, static_cast<float>(desc.Width), static_cast<float>(desc.Height), 0.0F, 1.0F };
            ctx->RSSetViewports(1, &viewport);
            ctx->RSSetState(nullptr);
            ctx->OMSetBlendState(nullptr, nullptr, 0xFFFFFFFF);
            ctx->OMSetDepthStencilState(nullptr, 0);
            ctx->IASetInputLayout(nullptr);
            ctx->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
            ctx->VSSetShader(g_vs.Get(), nullptr, 0);
            ctx->PSSetShader(g_ps.Get(), nullptr, 0);
            ctx->GSSetShader(nullptr, nullptr, 0);
            ctx->HSSetShader(nullptr, nullptr, 0);
            ctx->DSSetShader(nullptr, nullptr, 0);
            ID3D11ShaderResourceView* source = g_copyView.Get();
            ctx->PSSetShaderResources(0, 1, &source);
            ID3D11Buffer* constants = g_constants.Get();
            ctx->PSSetConstantBuffers(0, 1, &constants);
            ctx->Draw(3, 0);
        }

        HRESULT STDMETHODCALLTYPE PresentDetour(IDXGISwapChain* a_swapChain, UINT a_sync, UINT a_flags)
        {
            if (!g_failed && !(a_flags & DXGI_PRESENT_TEST)) Apply(a_swapChain);
            return g_originalPresent(a_swapChain, a_sync, a_flags);
        }

        struct Settings
        {
            Mode mode = Mode::Off;
            float strength = 1.0F;
        };

        Settings ReadSettings()
        {
            Settings settings;
            char buffer[512]{};
            const DWORD length = GetEnvironmentVariableA("AETHERIUS_ACCESSIBILITY", buffer, sizeof(buffer));
            if (length == 0 || length >= sizeof(buffer)) return settings;
            try {
                const auto json = nlohmann::json::parse(std::string(buffer, length));
                if (json.contains("colorblind") && json["colorblind"].is_string())
                    settings.mode = ParseMode(json["colorblind"].get<std::string>());
                if (json.contains("strength") && json["strength"].is_number()) {
                    const double value = json["strength"].get<double>();
                    if (value >= 0 && value <= 100) settings.strength = static_cast<float>(value / 100.0);
                }
            } catch (...) {
                spdlog::warn("AetheriusUI: AETHERIUS_ACCESSIBILITY inválido, acessibilidade no padrão");
            }
            return settings;
        }
    }

    void Install()
    {
        const auto settings = ReadSettings();
        if (settings.mode == Mode::Off || settings.strength <= 0.0F) {
            spdlog::info("AetheriusUI: filtro de daltonismo desligado");
            return;
        }
        if (g_originalPresent) return;
        const auto* window = RE::BSGraphics::Renderer::GetCurrentRenderWindow();
        auto* swapChain = window ? reinterpret_cast<IDXGISwapChain*>(window->swapChain) : nullptr;
        if (!swapChain) {
            spdlog::error("AetheriusUI: filtro de daltonismo sem swap chain do jogo");
            return;
        }
        const Mat3 m = CorrectionMatrix(settings.mode, settings.strength);
        g_rows = { m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0 };

        auto** vtable = *reinterpret_cast<void***>(swapChain);
        DWORD protect = 0;
        if (!VirtualProtect(&vtable[8], sizeof(void*), PAGE_EXECUTE_READWRITE, &protect)) {
            spdlog::error("AetheriusUI: filtro de daltonismo — VirtualProtect falhou");
            return;
        }
        g_originalPresent = reinterpret_cast<PresentFn>(vtable[8]);
        vtable[8] = reinterpret_cast<void*>(&PresentDetour);
        VirtualProtect(&vtable[8], sizeof(void*), protect, &protect);
        spdlog::info("AetheriusUI: filtro de daltonismo {} ({}%) ligado", ModeName(settings.mode), static_cast<int>(settings.strength * 100.0F + 0.5F));
    }
}
