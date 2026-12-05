#!/usr/bin/env bash
# Dedicated local validator only. Downloads public program bytecode, not accounts/funds.
set -euo pipefail
cd "$(dirname "$0")/.."
for tool in cargo-build-sbf solana solana-test-validator node; do
  command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 1; }
done
cache="${TMPDIR:-/tmp}/polpal-credit-programs"
mkdir -p "$cache"
for entry in \
  'GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y pm-amm' \
  'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s metadata'; do
  read -r program name <<< "$entry"
  if [[ ! -s "$cache/$name.so" ]]; then
    solana program dump --url devnet "$program" "$cache/$name.so"
  fi
done
for program in restricted-usdc polylend prediction-credit; do
  cargo build-sbf --manifest-path "programs/$program/Cargo.toml"
done
ledger=$(mktemp -d "${TMPDIR:-/tmp}/polpal-credit-test.XXXXXX")
validator_pid=""
cleanup() {
  if [[ -n "$validator_pid" ]]; then kill "$validator_pid" 2>/dev/null || true; wait "$validator_pid" 2>/dev/null || true; fi
  echo "Validator logs/ledger: $ledger"
}
trap cleanup EXIT
# Fail rather than accidentally testing against an unrelated validator.
if node -e 'const s=require("net").connect(18999,"127.0.0.1");s.on("connect",()=>{s.destroy();process.exit(0)});s.on("error",()=>process.exit(1))'; then
  echo 'Port 18999 is occupied. Stop that local validator first.' >&2
  exit 1
fi
solana-test-validator --ledger "$ledger" --rpc-port 18999 --faucet-port 19900 \
  --gossip-port 18800 --dynamic-port-range 18801-18830 \
  --bpf-program BznMEgKBBsKRRcXkomFQXJ4kfHe7mYDQt9vdxWCW8kch target/deploy/restricted_usdc.so \
  --bpf-program BZFi63oBcx3tN9aSWWAVyF6zAYNC3XWxYtCaugeZ9uFc target/deploy/prediction_credit.so \
  --bpf-program 5ek6w3HW8GXdMcdnWS6R8FtEZVHGvHb6gj5mMRqvuJcj target/deploy/polylend.so \
  --bpf-program GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y "$cache/pm-amm.so" \
  --bpf-program metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s "$cache/metadata.so" \
  > "$ledger/validator.log" 2>&1 &
validator_pid=$!
ready=false
for _ in $(seq 1 30); do
  if ! kill -0 "$validator_pid" 2>/dev/null; then tail -40 "$ledger/validator.log"; exit 1; fi
  if solana --url http://127.0.0.1:18999 cluster-version >/dev/null 2>&1; then ready=true; break; fi
  sleep 1
done
if [[ "$ready" != true ]]; then echo 'Local validator did not start' >&2; exit 1; fi
(cd keeper && npx tsx src/scripts/test-restricted-usdc.ts && npx tsx src/scripts/test-prediction-credit.ts)
