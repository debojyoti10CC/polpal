# Operator handoff: deploy Circle devnet USDC

## What this commit changes

- Trading/lending backing: Circle-issued **Solana devnet USDC**, 6 decimals.
- USDC mint: `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`.
- New derived lending pool: `6rRD4mFX1CGDTPb2xidhXyRr8cYHb3G5nYB8c3dUUF2t`.
- An unsigned devnet simulation of Circle USDC pool + adapter/wrapper initialization succeeded against the existing deployed programs. This migration initializes new accounts; it does **not** require a program upgrade or program keypairs.
- Users bring their own devnet USDC, connect and trade. No Circle/USDC request buttons or faucet links in the app.
- Old mock-USDC positions are not converted. Listings, registry and feed are isolated by backing mint.

**This file is an operator runbook, not a claim that deployment has happened.** At handoff, the three programs exist on devnet, but the new USDC pool/wrapper are not initialized, and the updated hosted services are not deployed. See [test results](usdc-test-results.md).

## Access and funds needed

1. Access to the **existing keeper host**, its current wallet, CoinGecko credentials and API tunnel/domain. The documented current host uses `keeper/run-keeper.ps1` and a Cloudflare Tunnel; do not assume the optional Fly configuration is the live host.
2. Cloudflare access to deploy `rugo-app` at `app-rugo.djyo.tech` and `rugo-site` at `rugo.djyo.tech`.
3. The intended **pool-admin/keeper** wallet. Use the same existing wallet for both in this demo: it administers the pool, seeds markets and pushes prices. The existing legacy admin/oracle was `92ETnHNkEQhDc87HrbhsGo3U2KkKjNT5cn5P8cheUgHF` at inspection; confirm against your deployment. Do not accidentally use a newly generated wallet or commit private key files.
4. For the example below: fund that wallet with **at least 250 Circle devnet USDC and 3 devnet SOL**. This covers a 100-USDC lending deposit, a 100-USDC market, rent and reserve margin. Fund a separate browser/CLI test wallet with 5 USDC and about 0.2 SOL for trading/credit smoke tests. These are test tokens, not mainnet funds.

Operators can obtain test USDC at https://faucet.circle.com/ (USDC / Solana Devnet) or transfer from another funded devnet wallet. This is external provisioning, not an app feature. Do not use the old pm-AMM mUSDC faucet. Circle's faucet may require multiple requests to reach the example amounts.

## 1. Pull, install and preserve state

On the existing keeper host, stop the **existing keeper process and its automatic restart wrapper** before switching the mint. Keep the API tunnel configured; avoid running a second market keeper. Back up the old environment, registry and feed, and record the previous commit for rollback. Preserve a legacy deployment configured for mUSDC if old borrowers need to repay/withdraw.

Pull the commit, then from the repository root:

```sh
git pull
cd keeper
npm ci
npm run typecheck
npm test
```

Use an existing `keeper/.env`; **merge** the following values, do not overwrite API keys or signer paths:

```dotenv
RPC_URL=https://api.devnet.solana.com
USDC_MINT=4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU
KEEPER_KEYPAIR=./keeper-wallet.json
ADMIN_KEYPAIR=./keeper-wallet.json
DRY_RUN=0
RELAYER_ENABLED=0
PORT=8787
KEEPER_INTERVAL_SECS=20
AGENT_TARGET_LIVE=1
AGENT_LIQUIDITY=100
AGENT_CEILING=100
AGENT_LONG_TAIL_SLOTS=0
```

- Replace the wallet paths with your actual existing wallet if different. Relative paths above assume commands run from `keeper/`.
- Keep the real devnet RPC if using Helius/another provider. **Do not use testnet/mainnet.**
- Keep `COINGECKO_API_KEY` and `COINGECKO_PLAN` unchanged; they are needed for market creation and oracle prices.
- Keep the existing persistent `DATA_DIR` and `AGENT_FEED_FILE` configuration. On a fresh host you may use `DATA_DIR=./data-usdc`; make sure scripts and the long-running keeper use the same path. On Fly use `/data`.
- On a hosted secret-based deployment keep the existing `KEEPER_SECRET_KEY` platform secret; no private-key file is needed when it supplies both demo admin and keeper.
- Remove old conflicting environment/secret overrides: shell/platform variables take precedence over `.env`.
- Leave `RELAYER_ENABLED=0` during the demo migration. Restricted-credit transactions require user SOL regardless.

No `POOL_ADDRESS` environment variable is needed: the pool is derived from the mint.

## 2. Initialize and seed the separate pool

Run from `keeper/` with the environment above:

```sh
npm run setup:pool -- --deposit 100
```

Check the printed pool is exactly:

```text
6rRD4mFX1CGDTPb2xidhXyRr8cYHb3G5nYB8c3dUUF2t
```

Save the transaction signatures. **Do not blindly rerun `--deposit 100`: it deposits another 100 USDC each time.** For an already initialized/funded pool, use `--deposit 0` to check the admin/oracle without another deposit. The script fails on the wrong network, missing wallet, incorrect existing admin/oracle or insufficient funds.

## 3. Initialize the wrapper and credit adapter

Still in `keeper/`:

```sh
npm run setup:credit
npm run setup:credit -- --execute
npm run verify:usdc
```

The first command is read-only preflight. Review its wallet, mint and pool before the second command. Initialization uses **only the pool-admin signer**; no upgrade-authority wallet, program keypairs, rebuild or program deploy is needed. Re-running the execute command recognizes initialized accounts and does not initialize again.

