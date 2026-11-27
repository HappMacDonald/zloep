$root = $PSScriptRoot; $port = 8080
$mime = @{ '.html'='text/html'; '.js'='text/javascript'; '.css'='text/css'; '.json'='application/json'; '.webp'='image/webp'; '.png'='image/png'; '.txt'='text/plain' }
$l = New-Object System.Net.HttpListener
$l.Prefixes.Add("http://localhost:$port/")
$l.Start(); "Serving $root on http://localhost:$port/  (Ctrl+C to stop)"
while ($l.IsListening) {
  $c = $l.GetContext()
  $rel = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath.TrimStart('/'))
  if ($rel -eq '') { $rel = 'index.html' }
  $p = Join-Path $root $rel
  $status = 404
  if (($rel -notmatch '\.\.') -and (Test-Path -LiteralPath $p -PathType Leaf)) {
    $f = Get-Item -LiteralPath $p
    if (($f.Extension -ieq '.ps1') -or ($rel -match '(^|/)\.')) { $status = 403 }
    else {
      $ext = $f.Extension.ToLower()
      $c.Response.ContentType = $(if ($mime[$ext]) { $mime[$ext] } else { 'application/octet-stream' })
      $c.Response.Headers.Add('Cache-Control','no-store')
      $b = [IO.File]::ReadAllBytes($f.FullName)
      $c.Response.ContentLength64 = $b.Length
      $c.Response.OutputStream.Write($b,0,$b.Length)
      $status = 200
    }
  }
  if ($status -ne 200) { $c.Response.StatusCode = $status }
  $c.Response.Close()
}
