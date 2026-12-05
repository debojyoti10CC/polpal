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

/** Inverse standard normal CDF (Acklam's rational approximation, |error| < 1.2e-9 after one Newton step). */
export function normInv(p: number): number {
  if (!(p > 0 && p < 1)) throw new Error("normInv: p must be in (0, 1)");
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  let x: number;
  if (p < lo) {
    const q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= 1 - lo) {
    const q = p - 0.5;
    const r = q * q;
    x = ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  } else {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const e = normCdf(x) - p;
  return x - e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2); // one Newton step
}

/**
 * Underlying spot price at which the fair YES price equals `p`: the inverse of
 * fairPrice in S. S = K * exp(z σ√T + σ²T/2) with z = Φ⁻¹(p).
 */
export function spotForFair(p: number, strike: number, sigma: number, secondsToExpiry: number): number {
  const t = Math.max(secondsToExpiry, 1) / SECONDS_PER_YEAR;
  const clamped = Math.min(Math.max(p, 1e-6), 1 - 1e-6);
  return strike * Math.exp(normInv(clamped) * sigma * Math.sqrt(t) + (sigma * sigma * t) / 2);
}
