/**
 * The agent's research layer: what to list, how risky it is, and how close each
 * borrower is to liquidation in terms of the underlying asset's price.
 *
 *   screenUniverse()  ranks core assets and long-tail Solana-ecosystem tokens
 *                     from CoinGecko /coins/markets and picks the next market.
 *   riskTier()        maps measured volatility and 24 h volume to listing limits.
 *   guardian()        converts each loan's liquidation price (a YES probability)
 *                     into the CoinGecko spot price that would trigger it.
 *
 * Every number is either fetched (CoinGecko evidence attached), read on-chain,
 * or computed by a named formula, and is written to a decision record.
 */
import { cfg, type MarketMeta } from "./config";
import { getCategoryMarkets, getMarketsByIds, type Evidence, type MarketRow } from "./coingecko";
import { cg, chain, computed, recordDecision } from "./decisions";
import { spotForFair } from "./fair-price";

// ------------------------------------------------------------------ screen

/** Liquid staking tokens, wrapped assets and stablecoins track another asset: not interesting markets. */
const EXCLUDE_SYMBOLS = new Set(["usdc", "usdt", "pyusd", "usds", "usde", "dai", "fdusd", "msol", "jitosol", "bsol", "jupsol", "inf", "bnsol", "wsol", "sol", "wbtc", "weth", "cbbtc", "eth", "btc"]);

export interface ScreenRow {
  id: string;
  symbol: string;
  price: number;
  volume: number;
  mcap: number;
  change24h: number;
  group: "core" | "long-tail";
  status: "picked" | "eligible" | "live" | "filtered";
  reason?: string;
}

export interface ScreenResult {
  pick: { id: string; symbol: string; group: "core" | "long-tail"; volume: number } | null;
  rows: ScreenRow[];
  evidence: Evidence | null;
}

const core = () =>
  cfg.agentCoins
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [id, symbol] = s.split(":");
      return { id, symbol: (symbol ?? id).toUpperCase() };
    });

/**
 * Rank candidates. Long-tail slots are filled first (up to AGENT_LONG_TAIL_SLOTS
 * live long-tail markets), then core assets. Long-tail tokens must clear
 * AGENT_MIN_VOLUME of 24 h volume and AGENT_MIN_MCAP of market cap.
 */
