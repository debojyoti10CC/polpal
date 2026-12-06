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

cd "$DST"
if [ "${1:-}" = "test" ]; then
  cargo test -p rugo --lib
fi
# Devnet (Agave 4.x) rejects SBPF v0/v1 deploys; build v3 with platform-tools v1.57.
anchor build
cargo build-sbf --arch "${SBF_ARCH:-v3}" --tools-version "${SBF_TOOLS:-v1.57}" --manifest-path programs/rugo/Cargo.toml --sbf-out-dir target/deploy

mkdir -p "$SRC/target/deploy" "$SRC/target/idl" "$SRC/target/types"
cp target/deploy/rugo.so "$SRC/target/deploy/"
cp target/idl/rugo.json "$SRC/target/idl/"
cp target/types/rugo.ts "$SRC/target/types/" 2>/dev/null || true
mkdir -p "$SRC/keeper/src/idl"
cp target/idl/rugo.json target/types/rugo.ts "$SRC/keeper/src/idl/"
mkdir -p "$SRC/app/src/lib/idl"
cp target/idl/rugo.json target/types/rugo.ts "$SRC/app/src/lib/idl/"
echo "built: $(ls -la target/deploy/rugo.so)"
