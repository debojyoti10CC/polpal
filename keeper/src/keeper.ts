/**
 * Rugo Markets keeper.
 *
 * Every tick:
 *   1. For each listed market: read the pm-AMM pool price (spot), compute the
 *      CoinGecko fair price for the market's question, push both on-chain.
 *   2. Scan loans with debt, compute health with the program's own rules.
 *   3. Liquidate unhealthy or expiring loans and sell the seized outcome tokens
 *      back into the pm-AMM pool in the same transaction.
 *
 * Run: npm run keeper   (DRY_RUN=1 to log without sending)
 */
import fs from "fs";
import path from "path";
import { BN } from "@anchor-lang/core";
import type { MarketAccount } from "@pm-amm/sdk";
import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { cfg, loadKeypair, loadRegistry, MarketMeta } from "./config";
import { agentEvents, resolveDue, scout, writeOffs } from "./agent";
import { startServer } from "./server";
import { chain, computed, cg, recentDecisions, recordDecision } from "./decisions";
import { guardian, guardianAlerts, forgetLoan, pruneAlerts } from "./research";
import { getSigma, getUsdPrice } from "./coingecko";
import { fairPrice, toMicro } from "./fair-price";
import { fetchMarkets, marketState, minOutput, quoteSwap } from "./pm-amm-helpers";
import {
  Ctx,
  big,
  fmtPct,
  fmtUsdc,
  makeCtx,
  paramsView,
  poolPda,
  sendIxs,
  swapAtaIxs,
  tokenBalance,
} from "./rugo";
import { SIDE_YES, liquidationPlan, loanHealth } from "./risk";

const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

interface FairQuote {
  fair: bigint;
  spot: number;
  sigma: number;
  spotEvidence?: import("./coingecko").Evidence;
  evidence: { source: string; endpoint: string; fetchedAt: string }[];
}

/** CoinGecko fair YES price (6 decimals) for a registered market, with its inputs, or null. */
async function computeFair(meta: MarketMeta | undefined, now: number): Promise<FairQuote | null> {
  if (!meta) return null;
  try {
    const [px, sg] = await Promise.all([getUsdPrice(meta.coingeckoId), getSigma(meta.coingeckoId)]);
    const p = fairPrice({ spot: px.price, strike: meta.strike, sigma: sg.sigma, secondsToExpiry: meta.endTs - now });
    const ev = (e: { source: string; endpoint: string; fetchedAt: string }) => ({
      source: e.source,
      endpoint: e.endpoint,
      fetchedAt: e.fetchedAt,
    });
    return { fair: BigInt(toMicro(p)), spot: px.price, sigma: sg.sigma, spotEvidence: px.evidence, evidence: [ev(px.evidence), ev(sg.evidence)] };
  } catch (e) {
    log(`fair price failed for ${meta.coingeckoId}: ${(e as Error).message}`);
    return null;
  }
}

/** Price history per market for the web app's charts: [ts, poolYes, fairYes|null, spotUsd|null]. */
type HistPoint = [number, number, number | null, number | null];
const HISTORY_FILE = path.join(cfg.dataDir, "price-history.json");
const HISTORY_EVERY_SECS = 120;
const HISTORY_MAX = 720; // 24 h at 2-minute spacing
let history: Record<string, HistPoint[]> | null = null;

function recordHistory(pmKey: string, point: HistPoint) {
  if (!history) {
    try {
      history = JSON.parse(fs.readFileSync(HISTORY_FILE, "utf8"));
    } catch {
      history = {};
    }
  }
  const h = (history![pmKey] ??= []);
  const last = h[h.length - 1];
  if (last && point[0] - last[0] < HISTORY_EVERY_SECS) return;
  h.push(point);
  if (h.length > HISTORY_MAX) h.splice(0, h.length - HISTORY_MAX);
  try {
    fs.writeFileSync(HISTORY_FILE, JSON.stringify(history));
  } catch (e) {
    log(`history write failed: ${(e as Error).message}`);
  }
}

/**
 * Public agent feed for the web app: every registered market with the CoinGecko
 * inputs behind its fair price. Contains no secrets (the API key is a header,
 * never part of the evidence).
 */
