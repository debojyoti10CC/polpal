/**
 * Fair value of a price market "Will TOKEN be above K at time T?".
 *
 * pm-AMM models the outcome as a score that moves like a random walk. For a
 * price market the score is ln(S/K), which gives the standard digital-option
 * price under zero drift:
 *
 *   P_fair = Φ( (ln(S/K) − σ²T/2) / (σ√T) )
 *
 * S = current price, K = strike, T = years to expiry, σ = annualised volatility.
 */

const SECONDS_PER_YEAR = 365 * 24 * 3600;

/** Standard normal CDF (Abramowitz–Stegun 7.1.26, error < 1.5e-7). */
export function normCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x);
  return 0.5 * (1 + sign * y);
}

export interface FairPriceInput {
  spot: number;
  strike: number;
  /** Annualised volatility, e.g. 0.7 for 70%. */
  sigma: number;
  secondsToExpiry: number;
}

/** Fair YES probability in [0, 1]. */
export function fairPrice({ spot, strike, sigma, secondsToExpiry }: FairPriceInput): number {
  if (!(spot > 0) || !(strike > 0)) throw new Error("spot and strike must be positive");
  if (secondsToExpiry <= 0) return spot > strike ? 1 : 0;
  const t = secondsToExpiry / SECONDS_PER_YEAR;
  const sd = sigma * Math.sqrt(t);
  if (sd === 0) return spot > strike ? 1 : 0;
  return normCdf((Math.log(spot / strike) - (sigma * sigma * t) / 2) / sd);
}

/**
 * Annualised volatility from evenly spaced prices (log returns, sample stdev).
 * `intervalSeconds` is the spacing, e.g. 3600 for hourly closes.
 * `floor` stops a quiet period from making markets look riskless.
 */
export function sigmaFromPrices(prices: number[], intervalSeconds: number, floor = 0.3): number {
  const r: number[] = [];
  for (let i = 1; i < prices.length; i++) {
    if (prices[i] > 0 && prices[i - 1] > 0) r.push(Math.log(prices[i] / prices[i - 1]));
  }
  if (r.length < 2) throw new Error("not enough price history to measure volatility");
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  const variance = r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1);
  const annual = Math.sqrt(variance * (SECONDS_PER_YEAR / intervalSeconds));
  return Math.max(annual, floor);
}

/** Pick a strike so the fair price lands near `target` (e.g. 0.5). */
export function strikeForTarget(spot: number, sigma: number, secondsToExpiry: number, target = 0.5): number {
  let lo = spot * 0.2;
  let hi = spot * 5;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    // fair price falls as strike rises
    if (fairPrice({ spot, strike: mid, sigma, secondsToExpiry }) > target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Probability (0..1) to the program's 6-decimal fixed point. */
export const toMicro = (p: number) => Math.round(Math.min(Math.max(p, 0), 1) * 1_000_000);
