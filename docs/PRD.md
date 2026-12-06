# Rugo Markets — Product Requirements Document

**Working name:** Rugo Markets (lending) + Rugo Markets Market Agent (agent). Rename before submission if you like.
**Status:** Draft v2 — 2 December 2026
**Change from v1:** adds a CoinGecko-powered market agent and a CoinGecko fair-value guard on collateral. The project now targets two hackathons with one platform.

---

## 1. One-liner

A Solana platform for price prediction markets on pm-AMM. An AI agent uses CoinGecko data to create markets, price them fairly and resolve them with verifiable evidence. Traders can borrow USDC against their positions, and liquidations run through the same pm-AMM pool.

## 2. Two submissions, one platform

| | Solana "Perps and Prediction Markets" | CoinGecko "Long Tail" — AI Agents track |
|---|---|---|
| Deadline | Tue 8 Dec 2026, 4:00pm ET | 15 Dec 2026 (build window 1–15 Dec) |
| Prizes | $50k main track (6 places) + pm-AMM bounty ($1k investment) | 1st $3,000 / 2nd $2,000 / 3rd $1,250 USDC + 1-year API plans; 4th–5th API plan only |
| Headline | **Rugo Markets**: borrow against pm-AMM positions | **Market Agent**: autonomous creation, pricing and resolution of price markets |
| Judges ask | Could this be a real product people use? Works end to end? Why Solana? | Is it useful? Does CoinGecko data drive it? Does it act reliably on its own, grounded in data? Solana use? Runs from the README? |
| CoinGecko role | Independent fair-value guard on collateral | Core of the product |
| pm-AMM role | Collateral + liquidation venue | Venue where the agent creates and resolves markets |

Rules to respect:
- CoinGecko accepts only work built from 1 Dec 2026. All of this project started 2 Dec.
- CoinGecko: one project per track. Enter the agent in AI Agents only. Do not enter Rugo Markets in the Trading track without written confirmation from organisers.
- Confirm in the CoinGecko builders Telegram that the same platform may also be entered in the Solana hackathon.
- Never commit API keys. Leaked keys or fabricated results disqualify a CoinGecko entry.
- Show CoinGecko attribution wherever CoinGecko data appears (CoinGecko attribution guide).

## 3. Problem

1. **Capital is locked in prediction markets.** A trader holding $1,000 of YES on a market that ends in three weeks cannot use that $1,000 without selling, which costs fees, slippage and their view. Polymarket has lenders for this (Gondor, PredMart). Solana has none.
2. **pm-AMM has no oracle.** The market creator resolves by hand. The pm-AMM team lists "oracle adapter" as an open problem. Markets need trust in a person.
3. **AMM prices are easy to push.** A lender that values collateral at the AMM spot price can be exploited: push the price up, borrow, let it fall.
4. **Opening prices are guesses.** Creators seed markets at 50% or a hand-picked price, so early traders arbitrage the creator and LPs.

## 4. Solution

Limit the platform to **price markets**: "Will TOKEN be above $K at time T?" CoinGecko can settle these objectively, and price them.

### 4.1 Fair value from CoinGecko
pm-AMM's model assumes the outcome is decided by a score that moves like a random walk. For a price market the score is `ln(S/K)`, so the fair YES price is:

```
P_fair = Φ( (ln(S/K) − σ²·T/2) / (σ·√T) )
```

- `S` = current USD price (CoinGecko)
- `K` = strike in the question
- `T` = time to expiry, in years
- `σ` = annualised volatility from CoinGecko price history (e.g. hourly closes over 30 days, or daily over 90 days for illiquid tokens)
- `Φ` = standard normal CDF

This gives an independent price for every market that does not depend on the AMM pool.

### 4.2 Market Agent (CoinGecko track headline)
An autonomous agent that:
1. **Scouts** candidates from CoinGecko trending coins, top gainers/losers, category moves and Solana tokens with enough liquidity.
2. **Filters** with rules: minimum market cap and 24h volume, minimum DEX liquidity on Solana, token security flags (no live mint/freeze authority for on-chain tokens), enough price history to measure σ.
3. **Designs** the question: picks a strike K and expiry T so the fair price lands between 20% and 80%.
4. **Creates** the market on pm-AMM with `initialPriceBps = P_fair`, and seeds liquidity within a spend cap.
5. **Publishes** a market card (question, fair price, σ, data sources) to a Telegram channel / X and the web dashboard.
6. **Monitors** fair value vs pool price during the market's life and publishes it for Rugo Markets.
7. **Resolves** at `end_ts` using the CoinGecko price, and writes a SHA-256 hash of the evidence JSON in a Solana memo in the same transaction as `resolve_market`.

