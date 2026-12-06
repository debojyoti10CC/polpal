#!/usr/bin/env bash
# Create (once) the devnet program keypairs for the restricted-credit programs
# and print their addresses. The keypairs stay in ~/.config/solana and are
# never committed.
#
# Usage (from Windows):  wsl -d Ubuntu-24.04 -- bash scripts/wsl-program-keys.sh
set -euo pipefail
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"

cd "$HOME/.config/solana"
for name in polpal-restricted-usdc polpal-prediction-credit; do
  if [ ! -f "$name.json" ]; then
    solana-keygen new --no-bip39-passphrase --silent -o "$name.json" > /dev/null
  fi
  echo "$name $(solana-keygen pubkey "$name.json")"
done
