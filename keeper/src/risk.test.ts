import { test } from "node:test";
import assert from "node:assert/strict";
import { fairPrice, normCdf, sigmaFromPrices, strikeForTarget } from "./fair-price";
import { PRICE_ONE, SIDE_NO, SIDE_YES, WAD, collateralPrice, effectiveMaxLtvBps, liquidationPlan, loanHealth } from "./risk";

const params = {
  maxLtvBps: 4000,
  liqThresholdBps: 5500,
  liqBonusBps: 800,
  closeFactorBps: 5000,
  maxDivergenceBps: 1500,
  ltvRampSecs: 1000,
  borrowCutoffSecs: 500,
  closeBufferSecs: 100,
  maxStalenessSecs: 120,
  emaAlphaBps: 2000,
};
const unresolved = { resolved: false, winningSide: 0 };

test("normal CDF", () => {
  assert.ok(Math.abs(normCdf(0) - 0.5) < 1e-7);
  assert.ok(Math.abs(normCdf(1.96) - 0.975) < 1e-4);
});

test("fair price: worked example from the PRD", () => {
  const p = fairPrice({ spot: 240, strike: 250, sigma: 0.7, secondsToExpiry: 18 * 86400 });
  assert.ok(Math.abs(p - 0.3668) < 1e-3);
  const k = strikeForTarget(240, 0.7, 7 * 86400, 0.5);
  assert.ok(Math.abs(fairPrice({ spot: 240, strike: k, sigma: 0.7, secondsToExpiry: 7 * 86400 }) - 0.5) < 1e-6);
});

test("sigma floor applies to flat history", () => {
  assert.equal(sigmaFromPrices([1, 1, 1, 1], 3600, 0.3), 0.3);
});

test("collateral price is conservative and fair can only lower it", () => {
  const p = { yesPrice: 600_000n, yesEma: 550_000n, fairPrice: 400_000n };
  assert.equal(collateralPrice(p, unresolved, SIDE_YES), 400_000n);
  assert.equal(collateralPrice(p, unresolved, SIDE_NO), PRICE_ONE - 600_000n);
  assert.equal(collateralPrice(p, { resolved: true, winningSide: SIDE_NO }, SIDE_NO), PRICE_ONE);
  assert.equal(collateralPrice(p, { resolved: true, winningSide: SIDE_NO }, SIDE_YES), 0n);
});

test("LTV ramps to zero at the borrow cutoff", () => {
  const end = 10_000;
  assert.equal(effectiveMaxLtvBps(params, end, 0), 4000n); // before ramp
  assert.equal(effectiveMaxLtvBps(params, end, 9_000), 2000n); // halfway through 1000s ramp ending at 9500
  assert.equal(effectiveMaxLtvBps(params, end, 9_500), 0n);
});

test("health, liquidation trigger and plan", () => {
  const base = {
    collateral: 100_000_000n, // 100 tokens
    debtShares: 30_000_000n * WAD / WAD, // 30 USDC at index 1
    borrowIndex: WAD,
    side: SIDE_YES,
    params,
    pm: unresolved,
    endTs: 10_000,
    now: 0,
  };
  const healthy = loanHealth({ ...base, prices: { yesPrice: 700_000n, yesEma: 700_000n, fairPrice: 700_000n } });
  assert.equal(healthy.liquidatable, false); // 70 × 0.55 = 38.5 ≥ 30

  const sick = loanHealth({ ...base, prices: { yesPrice: 500_000n, yesEma: 500_000n, fairPrice: 500_000n } });
  assert.equal(sick.liquidatable, true); // 50 × 0.55 = 27.5 < 30
  // health 27.5 / 30 = 0.917 < 0.95: deep, so the whole debt can be repaid
  const deep = liquidationPlan(sick, base.collateral, params);
  assert.equal(deep.repay, 30_000_000n);
  assert.equal(deep.seize, 64_800_000n); // 30 × 1.08 / 0.50

  // health 29.15 / 30 = 0.972: only the 50% close factor
  const mild = loanHealth({ ...base, prices: { yesPrice: 530_000n, yesEma: 530_000n, fairPrice: 530_000n } });
  assert.equal(mild.liquidatable, true);
  const partial = liquidationPlan(mild, base.collateral, params);
  assert.equal(partial.repay, 15_000_000n);
  assert.equal(partial.seize, 30_566_037n); // 15 × 1.08 / 0.53, floored

  // forced close near expiry liquidates a healthy loan in full
  const forced = loanHealth({ ...base, now: 9_950, prices: { yesPrice: 700_000n, yesEma: 700_000n, fairPrice: 700_000n } });
  assert.equal(forced.forced && forced.liquidatable, true);
  assert.equal(liquidationPlan(forced, base.collateral, params).repay, 30_000_000n);
});
