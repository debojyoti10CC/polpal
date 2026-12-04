/**
 * Market Agent: the autonomous half of the keeper.
 *
 *   scout()    keeps AGENT_TARGET_LIVE markets open: picks a CoinGecko asset
 *              without a live market, prices a ~50% question, creates + lists it.
 *   resolve()  settles expired markets from CoinGecko data: the first
 *              /market_chart/range point at or after end_ts decides YES
 *              (price > strike) or NO. The evidence JSON is hashed (SHA-256)
 *              and the hash goes on-chain in a memo, in the same transaction
 *              as the pm-AMM resolve instruction.
 *   writeOffs() clears debt on loans whose collateral side lost.
 */
import { createHash } from "crypto";
import fs from "fs";
import path from "path";
import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { cfg, loadRegistry, saveMarketMeta, type MarketMeta } from "./config";
import { getPriceRange } from "./coingecko";
import { createAndListMarket } from "./market-factory";
import { big, fmtUsdc, poolPda, sendIxs, tokenBalance, faucet, type Ctx } from "./polylend";

const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
/** Resolution waits at most this long after end_ts for a CoinGecko data point. */
const RESOLVE_WINDOW_SECS = 1800;

export interface AgentEvent {
  ts: number;
  kind: "created" | "resolved" | "resolve-delayed" | "written-off" | "error";
  text: string;
  market?: string;
  sig?: string;
}

const events: AgentEvent[] = [];
export const agentEvents = () => events.slice(-30);
function record(e: Omit<AgentEvent, "ts">, log: (...a: unknown[]) => void) {
  events.push({ ...e, ts: Math.floor(Date.now() / 1000) });
  log(`[agent] ${e.text}${e.sig ? ` tx ${e.sig}` : ""}`);
}

// ------------------------------------------------------------------ resolve

/** Settle every registered market past end_ts that pm-AMM still shows unresolved. */
export async function resolveDue(ctx: Ctx, log: (...a: unknown[]) => void) {
  const now = Math.floor(Date.now() / 1000);
  const due = Object.values(loadRegistry()).filter((m) => !m.resolution && m.endTs <= now);
  for (const meta of due) {
    const pmMarket = new PublicKey(meta.pmMarket);
    try {
      const pm = await ctx.pm.fetchMarket(pmMarket);
      if (!pm) continue;
      if (pm.resolved) {
        // Resolved elsewhere (e.g. manually): record it and move on.
        saveMarketMeta({ ...meta, resolution: { side: pm.winningSide === 1 ? "yes" : "no", external: true } });
        continue;
      }
      const to = Math.min(now, meta.endTs + RESOLVE_WINDOW_SECS);
      const range = (iv?: "5m") => getPriceRange(meta.coingeckoId, meta.endTs - 60, to + 60, iv);
      const { prices, evidence } = await range("5m").catch(() => range());
      const point = prices.find(([ms]) => ms >= meta.endTs * 1000 && ms <= (meta.endTs + RESOLVE_WINDOW_SECS) * 1000);
      if (!point) {
        if (now > meta.endTs + RESOLVE_WINDOW_SECS) {
          record({ kind: "resolve-delayed", market: meta.pmMarket, text: `no CoinGecko point within 30 min of expiry for "${meta.question}"; resolution delayed` }, log);
        }
        continue; // data not published yet: try next tick
      }
      const side: "yes" | "no" = point[1] > meta.strike ? "yes" : "no";
      const doc = {
        version: 1,
        market: meta.pmMarket,
        question: meta.question,
        rule: "First CoinGecko /coins/{id}/market_chart/range price at or after end_ts; YES if price > strike.",
        coingeckoId: meta.coingeckoId,
        strike: meta.strike,
        endTs: meta.endTs,
        point: { ts: Math.floor(point[0] / 1000), priceUsd: point[1] },
        outcome: side.toUpperCase(),
        source: { endpoint: evidence.endpoint, params: evidence.params, fetchedAt: evidence.fetchedAt },
      };
      const json = JSON.stringify(doc);
      const hash = createHash("sha256").update(json).digest("hex");
      const memo = `polylend-agent resolve ${meta.pmMarket} ${side.toUpperCase()} sha256:${hash}`;

      const ixs: TransactionInstruction[] = [
        new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: ctx.payer.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(memo) }),
        await ctx.pm.ix.resolveMarket({ signer: ctx.payer.publicKey, market: pmMarket, side }),
      ];
      const sig = cfg.dryRun ? "dry-run" : await sendIxs(ctx, ixs, 200_000);

      fs.mkdirSync(cfg.evidenceDir, { recursive: true });
      fs.writeFileSync(path.join(cfg.evidenceDir, `${meta.pmMarket}.json`), json);
      saveMarketMeta({ ...meta, resolution: { side, priceUsd: point[1], pointTs: doc.point.ts, hash, sig } });
      record(
        { kind: "resolved", market: meta.pmMarket, sig, text: `resolved "${meta.question}" ${side.toUpperCase()}: CoinGecko $${point[1].toFixed(4)} vs strike $${meta.strike}` },
        log,
      );
    } catch (e) {
      record({ kind: "error", market: meta.pmMarket, text: `resolve failed for "${meta.question}": ${(e as Error).message}` }, log);
    }
  }
}

