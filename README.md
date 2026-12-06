# Rugo Markets

Borrow USDC against prediction-market positions on Solana. The on-chain lending program is `rugo`. Markets are created, priced and resolved by an agent that uses CoinGecko data.

- **Rugo Markets** is an Anchor program. It is a USDC lending pool that accepts pm-AMM YES/NO outcome tokens as collateral, with Aave-style liquidation.
- **Market Agent** (keeper) creates CoinGecko-priced markets on pm-AMM. It pushes the pool price and the fair value on-chain, and liquidates unhealthy loans atomically with a pm-AMM sell.
- **Web app** (`app/`) has a landing page with a guided onboarding checklist, per-market price charts (pool vs CoinGecko fair value), a guided three-step borrow flow, lending, portfolio, activity and the agent feed. UI type is Geist and Geist Mono.

See `docs/PRD.md` for the full design.

## Live

| What | URL |
|---|---|
| Landing, docs, whitepaper | https://rugo.djyo.tech |
| Markets app | https://app-rugo.djyo.tech |
| Agent API (feed, evidence, health, gas drip) | https://api-rugo.djyo.tech |

The site and the app are static Cloudflare Workers (`site/wrangler.jsonc`, `app/wrangler.jsonc`). The agent API is the keeper on a host machine, exposed through a Cloudflare Tunnel (`keeper/run-keeper.ps1`, `keeper/run-tunnel.ps1`). The devnet demo steps are on the docs page.

### Restricted credit

The market **Credit** tab runs the full loop on devnet: open position, lock collateral, borrow restricted credit, trade YES/NO inside escrow, repay, close and withdraw. Existing direct loans remain under **Legacy repay**. See [`programs/prediction-credit/README.md`](programs/prediction-credit/README.md) for the design and safety limits.

## Devnet deployment

The source now defaults to **Circle devnet USDC**. The new pool and wrapper configuration require initialization before trading; existing mUSDC positions are not converted. See [USDC migration steps](docs/usdc-migration.md). Hosted deployments must be rebuilt/restarted with the matching mint. Operator commands and acceptance tests are in that runbook; [local test results](docs/usdc-test-results.md) are recorded separately.

