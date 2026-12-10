@echo off
chcp 65001 >nul
title Via_texto - Apresentacao Offline (Pendrive)
cd /d "%~dp0"

echo Encerrando versoes anteriores do Via_texto (se houver)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq 'node.exe' -or $_.Name -eq 'powershell.exe') -and $_.ProcessId -ne $PID -and ($_.CommandLine -like '*iniciar-viatexto.mjs*' -or $_.CommandLine -like '*iniciar-powershell.ps1*') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>nul

where node >nul 2>nul
if %errorlevel% equ 0 (
  echo Iniciando a versao mais recente da Apresentacao Via_texto (100%% offline)...
  node "%~dp0iniciar-viatexto.mjs" --apresentacao
  if %errorlevel% neq 0 pause
  exit /b %errorlevel%
)

echo Node.js nao detectado. Iniciando Apresentacao via servidor nativo do Windows...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0iniciar-powershell.ps1" -StartPath "/apresentacao?mode=offline"
if %errorlevel% neq 0 pause
exit /b %errorlevel%
