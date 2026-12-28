$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'instalar.ps1')
& (Join-Path $PSScriptRoot 'reiniciar-steam.ps1')
