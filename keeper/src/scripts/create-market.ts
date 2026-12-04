/**
 * Create a CoinGecko-priced market on pm-AMM and list it on PolyLend (manual agent run).
 *
 *   npm run create:market -- --coin solana [--symbol SOL] --hours 6 [--strike 250] [--liquidity 200] [--ceiling 300]
 *
 * Without --strike, the strike is chosen so the fair YES price is ~50%.
 */
import { cfg, loadKeypair } from "../config";
import { createAndListMarket } from "../market-factory";
import { makeCtx } from "../polylend";
import { args, ensureFunds } from "./common";

async function main() {
  const a = args();
  const liquidity = Number(a.liquidity ?? 200);
  const admin = loadKeypair(cfg.adminKeypairPath);
  const ctx = makeCtx(admin);
  await ensureFunds(ctx, admin.publicKey, liquidity + 20);
  const { meta } = await createAndListMarket(ctx, {
    coin: a.coin ?? "solana",
    symbol: a.symbol,
    durationSecs: Number(a.hours ?? 6) * 3600,
    liquidity,
    ceiling: Number(a.ceiling ?? 300),
    strike: a.strike ? Number(a.strike) : undefined,
  });
  console.log(`trade it: https://pm-amm-devnet.vercel.app/market/${meta.marketId}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