export async function screenUniverse(live: MarketMeta[]): Promise<ScreenResult> {
  const liveIds = new Set(live.map((m) => m.coingeckoId));
  const coreList = core();
  const coreIds = new Set(coreList.map((c) => c.id));
  const rows: ScreenRow[] = [];
  let evidence: Evidence | null = null;
  let market: MarketRow[] = [];

  if (cfg.agentCategory) {
    try {
      const r = await getCategoryMarkets(cfg.agentCategory, 60);
      market = r.rows;
      evidence = r.evidence;
    } catch {
      /* CoinGecko unavailable: fall back to core assets only */
    }
  }
  const missing = coreList.map((c) => c.id).filter((id) => !market.some((m) => m.id === id));
  let coreRows: MarketRow[] = [];
  if (missing.length) {
    try {
      coreRows = (await getMarketsByIds(missing)).rows;
    } catch {
      /* volumes stay 0 for these; their tier falls back to C */
    }
  }
  const byId = new Map([...market, ...coreRows].map((m) => [m.id, m]));

  for (const c of coreList) {
    const m = byId.get(c.id);
    rows.push({
      id: c.id,
      symbol: c.symbol,
      price: m?.current_price ?? 0,
      volume: m?.total_volume ?? 0,
      mcap: m?.market_cap ?? 0,
      change24h: m?.price_change_percentage_24h ?? 0,
      group: "core",
      status: liveIds.has(c.id) ? "live" : "eligible",
    });
  }
  for (const m of market) {
    if (coreIds.has(m.id)) continue;
    const row: ScreenRow = {
      id: m.id,
      symbol: m.symbol.toUpperCase(),
      price: m.current_price,
      volume: m.total_volume ?? 0,
      mcap: m.market_cap ?? 0,
      change24h: m.price_change_percentage_24h ?? 0,
      group: "long-tail",
      status: "eligible",
    };
    if (liveIds.has(m.id)) row.status = "live";
    else if (EXCLUDE_SYMBOLS.has(m.symbol.toLowerCase()) || /staked|wrapped|bridged|usd/i.test(m.name))
      (row.status = "filtered"), (row.reason = "tracks another asset");
    else if (Math.abs(row.price - 1) < 0.03 && Math.abs(row.change24h) < 1)
      (row.status = "filtered"), (row.reason = "stablecoin (price ≈ $1)");
    else if (row.mcap > cfg.agentMaxMcap)
      (row.status = "filtered"), (row.reason = `market cap > $${(cfg.agentMaxMcap / 1e9).toFixed(0)}B: not long tail`);
    else if (row.volume < cfg.agentMinVolume) (row.status = "filtered"), (row.reason = `24h volume < $${(cfg.agentMinVolume / 1e6).toFixed(0)}M`);
    else if (row.mcap < cfg.agentMinMcap) (row.status = "filtered"), (row.reason = `market cap < $${(cfg.agentMinMcap / 1e6).toFixed(0)}M`);
    else if (!(row.price > 0)) (row.status = "filtered"), (row.reason = "no price");
    rows.push(row);
  }

  const liveLongTail = live.filter((m) => !coreIds.has(m.coingeckoId)).length;
  const eligible = (g: ScreenRow["group"]) => rows.filter((r) => r.group === g && r.status === "eligible").sort((a, b) => b.volume - a.volume);
  const wantLongTail = liveLongTail < cfg.agentLongTailSlots;
  const pickRow = (wantLongTail ? eligible("long-tail")[0] : undefined) ?? eligible("core")[0] ?? eligible("long-tail")[0];
  if (pickRow) pickRow.status = "picked";

  // Keep the table readable: picked + live + core + the top long-tail rows by volume.
  const shown = [
    ...rows.filter((r) => r.group === "core" || r.status === "picked" || r.status === "live"),
    ...rows.filter((r) => r.group === "long-tail" && r.status !== "picked" && r.status !== "live").slice(0, 10),
  ];
  return {
    pick: pickRow ? { id: pickRow.id, symbol: pickRow.symbol, group: pickRow.group, volume: pickRow.volume } : null,
    rows: shown,
    evidence,
  };
}

// --------------------------------------------------------------- risk tier

export interface Tier {
  tier: "A" | "B" | "C";
  maxLtvBps: number;
  liqThresholdBps: number;
  liqBonusBps: number;
  ceiling: number;
  reason: string;
}

/**
 * Listing limits from data. Higher volatility means a bigger probability move
 * per hour, and lower volume means a thinner exit for liquidations, so both cut
 * the loan-to-value and the debt ceiling.
 */
export function riskTier(sigma: number, volume24h: number, maxCeiling: number): Tier {
  if (sigma <= 0.8 && volume24h >= 100e6)
    return { tier: "A", maxLtvBps: 4000, liqThresholdBps: 5500, liqBonusBps: 800, ceiling: maxCeiling, reason: "σ ≤ 80% and 24h volume ≥ $100M" };
  if (sigma <= 1.3 && volume24h >= 20e6)
    return { tier: "B", maxLtvBps: 3000, liqThresholdBps: 4500, liqBonusBps: 1000, ceiling: Math.round(maxCeiling * 0.66), reason: "σ ≤ 130% and 24h volume ≥ $20M" };
  return { tier: "C", maxLtvBps: 2000, liqThresholdBps: 3500, liqBonusBps: 1200, ceiling: Math.round(maxCeiling * 0.33), reason: "high volatility or thin volume" };
}

// ---------------------------------------------------------------- guardian

export interface GuardianAlert {
  loan: string;
  owner: string;
  market: string;
  question: string;
  side: "YES" | "NO";
  health: number;
  debt: number;
  /** YES probability at which the loan becomes liquidatable. */
  liqYes: number;
  /** CoinGecko spot (USD) at which the fair YES price reaches liqYes. */
  liqSpot: number;
  spot: number;
  /** How far spot can move against the borrower before liquidation, as a fraction of spot. */
  distance: number;
  level: "ok" | "watch" | "critical" | "liquidatable";
  text: string;
  ts: number;
}

export interface GuardianInput {
  loan: string;
  owner: string;
  meta: MarketMeta;
  side: number; // 0 = YES (program SIDE_YES), 1 = NO
  collateral: bigint; // micro tokens
  debt: bigint; // micro USDC
  health: number;
  liqThresholdBps: number;
  spot: number;
  spotEvidence?: Evidence;
  now: number;
}

