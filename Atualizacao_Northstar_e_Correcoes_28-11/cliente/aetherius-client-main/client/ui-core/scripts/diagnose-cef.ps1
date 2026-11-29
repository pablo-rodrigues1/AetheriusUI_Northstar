# Read-only support/launcher probe. Pass the PHYSICAL winning MO2 mod directory
# (Data root), not Skyrim's Data outside USVFS. Does not execute the subprocess.
[CmdletBinding()]
param([Parameter(Mandatory = $true)][string]$DataRoot, [int]$LookBackMinutes = 30)
$ErrorActionPreference = 'Stop'
$subprocess = Join-Path $DataRoot 'Platform\Distribution\RuntimeDependencies\SkyrimPlatformCEF.exe.hidden'
if (-not (Test-Path -LiteralPath $subprocess -PathType Leaf)) {
    [pscustomobject]@{ status = 'missing'; message = 'O componente da interface SkyrimPlatformCEF.exe.hidden esta ausente. Repare a instalacao pelo launcher.' } | ConvertTo-Json -Compress
    exit 2
}
$signature = Get-AuthenticodeSignature -LiteralPath $subprocess
$sac = $null
try { $sac = (Get-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy' -Name VerifiedAndReputablePolicyState).VerifiedAndReputablePolicyState } catch { }
$eventsAvailable = $true
$blocks = @()
try {
    $events = @(Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-CodeIntegrity/Operational'; Id = 3077; StartTime = (Get-Date).AddMinutes(-[Math]::Abs($LookBackMinutes)) } -ErrorAction Stop)
    # Restrict output to event IDs/time. Never return arbitrary event messages,
    # launch arguments, environment, tokens or unrelated application paths.
    $blocks = @($events | Where-Object { $_.ToXml() -match '(?i)SkyrimPlatformCEF\.exe\.hidden' } | ForEach-Object { @{ id = $_.Id; time = $_.TimeCreated.ToUniversalTime().ToString('o') } })
} catch {
    if ($_.FullyQualifiedErrorId -notlike 'NoMatchingEventsFound*') { $eventsAvailable = $false }
}
$blocked = $blocks.Count -gt 0
$risk = $sac -eq 1 -and $signature.Status -ne 'Valid'
$status = if ($blocked) { 'code-integrity-block-observed' } elseif ($risk) { 'unsigned-with-smart-app-control' } else { 'no-block-observed' }
$message = if ($blocked -or $risk) {
    'O Windows pode estar bloqueando o componente da interface. Confira Seguranca do Windows > Controle de aplicativos e do navegador > Controle de Aplicativos Inteligente e envie este diagnostico a staff. Exclusoes do antivirus nao liberam esse controle. Aguarde o pacote assinado; modo de GPU por software nao libera um executavel bloqueado.'
} else {
    'Nenhum bloqueio recente identificado. Isso nao comprova que o CEF funciona: se houve crash, envie o crash log e o cef.log a staff.'
}
[pscustomobject]@{ status = $status; signature = [string]$signature.Status; smartAppControlState = $sac; codeIntegrityEventsReadable = $eventsAvailable; blocks = $blocks; message = $message } | ConvertTo-Json -Depth 4 -Compress
if ($blocked -or $risk) { exit 3 }
exit 0
