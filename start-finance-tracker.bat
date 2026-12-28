@echo off
setlocal
cd /d "%~dp0"
if not defined FINANCE_PORT set "FINANCE_PORT=4177"

start "Finance Tracker local server" /min node "%~dp0finance-server.js"

powershell -NoProfile -Command "$url='http://127.0.0.1:%FINANCE_PORT%/'; $ready=$false; for($i=0;$i -lt 40;$i++){ try { $null=Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 2; $ready=$true; break } catch { Start-Sleep -Milliseconds 250 } }; if(-not $ready){ Write-Error 'Local finance server did not start. Check that Node.js is installed.'; exit 1 }; Start-Process $url"
if errorlevel 1 pause
