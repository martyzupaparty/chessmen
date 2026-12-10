# Tiny local web server for chessmen: chess review, for PCs without Python (uses only Windows PowerShell).
# Start chessmen.bat runs this automatically when Python isn't installed.
param([int]$Port = 8642, [switch]$NoBrowser)

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
# Same address as serve.py: the browser keeps saved data (trainer cards, analyses) per address,
# so both servers must use the same one or the data seems to vanish when switching between them.
$url = "http://127.0.0.1:$Port/"
$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'; '.wasm' = 'application/wasm'; '.svg' = 'image/svg+xml'
  '.mp3' = 'audio/mpeg'; '.json' = 'application/json'; '.png' = 'image/png'; '.txt' = 'text/plain; charset=utf-8'
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($url)
try { $listener.Start() }
catch {
  Write-Host "Port $Port is busy - chessmen is probably already running. Opening $url"
  if (-not $NoBrowser) { Start-Process $url }
  exit 0
}
Write-Host "chessmen: chess review is running at $url"
Write-Host "Keep this window open while you use it. Close it to stop."
if (-not $NoBrowser) { Start-Process $url }

$sep = [IO.Path]::DirectorySeparatorChar
while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $res = $ctx.Response
  try {
    $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
    if ($rel -eq '') { $rel = 'index.html' }
    $full = [IO.Path]::GetFullPath((Join-Path $root $rel))
    # only serve files inside this folder
    if ($full.StartsWith($root + $sep, [StringComparison]::OrdinalIgnoreCase) -and [IO.File]::Exists($full)) {
      $res.Headers.Add('Cache-Control', 'no-cache')
      # Last-Modified lets the browser reuse its copy (e.g. the 7 MB engine) when the file is unchanged
      $mod = [IO.File]::GetLastWriteTimeUtc($full)
      $mod = $mod.AddTicks(-($mod.Ticks % [TimeSpan]::TicksPerSecond)) # HTTP dates have whole seconds
      $res.Headers.Add('Last-Modified', $mod.ToString('r'))
      $since = [DateTime]::MinValue
      $ims = $ctx.Request.Headers['If-Modified-Since']
      if ($ims -and [DateTime]::TryParse($ims, [Globalization.CultureInfo]::InvariantCulture,
          [Globalization.DateTimeStyles]'AdjustToUniversal, AssumeUniversal', [ref]$since) -and $mod -le $since) {
        $res.StatusCode = 304
      } else {
        $bytes = [IO.File]::ReadAllBytes($full)
        $type = $mime[[IO.Path]::GetExtension($full).ToLower()]
        if (-not $type) { $type = 'application/octet-stream' }
        $res.ContentType = $type
        $res.ContentLength64 = $bytes.Length
        $res.OutputStream.Write($bytes, 0, $bytes.Length)
      }
    } else { $res.StatusCode = 404 }
  } catch { try { $res.StatusCode = 500 } catch {} }
  finally { $res.Close() }
}
