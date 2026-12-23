# Hand Board - serveur local de secours (Windows, sans installation), si HandBoard.exe est bloque.
# Il sert le dossier "app" sur http://localhost:8765 (adresse sure : le navigateur autorise la
# webcam) et ouvre Edge ; les cours (dossier du depot telecharge) sont servis sous /cours/.
# Rien ne sort du PC. Lance par HandBoard-secours.bat.
param([int]$Port = 8765)
$ErrorActionPreference = 'Stop'
$root = Join-Path (Split-Path -Parent $PSScriptRoot) 'app'
if (-not (Test-Path (Join-Path $root 'index.html'))) { Write-Host "Dossier app introuvable : $root"; Read-Host 'Entree pour fermer'; exit 1 }
$root = [IO.Path]::GetFullPath($root)
# the course folder (the downloaded repository: it holds interactive_projector and lectures) is served under /cours/
$courses = [IO.Path]::GetFullPath((Join-Path $root '..\..'))
if (-not (Test-Path (Join-Path $courses 'lectures') -PathType Container)) { $courses = $null }
$types = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json'; '.webmanifest' = 'application/manifest+json'
  '.wasm' = 'application/wasm'; '.task' = 'application/octet-stream'; '.svg' = 'image/svg+xml'; '.png' = 'image/png'
  '.jpg' = 'image/jpeg'; '.ico' = 'image/x-icon'; '.pdf' = 'application/pdf'; '.txt' = 'text/plain; charset=utf-8'
  '.jpeg' = 'image/jpeg'; '.webp' = 'image/webp'; '.gif' = 'image/gif'; '.woff2' = 'font/woff2'; '.xml' = 'application/xml'; '.xsl' = 'application/xml'
}
$url = "http://localhost:$Port/"

function Open-Board {
  $edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
            "$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") |
    Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
  try {
    if ($edge) { Start-Process $edge "--app=$url --start-maximized" } else { Start-Process $url }
  } catch { Write-Host "Ouvrez $url dans Edge ou Chrome." }
}

# already running?
try {
  $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 ($url + 'handboard-ping')
  if ($r.Content -eq 'handboard') { Open-Board; exit 0 }
} catch { }

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($url)
try { $listener.Start() } catch {
  Write-Host "Impossible d'ouvrir $url : $($_.Exception.Message)"
  Read-Host 'Entree pour fermer'; exit 1
}
Write-Host '=============================================================='
Write-Host "  Hand Board - ouvert sur $url"
if ($courses) { Write-Host "  Vos cours : ${url}cours/  (ou Fichier > Mes cours)" }
Write-Host '  Laissez cette fenetre ouverte pendant le cours.'
Write-Host '  Fermez-la pour arreter Hand Board.'
Write-Host '=============================================================='
Open-Board

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $res = $ctx.Response
  try {
    $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath)
    if ($path -eq '/handboard-ping') {
      $b = [Text.Encoding]::UTF8.GetBytes('handboard')
      $res.ContentType = 'text/plain; charset=utf-8'
      $res.OutputStream.Write($b, 0, $b.Length)
    } elseif ($path -eq '/cours') {
      $res.StatusCode = 301
      $res.RedirectLocation = '/cours/'
    } else {
      $base = $root
      if ($path.StartsWith('/cours/')) {
        $base = $courses
        $path = $path.Substring(6)
      }
      if ($path.EndsWith('/')) { $path += 'index.html' }
      $file = $null
      if ($base) { $file = [IO.Path]::GetFullPath((Join-Path $base ($path.TrimStart('/') -replace '/', [IO.Path]::DirectorySeparatorChar))) }
      if (-not $file -or -not $file.StartsWith($base) -or -not (Test-Path -LiteralPath $file -PathType Leaf)) {
        $res.StatusCode = 404
      } else {
        $ext = [IO.Path]::GetExtension($file).ToLower()
        if ($types.ContainsKey($ext)) { $res.ContentType = $types[$ext] } else { $res.ContentType = 'application/octet-stream' }
        $res.Headers.Add('Cache-Control', 'no-cache')
        $fs = [IO.File]::OpenRead($file)
        try { $res.ContentLength64 = $fs.Length; $fs.CopyTo($res.OutputStream) } finally { $fs.Close() }
      }
    }
  } catch {
    try { $res.StatusCode = 500 } catch { }
  } finally {
    try { $res.Close() } catch { }
  }
}
