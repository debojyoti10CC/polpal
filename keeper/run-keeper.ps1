# Run the keeper forever (restarts it 5 s after any exit). Logs to ../keeper-run.log.
# Start detached so it outlives the terminal:
#   Invoke-CimMethod Win32_Process -MethodName Create -Arguments @{ CommandLine = "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PWD\run-keeper.ps1`"" }
Set-Location $PSScriptRoot
$env:PORT = '8787'
$log = Join-Path $PSScriptRoot '..\keeper-run.log'
while ($true) {
  npx tsx src/keeper.ts 2>&1 | Out-File -FilePath $log -Append -Encoding utf8
  Start-Sleep 5
}
