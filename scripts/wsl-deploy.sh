#!/usr/bin/env bash
# Deploy (or upgrade) programs to devnet from the WSL build dir.
# Run scripts/wsl-build.sh first. Upgrade authority = the deployer keypair.
#
# Usage (from Windows):
#   wsl -d Ubuntu-24.04 -- bash scripts/wsl-deploy.sh            # rugo only
#   wsl -d Ubuntu-24.04 -- bash scripts/wsl-deploy.sh all        # rugo, restricted_usdc, prediction_credit
#   wsl -d Ubuntu-24.04 -- bash scripts/wsl-deploy.sh prediction_credit
set -euo pipefail
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
# Devnet needs an Agave 4.x CLI to deploy SBPF v3 binaries; use it when installed
# even if the active release (used by anchor build) is older.
AGAVE4=$(ls -d "$HOME"/.local/share/solana/install/releases/4.*/solana-release/bin 2>/dev/null | sort -V | tail -1 || true)
[ -n "$AGAVE4" ] && export PATH="$AGAVE4:$PATH"
solana --version

KEY="$HOME/.config/solana/polylend-devnet.json"
DIR="$HOME/rugo/target/deploy"

case "${1:-rugo}" in
  all) NAMES="rugo restricted_usdc prediction_credit" ;;
  *) NAMES="$1" ;;
esac

echo "deployer $(solana address -k "$KEY")  balance $(solana balance -k "$KEY" --url devnet)"
# Reclaim SOL from buffers left by earlier failed deploys.
solana program close --buffers --keypair "$KEY" --url devnet --bypass-warning || true

for NAME in $NAMES; do
  SO="$DIR/$NAME.so"
  PROGRAM_KEY="$DIR/$NAME-keypair.json"
  SIZE=$(stat -c %s "$SO")
  # Leave ~25% headroom for upgrades instead of the default 2x allocation.
  MAXLEN=$(( SIZE * 5 / 4 ))
  echo "== $NAME  $(solana address -k "$PROGRAM_KEY")  size $SIZE  max-len $MAXLEN"
  solana program deploy "$SO" \
    --program-id "$PROGRAM_KEY" \
    --keypair "$KEY" \
    --upgrade-authority "$KEY" \
    --url devnet \
    --max-len "$MAXLEN" \
    --with-compute-unit-price 10000 \
    --max-sign-attempts 20 \
    --skip-feature-verify  # needs Agave CLI >= 4.x (scripts/wsl-agave.sh) to parse SBPF v3
  solana program show "$(solana address -k "$PROGRAM_KEY")" --url devnet
done
echo "deployer balance after: $(solana balance -k "$KEY" --url devnet)"