### 4.3 Rugo Markets (Solana hackathon headline)
Lending pool and isolated loans against pm-AMM YES/NO tokens, with time-decayed LTV, forced close before expiry, and liquidation through pm-AMM. Collateral value uses `min(AMM price, CoinGecko fair price)`, and borrowing pauses when the two diverge.

## 5. Users

| User | Need | What they do |
|---|---|---|
| Trader / borrower | Bet on token prices; unlock capital without selling | Trade agent-created markets; deposit YES/NO, borrow USDC, repay before expiry |
| Lender | Yield on idle USDC | Deposit USDC into the pool |
| Liquidator | Liquidation bonus | Repay unhealthy debt, receive collateral at a discount, sell on pm-AMM |
| Market creator (the agent, later anyone) | Fairly priced markets that resolve without trust in a person | Runs the agent with its own wallet and spend cap |
| Verifier (anyone) | Check a resolution was honest | Recompute the evidence hash from the published JSON and CoinGecko |

First audience: hackathon judges and testers using burner wallets on devnet, and pm-AMM devnet traders.

## 6. Goals and non-goals

### Goals
1. Solana deadline: full devnet loop — agent creates a market, user trades, user borrows, price moves, keeper liquidates through pm-AMM, user repays.
2. CoinGecko deadline: agent runs unattended on a schedule for several days, creating and resolving markets with on-chain evidence receipts and a public feed.
3. Every number shown by the agent links to the CoinGecko endpoint, parameters and timestamp it came from.
4. A judge can run each part from the README with one command.

### Non-goals
- Our own AMM or prediction-market program (pm-AMM is the market layer).
- Non-price markets (elections, sports). CoinGecko cannot settle them.
- Cross-margin ("portfolio") loans. One isolated loan per (user, market, side).
- Multi-outcome group markets.
- Mainnet launch, audits, governance token.

## 7. Scope

### 7.1 P0 — Solana deadline (8 Dec)
**Program (Anchor 1.0, written):**
- USDC pool: deposit/withdraw with share accounting and virtual-share protection.
- Kinked utilization rate model; reserve factor.
- Market listing reads the pm-AMM `Market` account on-chain (owner, discriminator, mints, `end_ts`, resolution).
- Per-market risk parameters (section 9).
- Price push: YES spot price + EMA, staleness limit.
- **New:** `fair_price` pushed with the spot price; collateral valued at `min(spot, EMA, fair)` for YES and `1 − max(spot, EMA, fair)` for NO; borrowing and collateral withdrawal blocked when `|spot − fair| > max_divergence_bps`.
- Loans: deposit/withdraw collateral, borrow, repay.
- Time-decayed max LTV, borrow cutoff, forced close window.
- Liquidation with close factor and bonus; full close when forced or health < 0.95.
- Resolved markets valued at 1/0 directly from the pm-AMM account.
- Admin bad-debt write-off.

**Keeper:** computes pm-AMM spot with the pm-AMM helpers, computes CoinGecko fair price, pushes both, scans loans, liquidates with `liquidate` + pm-AMM `swap` in one transaction.

**Agent v0:** creates demo price markets with CoinGecko-derived opening prices and resolves them.

**Web app:** markets list (pool price vs fair price), position page with health factor, lend page, burner wallet.

### 7.2 P0 — CoinGecko deadline (15 Dec)
- Agent runs on a schedule: scout → filter → design → create → publish → monitor → resolve.
- Evidence receipts: JSON stored in the repo/CDN or served by the agent API, SHA-256 in a Solana memo.
- Spend cap, dry-run mode, skip-and-log when data is missing or sources disagree.
- Public feed (Telegram channel and/or X) and a dashboard of live and resolved markets with receipts.
- README sections "How CoinGecko API is used" and "How Solana is used"; `.env.example`; 2–4 screenshots; 3-minute video.

### 7.3 P1
- CoinGecko WebSocket for live prices instead of polling.
- Helius websockets for loan account changes.
- Price-crash simulator and liquidation preview in the UI.
- Blinks to trade a market from the feed.

### 7.4 P2
- On-chain pm-AMM price from reserves (`Φ((y − x) / L_eff)`), removing the spot push.
- Second data source to cross-check resolution prices.
- Dispute window before resolution.
- Leverage loop (borrow, buy more YES, deposit).

## 8. User flows

**Agent creates a market**
1. Agent sees SOL among trending coins. SOL = $240, 30-day σ = 70%.
2. Question: "SOL above $250 on 20 Dec, 16:00 UTC?" T ≈ 18 days. Fair YES ≈ 37%.
3. Agent creates the pm-AMM market at 3,700 bps with 200 mUSDC liquidity.
4. Feed post: question, fair price, σ, inputs, link to trade.

