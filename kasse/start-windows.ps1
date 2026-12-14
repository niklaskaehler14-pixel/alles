# Markt-Simulator starten: laedt das Spiel (falls noetig), startet einen lokalen Server auf freiem Port, oeffnet den Browser.
$ProgressPreference = "SilentlyContinue"
$ziel = "$env:USERPROFILE\Documents\MarktSimulator"
$zip = "$env:TEMP\markt.zip"
$vorhanden = Get-ChildItem $ziel -Directory -ErrorAction SilentlyContinue | Where-Object { Test-Path "$($_.FullName)\kasse\index.html" } | Select-Object -First 1
if ($env:MARKT_UPDATE -or -not $vorhanden) {
  Write-Host "1/3 Lade herunter (ca. 50 MB) ..."
  curl.exe -L -o $zip "https://github.com/niklaskaehler14-pixel/alles/archive/refs/heads/claude/zealous-newton-q7n3y7.zip"
  Write-Host "2/3 Entpacke ..."
  if (Test-Path $ziel) { Remove-Item $ziel -Recurse -Force }
  New-Item -ItemType Directory $ziel | Out-Null
  tar.exe -xf $zip -C $ziel
  $vorhanden = Get-ChildItem $ziel -Directory | Select-Object -First 1
} else { Write-Host "1/3 + 2/3 Spiel schon vorhanden." }
$root = $vorhanden.FullName + "\kasse"
$typen = @{ ".html"="text/html; charset=utf-8"; ".js"="text/javascript; charset=utf-8"; ".json"="application/json"; ".gltf"="model/gltf+json"; ".glb"="model/gltf-binary"; ".bin"="application/octet-stream"; ".jpg"="image/jpeg"; ".png"="image/png"; ".hdr"="application/octet-stream"; ".css"="text/css" }
$l = $null
foreach ($port in 47300..47320) {
  try { $t = New-Object System.Net.HttpListener; $t.Prefixes.Add("http://localhost:$port/"); $t.Start(); $l = $t; break } catch { }
}
if (-not $l) { Write-Host "Kein freier Port gefunden!" } else {
  $url = "http://localhost:$port/index.html"
  Write-Host "3/3 Spiel laeuft auf $url - dieses Fenster offen lassen!"
  Start-Process $url
  while ($l.IsListening) {
    $c = $l.GetContext()
    $p = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath).TrimStart("/")
    if ($p -eq "") { $p = "index.html" }
    $f = Join-Path $root $p
    if (Test-Path $f -PathType Leaf) {
      $b = [IO.File]::ReadAllBytes($f)
      $ty = $typen[[IO.Path]::GetExtension($f).ToLower()]
      if ($ty) { $c.Response.ContentType = $ty }
      $c.Response.ContentLength64 = $b.Length
      $c.Response.OutputStream.Write($b, 0, $b.Length)
    } else { $c.Response.StatusCode = 404 }
    $c.Response.Close()
  }
}
