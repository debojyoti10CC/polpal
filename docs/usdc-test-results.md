# USDC migration: test results and limits

These results describe this code handoff. They do not claim that the new devnet pool, hosted app or keeper has been deployed.

## Passed

| Check | Command | Result |
|---|---|---|
| Keeper TypeScript | `cd keeper && npm run typecheck` | Pass |
| Keeper unit/security/config tests | `cd keeper && npm test` | 13 passed, 0 failed |
| Frontend TypeScript + production build | `cd app && npm run build` | Pass; existing large-bundle/browser-externalization warnings remain |
| App dependency lockfile | `cd app && npm ci --dry-run --ignore-scripts --no-audit --no-fund` | In sync |
| Rust workspace | `cargo test --workspace` | 2 math tests passed; the other programs have no Rust unit tests |
| Local wrapper/relay/credit integration | `bash scripts/test-prediction-credit.sh` | All three integration scripts passed |
| Isolated browser smoke | `node scripts/test-usdc-browser.mjs` | Pass with headless Brave/Chromium |
| Patch/shell syntax | `git diff --check`; `bash -n scripts/test-prediction-credit.sh` | Pass |

### Integration coverage

The script builds repository programs, downloads public pm-AMM and metadata bytecode, and runs a dedicated local validator. It creates its own six-decimal backing mints, wallets, pools and markets. It does **not** mint Circle USDC or submit transactions to devnet.

- Wrapper: equal raw deposits/supply/backing, repeated deposits, frozen transfers, mandatory redemption approval, insufficient backing, failed-redemption rollback and approved redemption.
- Relay: actual local zero-SOL wallet; sponsor funds rent/SOL, collects a 0.10-token fee and performs a 1-token lending deposit atomically; user receives lender shares; replay rejected; failed app simulation causes no funding, charge or submission. Only this local test's connection adapter reports a devnet genesis hash so the production network gate need not be weakened. Separate unit tests verify that the real relay rejects other networks.
- Credit: locked collateral; restricted borrowing; borrowed backing does not enter the user wallet; frozen restricted balance; over-borrow/unauthorized owner rejection; impossible-slippage rollback; YES and NO purchases inside escrow; sales pay debt first; credit and wallet repayments; debt-blocked withdrawal; successful close; winning/losing settlement; permissionless recovery; debt-first profit release; admin write-off bypass prevention; loss closure; replay/default locks; reserve equality.

### Unit/security coverage

Includes relay disabled/network/program/signer checks, server-pinned messages, missing/changed signatures, happy-path signing/submission, replay protection, failed-simulation non-submission, bounded priority fees, default Circle mint/new pool derivation, no silent admin-keypair generation, legacy/foreign registry exclusion, and funding failures pointing to the correct asset.

### Browser coverage

The browser test starts a separate Vite server and an isolated Chromium profile, connects a disposable burner, checks the Circle mint/new pool, encodes all nine frontend restricted-credit actions, visits the main routes/wallet menu, rejects USDC faucet/request controls and mUSDC labels, and checks for uncaught JavaScript exceptions. It does not request funds, sign transactions or prove funded-wallet trading. Requires Node 22+ for the built-in WebSocket client. Set `BROWSER_BIN` to a Chrome/Chromium/Brave executable if not using the default macOS Brave path.

## Read-only devnet observations

- Circle devnet USDC mint exists and has 6 decimals.
- Lending, restricted wrapper and prediction-credit programs exist at the configured program IDs.
- Read-only simulation probes recognized `borrow`, `settle_resolved_loan` and `write_off_bad_debt` on the lending program.
- An unsigned, **simulation-only devnet transaction** combining actual Circle USDC pool initialization and adapter/wrapper initialization succeeded against the currently deployed programs (76,009 compute units). The simulation used an existing funded public payer with `sigVerify: false`; it did not load/sign with its private key or submit anything. Follow-up reads confirmed the pool and wrapper were still absent. This validates deployed initialization compatibility, not a completed deployment or live trading.
- The new pool was **not initialized**. `npm run verify:usdc` correctly exited nonzero rather than reporting a healthy deployment.

An optional attempt to replay the **currently deployed SBPF v3 binaries** locally could not execute them on the installed Agave 3.1.10 validator. It is **not counted as a pass**. The optional `bash scripts/test-prediction-credit.sh --deployed-programs` mode now requires Agave 4.x or newer and fails early with an explanation on older versions. The passing default local test uses newly built repository bytecode; it is not a byte-for-byte verification of deployed programs.

## Still required on the authorized deployment host

Follow [the operator runbook](usdc-migration.md): initialize/fund the pool, initialize its wrapper/adapter, create a fresh USDC market, update/restart the existing keeper, deploy the app/site, run the read-only live verifier, then run the actual Circle devnet USDC buy/sell and browser lending/credit acceptance tests.

These live steps require the existing signer, Circle devnet USDC/SOL and hosting access; they were not available in this environment. Do not mark the migration complete until the operator supplies the successful verification output and transaction signatures.
