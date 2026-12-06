#!/usr/bin/env bash
# Deploy (or upgrade) the rugo program to devnet from the WSL build dir.
# Run scripts/wsl-build.sh first. Upgrade authority = the deployer keypair.
set -euo pipefail
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"

KEY="$HOME/.config/solana/polylend-devnet.json"
DIR="$HOME/rugo/target/deploy"
SO="$DIR/rugo.so"
SIZE=$(stat -c %s "$SO")
# Leave ~25% headroom for upgrades instead of the default 2x allocation.
MAXLEN=$(( SIZE * 5 / 4 ))

echo "deployer $(solana address -k "$KEY")  balance $(solana balance -k "$KEY" --url devnet)"
echo "program  $(solana address -k "$DIR/rugo-keypair.json")  size $SIZE  max-len $MAXLEN"

# Reclaim SOL from buffers left by earlier failed deploys.
solana program close --buffers --keypair "$KEY" --url devnet --bypass-warning || true

solana program deploy "$SO" \
  --program-id "$DIR/rugo-keypair.json" \
  --keypair "$KEY" \
  --upgrade-authority "$KEY" \
  --url devnet \
  --max-len "$MAXLEN" \
  --with-compute-unit-price 10000 \
  --max-sign-attempts 20 \
  --skip-feature-verify  # needs Agave CLI >= 4.x (scripts/wsl-agave.sh) to parse SBPF v3

solana program show "$(solana address -k "$DIR/rugo-keypair.json")" --url devnet
echo "deployer balance after: $(solana balance -k "$KEY" --url devnet)"
