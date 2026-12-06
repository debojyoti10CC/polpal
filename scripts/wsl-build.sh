#!/usr/bin/env bash
# Build Rugo Markets inside WSL. Building on /mnt/c is slow, so this syncs the
# Anchor workspace to ~/rugo, builds there, and copies the outputs back.
#
# Usage (from Windows):  wsl -d Ubuntu-24.04 -- bash scripts/wsl-build.sh [test]
set -euo pipefail
source "$HOME/.cargo/env"
export PATH="$HOME/.local/share/solana/install/active_release/bin:$HOME/.avm/bin:$PATH"

SRC="$(cd "$(dirname "$0")/.." && pwd)"
DST="$HOME/rugo"
mkdir -p "$DST/target/deploy"

rsync -a --delete \
  --exclude target --exclude node_modules --exclude .git --exclude keeper --exclude app \
  "$SRC/" "$DST/"
# Keep the program keypair stable so the program ID never changes.
cp "$SRC/target/deploy/rugo-keypair.json" "$DST/target/deploy/rugo-keypair.json"
# Restricted-credit program keys live outside the repo (scripts/wsl-program-keys.sh).
cp "$HOME/.config/solana/polpal-restricted-usdc.json" "$DST/target/deploy/restricted_usdc-keypair.json"
cp "$HOME/.config/solana/polpal-prediction-credit.json" "$DST/target/deploy/prediction_credit-keypair.json"

cd "$DST"
if [ "${1:-}" = "test" ]; then
  cargo test -p rugo --lib
fi
# Devnet (Agave 4.x) rejects SBPF v0/v1 deploys; build v3 with platform-tools v1.57.
anchor build
for crate in rugo restricted-usdc prediction-credit; do
  cargo build-sbf --arch "${SBF_ARCH:-v3}" --tools-version "${SBF_TOOLS:-v1.57}" --manifest-path "programs/$crate/Cargo.toml" --sbf-out-dir target/deploy
done

mkdir -p "$SRC/target/deploy" "$SRC/target/idl" "$SRC/target/types"
mkdir -p "$SRC/keeper/src/idl" "$SRC/app/src/lib/idl"
for name in rugo restricted_usdc prediction_credit; do
  cp "target/deploy/$name.so" "$SRC/target/deploy/"
  cp "target/idl/$name.json" "$SRC/target/idl/"
  cp "target/types/$name.ts" "$SRC/target/types/" 2>/dev/null || true
done
for name in rugo prediction_credit; do
  cp "target/idl/$name.json" "target/types/$name.ts" "$SRC/keeper/src/idl/"
  cp "target/idl/$name.json" "target/types/$name.ts" "$SRC/app/src/lib/idl/"
done
ls -la target/deploy/*.so
