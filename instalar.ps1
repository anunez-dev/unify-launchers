# Copia el plugin a Millennium y guarda antes los accesos actuales de Steam. No cambia nada mas.
# Con -Quitar borra el plugin y la sesion de Epic y la clave guardadas (antes, usa su boton Quitar juegos para retirar los juegos).
param([switch]$Quitar)
$ErrorActionPreference = 'Stop'
$steam = (Get-ItemProperty 'HKCU:\Software\Valve\Steam').SteamPath.Replace('/', '\')
$target = Join-Path $steam 'millennium\plugins\unify-launchers.star'
# El nombre anterior: con los dos archivos, el plugin estaria dos veces.
$old = Join-Path $steam 'millennium\plugins\bibliotecas.star'
if ($Quitar) { $target, $old, (Join-Path $steam 'millennium\config\bibliotecas-epic.dat'), (Join-Path $steam 'millennium\config\bibliotecas-steamgriddb.dat'), (Join-Path $steam 'millennium\config\bibliotecas-battlenet.json'), (Join-Path $steam 'millennium\config\bibliotecas-ea.json') | Where-Object { Test-Path $_ } | Remove-Item; 'Plugin quitado. Reinicia Steam.'; return }
if (-not (Test-Path (Split-Path $target))) { throw 'No se encuentra Millennium. Instalalo antes desde https://steambrew.app' }
$star = 'unify-launchers.star', 'dist\unify-launchers.star' | ForEach-Object { Join-Path $PSScriptRoot $_ } | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $star) { throw 'Falta unify-launchers.star. Extrae todo el ZIP, o compila antes con construir.ps1.' }
$backup = Join-Path $PSScriptRoot ('copia-accesos\' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
Get-ChildItem (Join-Path $steam 'userdata\*\config\shortcuts.vdf') -ErrorAction SilentlyContinue | ForEach-Object {
    New-Item -ItemType Directory -Force $backup | Out-Null
    Copy-Item $_.FullName (Join-Path $backup ($_.Directory.Parent.Name + '-shortcuts.vdf'))
}
if (Test-Path $old) { Remove-Item $old }
Copy-Item $star $target -Force
Unblock-File $target
"Plugin copiado en $target"
"Copia de tus accesos en $backup"