function writeAgentFeed(registry: Record<string, MarketMeta>, quotes: Map<string, FairQuote>) {
  if (!cfg.agentFeedFile) return;
  const markets: Record<string, unknown> = {};
  for (const [k, meta] of Object.entries(registry)) {
    const q = quotes.get(k);
    markets[k] = {
      question: meta.question,
      coingeckoId: meta.coingeckoId,
      strike: meta.strike,
      endTs: meta.endTs,
      sigma: q?.sigma ?? meta.sigma,
      openingFairPrice: meta.openingFairPrice,
      createdAt: meta.createdAt,
      marketId: meta.marketId,
      ...(meta.resolution && { resolution: meta.resolution }),
      ...(q && { spot: q.spot, fair: Number(q.fair) / 1e6, evidence: q.evidence }),
      ...(history?.[k] && { history: history[k] }),
      ...(meta.tier && { tier: meta.tier }),
      ...(meta.group && { group: meta.group }),
    };
  }
  try {
    fs.mkdirSync(path.dirname(cfg.agentFeedFile), { recursive: true });
    fs.writeFileSync(cfg.agentFeedFile, JSON.stringify({
        updatedAt: Math.floor(Date.now() / 1000),
        collateralMint: cfg.usdcMint.toBase58(),
        markets,
        events: agentEvents(),
        decisions: recentDecisions(80),
        guardian: guardianAlerts(),
      }));
  } catch (e) {
    log(`agent feed write failed: ${(e as Error).message}`);
  }
}

/** Last divergence-guard state per market, so a decision is recorded only on change. */
const guardState = new Map<string, boolean>();

