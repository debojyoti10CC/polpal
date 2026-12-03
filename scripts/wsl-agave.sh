#!/usr/bin/env bash
# Install/switch the Agave CLI in WSL. Usage: bash scripts/wsl-agave.sh v4.4.2
set -euo pipefail
VER="${1:-v4.4.2}"
curl -sSfL "https://release.anza.xyz/$VER/install" -o /tmp/agave-install.sh
sh /tmp/agave-install.sh 2>&1 | tail -3
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
solana --version
cargo-build-sbf --version | head -3