// -------------------------------------------------------------------- scout

/** "solana:SOL,bitcoin:BTC" -> [{ id, symbol }] */
function candidates() {
  return cfg.agentCoins
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [id, symbol] = s.split(":");
      return { id, symbol: symbol ?? id };
    });
}

let lastScout = 0;

/** Keep `agentTargetLive` markets open for borrowing; create at most one per call. */
export async function scout(ctx: Ctx, log: (...a: unknown[]) => void) {
  const now = Math.floor(Date.now() / 1000);
  if (cfg.agentTargetLive <= 0 || now - lastScout < cfg.agentScoutSecs) return;
  lastScout = now;

  // "Live" = more than a quarter of its life left (borrowing still useful).
  const live = Object.values(loadRegistry()).filter(
    (m) => !m.resolution && m.endTs - now > (m.endTs - m.createdAt) * 0.25,
  );
  if (live.length >= cfg.agentTargetLive) return;

  const taken = new Set(live.map((m) => m.coingeckoId));
  const pick = candidates().find((c) => !taken.has(c.id));
  if (!pick) return;

  try {
    const need = BigInt(Math.ceil((cfg.agentLiquidity + 20) * 1e6));
    if ((await tokenBalance(ctx, cfg.usdcMint, ctx.payer.publicKey)) < need) {
      await faucet(ctx, ctx.payer.publicKey).catch(() => {});
      if ((await tokenBalance(ctx, cfg.usdcMint, ctx.payer.publicKey)) < need) {
        record({ kind: "error", text: `scout: keeper needs ${cfg.agentLiquidity + 20} mUSDC to seed a market` }, log);
        return;
      }
    }
    if (cfg.dryRun) {
      log(`[agent] [dry-run] would create a ${pick.symbol} market`);
      return;
    }
    const { meta, sig } = await createAndListMarket(
      ctx,
      { coin: pick.id, symbol: pick.symbol, durationSecs: cfg.agentHours * 3600, liquidity: cfg.agentLiquidity, ceiling: cfg.agentCeiling },
      log,
    );
    record({ kind: "created", market: meta.pmMarket, sig, text: `created "${meta.question}" at fair ${(meta.openingFairPrice * 100).toFixed(1)}%` }, log);
  } catch (e) {
    record({ kind: "error", text: `scout failed for ${pick.id}: ${(e as Error).message}` }, log);
  }
}

// ---------------------------------------------------------------- write-offs

/** Loans whose side lost at resolution hold worthless collateral: write the debt off. */
export async function writeOffs(ctx: Ctx, log: (...a: unknown[]) => void) {
  const pool = poolPda();
  const poolAcc = await ctx.program.account.pool.fetch(pool);
  if (!poolAcc.admin.equals(ctx.payer.publicKey)) return;
  const loans = (await ctx.program.account.loan.all()).filter((l) => big(l.account.debtShares) > 0n);
  if (loans.length === 0) return;
  const listed = new Map((await ctx.program.account.listedMarket.all()).map((l) => [l.publicKey.toBase58(), l]));
  for (const loan of loans) {
    const l = listed.get(loan.account.listedMarket.toBase58());
    if (!l) continue;
    const pm = await ctx.pm.fetchMarket(l.account.pmMarket);
    const lost = pm?.resolved && pm.winningSide !== loan.account.side;
    if (!lost && big(loan.account.collateral) > 0n) continue;
    const debt = (big(loan.account.debtShares) * big(poolAcc.borrowIndex) + 10n ** 18n - 1n) / 10n ** 18n;
    try {
      const sig = cfg.dryRun
        ? "dry-run"
        : await ctx.program.methods
            .writeOffBadDebt()
            .accountsStrict({ admin: ctx.payer.publicKey, pool, listedMarket: l.publicKey, pmMarket: l.account.pmMarket, loan: loan.publicKey })
            .rpc();
      record({ kind: "written-off", market: l.account.pmMarket.toBase58(), sig, text: `wrote off ${fmtUsdc(debt)} mUSDC bad debt on loan ${loan.publicKey.toBase58().slice(0, 8)}` }, log);
    } catch (e) {
      record({ kind: "error", text: `write-off failed: ${(e as Error).message}` }, log);
    }
  }
}

export type { MarketMeta };
