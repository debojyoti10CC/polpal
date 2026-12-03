// Copied from keeper/src/risk.ts: keep the two in sync (mirror of the on-chain risk math).
/**
 * Off-chain mirror of the PolyLend program's risk math (programs/polylend).
 * Keep in sync with state.rs / lib.rs. All amounts are raw 6-decimal units.
 */
export const BPS = 10_000n;
export const WAD = 10n ** 18n;
export const PRICE_ONE = 1_000_000n;
export const SIDE_YES = 1;
export const SIDE_NO = 2;

const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;
const min = (...xs: bigint[]) => xs.reduce((a, b) => (b < a ? b : a));
const max = (...xs: bigint[]) => xs.reduce((a, b) => (b > a ? b : a));

export interface RiskParamsView {
  maxLtvBps: number;
  liqThresholdBps: number;
  liqBonusBps: number;
  closeFactorBps: number;
  maxDivergenceBps: number;
  ltvRampSecs: number;
  borrowCutoffSecs: number;
  closeBufferSecs: number;
  maxStalenessSecs: number;
  emaAlphaBps: number;
}

export interface MarketPrices {
  yesPrice: bigint;
  yesEma: bigint;
  fairPrice: bigint;
}

export interface PmResolution {
  resolved: boolean;
  /** 0 unresolved, 1 YES, 2 NO */
  winningSide: number;
}

export const debtFromShares = (shares: bigint, index: bigint) => ceilDiv(shares * index, WAD);

export function collateralPrice(p: MarketPrices, pm: PmResolution, side: number): bigint {
  if (pm.resolved) return pm.winningSide === side ? PRICE_ONE : 0n;
  const low = min(p.yesPrice, p.yesEma, p.fairPrice);
  const high = max(p.yesPrice, p.yesEma, p.fairPrice);
  return side === SIDE_YES ? low : PRICE_ONE - high;
}

export function effectiveMaxLtvBps(params: RiskParamsView, endTs: number, now: number): bigint {
  const cutoff = endTs - params.borrowCutoffSecs;
  if (now >= cutoff) return 0n;
  const ramp = params.ltvRampSecs;
  if (ramp === 0 || now <= cutoff - ramp) return BigInt(params.maxLtvBps);
  return (BigInt(params.maxLtvBps) * BigInt(cutoff - now)) / BigInt(ramp);
}

export interface LoanHealth {
  debt: bigint;
  price: bigint;
  value: bigint;
  /** value × liq_threshold / debt, as a float for display. Infinity when no debt. */
  health: number;
  forced: boolean;
  liquidatable: boolean;
  /** Max debt the program lets this loan carry right now. */
  maxDebt: bigint;
}

export function loanHealth(args: {
  collateral: bigint;
  debtShares: bigint;
  borrowIndex: bigint;
  side: number;
  prices: MarketPrices;
  pm: PmResolution;
  params: RiskParamsView;
  endTs: number;
  now: number;
}): LoanHealth {
  const debt = debtFromShares(args.debtShares, args.borrowIndex);
  const price = collateralPrice(args.prices, args.pm, args.side);
  const value = (args.collateral * price) / PRICE_ONE;
  const weighted = (value * BigInt(args.params.liqThresholdBps)) / BPS;
  const forced = args.pm.resolved || args.now >= args.endTs - args.params.closeBufferSecs;
  const health = debt === 0n ? Infinity : Number(weighted) / Number(debt);
  const maxDebt = (value * effectiveMaxLtvBps(args.params, args.endTs, args.now)) / BPS;
  return { debt, price, value, health, forced, liquidatable: debt > 0n && (forced || weighted < debt), maxDebt };
}

/** Repay amount the program accepts in one liquidation, and the collateral it seizes. */
export function liquidationPlan(h: LoanHealth, collateral: bigint, params: RiskParamsView) {
  const weighted = (h.value * BigInt(params.liqThresholdBps)) / BPS;
  const deep = weighted * 100n < h.debt * 95n;
  let repay = h.forced || deep ? h.debt : (h.debt * BigInt(params.closeFactorBps)) / BPS;
  if (repay === 0n) repay = 1n;
  const seize =
    h.price === 0n
      ? collateral
      : min((((repay * (BPS + BigInt(params.liqBonusBps))) / BPS) * PRICE_ONE) / h.price, collateral);
  return { repay, seize };
}