**Borrower**
1. Buys YES on the market (in-app swap through the pm-AMM SDK).
2. "Borrow against this": deposits YES. Sees pool price, fair price, collateral value, max borrow, liquidation price, health factor, borrow cutoff.
3. Borrows USDC. Repays before the cutoff and withdraws YES.

**Liquidation demo**
1. Demo script sells a large amount of YES into the pool (or the CoinGecko price falls).
2. Keeper pushes new prices. Health factor < 1.
3. Keeper sends one transaction: `liquidate` + pm-AMM `swap` (YES → USDC). Lenders are made whole.

**Manipulation demo (guard)**
1. Attacker buys YES to push the pool price from 37% to 70%.
2. Fair price stays ≈ 37%. Divergence exceeds the limit. `borrow` fails with `PriceDivergence`.

**Resolution**
1. At `end_ts` the agent fetches the CoinGecko price for the resolution timestamp.
2. Builds evidence JSON: market, question, strike, endpoint, parameters, returned data points, chosen price, rule applied, fetch time.
3. Sends one transaction: memo with `sha256(evidence)` + pm-AMM `resolve_market`.
4. Publishes the evidence JSON. Anyone can recompute the hash and re-query CoinGecko.

## 9. Risk model

| Risk | What happens | Rule |
|---|---|---|
| Jump risk | News moves YES from 0.70 to 0.05 in one trade | Max LTV 40%, liquidation threshold 55% |
| Expiry risk | Losing side is worth 0 at resolution | No new borrows after `end_ts − borrow_cutoff`; LTV ramps to 0 before cutoff; forced close after `end_ts − close_buffer` |
| Shrinking exit liquidity | pm-AMM liquidity decays as √(T − t) | LTV ramp; per-market debt ceiling from pool depth |
| AMM price manipulation | Push pool price up, borrow, let it fall | Value at `min(spot, EMA, fair)`; block borrow when spot vs fair diverges; debt ceiling; 2% pm-AMM fee |
| Bad fair price | Wrong σ or stale CoinGecko price | Fair price only lowers collateral value (never raises it); staleness limit; σ floor |
| Stale prices | Keeper down | Borrow and withdraw blocked after `max_staleness` |
| Oracle key trust | Keeper key pushes bad prices | Hackathon: trusted key, documented. Mitigated by conservative `min()`. Roadmap: on-chain AMM price |
| Resolution trust | Agent key resolves the market | Evidence hash on-chain + public JSON; anyone can verify. Roadmap: dispute window, second source |
| Bad debt | Collateral worth less than debt after a jump | Admin write-off spreads loss across lenders; reserve factor buffer |
| API key leak | Key committed or exposed in the frontend | Key only in server-side `.env`; frontend reads the agent API, never CoinGecko directly with the key |

Default parameters (admin-set per market; demo markets use shorter windows):

| Parameter | Default |
|---|---|
| max_ltv_bps | 4000 |
| liq_threshold_bps | 5500 |
| liq_bonus_bps | 800 |
| close_factor_bps | 5000 |
| ema_alpha_bps | 2000 |
| max_divergence_bps | 1500 (15 percentage points) |
| ltv_ramp_secs | 2 days |
| borrow_cutoff_secs | 6 hours |
| close_buffer_secs | 1 hour |
| max_staleness_secs | 120 |
| debt_ceiling | from pool depth at listing |

Health factor:

```
price_yes = min(spot, ema, fair)          price_no = 1 − max(spot, ema, fair)
collateral_value = collateral × price
health = collateral_value × liq_threshold / debt
liquidatable if health < 1  OR  now ≥ end_ts − close_buffer  OR  market resolved
```

Resolution rule (published with every market): the resolution price is the CoinGecko USD price of the token's coin ID at the first data point at or after `end_ts`, from `/coins/{id}/market_chart/range` (or on-chain pool OHLCV for tokens without a coin ID). If no data point exists within 30 minutes after `end_ts`, the agent does not resolve; it posts a "delayed" notice and retries.

## 10. Architecture

```
                         CoinGecko API (REST / WebSocket / MCP)
                                   │
                    ┌──────────────┴──────────────┐
                    ▼                             ▼
          Market Agent (TS, cron)          Keeper (TS)
          scout → create → resolve         push spot + fair price,
          evidence → memo hash             liquidate + swap (one tx)
                    │                             │
                    ▼                             ▼
          pm-AMM program (existing) ◄─ read ── Rugo Markets program (Anchor 1.0)
                    ▲                             ▲
                    └──────── Web app (Vite + React, burner wallet) ┘
                              Telegram / X feed, dashboard
```

