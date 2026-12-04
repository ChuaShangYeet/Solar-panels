# Stores an n8n API key in the Solar Desk settings on vps1 and restarts the console.
# The key is typed hidden, sent over SSH stdin (never on a command line), and not echoed or saved locally.
# The work happens in /docker/solar-console/set-n8n-key.sh: Windows PowerShell 5.1 strips quotes
# from arguments it passes to ssh, so no shell code is sent as an argument.
# Usage:  powershell -ExecutionPolicy Bypass -File set-n8n-key.ps1
$secure = Read-Host "Paste the n8n API key" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $key = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr).Trim() }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
if ($key -notmatch '^[A-Za-z0-9._-]{20,}$') { Write-Host "That doesn't look like an n8n API key. Nothing changed." -ForegroundColor Red; exit 1 }
$key | ssh vps1 sh /docker/solar-console/set-n8n-key.sh
$key = $null
if ($LASTEXITCODE -eq 0) { Write-Host "Done. The Chats page is live." -ForegroundColor Green }
else { Write-Host "Not changed (see the message above)." -ForegroundColor Red }