Do not initialize the wrapper independently: the adapter must own its redemption authority. If a wrapper exists without its adapter, stop and inspect rather than creating conflicting accounts.

`verify:usdc` checks deployed program presence, the USDC mint, pool/vault, adapter configuration, wrapper authority, frozen-mint authority and reserve coverage. It exits nonzero on failure.

## 4. Create the first actual USDC market

```sh
npm run create:market -- --coin solana --symbol SOL --hours 24 --liquidity 100 --ceiling 100
```

Save the printed **pm-AMM market public key**, listed-market address and signatures. Do not repeat this command merely to check status: it creates another market and spends more liquidity.

It creates a fresh market with Circle USDC as collateral and lists it under the new pool. The registry is now:

```text
<DATA_DIR>/markets-4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU.json
```

If `DATA_DIR` is unset, it is under `keeper/`. Keep this file on the keeper's persistent storage. The old `markets.json` or old `SEED_REGISTRY` is **not** a replacement: entries must include the new `collateralMint`. If initialization/creation runs on a different machine, securely transfer the **public registry file** to the keeper's matching data directory (or set its contents as `SEED_REGISTRY` only before the new registry first exists).

## 5. Restart/deploy the one existing keeper

On the current host, restart the existing supervisor (`keeper/run-keeper.ps1` on the documented Windows setup) with the new code/env. Confirm the tunnel still routes `api-rugo.djyo.tech` to this process. Wait for at least one successful oracle tick.

If the existing deployment is actually on Fly, instead update the same app's environment/secrets, run `fly deploy -a rugo-keeper` from `keeper/`, and execute steps 2–4 inside that app's console with `cd /app` so the registry stays on `/data`. Use the existing app/volume/signer; **do not launch an additional Fly/local keeper**. `keeper/fly.toml` pins the new mint and devnet RPC; any older secret named `USDC_MINT` must also be replaced.

Verify, from an operator shell in `keeper/`:

```sh
npm run status
npm run verify:usdc -- --require-live --feed https://api-rugo.djyo.tech/agent-feed.json
```

Both the live market oracle and feed must be fresh. `/health` alone does not prove mint, market or oracle correctness. Stop here if verification fails.

## 6. Build and deploy the app and updated site/docs

Merge these **public** values into `app/.env.production`, preserving `VITE_PRIVY_APP_ID` and `VITE_SITE_URL`:

```dotenv
VITE_USDC_MINT=4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU
VITE_RPC_URL=https://api.devnet.solana.com
VITE_AGENT_FEED_URL=https://api-rugo.djyo.tech/agent-feed.json
```

Use a browser-safe domain-restricted RPC key if needed; every `VITE_*` value is public. No private CoinGecko/server keys here. If there is a `VITE_GAS_URL` override, keep it pointing to `https://api-rugo.djyo.tech/gas`.

From `app/`:

```sh
npm ci
npm run build
npx wrangler login
npx wrangler deploy
npx wrangler deploy --config ../site/wrangler.jsonc
```

An existing `CLOUDFLARE_API_TOKEN` with permission for those workers/domains can replace interactive login. `VITE_*` changes require **rebuilding**, not just changing Worker runtime variables. The app and keeper must be on the same commit (the optional relay quote field is now `feeUsdc`).

## 7. Live acceptance tests — required before declaring it done

### Small actual USDC round trip

From `keeper/`, substitute the market created above and the separate funded test-wallet **local path**:

```sh
npm run smoke:usdc -- --keypair /absolute/path/to/devnet-test-wallet.json --market <PM_MARKET_PUBLIC_KEY> --amount 1
npm run smoke:usdc -- --keypair /absolute/path/to/devnet-test-wallet.json --market <PM_MARKET_PUBLIC_KEY> --amount 1 --execute
```

The first command only reads/quotes. The second buys YES with 1 USDC, then sells **only the newly acquired YES**, checking the outcome balance returns to its original level and USDC returns after fees. It sends real **devnet** transactions. If a buy succeeds and a sell fails, tokens remain in that wallet: inspect its balances before retrying, do not blindly loop. Save both explorer signatures.

### Browser/wallet acceptance

Open `https://app-rugo.djyo.tech`, hard-refresh, and use the funded devnet test wallet:

1. Wallet balance is Circle **USDC**, not mUSDC. No USDC request buttons/faucet links appear.
2. Only the new pool's USDC markets appear; agent feed is current.
3. Trade tab: buy a small YES or NO amount and sell part back; confirm each transaction on devnet.
4. Lend tab: deposit a small amount, then withdraw it (subject to available cash).
5. Credit tab: open a position, lock purchased tokens, borrow a small amount within the room, and trade inside escrow. Borrowing must not credit spendable USDC to the wallet.
6. Repay unused credit; repay any remainder from the wallet; close/withdraw once debt is zero. Confirm collateral/profits return.
7. Refresh and reconnect: balances/positions remain correct. Re-run `verify:usdc -- --require-live --feed ...`.

Opening restricted credit reserves account rent and may require several wallet approvals for its lookup table. It needs user SOL; do not promise SOL-free credit. Do not deliberately trigger liquidation/settlement on other users' live markets; those paths are covered by the isolated local integration suite.

## What to send back

- Commit SHA and successful Cloudflare deploy outputs.
- Pool/adapter initialization signatures.
- New USDC market public key and creation/listing signatures.
- `verify:usdc -- --require-live --feed ...` output.
- Buy/sell and browser credit-loop transaction signatures.

Only after those pass is the new Circle USDC deployment complete. Keep legacy state backed up; never point the new app at the old mock-USDC pool to hide an initialization failure.
