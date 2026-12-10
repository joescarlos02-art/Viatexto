param(
  [string]$StartPath = "/?mode=offline",
  [int]$StartPort = 4173
)

$ErrorActionPreference = "Stop"
$RootDir = [System.IO.Path]::GetFullPath($PSScriptRoot)

# Encerra instancias anteriores do Via_texto offline antes de abrir a versao atual
try {
  Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    ($_.Name -eq "node.exe" -or $_.Name -eq "powershell.exe") -and
    $_.ProcessId -ne $PID -and
    ($_.CommandLine -like "*iniciar-viatexto.mjs*" -or $_.CommandLine -like "*iniciar-powershell.ps1*")
  } | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Milliseconds 250
} catch {
  # ignore
}

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".mjs"  = "application/javascript; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".svg"  = "image/svg+xml"
  ".png"  = "image/png"
  ".jpg"  = "image/jpeg"
  ".jpeg" = "image/jpeg"
  ".webp" = "image/webp"
  ".woff" = "font/woff"
  ".woff2"= "font/woff2"
  ".ttf"  = "font/ttf"
  ".ico"  = "image/x-icon"
  ".txt"  = "text/plain; charset=utf-8"
}

$Listener = $null
$Port = $StartPort

for ($i = 0; $i -lt 20; $i++) {
  $TryListener = New-Object System.Net.HttpListener
  $TryListener.Prefixes.Add("http://127.0.0.1:$Port/")
  try {
    $TryListener.Start()
    $Listener = $TryListener
    break
  } catch {
    $TryListener.Close()
    $Port++
  }
}

if ($null -eq $Listener) {
  Write-Host "[Via_texto] Nao foi possivel abrir uma porta local disponivel." -ForegroundColor Red
  exit 1
}

$Url = "http://127.0.0.1:$Port$StartPath"
Write-Host ""
Write-Host "=============================================================="
Write-Host "  Via_texto - Execucao Offline de Pendrive (Windows Nativo)"
Write-Host "  Endereco local: $Url"
Write-Host "  100% sem internet e sem instalar programas."
Write-Host "  Mantenha esta janela aberta durante a apresentacao."
Write-Host "  Pressione Ctrl+C para encerrar."
Write-Host "=============================================================="
Write-Host ""

Start-Process $Url

$ShouldStop = $false
try {
  while ($Listener.IsListening -and -not $ShouldStop) {
    $Context = $Listener.GetContext()
    $Req = $Context.Request
    $Res = $Context.Response

    try {
      $RawPath = [System.Uri]::UnescapeDataString($Req.Url.AbsolutePath)

      if ($RawPath -eq "/api/local-shutdown" -and $Req.HttpMethod -eq "POST") {
        $OriginHeader = $Req.Headers["Origin"]
        $TakeoverHeader = $Req.Headers["X-ViaTexto-Takeover"]
        if ([string]::IsNullOrEmpty($OriginHeader) -and $TakeoverHeader -eq "1") {
          $OkBytes = [System.Text.Encoding]::UTF8.GetBytes('{"ok":true,"stopping":true}')
          $Res.StatusCode = 200
          $Res.ContentType = "application/json; charset=utf-8"
          $Res.ContentLength64 = $OkBytes.Length
          $Res.OutputStream.Write($OkBytes, 0, $OkBytes.Length)
          $Res.OutputStream.Close()
          $ShouldStop = $true
          continue
        }
        $Res.StatusCode = 403
        $Res.OutputStream.Close()
        continue
      }

      if ($RawPath -eq "/api/plans") {
        $PlansFile = [System.IO.Path]::Combine($RootDir, "plans-catalog.json")
        if ([System.IO.File]::Exists($PlansFile)) {
          $Bytes = [System.IO.File]::ReadAllBytes($PlansFile)
          $Res.ContentType = "application/json; charset=utf-8"
          $Res.Headers["Cache-Control"] = "no-store"
          $Res.ContentLength64 = $Bytes.Length
          $Res.OutputStream.Write($Bytes, 0, $Bytes.Length)
          $Res.OutputStream.Close()
          continue
        }
      }

      $RelPath = if ($RawPath -eq "/") { "index.html" } else { $RawPath.TrimStart("/") }
      $RelPath = $RelPath -replace "/", [System.IO.Path]::DirectorySeparatorChar
      $TargetPath = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($RootDir, $RelPath))

      $RootWithSep = $RootDir.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
      if ($TargetPath -ne $RootDir -and -not $TargetPath.StartsWith($RootWithSep, [System.StringComparison]::OrdinalIgnoreCase)) {
        $Res.StatusCode = 403
        $Res.OutputStream.Close()
        continue
      }

      if (-not [System.IO.File]::Exists($TargetPath)) {
        $TargetPath = [System.IO.Path]::Combine($RootDir, "index.html")
      }

      if (-not [System.IO.File]::Exists($TargetPath)) {
        $Res.StatusCode = 404
        $Res.OutputStream.Close()
        continue
      }

      $Ext = [System.IO.Path]::GetExtension($TargetPath).ToLowerInvariant()
      $ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
      $Bytes = [System.IO.File]::ReadAllBytes($TargetPath)
      $Res.ContentType = $ContentType
      $Res.ContentLength64 = $Bytes.Length
      $Res.OutputStream.Write($Bytes, 0, $Bytes.Length)
      $Res.OutputStream.Close()
    } catch {
      try {
        $Res.StatusCode = 500
        $Res.OutputStream.Close()
      } catch {
        # ignore
      }
    }
  }
} finally {
  $Listener.Stop()
  $Listener.Close()
}
