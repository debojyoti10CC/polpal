/**
 * Chain state for the whole app, polled every config.pollMs: the pool, every
 * listed market with its pm-AMM account, and (when connected) the user's
 * balances, loans and lender position.
 */
import type { MarketAccount } from "@pm-amm/sdk";
import { PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { config } from "./config";
import { big, connection, lenderPda, marketName, paramsView, pm, poolPda, program } from "./client";
import { fetchMarkets, marketState, type MarketState } from "./pm-amm-helpers";
import { BPS, PRICE_ONE, SIDE_YES, WAD, collateralPrice, debtFromShares, effectiveMaxLtvBps, loanHealth, type LoanHealth, type RiskParamsView } from "./risk";
import { useWallet } from "./wallet";

export interface PoolView {
  address: PublicKey;
  vault: PublicKey;
  cash: bigint;
  debt: bigint;
  reserves: bigint;
  lenderAssets: bigint;
  totalLenderShares: bigint;
  borrowIndex: bigint;
  utilizationBps: number;
  borrowApr: number;
  supplyApr: number;
  oracle: PublicKey;
}

export type MarketStatus = "live" | "ramping" | "borrow-closed" | "closing" | "expired" | "resolved" | "paused";

export interface MarketView {
  listed: PublicKey;
  pmMarket: PublicKey;
  pm: MarketAccount;
  name: string;
  state: MarketState;
  params: RiskParamsView;
  yesPrice: bigint;
  yesEma: bigint;
  fairPrice: bigint;
  priceTs: number;
  endTs: number;
  paused: boolean;
  debt: bigint;
  debtCeiling: bigint;
  status: MarketStatus;
  effectiveLtvBps: number;
  divergenceBps: number;
  divergenceBlocked: boolean;
  stale: boolean;
}

export interface LoanView {
  address: PublicKey;
  market: MarketView;
  side: number;
  collateral: bigint;
  debtShares: bigint;
  health: LoanHealth;
  /** YES price (micro) at which this loan becomes liquidatable; null when no debt. */
  liqYesPrice: bigint | null;
}

export interface UserView {
  sol: number;
  usdc: bigint;
  tokens: Map<string, bigint>;
  lenderShares: bigint;
  lenderAssets: bigint;
  loans: LoanView[];
}

export interface AgentFeed {
  collateralMint: string;
  updatedAt: number;
  markets: Record<
    string,
    {
      question: string;
      coingeckoId: string;
      strike: number;
      endTs: number;
      sigma: number;
      spot?: number;
      fair?: number;
      openingFairPrice?: number;
      evidence?: { source: string; endpoint: string; fetchedAt: string }[];
      resolution?: { side: "yes" | "no"; priceUsd?: number; pointTs?: number; hash?: string; sig?: string; external?: boolean };
      /** [ts, poolYes, fairYes, spotUsd], about every 2 minutes, recorded by the keeper. */
      history?: [number, number, number | null, number | null][];
      tier?: { tier: string; maxLtvBps: number; liqThresholdBps: number; ceiling: number; reason: string };
      group?: string;
    }
  >;
  events?: { ts: number; kind: string; text: string; market?: string; sig?: string }[];
  decisions?: Decision[];
  guardian?: GuardianAlert[];
}

export interface DecisionInput {
  name: string;
  value: number | string;
  unit?: string;
  source:
    | { kind: "coingecko"; endpoint: string; params?: Record<string, string>; fetchedAt: string }
    | { kind: "chain"; account: string }
    | { kind: "computed"; formula: string };
}

export interface Decision {
  id: string;
  ts: number;
  kind: "screen" | "create" | "skip" | "risk-tier" | "guard" | "alert" | "liquidate" | "resolve" | "write-off";
  subject: string;
  title: string;
  inputs: DecisionInput[];
  rule: string;
  outcome: string;
  sig?: string;
  data?: { rows?: ScreenRow[]; screen?: string };
}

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

export interface GuardianAlert {
  loan: string;
  owner: string;
  market: string;
  question: string;
  side: "YES" | "NO";
  health: number;
  debt: number;
  liqYes: number;
  liqSpot: number;
  spot: number;
  distance: number;
  level: "ok" | "watch" | "critical" | "liquidatable";
  text: string;
  ts: number;
}

const nowSecs = () => Math.floor(Date.now() / 1000);

// ------------------------------------------------ local price samples
// Fallback for charts when the keeper feed has no history: the pool and
// on-chain fair price seen by this browser, kept for 24 h.
export type HistPoint = [number, number, number | null, number | null];
const HIST_KEY = "polylend.hist.v1";
const local: Record<string, HistPoint[]> = (() => {
  try {
    return JSON.parse(localStorage.getItem(HIST_KEY) ?? "{}");
  } catch {
    return {};
  }
})();
function sampleLocal(mv: MarketView[], now: number) {
  for (const m of mv) {
    if (m.state.resolved) continue;
    const h = (local[m.pmMarket.toBase58()] ??= []);
    if (h.length && now - h[h.length - 1][0] < 30) continue;
    h.push([now, m.state.price, m.fairPrice > 0n ? Number(m.fairPrice) / 1e6 : null, null]);
    while (h.length && now - h[0][0] > 86_400) h.shift();
  }
  try {
    localStorage.setItem(HIST_KEY, JSON.stringify(local));
  } catch {
    /* storage full or disabled: charts fall back to the feed only */
  }
}
export const localHistory = (pmKey: string): HistPoint[] => local[pmKey] ?? [];

function rateApr(rates: any, utilBps: number) {
  const base = Number(rates.baseBps), s1 = Number(rates.slope1Bps), s2 = Number(rates.slope2Bps);
  const opt = Number(rates.optimalUtilBps);
  const bps = utilBps <= opt ? base + (s1 * utilBps) / opt : base + s1 + (s2 * (utilBps - opt)) / (10_000 - opt);
  return bps / 10_000;
}

function toMarketView(l: any, pmAcc: MarketAccount, index: bigint, now: number): MarketView {
  const a = l.account;
  const params = paramsView(a.params);
  const state = marketState(pmAcc, now);
  const endTs = Number(a.endTs.toString());
  const yesPrice = big(a.yesPrice), fairPrice = big(a.fairPrice);
  const priceTs = Number(a.priceTs.toString());
  const effectiveLtvBps = Number(effectiveMaxLtvBps(params, endTs, now));
  const divergenceBps = Number(((yesPrice > fairPrice ? yesPrice - fairPrice : fairPrice - yesPrice) * BPS) / PRICE_ONE);
  const stale = priceTs === 0 || now - priceTs > params.maxStalenessSecs;
  let status: MarketStatus = "live";
  if (a.paused) status = "paused";
  else if (state.resolved) status = "resolved";
  else if (now >= endTs) status = "expired";
  else if (now >= endTs - params.closeBufferSecs) status = "closing";
  else if (effectiveLtvBps === 0) status = "borrow-closed";
  else if (effectiveLtvBps < params.maxLtvBps) status = "ramping";
  return {
    listed: l.publicKey,
    pmMarket: a.pmMarket,
    pm: pmAcc,
    name: marketName(pmAcc),
    state,
    params,
    yesPrice,
    yesEma: big(a.yesEma),
    fairPrice,
    priceTs,
    endTs,
    paused: a.paused,
    debt: debtFromShares(big(a.totalDebtShares), index),
    debtCeiling: big(a.params.debtCeiling),
    status,
    effectiveLtvBps,
    divergenceBps,
    divergenceBlocked: !state.resolved && divergenceBps > params.maxDivergenceBps,
    stale,
  };
}

/** YES price at which a loan's health hits 1 (spot/ema/fair floor equal). */
function liquidationYesPrice(side: number, collateral: bigint, debt: bigint, thresholdBps: number): bigint | null {
  if (debt === 0n || collateral === 0n) return null;
  // collateral * price * threshold / BPS / PRICE_ONE = debt  =>  price = debt * BPS * PRICE_ONE / (collateral * threshold)
  const p = (debt * BPS * PRICE_ONE) / (collateral * BigInt(thresholdBps));
  if (side === SIDE_YES) return p;
  return p >= PRICE_ONE ? 0n : PRICE_ONE - p; // NO token price = 1 - YES
}

interface DataCtx {
  pool: PoolView | null;
  markets: MarketView[];
  user: UserView | null;
  agent: AgentFeed | null;
  loading: boolean;
  error: string | null;
  lastUpdated: number | null;
  refresh(): Promise<void>;
}

const Ctx = createContext<DataCtx | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const { wallet } = useWallet();
  const [pool, setPool] = useState<PoolView | null>(null);
  const [markets, setMarkets] = useState<MarketView[]>([]);
  const [user, setUser] = useState<UserView | null>(null);
  const [agent, setAgent] = useState<AgentFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const busy = useRef(false);
  const owner = wallet?.publicKey ?? null;

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const now = nowSecs();
      const poolAddr = poolPda();
      const p: any = await program.account.pool.fetchNullable(poolAddr);
      if (!p) {
        setPool(null);
        setMarkets([]);
        setError("Pool not initialized on this cluster.");
        return;
      }
      const index = big(p.borrowIndex);
      const debt = debtFromShares(big(p.totalDebtShares), index);
      const cash = big(p.cash), reserves = big(p.reserves);
      const lenderAssets = cash + debt > reserves ? cash + debt - reserves : 0n;
      const utilizationBps = cash + debt === 0n ? 0 : Number((debt * BPS) / (cash + debt));
      const borrowApr = rateApr(p.rates, utilizationBps);
      const poolView: PoolView = {
        address: poolAddr,
        vault: p.vault,
        cash,
        debt,
        reserves,
        lenderAssets,
        totalLenderShares: big(p.totalLenderShares),
        borrowIndex: index,
        utilizationBps,
        borrowApr,
        supplyApr: borrowApr * (utilizationBps / 10_000) * (1 - Number(p.rates.reserveFactorBps) / 10_000),
        oracle: p.oracle,
      };

      // Never mix legacy mock-USDC listings with the selected USDC pool.
      const listed = (await program.account.listedMarket.all()).filter(l => l.account.pool.equals(poolAddr));
      const pms = await fetchMarkets(pm, listed.map((l) => l.account.pmMarket));
      const mv: MarketView[] = [];
      listed.forEach((l, i) => {
        if (pms[i]) mv.push(toMarketView(l, pms[i]!, index, now));
      });
      const order: Record<MarketStatus, number> = { live: 0, ramping: 1, "borrow-closed": 2, closing: 3, paused: 4, expired: 5, resolved: 6 };
      mv.sort((a, b) => order[a.status] - order[b.status] || a.endTs - b.endTs);
      setPool(poolView);
      setMarkets(mv);
      sampleLocal(mv, now);

      if (owner) {
        const [lamports, tokenAccs, lender, loans] = await Promise.all([
          connection.getBalance(owner),
          connection.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID }),
          program.account.lenderPosition.fetchNullable(lenderPda(poolAddr, owner)),
          program.account.loan.all([{ memcmp: { offset: 8, bytes: owner.toBase58() } }]),
        ]);
        const tokens = new Map<string, bigint>();
        for (const t of tokenAccs.value) {
          const info = (t.account.data as any).parsed.info;
          tokens.set(info.mint, (tokens.get(info.mint) ?? 0n) + BigInt(info.tokenAmount.amount));
        }
        const byListed = new Map(mv.map((m) => [m.listed.toBase58(), m]));
        const loanViews: LoanView[] = [];
        for (const l of loans) {
          const m = byListed.get(l.account.listedMarket.toBase58());
          if (!m) continue;
          const collateral = big(l.account.collateral), debtShares = big(l.account.debtShares);
          if (collateral === 0n && debtShares === 0n) continue;
          const health = loanHealth({
            collateral,
            debtShares,
            borrowIndex: index,
            side: l.account.side,
            prices: { yesPrice: m.yesPrice, yesEma: m.yesEma, fairPrice: m.fairPrice },
            pm: { resolved: m.pm.resolved, winningSide: m.pm.winningSide },
            params: m.params,
            endTs: m.endTs,
            now,
          });
          loanViews.push({
            address: l.publicKey,
            market: m,
            side: l.account.side,
            collateral,
            debtShares,
            health,
            liqYesPrice: liquidationYesPrice(l.account.side, collateral, health.debt, m.params.liqThresholdBps),
          });
        }
        const shares = lender ? big(lender.shares) : 0n;
        const lenderAssetsMine =
          shares === 0n ? 0n : (shares * (lenderAssets + 1n)) / (poolView.totalLenderShares + 1_000_000n);
        setUser({
          sol: lamports / 1e9,
          usdc: tokens.get(config.usdcMint.toBase58()) ?? 0n,
          tokens,
          lenderShares: shares,
          lenderAssets: lenderAssetsMine,
          loans: loanViews,
        });
      } else {
        setUser(null);
      }

      fetch(config.agentFeedUrl, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => setAgent(j?.collateralMint === config.usdcMint.toBase58() ? j : null))
        .catch(() => {});

      setError(null);
      setLastUpdated(Date.now());
    } catch (e) {
      setError(`Could not load chain data: ${(e as Error).message}`);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, [owner?.toBase58()]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    refresh();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, config.pollMs);
    return () => clearInterval(id);
  }, [refresh]);

  const value = useMemo(
    () => ({ pool, markets, user, agent, loading, error, lastUpdated, refresh }),
    [pool, markets, user, agent, loading, error, lastUpdated, refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useData() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useData outside DataProvider");
  return c;
}

export { WAD, collateralPrice };
