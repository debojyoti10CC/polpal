#!/usr/bin/env bash
# Create (once) a dedicated devnet deployer keypair and show addresses + balances.
# Leaves any existing ~/.config/solana/id.json untouched.
set -euo pipefail
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"

SRC="$(cd "$(dirname "$0")/.." && pwd)"
KEY="$HOME/.config/solana/polylend-devnet.json"
mkdir -p "$(dirname "$KEY")"
if [ ! -f "$KEY" ]; then
  solana-keygen new --no-bip39-passphrase --silent -o "$KEY" >/dev/null
  chmod 600 "$KEY"
  echo "created $KEY"
fi

echo "deployer: $(solana address -k "$KEY")"
echo "program:  $(solana address -k "$SRC/target/deploy/polylend-keypair.json")"
echo "balance:  $(solana balance -k "$KEY" --url devnet)"
echo "program size: $(stat -c %s "$HOME/polylend/target/deploy/polylend.so") bytes"
echo "rent for program data: $(solana rent "$(stat -c %s "$HOME/polylend/target/deploy/polylend.so")" --url devnet | head -1)"

if [ "${1:-}" = "airdrop" ]; then
  solana airdrop 2 -k "$KEY" --url devnet || echo "airdrop refused (rate limited); use https://faucet.solana.com"
  echo "balance:  $(solana balance -k "$KEY" --url devnet)"
fi
