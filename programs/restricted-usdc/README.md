# Restricted USDC wrapper — local prototype

Separate from Rugo Markets; existing loans and pools are unchanged.

- `initialize`: creates one configuration, backing vault, and wrapped mint per backing mint. The initializer becomes the redemption approver. Wrapped decimals match the backing mint.
- `deposit(amount)`: transfers backing into the PDA vault, mints exactly the same raw amount, and freezes the user's canonical wrapped token account atomically.
- `redeem(amount)`: requires both the token owner and configured protocol authority. Thaws, burns, re-freezes, and returns backing atomically.
- No public thaw, arbitrary mint, backing withdrawal, or wrapped-token transfer instruction exists. Ordinary SPL transfers fail because funded accounts are frozen.

The protocol authority is trusted to approve redemption correctly. This is not yet debt-aware: it does not check Rugo Markets loans. Do not approve borrower cash-outs without adding loan-policy checks. An initialization is first-come-first-served per backing mint; a production deployment must secure initialization. Program upgrade authority remains a trust assumption.

This wrapper cannot be traded directly on existing pm-AMM markets: those use the backing mint. A future loan/trading adapter must spend backing under controlled instructions and escrow purchased positions. No lending or trading integration is included here.

## Run locally

From repository root:

```sh
cargo check -p restricted-usdc
cargo build-sbf --manifest-path programs/restricted-usdc/Cargo.toml
solana-test-validator --ledger /tmp/polpal-wrapper-ledger \
  --rpc-port 18999 --faucet-port 19900 --gossip-port 18800 \
  --dynamic-port-range 18801-18830 \
  --bpf-program EnF4LMkStK1uZ4FqLzDKKFY1TmCbRBb6cR9c3SVFHhBB target/deploy/restricted_usdc.so
# In another terminal:
cd keeper && npx tsx src/scripts/test-restricted-usdc.ts
```

Test uses a newly created mock backing mint, local airdrops, and the local Solana CLI wallet. No real USDC is used. Tests cover reserve/supply equality, repeated deposits, forbidden transfers, unauthorized redemption, insufficient backing, failed redemption rollback, and approved redemption.

Not audited. Not deployed to devnet/mainnet. Do not use real funds.
