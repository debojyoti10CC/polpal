import { BN } from "@anchor-lang/core";
import { PublicKey } from "@solana/web3.js";
import { Ctx, fmtUsdc, tokenBalance, faucet } from "../polylend";
import { cfg } from "../config";

/** CLI flags: --key value or --flag. */
export function args(): Record<string, string> {
  const out: Record<string, string> = {};
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    if (!a[i].startsWith("--")) continue;
    const k = a[i].slice(2);
    out[k] = a[i + 1] && !a[i + 1].startsWith("--") ? a[++i] : "true";
  }
  return out;
}

/** Default rate model: 2% base, +18% to 80% utilization, +150% above. 10% reserve factor. */
export const DEFAULT_RATES = {
  baseBps: 200,
  slope1Bps: 1_800,
  slope2Bps: 15_000,
  optimalUtilBps: 8_000,
  reserveFactorBps: 1_000,
};

/**
 * Risk parameters scaled to the market's lifetime so short demo markets still
 * show the ramp, cutoff and forced close. Production markets use the PRD defaults.
 */
export function riskParamsFor(
  durationSecs: number,
  debtCeilingUsdc: number,
  limits: { maxLtvBps?: number; liqThresholdBps?: number; liqBonusBps?: number } = {},
) {
  const day = 86_400;
  const long = durationSecs >= 3 * day;
  return {
    maxLtvBps: limits.maxLtvBps ?? 4_000,
    liqThresholdBps: limits.liqThresholdBps ?? 5_500,
    liqBonusBps: limits.liqBonusBps ?? 800,
    closeFactorBps: 5_000,
    emaAlphaBps: 2_000,
    maxDivergenceBps: 1_500,
    ltvRampSecs: new BN(long ? 2 * day : Math.floor(durationSecs * 0.3)),
    borrowCutoffSecs: new BN(long ? 6 * 3600 : Math.floor(durationSecs * 0.15)),
    closeBufferSecs: new BN(long ? 3600 : Math.floor(durationSecs * 0.05)),
    maxStalenessSecs: new BN(120),
    debtCeiling: new BN(Math.floor(debtCeilingUsdc * 1e6)),
  };
}

/** Make sure a wallet has some SOL and at least `minUsdc` mUSDC (via the pm-AMM faucet). */
export async function ensureFunds(ctx: Ctx, owner: PublicKey, minUsdc = 50) {
  const usdc = await tokenBalance(ctx, cfg.usdcMint, owner);
  if (usdc < BigInt(minUsdc * 1e6)) {
    console.log("claiming mUSDC from the pm-AMM faucet…");
    try {
      const r = await faucet(ctx, owner);
      if (r.sol) console.log(`faucet also sent ${r.sol} SOL`);
    } catch (e) {
      console.log(`faucet: ${(e as Error).message}`);
    }
  }
  const sol = await ctx.connection.getBalance(owner);
  console.log(
    `wallet ${owner.toBase58()}  ${(sol / 1e9).toFixed(3)} SOL  ${fmtUsdc(await tokenBalance(ctx, cfg.usdcMint, owner))} mUSDC`,
  );
  if (sol < 0.02e9) {
    throw new Error(`wallet needs devnet SOL: https://faucet.solana.com (address ${owner.toBase58()})`);
  }
}
