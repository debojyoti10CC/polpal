# Prediction credit — complete local contract loop

Program: `Cqoqz9VJ3AxKQDw83Tz2xNHZfWvvrxbb27j9M7KbiABN`

**Unaudited prototype. Deployed on devnet only. No real funds.** The frontend's market Credit tab now uses this adapter for opening positions, collateral, borrowing, escrow trading, repayment, settlement and withdrawal. Legacy loans retain a separate repayment tab. The Credit tab stays disabled until the adapter is initialized on-chain; it does not silently fall back to unrestricted borrowing. Portfolio lists restricted balances separately from legacy loans.

## Flow

1. Pool admin `initialize`s the adapter and wrapper. A program-signing PDA controls redemption, not an admin wallet.
2. Borrower `open_position`s an isolated position for one listed market and collateral side. A trader PDA owns its loan, frozen credit and escrow. The borrower is its beneficial owner.
3. `deposit_collateral` locks the borrower's existing YES/NO tokens in Rugo Markets through CPI. This is collateralized lending, not unsecured portfolio scoring.
4. `borrow_credit` borrows and wraps atomically. Rugo Markets enforces LTV, oracle freshness, cutoff, pause, liquidity and debt ceiling. No spendable backing reaches the wallet.
5. `trade` buys YES/NO only in that listed market. Purchased tokens stay in PDA escrow. Sells immediately repay debt first; any excess becomes restricted credit. Positive minimum output is mandatory.
6. `repay_credit` repays using unused credit. `repay_wallet` covers debt/interest/losses from the borrower's wallet (use u64::MAX for full repayment).
7. **Before settlement:** once actual debt is zero, owner-signed `withdraw` returns original collateral, acquired positions, backing/profit and available escrow rent. It permanently closes this position.
8. **After market resolution:** anyone may call `settle`, without borrower cooperation. Remaining credit repays debt. Rugo Markets' new `settle_resolved_loan` moves the loan's remaining original collateral into the same outcome escrow, claims all winning/losing positions through real pm-AMM, and repays debt from payouts before retaining surplus. The adapter sweeps any additional backing toward debt, rewraps surplus, and marks settlement complete.
9. **Solvent settlement:** owner-signed `withdraw` releases remaining profits only when actual debt is zero. If payouts were insufficient, the borrower may repay the remainder from their wallet first.
10. **Genuine loss:** only the pool admin may `finalize_loss`, after settlement, with zero original collateral, zero credit, zero escrow backing and no outcome balances. It writes off only the residual debt and permanently marks the position defaulted/closed. No borrower signature is needed and no profit is released. Lenders absorb that actual residual loss.

`settle` is single-use. `sweep_recovery` is permissionless after settlement, allowing later backing donations to repay debt instead of blocking loss closure. Direct transfers of PDA-owned assets and independent wrapper redemption are impossible without the program's signing PDAs. Closed/defaulted positions cannot borrow, trade, withdraw again or be reopened under the same address. Position/loan records remain as tombstones; loss finalization currently retains escrow/rent accounts.

## Write-off safety

Rugo Markets' existing `write_off_bad_debt` now requires the controlling owner's signature for **all off-curve/PDA-owned loans**, in addition to pool-admin authorization. Ordinary wallet-owned loans retain their existing admin write-off flow. The keeper skips automatic PDA write-offs.

The adapter grants PDA consent only inside `finalize_loss`, after complete recovery. Thus an admin cannot erase a loan against losing original collateral while letting valuable purchased positions escape unpaid. Liquidation repayments still legitimately reduce debt; the original loan is authoritative rather than an inaccurate duplicate principal ledger.

Both Rugo Markets and the adapter must be deployed together for this guarantee. No existing Pool/Loan layouts were changed. Adapter Position layout added lifecycle flags; recreate prior local prototype positions rather than using old serialized accounts. Updated Rugo Markets and adapter IDLs are in `keeper/src/idl`; the app's Rugo Markets IDL is synchronized.

## Tests

```sh
cargo check -p prediction-credit
cargo test -p rugo
(cd keeper && npm run typecheck && npm test)
# From repo root, port 18999 free, local CLI wallet installed:
bash scripts/test-prediction-credit.sh
```

Runner builds local programs, downloads/caches public devnet pm-AMM and Metaplex bytecode, and starts a dedicated local validator. It uses newly minted mock backing and local SOL airdrops. It never deploys or transacts on devnet/mainnet. Tests wait for a real local market's minimum five-minute expiry; allow roughly six minutes.

Coverage: reserve/supply equality; collateral custody; restricted borrowing; LTV/owner checks; no wallet cash-out; YES/NO buys; atomic slippage rollback; sells/unused credit repaying debt; wallet repayment; pre-expiry collateral/token release; both winning original collateral and winning acquired-position settlement; permissionless recovery; debt-first profit withdrawal; write-off bypass rejection; donation recovery; genuine admin loss closure; default/replay locks.

Client helpers: `keeper/src/prediction-credit.ts`. Large multi-program transactions use v0 address lookup tables. Cached external bytecode is not version-pinned; refresh `/tmp/polpal-credit-programs` if SDK interfaces change.

## Frontend and devnet deployment

The default backing mint is Circle-issued Solana devnet USDC (`4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`). It requires a separate lending pool, wrapper and adapter configuration; existing mUSDC positions are not converted. See [USDC migration](../../docs/usdc-migration.md) for initialization and funding steps.

Browser transactions use wallet-owned address lookup tables, so first use can require several wallet approvals and extra devnet SOL for rent. Restricted transactions do not use the legacy fee relay. Wallets must support versioned transactions. The connected UI was checked in headless Chrome, including instruction encoding and the undeployed-contract gate.

```sh
(cd app && npm run build)
# With Vite at localhost:5173 and isolated Chrome remote debugging at port 19222:
node scripts/test-credit-browser.mjs

# Build all three .so files first; read-only devnet deployment preflight:
cd keeper
npx tsx src/scripts/deploy-restricted-credit.ts \
  --keypair /local/path/to/upgrade-authority.json \
  --admin-keypair /local/path/to/pool-admin.json
# Add --execute only after preflight succeeds to deploy and initialize.
```

Preflight checks the actual existing lending upgrade authority, actual pool admin, program keypair addresses, funding, and wrapper initialization conflicts before any transaction. The upgrade-authority and admin wallets may be different. New program keys default to local `~/.config/solana/polpal-restricted-usdc.json` and `polpal-prediction-credit.json` (not committed). Deployment upgrades Rugo Markets first, then deploys wrapper/adapter, then initializes through the pool admin.

Deployed and initialized on devnet on 6 Dec 2026 (upgrade authority `HgS3VUcE42A7NQRT2nN4gLrubEgkSsL5TT9Q3jzRUCjw`, pool admin = keeper wallet). The programs were deployed with `scripts/wsl-deploy.sh all`, then initialized with `deploy-restricted-credit.ts --init-only --execute`.

## Remaining production work

Devnet deployment, independent audit, and production risk controls. Original collateral remains liquidatable through Rugo Markets; acquired positions are recovered at settlement but not yet included in pre-expiry liquidation. Correlation, resolution gaps, market manipulation and borrower-chosen slippage still matter. A wrapped token does not remove lender losses. Upgrade authority remains trusted.

Wrapper initialization is first-come-first-served per backing mint: initialize securely. Do not deposit directly from a normal wallet into the adapter-controlled wrapper: only adapter-owned position balances have an authorized redemption route. Only use the adapter instructions.
