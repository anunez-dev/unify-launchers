@echo off
if not exist "%~dp0instalar.ps1" (
  echo Extrae antes todo el ZIP y vuelve a abrir este archivo.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalar.ps1"
if errorlevel 1 (
  echo.
  pause
  exit /b 1
)
echo.
choice /c SN /m "Hay que reiniciar Steam. Reiniciarlo ahora"
if errorlevel 2 exit /b 0
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0reiniciar-steam.ps1"
echo.
pause
