# Cierra Steam de forma normal, espera y lo vuelve a abrir.
$ErrorActionPreference = 'Stop'
$steam = (Get-ItemProperty 'HKCU:\Software\Valve\Steam')
if ($steam.RunningAppID) { throw 'Hay un juego abierto: cierralo antes.' }
$exe = $steam.SteamExe.Replace('/', '\')
if (Get-Process steam -ErrorAction SilentlyContinue) {
    & $exe -shutdown
    for ($i = 0; $i -lt 60 -and (Get-Process steam -ErrorAction SilentlyContinue); $i++) { Start-Sleep 1 }
    if (Get-Process steam -ErrorAction SilentlyContinue) { throw 'Steam no se ha cerrado. Cierralo tu y vuelve a abrirlo.' }
}
Start-Process $exe
'STEAM ABIERTO'
