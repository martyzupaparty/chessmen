# Builds the Chrome Web Store upload file: dist\chess-review-<version>.zip
# It also puts the same files, unzipped, in dist\chess-review (for "Load unpacked" in Chrome).
# Run it from this folder with:
#   powershell -ExecutionPolicy Bypass -File build-extension.ps1
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem

$manifest = Get-Content manifest.json -Raw | ConvertFrom-Json
$version = $manifest.version

# Only what the extension uses: not the start scripts, the notes or anything else in this folder.
$files = @(
  'manifest.json', 'background.js', 'chesscom.js',
  'index.html', 'fileproto.js', 'app.js', 'core.js', 'pgn.js', 'grading.js', 'srs.js', 'style.css', 'openings.js',
  'lib/chess.js', 'lib/stockfish-18-lite-single.js', 'lib/stockfish-18-lite-single.wasm',
  'LICENSE.txt', 'THIRD-PARTY-NOTICES.txt'
)
$files += Get-ChildItem lib\pieces\*.svg | ForEach-Object { "lib/pieces/$($_.Name)" }
$files += Get-ChildItem icons\*.png | ForEach-Object { "icons/$($_.Name)" }

# Every file the manifest names must be in the package.
$named = @($manifest.background.service_worker) + $manifest.content_scripts.js +
  $manifest.icons.PSObject.Properties.Value + $manifest.action.default_icon.PSObject.Properties.Value +
  $manifest.web_accessible_resources.resources
$missing = @($named | Where-Object { $_ -notin $files }) + @($files | Where-Object { -not (Test-Path $_) })
# So must every module a packaged script imports (import ... from './core.js').
foreach ($f in $files | Where-Object { $_ -like '*.js' -and (Test-Path $_) }) {
  foreach ($m in [regex]::Matches((Get-Content $f -Raw), "\bfrom\s*['""](\.{1,2}/[^'""]+)['""]")) {
    $target = [IO.Path]::GetFullPath([IO.Path]::Combine($PSScriptRoot, (Split-Path $f), $m.Groups[1].Value))
    $rel = $target.Substring($PSScriptRoot.Length + 1).Replace('\', '/')
    if ($rel -notin $files) { $missing += "$rel (imported by $f)" }
  }
}
if ($missing) { throw "Missing from the package: $($missing -join ', ')" }

New-Item -ItemType Directory -Force dist | Out-Null
$zipPath = Join-Path $PSScriptRoot "dist\chess-review-$version.zip"
$dir = Join-Path $PSScriptRoot 'dist\chess-review'
if (Test-Path $zipPath) { Remove-Item $zipPath }
if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }

# Zip entries use forward slashes (Compress-Archive in Windows PowerShell writes backslashes).
$zip = [System.IO.Compression.ZipFile]::Open($zipPath, 'Create')
try {
  foreach ($f in $files) {
    $src = Join-Path $PSScriptRoot $f
    [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $src, $f, 'Optimal')
    $dest = Join-Path $dir $f
    New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
    Copy-Item $src $dest
  }
} finally { $zip.Dispose() }

$size = (Get-Item $zipPath).Length / 1MB
"Built dist\chess-review-$version.zip ({0:N1} MB, {1} files)" -f $size, $files.Count
"Unpacked copy for testing: dist\chess-review"
