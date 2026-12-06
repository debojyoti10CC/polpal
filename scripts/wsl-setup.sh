#!/usr/bin/env bash
# One-time toolchain setup for building Rugo Markets inside WSL (Ubuntu 24.04).
# Installs: build deps, Rust, Solana (Agave) CLI, AVM + Anchor CLI 1.0.x.
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y build-essential pkg-config libssl-dev libudev-dev llvm libclang-dev protobuf-compiler curl git

# Rust
if ! command -v rustup >/dev/null 2>&1; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
fi
source "$HOME/.cargo/env"
rustup default stable

# Solana (Agave) CLI
if ! command -v solana >/dev/null 2>&1; then
  sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"
fi
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
grep -q 'solana/install/active_release' "$HOME/.bashrc" || \
  echo 'export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"' >> "$HOME/.bashrc"

# Anchor via AVM
if ! command -v avm >/dev/null 2>&1; then
  cargo install --git https://github.com/solana-foundation/anchor avm --force
fi
avm install 1.0.0 || avm install latest
avm use 1.0.0 || avm use latest

echo "---- versions"
rustc --version
solana --version
anchor --version