| What | Address |
|---|---|
| Rugo Markets program | `5ek6w3HW8GXdMcdnWS6R8FtEZVHGvHb6gj5mMRqvuJcj` |
| Circle USDC pool (derived; requires initialization) | `6rRD4mFX1CGDTPb2xidhXyRr8cYHb3G5nYB8c3dUUF2t` |
| Legacy mUSDC pool | `Akpwy6e4Vz8Z2f5AV1BhnkczbKAiYe5o32jusHiMyV5D` |
| pm-AMM program | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` |
| Circle devnet USDC mint | `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` |
| Prediction credit adapter | `Cqoqz9VJ3AxKQDw83Tz2xNHZfWvvrxbb27j9M7KbiABN` |
| Restricted USDC wrapper | `EnF4LMkStK1uZ4FqLzDKKFY1TmCbRBb6cR9c3SVFHhBB` |
| First market (SOL > $71.23, 4 Dec 04:05 UTC) | pm-AMM `GRqzwYJzJVv871dmY8x8E1zQY3Wv214m3SWeh7vqay9Q` |

The full loop has been verified on devnet: borrow, then a price crash, then a keeper liquidation that sells the seized tokens in the same transaction.

## How collateral is valued

- YES collateral price = min(pool spot, EMA, CoinGecko fair value).
- NO collateral price = 1 − max(the same three prices).
- Fair value = Φ((ln(S/K) − σ²T/2)/(σ√T)). S is the CoinGecko spot price and σ is the 30-day annualized volatility.
- New borrows and collateral withdrawals pause when the pool price and the fair value differ by more than `max_divergence_bps`. Such a gap is the signature of pool manipulation.
- The max LTV ramps down to zero before expiry. Every loan can be closed inside the final close buffer.

## Market Agent

`npm run keeper` runs the agent loop alongside price pushes and liquidations:

- **Scout** keeps `AGENT_TARGET_LIVE` markets open (default 3). It runs every `AGENT_SCOUT_SECS` (default 600).
  - It picks the first asset in `AGENT_COINS` that has no live market. The default list is SOL, BTC, ETH, JUP and BONK.
  - It sets the strike so the opening fair price is about 50%.
  - It creates the pm-AMM market with `AGENT_LIQUIDITY` USDC (default 200), for `AGENT_HOURS` (default 24), and lists it on Rugo Markets.
  - Set `AGENT_TARGET_LIVE=0` to disable.
- **Resolve** settles each expired market.
  - The first CoinGecko `/coins/{id}/market_chart/range` point at or after `end_ts` decides the outcome: YES if price > strike.
  - The evidence JSON goes to `keeper/evidence/<market>.json`.
  - Its SHA-256 is written in a Memo instruction in the same transaction as pm-AMM `resolve_market`. Anyone can re-fetch the data, hash it and check the result.
  - If no data point arrives within 30 minutes of expiry, resolution is delayed and logged.
- **Write-off** clears debt on loans whose collateral side lost (`write_off_bad_debt`).

The web app's Agent page shows each market's pricing inputs, its resolution with the evidence hash and transaction, and the agent log.

## Run it

### Prerequisites

- Node 20+.
- For building the program: WSL Ubuntu with Rust, Agave CLI ≥ 4.x and Anchor 1.0. Run `scripts/wsl-setup.sh`, then `scripts/wsl-agave.sh v4.4.2`.

### Keeper / agent (`keeper/`)

```bash
cd keeper
cp .env.example .env               # set COINGECKO_API_KEY (never commit it)
npm install
npm run keeper                     # price pushes + liquidations every 20 s, writes app/public/agent-feed.json
npm run create:market -- --coin solana --hours 24   # agent v0: create + list a market
npm run status                     # pool, markets, loans
npm run demo:borrow -- --market <pmMarket> --buy 50 # scripted borrower
npm run demo:crash  -- --market <pmMarket> --usdc 200 [--pump]
npx tsx src/scripts/send-sol.ts --to <addr> --sol 0.3   # move devnet SOL from the keeper wallet
npm test
```

The keeper wallet (`keeper/keeper-wallet.json`) is the pool admin and the oracle. It is devnet only and git-ignored.

### Host the keeper (always on)

The keeper is a single long-running process. Hosted mode is switched on by environment variables:

| Variable | Purpose |
|---|---|
| `KEEPER_SECRET_KEY` | Keeper keypair as a JSON byte array, set as a platform **secret**. No key file is baked into the image. |
| `COINGECKO_API_KEY`, `COINGECKO_PLAN=pro` | CoinGecko access, set as a secret. |
| `RPC_URL` | Devnet RPC (Helius recommended), set as a secret. |
| `DATA_DIR=/data` | Persistent volume for the market registry, evidence and feed. |
| `SEED_REGISTRY` | Contents of the selected mint's `markets-<mint>.json`, including each entry's `collateralMint`. Used only before that registry file first exists. Do not seed old mUSDC markets into the new pool. |
| `PORT=8080` | Serves `/agent-feed.json`, `/evidence/<market>.json`, `/health` (503 when no tick in 5 min) and `POST /gas`. |
| `GAS_DRIP_SOL` | Devnet SOL sent to a new wallet by `POST /gas` (default 0.05; 0 disables). One drip per wallet per day, 3 per IP, `GAS_DAILY_CAP` total (default 100), never below `GAS_RESERVE_SOL` (default 2). Devnet's RPC airdrop is closed, so this is how new users pay fees. |

Fly.io, using `keeper/Dockerfile` and `keeper/fly.toml`:

```bash
cd keeper
fly launch --no-deploy --copy-config --name <your-app-name>
fly volumes create keeper_data --size 1 --region iad
fly secrets set KEEPER_SECRET_KEY="$(cat keeper-wallet.json)" COINGECKO_API_KEY=... COINGECKO_PLAN=pro RPC_URL=... SEED_REGISTRY="$(cat markets-4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU.json)"
fly deploy
curl https://<your-app-name>.fly.dev/health
```

Any Docker host with a volume works the same way, for example Railway or a VPS: `docker run -v keeper_data:/data -e ... -p 8080:8080`.

**Run one keeper only.** Stop the local keeper before the hosted one starts. Otherwise both instances scout and create duplicate markets.

Then build the web app with `VITE_AGENT_FEED_URL=https://<your-app-name>.fly.dev/agent-feed.json`. The Agent page then also links each market's evidence JSON.

