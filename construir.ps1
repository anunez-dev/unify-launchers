# Compila el plugin. El compilador no admite rutas largas: trabaja en una carpeta corta y copia el resultado a dist.
$ErrorActionPreference = 'Stop'
$short = Join-Path $env:TEMP ('bib' + $PID)
New-Item -ItemType Directory -Force $short, (Join-Path $PSScriptRoot 'dist') | Out-Null
try {
    foreach ($item in 'backend', 'frontend', 'millennium.toml', 'package.json', 'tsconfig.json') { Copy-Item -Recurse (Join-Path $PSScriptRoot $item) $short }
    $starlight = Join-Path $PSScriptRoot 'node_modules\@steambrew\starlight'
    Copy-Item "$starlight\binaries\starlight-win32-x64.exe" "$short\starlight.exe"
    Copy-Item -Recurse "$starlight\bin\millennium\types" "$short\types"
    $env:STARLIGHT_TYPES_DIR = "$short\types"
    Push-Location $short
    try { & .\starlight.exe pack } finally { Pop-Location }
    if ($LASTEXITCODE) { throw "El compilador ha fallado ($LASTEXITCODE)" }
    Copy-Item "$short\unify-launchers.star" (Join-Path $PSScriptRoot 'dist')
} finally { Remove-Item -Recurse -Force $short }
Get-ChildItem (Join-Path $PSScriptRoot 'dist') -Filter *.star | ForEach-Object { "$($_.Name) $($_.Length) bytes" }
