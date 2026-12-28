# Compila y deja en dist\publicar lo que se descarga de GitHub, con las notas y la etiqueta de la version de millennium.toml.
$ErrorActionPreference = 'Stop'
$read = { param($file) [IO.File]::ReadAllText((Join-Path $PSScriptRoot $file)) }
$version = [regex]::Match((& $read 'millennium.toml'), '(?m)^version = "([^"]+)"').Groups[1].Value
if (-not (& $read 'backend\main.lua').Contains("Unify Launchers $version`"")) { throw "backend\main.lua no dice $version" }
$changes = [regex]::Match((& $read 'CHANGELOG.md'), '(?s)## ' + [regex]::Escape($version) + '\r?\n(.*?)(?=\r?\n## |\z)').Groups[1].Value.Trim()
if (-not $changes) { throw "CHANGELOG.md no habla de $version" }
& (Join-Path $PSScriptRoot 'construir.ps1')
$out = Join-Path $PSScriptRoot 'dist\publicar'
if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory $out | Out-Null
$star = Join-Path $PSScriptRoot 'dist\unify-launchers.star'
Copy-Item $star $out
$inside = @($star) + ('Instalar.cmd', 'instalar.ps1', 'reiniciar-steam.ps1', 'README.md', 'LICENSE' | ForEach-Object { Join-Path $PSScriptRoot $_ })
Compress-Archive -Path $inside -DestinationPath (Join-Path $out "unify-launchers-$version.zip")
$install = (& $read 'README.md') -replace '\r', ''
$install = [regex]::Match($install, '(?s)## Instalar\n(.*?)(?=\n## )').Groups[1].Value.Trim()
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'dist\notas.md'), "$changes`n`n## Instalar`n`n$install`n")
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'dist\etiqueta.txt'), "v$version")
Get-ChildItem $out | ForEach-Object { "$($_.Name) $($_.Length) bytes" }
