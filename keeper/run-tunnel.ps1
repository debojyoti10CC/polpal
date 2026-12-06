# Expose the keeper API (localhost:8787) at api-rugo.djyo.tech through the
# rugo-api Cloudflare Tunnel, restarting on exit. Logs to ../tunnel-run.log.
# One-time setup: cloudflared tunnel login; cloudflared tunnel create rugo-api;
# cloudflared tunnel route dns rugo-api api-rugo.djyo.tech; and a config file at
# ~/.cloudflared/rugo-api.yml mapping api-rugo.djyo.tech to http://localhost:8787.
$cloudflared = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
$config = Join-Path $env:USERPROFILE '.cloudflared\rugo-api.yml'
$log = Join-Path $PSScriptRoot '..\tunnel-run.log'
while ($true) {
  & $cloudflared tunnel --config $config run rugo-api 2>&1 | Out-File -FilePath $log -Append -Encoding utf8
  Start-Sleep 5
}
