#include "ProcessHandler.h"

ProcessHandler::ProcessHandler() noexcept
  : OverlayRenderProcessHandler("skyrimPlatform")
{
}

void ProcessHandler::OnContextCreated(CefRefPtr<CefBrowser> browser,
                                      CefRefPtr<CefFrame> frame,
                                      CefRefPtr<CefV8Context> context)
{
  if (!frame->IsMain())
    return;

  OverlayRenderProcessHandler::OnContextCreated(browser, frame, context);

  m_pCoreObject->SetValue(
    "isolatedFrames", CefV8Value::CreateBool(true),
    static_cast<cef_v8_propertyattribute_t>(V8_PROPERTY_ATTRIBUTE_READONLY |
                                          V8_PROPERTY_ATTRIBUTE_DONTDELETE));
  m_pCoreObject->SetValue(
    "sendMessage",
    CefV8Value::CreateFunction("sendMessage", m_pOverlayHandler),
    V8_PROPERTY_ATTRIBUTE_NONE);
}

void ProcessHandler::OnContextReleased(CefRefPtr<CefBrowser> browser,
                                       CefRefPtr<CefFrame> frame,
                                       CefRefPtr<CefV8Context> context)
{
  if (!frame->IsMain())
    return;

  OverlayRenderProcessHandler::OnContextReleased(browser, frame, context);
}