- **Rugo Markets program:** `programs/rugo`. Accounts `Pool`, `ListedMarket`, `Loan`, `LenderPosition`. pm-AMM `Market` read by byte offset (verified against pm-AMM IDL).
- **Keeper and agent:** TypeScript (CommonJS, `tsx`), `@pm-amm/sdk`, `@anchor-lang/core`, `@solana/web3.js` v1, CoinGecko TypeScript SDK or REST. RPC via Helius (`RPC_URL`).
- **Shared module:** `fairPrice(S, K, σ, T)`, `sigmaFromHistory(prices)`, evidence builder.
- **Secrets:** `COINGECKO_API_KEY`, keypair paths in `.env` (git-ignored). `.env.example` committed.

Program change from v1: `ListedMarket` gains `fair_price: u64` and `params.max_divergence_bps: u16`; `push_price` takes `(yes_price, fair_price)`; new error `PriceDivergence`.

## 11. CoinGecko endpoints (planned)

| Use | Endpoint (Analyst plan) |
|---|---|
| Candidate tokens | `/search/trending`, `/coins/top_gainers_losers`, `/coins/categories` |
| Current price S | `/simple/price`, `/onchain/simple/networks/solana/token_price/{addresses}` |
| Volatility σ | `/coins/{id}/market_chart` (hourly/daily), `/onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` |
| Liquidity / safety filters | `/onchain/networks/solana/tokens/{address}/info`, `/onchain/networks/solana/tokens/{address}/pools`, megafilter |
| Resolution price | `/coins/{id}/market_chart/range`, pool OHLCV |

Verify exact paths and plan access against the CoinGecko docs before building each call.

## 12. Success metrics

Solana hackathon:
- End-to-end devnet demo with no manual fixes.
- Recorded liquidation through pm-AMM and a blocked manipulation attempt.
- 10+ external wallets open a loan.

CoinGecko track:
- Agent runs unattended for 3+ days before submission.
- 20+ markets created and resolved, each with an on-chain evidence hash.
- Zero resolutions without evidence; every skipped market has a logged reason.

pm-AMM bounty (traction-weighted): users, trades, volume and fees generated on agent-created markets.

## 13. Timeline

| Date | Work |
|---|---|
| Wed 2 Dec | PRD v2. Program scaffold (done). Toolchain in WSL |
| Thu 3 Dec | Program builds, add fair-price guard, deploy to devnet. Agent v0: fair price + create market |
| Fri 4 Dec | Keeper: push spot + fair, liquidation with pm-AMM swap in one tx |
| Sat 5 Dec | Web app: markets, position, lend, burner wallet |
| Sun 6 Dec | Demo markets, crash + manipulation scripts, polish |
| Mon 7 Dec | Video, README, submit draft to Solana hackathon (edits allowed until close) |
| Tue 8 Dec | Final Solana submission before 4:00pm ET |
| Wed 9 – Fri 11 Dec | Agent: scheduled scouting, filters, auto-resolve, evidence memo, feed |
| Sat 12 Dec | Claim deadline for free Analyst access (if not already done). Agent runs unattended |
| Sun 13 – Mon 14 Dec | Dashboard, receipts page, README, screenshots, 3-minute video |
| Tue 15 Dec | Submit to CoinGecko AI Agents track |

Submit early to the Solana hackathon (day 2) so the Helius Developer plan upgrade starts.

## 14. Open questions

1. Same platform in both hackathons: confirm with CoinGecko organisers.
2. Which tokens: majors only (SOL, BTC, ETH, JUP) for reliable σ, or long-tail Solana tokens with on-chain OHLCV? Start with majors, add long tail for the CoinGecko story.
3. σ window and floor: 30-day hourly with a 30% annualised floor as a start.
4. Mainnet for pm-AMM traction: decide on 6 Dec; needs real USDC and carries real risk.
5. Interest rates for a one-week demo are tiny when annualised; consider a demo-mode multiplier.

## 15. References

- Solana hackathon: https://hackathons.solana.com/hackathons/perps-and-prediction-markets
- CoinGecko AI Agents track: https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data
- Long Tail hackathon: https://superteam.fun/earn/hackathon/long-tail/
- CoinGecko API docs: https://docs.coingecko.com/ · endpoint list https://docs.coingecko.com/reference/endpoint-overview
- pm-AMM: https://predict-pm-amm.dev/ · builder kit https://predict-pm-amm.dev/hackathon.md · repo https://github.com/sparkfun-labs/pm-amm
- Paradigm pm-AMM paper: https://www.paradigm.xyz/writing/pm-amm
- Prior art: https://gondor.fi/ · https://predmart.com/about
- Helius docs: https://www.helius.dev/docs
