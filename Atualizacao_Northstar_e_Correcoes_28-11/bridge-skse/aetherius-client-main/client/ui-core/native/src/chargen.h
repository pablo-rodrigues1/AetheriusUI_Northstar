#pragma once


#include <string>

namespace Aetherius::Chargen
{
    bool IsActive();
    void OnReady();
    void OnMessage(const char* payload);
    // Nome do personagem no site, vindo do pacote de sessão da UI ("" = sem nome fixo).
    void SetFixedName(std::string name);
    // Reset de aparência (17/11): o cliente avisa se dá para cancelar (o personagem já tem aparência no servidor).
    void SetCancelable(bool value);
    void Open();
    void Close(bool menuClosing = false);
    void OnMessageBoxOpened();
    void OnMessageBoxClosed();
    void InstallCameraHook();
}
