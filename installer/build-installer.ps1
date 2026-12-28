$ErrorActionPreference = 'Stop'

$nodeVersion = '24.15.0'
$archiveName = "node-v$nodeVersion-win-x64.zip"
$baseUrl = "https://nodejs.org/dist/v$nodeVersion"
$projectRoot = Split-Path -Parent $PSScriptRoot
$outputDir = Join-Path $projectRoot 'dist'
$launcherDir = Join-Path $outputDir 'build'
$scratch = Join-Path $env:TEMP ("finance-tracker-build-" + [guid]::NewGuid().ToString('N'))

$compiler = Get-Command ISCC.exe -ErrorAction SilentlyContinue
if ($compiler) {
  $iscc = $compiler.Source
} else {
  $candidates = @(
    (Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe'),
    "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
    "$env:ProgramFiles\Inno Setup 6\ISCC.exe"
  )
  $iscc = $candidates | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
}
if (-not $iscc) {
  throw 'Inno Setup 6 is required to build the installer. Install it from https://jrsoftware.org/isinfo.php.'
}
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc -PathType Leaf)) {
  throw 'The .NET Framework 4 C# compiler is required to build the launcher.'
}

New-Item -ItemType Directory -Path $scratch | Out-Null
try {
  New-Item -ItemType Directory -Path $launcherDir -Force | Out-Null
  $iconPath = Join-Path $launcherDir 'FinanceTrackerSG.ico'
  $launcherPath = Join-Path $launcherDir 'FinanceTrackerSG.exe'
  & (Join-Path $PSScriptRoot 'generate-icon.ps1') -OutputPath $iconPath
  & $csc /nologo /target:winexe /optimize+ /reference:System.Windows.Forms.dll "/win32icon:$iconPath" "/out:$launcherPath" (Join-Path $PSScriptRoot 'WindowsLauncher.cs')
  if ($LASTEXITCODE -ne 0) { throw "Launcher compilation failed with exit code $LASTEXITCODE." }
  $archive = Join-Path $scratch $archiveName
  $checksums = Join-Path $scratch 'SHASUMS256.txt'
  Invoke-WebRequest -UseBasicParsing -Uri "$baseUrl/$archiveName" -OutFile $archive
  Invoke-WebRequest -UseBasicParsing -Uri "$baseUrl/SHASUMS256.txt" -OutFile $checksums
  $line = Get-Content -LiteralPath $checksums | Where-Object { $_ -match "^[a-fA-F0-9]{64}\s+\*?$([regex]::Escape($archiveName))$" } | Select-Object -First 1
  if (-not $line) { throw 'Official Node.js checksum was not found.' }
  $expected = ($line -split '\s+')[0]
  $actual = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash
  if ($actual -ne $expected) { throw 'Downloaded Node.js archive failed its checksum.' }
  Expand-Archive -LiteralPath $archive -DestinationPath $scratch
  $nodeDir = Join-Path $scratch "node-v$nodeVersion-win-x64"
  New-Item -ItemType Directory -Path $outputDir -Force | Out-Null
  & $iscc "/DNodeDir=$nodeDir" "/DOutputDir=$outputDir" "/DLauncherDir=$launcherDir" (Join-Path $PSScriptRoot 'setup.iss')
  if ($LASTEXITCODE -ne 0) { throw "Inno Setup failed with exit code $LASTEXITCODE." }
  Write-Output "Installer created: $(Join-Path $outputDir 'FinanceTrackerSG-Setup.exe')"
} finally {
  Remove-Item -LiteralPath $scratch -Recurse -Force
}
