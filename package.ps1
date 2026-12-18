# Packs ASPM Bridge for the Chrome Web Store.
#
# Two versions (see notes/compatibility.md):
#   private = "version" in manifest.json, bumped on every change; what an unpacked (local) load uses
#   public  = PUBLIC_VERSION, what the Web Store shows; bumped only for a Web Store upload
#
# Output: dist\aspm-bridge-<public>-webstore.zip
#   manifest.json carries the public version; background.js gets both in its BUILD constant,
#   so the app still compares by private version and its warnings name Web Store versions.
#
# Run from Git Bash: powershell -NoProfile -ExecutionPolicy Bypass -File package.ps1
$ErrorActionPreference = "Stop"
$Root = $PSScriptRoot
$Dist = Join-Path $Root "dist"
$Stage = Join-Path $Dist "webstore"
$Utf8 = New-Object Text.UTF8Encoding $false

$ManifestText = [IO.File]::ReadAllText((Join-Path $Root "manifest.json"))
$PrivateVersion = ($ManifestText | ConvertFrom-Json).version
$PublicVersion = "$(Get-Content (Join-Path $Root "PUBLIC_VERSION") -Raw)".Trim()
if ($PublicVersion -notmatch '^\d+\.\d+\.\d+$') {
    throw "PUBLIC_VERSION is '$PublicVersion'. Put the version for the next Web Store upload there (x.y.z): one step above the version the Developer Dashboard shows for ASPM Bridge."
}
Write-Host "ASPM Bridge $PrivateVersion (private), $PublicVersion (public)"

if (Test-Path $Stage) { Remove-Item $Stage -Recurse -Force }
New-Item -ItemType Directory -Force (Join-Path $Stage "icons") | Out-Null

# manifest.json: only the version changes (keep the formatting)
$manifest = [regex]::Replace($ManifestText, '"version"\s*:\s*"[^"]*"', "`"version`": `"$PublicVersion`"", 1)
[IO.File]::WriteAllText((Join-Path $Stage "manifest.json"), $manifest, $Utf8)

# background.js: stamp both versions into BUILD
$Marker = "const BUILD = { version: null, publicVersion: null };"
$bg = [IO.File]::ReadAllText((Join-Path $Root "background.js"))
if (-not $bg.Contains($Marker)) { throw "background.js no longer contains: $Marker" }
$bg = $bg.Replace($Marker, "const BUILD = { version: '$PrivateVersion', publicVersion: '$PublicVersion' };")
[IO.File]::WriteAllText((Join-Path $Stage "background.js"), $bg, $Utf8)

Copy-Item (Join-Path $Root "popup.html"), (Join-Path $Root "popup.js") $Stage
Copy-Item (Join-Path $Root "icons\*.png") (Join-Path $Stage "icons")

# Zip with '/' separators (ZipFile.CreateFromDirectory writes '\' on Windows PowerShell 5.1)
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$Zip = Join-Path $Dist "aspm-bridge-$PublicVersion-webstore.zip"
if (Test-Path $Zip) { Remove-Item $Zip -Force }
$base = (Resolve-Path $Stage).Path.TrimEnd('\') + '\'
$archive = [IO.Compression.ZipFile]::Open($Zip, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($file in Get-ChildItem $Stage -Recurse -File) {
        $name = $file.FullName.Substring($base.Length).Replace('\', '/')
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, $name, [IO.Compression.CompressionLevel]::Optimal) | Out-Null
    }
} finally {
    $archive.Dispose()
}
Remove-Item $Stage -Recurse -Force
Write-Host "OK: $Zip"