const alerts = new Map<string, GuardianAlert>();
export const guardianAlerts = () => [...alerts.values()].sort((a, b) => a.distance - b.distance);

const usd = (x: number) => (x >= 100 ? x.toFixed(2) : x >= 1 ? x.toFixed(4) : x.toPrecision(4));

/** Update one loan's alert; records a decision when the alert level changes. */
export function guardian(i: GuardianInput, sideYes: number) {
  if (i.debt === 0n || i.collateral === 0n) {
    alerts.delete(i.loan);
    return;
  }
  // collateral * price * threshold = debt  =>  price at liquidation (per token, 0..1)
  const pTok = (Number(i.debt) * 10_000) / (Number(i.collateral) * i.liqThresholdBps);
  const isYes = i.side === sideYes;
  const liqYes = isYes ? pTok : 1 - pTok;
  const T = i.meta.endTs - i.now;
  let liqSpot: number;
  if (liqYes >= 1) liqSpot = isYes ? Infinity : 0;
  else if (liqYes <= 0) liqSpot = isYes ? 0 : Infinity;
  else liqSpot = spotForFair(liqYes, i.meta.strike, i.meta.sigma, T);
  const distance = isYes ? (i.spot - liqSpot) / i.spot : (liqSpot - i.spot) / i.spot;
  const level: GuardianAlert["level"] = i.health < 1 ? "liquidatable" : distance < 0.03 || i.health < 1.1 ? "critical" : distance < 0.1 ? "watch" : "ok";
  const sym = i.meta.question.split(" ")[0];
  const dir = isYes ? "falls below" : "rises above";
  const text =
    level === "liquidatable"
      ? `Liquidatable now (health ${i.health.toFixed(2)}).`
      : Number.isFinite(liqSpot) && liqSpot > 0
        ? `Liquidated if ${sym} ${dir} $${usd(liqSpot)} (now $${usd(i.spot)}, ${(distance * 100).toFixed(1)}% away). Health ${i.health.toFixed(2)}.`
        : `Safe at any ${sym} price before expiry. Health ${i.health.toFixed(2)}.`;
  const alert: GuardianAlert = {
    loan: i.loan,
    owner: i.owner,
    market: i.meta.pmMarket,
    question: i.meta.question,
    side: isYes ? "YES" : "NO",
    health: i.health,
    debt: Number(i.debt) / 1e6,
    liqYes,
    liqSpot: Number.isFinite(liqSpot) ? liqSpot : -1,
    spot: i.spot,
    distance: Number.isFinite(distance) ? distance : 1,
    level,
    text,
    ts: i.now,
  };
  const prev = alerts.get(i.loan);
  alerts.set(i.loan, alert);
  if (prev?.level === level) return;
  recordDecision({
    kind: "alert",
    subject: i.loan,
    title: `Guardian ${level.toUpperCase()}: ${sym} ${alert.side} loan ${i.loan.slice(0, 6)}`,
    inputs: [
      chain("Debt", +(Number(i.debt) / 1e6).toFixed(2), i.loan, "mUSDC"),
      chain("Collateral", +(Number(i.collateral) / 1e6).toFixed(2), i.loan, `${alert.side} tokens`),
      chain("Liquidation threshold", i.liqThresholdBps / 100, i.meta.pmMarket, "%"),
      computed("YES price at liquidation", +(liqYes * 100).toFixed(2), "debt / (collateral × threshold), mirrored for NO", "%"),
      i.spotEvidence ? cg(`${sym} spot`, i.spot, i.spotEvidence, "USD") : computed(`${sym} spot`, i.spot, "last CoinGecko quote", "USD"),
      computed(`${sym} price at liquidation`, Number.isFinite(liqSpot) ? +usd(liqSpot) : "none", "K · exp(Φ⁻¹(p) σ√T + σ²T/2)", "USD"),
    ],
    rule: "critical: < 3% away or health < 1.1; watch: < 10% away",
    outcome: text,
  });
}

export const forgetLoan = (loan: string) => alerts.delete(loan);
export function pruneAlerts(keep: Set<string>) {
  for (const k of alerts.keys()) if (!keep.has(k)) alerts.delete(k);
}