async function tick(ctx: Ctx) {
  const now = Math.floor(Date.now() / 1000);
  const pool = poolPda();
  const poolAcc = await ctx.program.account.pool.fetchNullable(pool);
  if (!poolAcc) {
    log("pool not initialised yet: run `npm run setup:pool`");
    return;
  }
  const registry = loadRegistry();

  const listed = (await ctx.program.account.listedMarket.all()).filter(l => l.account.pool.equals(pool));
  if (listed.length === 0) {
    log("no listed markets: run `npm run create:market`");
    return;
  }
  const pmAccounts = await fetchMarkets(ctx.pm, listed.map((l) => l.account.pmMarket));
  const pmByKey = new Map<string, MarketAccount>();
  listed.forEach((l, i) => pmAccounts[i] && pmByKey.set(l.account.pmMarket.toBase58(), pmAccounts[i]!));

  // ------------------------------------------------------- 1. push prices
  // Prices we successfully pushed this tick, with the EMA the program will store.
  const pushed = new Map<string, { yes: bigint; fair: bigint; ema: bigint }>();
  const pending: { key: string; yes: bigint; fair: bigint; ema: bigint; ix: TransactionInstruction }[] = [];
  const quotes = new Map<string, FairQuote>();
  for (const l of listed) {
    const pmKey = l.account.pmMarket.toBase58();
    const pm = pmByKey.get(pmKey);
    if (!pm || pm.resolved) continue;
    const state = marketState(pm, now);
    if (state.expired) continue;

    const spot = BigInt(toMicro(state.price));
    const quote = await computeFair(registry[pmKey], now);
    if (quote) quotes.set(pmKey, quote);
    const fair = quote?.fair ?? spot; // unregistered market: no guard
    const alpha = BigInt(paramsView(l.account.params).emaAlphaBps);
    const oldEma = big(l.account.yesEma);
    const ema = big(l.account.priceTs) === 0n ? spot : (spot * alpha + oldEma * (10_000n - alpha)) / 10_000n;
    log(`${registry[pmKey]?.question ?? pmKey.slice(0, 8)}  pool ${fmtPct(spot)}  fair ${fmtPct(fair)}`);
    recordHistory(pmKey, [now, state.price, quote ? Number(quote.fair) / 1e6 : null, quote?.spot ?? null]);
    if (quote) {
      const gapBps = Number(((spot > fair ? spot - fair : fair - spot) * 10_000n) / 1_000_000n);
      const limit = paramsView(l.account.params).maxDivergenceBps;
      const tripped = gapBps > limit;
      if (guardState.get(pmKey) !== undefined && guardState.get(pmKey) !== tripped) {
        const q = registry[pmKey]?.question ?? pmKey.slice(0, 8);
        recordDecision({
          kind: "guard",
          subject: pmKey,
          title: tripped ? `Divergence guard ON for "${q}"` : `Divergence guard cleared for "${q}"`,
          inputs: [
            chain("Pool YES price", +(state.price * 100).toFixed(2), pmKey, "%"),
            computed("CoinGecko fair YES", +(Number(fair) / 1e4).toFixed(2), "Φ((ln(S/K) − σ²T/2)/(σ√T))", "%"),
            ...(quote.spotEvidence ? [cg("Spot", quote.spot, quote.spotEvidence, "USD")] : []),
            computed("Gap", gapBps / 100, "|pool − fair|", "%"),
            chain("Limit", limit / 100, l.publicKey.toBase58(), "%"),
          ],
          rule: "New borrows and collateral withdrawals pause while |pool − fair| > max_divergence_bps.",
          outcome: tripped
            ? "Pool price moved away from what CoinGecko data supports: new risk paused on-chain at the next push."
            : "Pool and fair value agree again: borrowing resumes.",
        });
      }
      guardState.set(pmKey, tripped);
    }

    pending.push({
      key: l.publicKey.toBase58(),
      yes: spot,
      fair,
      ema,
      ix: await ctx.program.methods
        .pushPrice(new BN(spot.toString()), new BN(fair.toString()))
        .accountsStrict({ oracle: ctx.payer.publicKey, pool, listedMarket: l.publicKey })
        .instruction(),
    });
  }
  // Up to 6 price pushes per transaction. Only successful pushes count as fresh.
  for (let i = 0; i < pending.length; i += 6) {
    const batch = pending.slice(i, i + 6);
    try {
      if (!cfg.dryRun) await sendIxs(ctx, batch.map((b) => b.ix), 200_000);
      for (const b of batch) pushed.set(b.key, b);
    } catch (e) {
      log(`push_price failed: ${(e as Error).message}`);
    }
  }

  writeAgentFeed(registry, quotes);

  // --------------------------------------------------- 2. scan loans
  const loans = (await ctx.program.account.loan.all()).filter((l) => big(l.account.debtShares) > 0n);
  const listedByKey = new Map(listed.map((l) => [l.publicKey.toBase58(), l]));
  const index = big(poolAcc.borrowIndex);

  pruneAlerts(new Set(loans.map((x) => x.publicKey.toBase58())));
  for (const loan of loans) {
    const l = listedByKey.get(loan.account.listedMarket.toBase58());
    if (!l) continue;
    const pm = pmByKey.get(l.account.pmMarket.toBase58());
    if (!pm) continue;
    if (pm.resolved && pm.winningSide !== loan.account.side) continue; // worthless collateral: agent writes it off
    const fresh = pushed.get(l.publicKey.toBase58());
    const params = paramsView(l.account.params);
    const prices = {
      yesPrice: fresh?.yes ?? big(l.account.yesPrice),
      yesEma: fresh?.ema ?? big(l.account.yesEma),
      fairPrice: fresh?.fair ?? big(l.account.fairPrice),
    };
    const h = loanHealth({
      collateral: big(loan.account.collateral),
      debtShares: big(loan.account.debtShares),
      borrowIndex: index,
      side: loan.account.side,
      prices,
      pm: { resolved: pm.resolved, winningSide: pm.winningSide },
      params,
      endTs: Number(l.account.endTs.toString()),
      now,
    });
    const tag = `loan ${loan.publicKey.toBase58().slice(0, 8)}`;
    const meta = registry[l.account.pmMarket.toBase58()];
    const q = quotes.get(l.account.pmMarket.toBase58());
    if (meta && q) {
      guardian(
        {
          loan: loan.publicKey.toBase58(),
          owner: loan.account.owner.toBase58(),
          meta,
          side: loan.account.side,
          collateral: big(loan.account.collateral),
          debt: h.debt,
          health: h.health,
          liqThresholdBps: params.liqThresholdBps,
          spot: q.spot,
          spotEvidence: q.spotEvidence,
          now,
        },
        SIDE_YES,
      );
    }
    if (!h.liquidatable) {
      log(`${tag} debt ${fmtUsdc(h.debt)} health ${h.health.toFixed(2)}`);
      continue;
    }
    log(`${tag} LIQUIDATABLE debt ${fmtUsdc(h.debt)} health ${h.health.toFixed(2)}${h.forced ? " (forced close)" : ""}`);
    try {
      await liquidate(ctx, loan, l, pm, h, params);
    } catch (e) {
      log(`${tag} liquidation failed: ${(e as Error).message}`);
    }
  }
}

