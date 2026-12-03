/**
 * Demo: crash (or pump) the YES price on a pm-AMM market by trading into the pool.
 *
 *   npm run demo:crash -- --market <pmMarket> [--usdc 150] [--pump]
 *
 * Default buys NO (YES price falls). --pump buys YES instead, to demo the
 * divergence guard: the pool price jumps but the CoinGecko fair price does not,
 * so new borrows fail with PriceDivergence.
 */
import { PublicKey } from "@solana/web3.js";
import { cfg, loadKeypair } from "../config";
import { marketState, minOutput, quoteSwap } from "../pm-amm-helpers";
import { makeCtx } from "../polylend";
import { args, ensureFunds } from "./common";

async function main() {
  const a = args();
  if (!a.market) throw new Error("--market <pm-AMM market address> is required");
  const pmMarket = new PublicKey(a.market);
  const usdc = Number(a.usdc ?? 150);

  const trader = loadKeypair(process.env.TRADER_KEYPAIR || cfg.adminKeypairPath);
  const ctx = makeCtx(trader);
  await ensureFunds(ctx, trader.publicKey, usdc + 5);

  let pm = await ctx.pm.fetchMarket(pmMarket);
  if (!pm) throw new Error("pm-AMM market not found");
  const before = marketState(pm).price;
  const direction = a.pump ? "usdcToYes" : "usdcToNo";
  const raw = Math.floor(usdc * 1e6);
  await ctx.pm.send.swap(pmMarket, direction, raw, minOutput(quoteSwap(pm, direction, raw), 200));
  pm = await ctx.pm.fetchMarket(pmMarket);
  console.log(`YES ${(before * 100).toFixed(1)}% -> ${(marketState(pm!).price * 100).toFixed(1)}% (${direction} ${usdc} mUSDC)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