### Web app (`app/`)

```bash
cd app
npm install
npm run dev        # http://localhost:5173 (proxies /gas to a keeper started with PORT=8787)
npm run build      # static build in app/dist
```

- **Connect:** the wallet picker supports direct Solana wallets, a devnet burner, and Privy email/social login with an embedded Solana wallet. Set `VITE_PRIVY_APP_ID` (public) at **build time**, in `app/.env.production` or the build environment; worker runtime variables cannot update a static Vite bundle. Privy's login methods come from the dashboard: enable Email, Google/X OAuth, and Solana wallet authentication there as needed. A client-side method list does not enable these services. Allow the exact app origin (`https://app-rugo.djyo.tech`; `http://localhost:5173` for local testing), not just the landing site. Keep embedded Solana wallet creation enabled. Rebuild and deploy with `cd app && npm run build && npx wrangler deploy` (requires `wrangler login`).
- **Trading funds:** connect a wallet already funded with Circle devnet USDC. There are no USDC request/faucet buttons in the app. The wallet menu can request devnet SOL for fees. Mock mUSDC is not accepted by the default pool.
- **RPC:** the public devnet RPC rate-limits hard. Set `VITE_RPC_URL` in `app/.env` to a Helius devnet URL. Use a domain-restricted key, because `VITE_*` values ship to the browser.
- **CoinGecko key:** stays server-side in `keeper/.env`. The app only reads on-chain prices and the keeper's public feed, which contains no secrets.

### Program (`programs/rugo/`)

```bash
wsl -d Ubuntu-24.04 -- bash scripts/wsl-build.sh test   # unit tests + SBPF v3 build, copies IDL to keeper
wsl -d Ubuntu-24.04 -- bash scripts/wsl-deploy.sh       # deploy/upgrade to devnet (deployer ~/.config/solana/polylend-devnet.json)
```

Devnet runs Agave 4.x and rejects SBPF v0–v2 deploys from current toolchains. The build therefore targets SBPF v3 with platform-tools v1.57. The build copies the IDL into both `keeper/src/idl/` and `app/src/lib/idl/`.

## Attribution

Price data is provided by [CoinGecko](https://www.coingecko.com/en/api). Markets run on [pm-AMM](https://pm-amm-devnet.vercel.app) (Paradigm's dynamic pm-AMM on Solana).

### Automatic USDC fee relay (devnet prototype)

The shared app sender uses normal SOL payment above a conservative 0.01 SOL balance threshold. Below it, the app requests a server-built quote and asks approval for a 0.10 USDC charge before wallet signing. The atomic transaction funds the user up to 0.01 SOL (instruction-level rent payers remain the user), collects USDC, and performs the app action. Unused SOL remains in the user wallet. This is a fixed devnet subsidy, not a market-priced SOL conversion or exact rent estimator. Actions requiring more funding fail simulation; use the existing SOL drip.

Enable with `RELAYER_ENABLED=1`, `DRY_RUN=0`, and `PORT=8787` in the keeper environment. Fund the configured keeper wallet with devnet SOL above `GAS_RESERVE_SOL` and initialize its Circle devnet USDC associated token account first. Hosted apps use the relay next to their configured gas/feed endpoint. Never run a second market keeper alongside an existing one.

The relayer restricts top-level programs/signers, rejects sponsor account references, pins messages to short-lived quotes, verifies user signatures, simulates before submission, and reserves a 0.1 SOL process-lifetime budget. It is disabled by default. Restart resets budget/rate counters: use durable accounting, stronger abuse controls and a dedicated low-balance signer before public hosting. Failed submissions can still cost sponsor SOL. Wallet and successful zero-SOL devnet flows have not yet been tested.
