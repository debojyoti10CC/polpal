# Specification audit

Scope: source review against `PRD.md` and `DESIGN.md`, dependency audits, and previously executed build/typecheck/tests and read-only devnet checks. Not a formal security audit. No transactions were submitted during this review.

## Verdict

Core lending and market-agent functionality exists, and devnet deployment/pool initialization are verified. Specification compliance is **partial**, with an important fail-open oracle issue to fix before demonstrating manipulation protection.

## Priority findings

### High — CoinGecko failure disables independent valuation

`keeper/src/keeper.ts:51–65,170–172`: `computeFair` returns null on API failure or absent registry metadata. The keeper then sets `fair = spot` and pushes it with a fresh on-chain timestamp. This removes the independent fair-value guard precisely when data is missing; it is not the PRD's skip-and-log behavior.

Recommended: skip the entire price push when independent valuation is unavailable. Recover missing registry metadata explicitly rather than silently treating AMM spot as fair value. Test API failure and missing metadata.

### High — upstream price freshness is not validated

`keeper/src/coingecko.ts:getUsdPrice` returns `last_updated_at`, but `keeper/src/keeper.ts:computeFair` and `keeper/src/market-factory.ts:createAndListMarket` do not check it. Stale CoinGecko data can be stamped as a fresh on-chain quote. Validate a finite, positive price and a sufficiently recent, nonfuture source timestamp before valuation/creation. Add stale-source tests.

### Medium — dry-run resolution mutates authoritative state

`keeper/src/agent.ts:resolveDue`: dry run skips the transaction but writes evidence and saves `resolution` with signature `dry-run`. Later normal runs exclude that market from resolution. Keep simulated outcomes out of authoritative registry state and verify dry-run followed by live execution.

### Medium — market creation is not restart-safe

`keeper/src/market-factory.ts:createAndListMarket` creates a pm-AMM market, saves metadata, then lists it in a separate transaction. If listing fails, registry state contains an unlisted market; there is no listing-retry stage in scout. Persist stage/status and retry listing existing markets before spending on replacements.

### Medium — agent safety filters and spending controls are incomplete

`keeper/src/research.ts:screenUniverse` checks category, market cap, volume, excluded assets, and prices for long-tail candidates. No Solana DEX-depth or mint/freeze-authority verification is implemented. Core candidates remain eligible even when market-data calls fail. History minimum is checked separately by `getSigma`.

`AGENT_LIQUIDITY` limits each seed, and target-live count limits concurrent useful markets, but neither is a durable daily/lifetime spending budget. Rolling replacements can continue spending indefinitely. Add a persisted budget if claiming PRD spend-cap compliance.

### Medium — test coverage is insufficient for financial flows

Only six TypeScript risk tests and two Rust math tests were located. No instruction-level integration suite was found for borrow/repay, account authorization, divergence, stale oracle rejection, liquidation, bad debt, or agent resolution. Existing happy-path devnet evidence is not equivalent to repeatable regression coverage.

### Medium — dependency advisories

`npm audit` reports 13 advisories per package: 7 moderate, 6 high. High-severity dependency entries include Anchor, pm-AMM SDK, SPL Token, buffer-layout-utils, bigint-buffer and toml; some entries are inherited advisories rather than distinct root flaws. Several have no automatic fix. Suggested SPL Token fixes involve a breaking downgrade; do not run `npm audit fix --force` blindly. Exploitability was not established in this review.

## Requirements status

| Area | Status | Evidence / gap |
|---|---|---|
| Pool deposit/withdraw, shares, rates, reserves | Implemented in source | `programs/polylend/src/lib.rs`, `state.rs`; full instruction tests missing |
| Market listing and pm-AMM validation | Implemented in source | `lib.rs`, `pm_amm.rs` |
| Borrow, repay, collateral management | Implemented in source | `lib.rs`; browser transactions not tested |
| Conservative YES/NO valuation, divergence, LTV ramp, cutoff | Implemented in source | `state.rs`; off-chain fail-open undermines guard |
| Liquidation and bad-debt write-off | Implemented in source | `lib.rs`, keeper liquidation transaction builder |
| Agent creation, monitoring, resolution memo | Implemented in source | `market-factory.ts`, `keeper.ts`, `agent.ts` |
| Resolution evidence | Partial | Selected point, endpoint, parameters and fetch time stored; full returned data-point set required by PRD flow is omitted; external resolutions are accepted without a local receipt |
| Scouting | Partial | Category/core screening, not trending/gainers or full on-chain safety checks |
| Public dashboard/feed | Implemented in source | Agent page and keeper HTTP/feed; Telegram/X publishing not found |
| Always-on operation and metrics | Not established | Recent live oracle updates observed, but 3-day uptime, 20 evidenced resolutions and 10 external borrowers not verified |
| Web markets/trading/borrow/lend/portfolio/burner | Implemented in source | Build passed; end-to-end browser and wallet testing outstanding |
| Submission materials | Incomplete | README exists; dedicated API/Solana-use sections, screenshots and video not found |
| Organizer approval / eligibility | Unverified | Cannot establish from source |

## Design audit

- Semantic token system, visible focus styles, reduced-motion support, modal Escape handling and focus trapping exist.
- Documented and implemented surface/border colors differ (`tokens.css` uses raised `#0b0b0d`, muted `#111113`, border `#1f1f23`, versus the design document's values). Reconcile the source of truth.
- README typography and agent-default descriptions are outdated relative to code/design: README says Geist UI typography and target-live 3, while design specifies Die Grotesk B/fallback and config defaults to 4.
- Keyboard navigation across all pages, contrast measurements, screen-reader behavior, loading/error states and 375px overflow remain unverified. Do not claim WCAG compliance from static review.

## Checks completed

- `app`: clean lockfile dependency installation; production build passed (bundle-size and browser-externalization warnings).
- `keeper`: clean lockfile dependency installation; typecheck passed; 6/6 tests passed.
- Both documented Solana programs verified deployed on devnet.
- Pool fetched successfully: 535.50 mUSDC cash, 7.50 mUSDC debt at the earlier check; live oracle updates observed.
- Both npm dependency trees audited.

## Suggested order

1. Fix fail-open valuation and validate upstream quote freshness, with tests.
2. Fix dry-run registry mutations and creation/listing recovery.
3. Add financial-instruction and agent-resolution integration tests.
4. Implement required safety filters/budget or explicitly reduce documented scope.
5. Run browser wallet flows and accessibility/mobile checks.
6. Reconcile docs and finish submission evidence/materials.

Rust tests/build, byte-for-byte deployed-binary matching, private credentials, hosting uptime, browser interactions and new on-chain transactions were not checked in this audit. No implementation changes were made.