async function liquidate(
  ctx: Ctx,
  loan: Awaited<ReturnType<Ctx["program"]["account"]["loan"]["all"]>>[number],
  l: Awaited<ReturnType<Ctx["program"]["account"]["listedMarket"]["all"]>>[number],
  pm: MarketAccount,
  h: ReturnType<typeof loanHealth>,
  params: ReturnType<typeof paramsView>,
) {
  const me = ctx.payer.publicKey;
  const collateral = big(loan.account.collateral);
  let { repay, seize } = liquidationPlan(h, collateral, params);

  // Cap the repay at what the keeper holds; recompute the seize for that amount.
  const usdc = await tokenBalance(ctx, cfg.usdcMint, me);
  if (usdc === 0n) throw new Error("keeper has no USDC to repay with");
  if (repay > usdc) {
    repay = usdc;
    seize = liquidationPlan({ ...h, debt: repay, forced: true }, collateral, params).seize;
  }

  const side = loan.account.side;
  const pmMarket = l.account.pmMarket;
  const outcomeMint = side === SIDE_YES ? pm.yesMint : pm.noMint;
  const collateralVault = side === SIDE_YES ? l.account.yesVault : l.account.noVault;
  const pool = poolPda();
  const poolAcc = await ctx.program.account.pool.fetch(pool);

  const ixs: TransactionInstruction[] = [...swapAtaIxs(me, pmMarket, ctx.pm, pm.authority)];
  ixs.push(
    await ctx.program.methods
      .liquidate(new BN(repay.toString()), new BN(((seize * 999n) / 1000n).toString()))
      .accountsStrict({
        liquidator: me,
        pool,
        vault: poolAcc.vault,
        listedMarket: l.publicKey,
        pmMarket,
        loan: loan.publicKey,
        collateralVault,
        liquidatorUsdc: ataOf(cfg.usdcMint, me),
        liquidatorToken: ataOf(outcomeMint, me),
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction(),
  );

  // Sell the seized tokens on pm-AMM in the same transaction, if the market still trades.
  const state = marketState(pm);
  let note = "holding seized tokens (market resolved or expired)";
  if (!state.resolved && !state.expired && seize > 0n) {
    const direction = side === SIDE_YES ? "yesToUsdc" : "noToUsdc";
    const quote = quoteSwap(pm, direction, Number(seize));
    if (quote.out >= Number(repay) * 0.98) {
      ixs.push(
        await ctx.pm.ix.swap({
          signer: me,
          market: pmMarket,
          direction,
          amountIn: new BN(seize.toString()),
          minOutput: new BN(minOutput(quote, 300).toString()),
          creatorAuthority: pm.authority,
          collateralMint: cfg.usdcMint,
        }),
      );
      note = `sold ${fmtUsdc(seize)} tokens for ~${fmtUsdc(BigInt(quote.out))} USDC`;
    } else {
      note = `swap would return ${fmtUsdc(BigInt(quote.out))} < repaid ${fmtUsdc(repay)}: holding tokens`;
    }
  }

  if (cfg.dryRun) {
    log(`[dry-run] liquidate repay ${fmtUsdc(repay)} seize ${fmtUsdc(seize)}; ${note}`);
    return;
  }
  const sig = await sendIxs(ctx, ixs, 1_400_000);
  log(`liquidated: repaid ${fmtUsdc(repay)} USDC, seized ${fmtUsdc(seize)}; ${note}; tx ${sig}`);
  forgetLoan(loan.publicKey.toBase58());
  recordDecision({
    kind: "liquidate",
    subject: loan.publicKey.toBase58(),
    title: `Liquidated loan ${loan.publicKey.toBase58().slice(0, 6)}${h.forced ? " (forced close)" : ""}`,
    inputs: [
      chain("Health", +h.health.toFixed(3), loan.publicKey.toBase58()),
      chain("Debt", fmtUsdc(h.debt), loan.publicKey.toBase58(), "USDC"),
      computed("Repaid", fmtUsdc(repay), "min(debt × close factor, keeper USDC)", "USDC"),
      computed("Seized", fmtUsdc(seize), "repaid × (1 + bonus) / collateral price", "tokens"),
    ],
    rule: "Liquidate below health 1.0, or any loan inside the close buffer before expiry.",
    outcome: note,
    sig,
  });
}

import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
const ataOf = (mint: PublicKey, owner: PublicKey) => getAssociatedTokenAddressSync(mint, owner);

async function main() {
  const payer = loadKeypair(cfg.keeperKeypairPath);
  const ctx = makeCtx(payer);
  log(`keeper ${payer.publicKey.toBase58()} on ${cfg.rpcUrl.replace(/api-key=[^&]+/, "api-key=***")}${cfg.dryRun ? " (dry run)" : ""}`);
  let lastTick = Math.floor(Date.now() / 1000);
  startServer(() => lastTick, ctx);
  for (;;) {
    try {
      await tick(ctx);
      lastTick = Math.floor(Date.now() / 1000);
    } catch (e) {
      log(`tick failed: ${(e as Error).message}`);
    }
    // Agent duties: settle expired markets, clear lost-side debt, keep markets open.
    for (const [name, step] of [
      ["resolve", resolveDue],
      ["write-off", writeOffs],
      ["scout", scout],
    ] as const) {
      try {
        await step(ctx, log);
      } catch (e) {
        log(`agent ${name} failed: ${(e as Error).message}`);
      }
    }
    await new Promise((r) => setTimeout(r, cfg.intervalSecs * 1000));
  }
}

if (require.main === module) main();
