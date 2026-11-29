# Signs only a staging directory. Private keys stay in the Windows certificate
# store/HSM; no PFX password is passed to a command line or written to a package.
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Root,
    [string]$CertificateThumbprint,
    [string]$SignToolPath = $env:AETHERIUS_SIGNTOOL_PATH,
    [uri]$TimestampUrl = 'http://timestamp.digicert.com'
)
$ErrorActionPreference = 'Stop'
$resolvedRoot = (Resolve-Path -LiteralPath $Root).Path
if (-not (Test-Path -LiteralPath $resolvedRoot -PathType Container)) { throw 'Root must be a staging directory' }
$binaries = @(Get-ChildItem -LiteralPath $resolvedRoot -Recurse -File | Where-Object {
    $_.Extension -in '.exe', '.dll' -or $_.Name -eq 'SkyrimPlatformCEF.exe.hidden'
})
if ($binaries.Count -eq 0) { throw 'No EXE/DLL found in staging directory' }

if ($CertificateThumbprint) {
    if ($CertificateThumbprint -notmatch '^[0-9a-fA-F]{40}$') { throw 'Invalid certificate thumbprint' }
    $certificate = Get-Item -LiteralPath "Cert:\CurrentUser\My\$CertificateThumbprint"
    if (-not $certificate.HasPrivateKey -or $certificate.NotAfter -le (Get-Date) -or $certificate.NotBefore -gt (Get-Date)) {
        throw 'Code signing certificate is not usable'
    }
    if ('1.3.6.1.5.5.7.3.3' -notin @($certificate.EnhancedKeyUsageList | ForEach-Object { $_.ObjectId.Value })) {
        throw 'Certificate lacks Code Signing EKU'
    }
}
if (-not $SignToolPath) { $SignToolPath = (Get-Command signtool.exe -ErrorAction Stop).Source }

foreach ($binary in $binaries) {
    # Preserve valid vendor signatures (CEF/ANGLE, etc.). Sign unsigned/invalid
    # artifacts only when a release identity was explicitly selected.
    $signature = Get-AuthenticodeSignature -LiteralPath $binary.FullName
    if ($signature.Status -ne 'Valid') {
        if (-not $CertificateThumbprint) {
            throw "Unsigned or untrusted release binary: $($binary.Name). Supply --sign-certificate with a trusted code signing identity."
        }
        & $SignToolPath sign /fd SHA256 /td SHA256 /tr $TimestampUrl.AbsoluteUri /s My /sha1 $CertificateThumbprint $binary.FullName
        if ($LASTEXITCODE -ne 0) { throw "Signing failed: $($binary.Name)" }
    }
    & $SignToolPath verify /pa /all $binary.FullName
    if ($LASTEXITCODE -ne 0) { throw "Authenticode verification failed: $($binary.Name)" }
    $verified = Get-AuthenticodeSignature -LiteralPath $binary.FullName
    if ($verified.Status -ne 'Valid') { throw "Untrusted signature: $($binary.Name)" }
}
Write-Output "Authenticode verified: $($binaries.Count) EXE/DLL files. Generate hashes and archives only after this step."
