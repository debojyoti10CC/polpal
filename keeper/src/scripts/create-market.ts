/**
 * Agent v0: create a CoinGecko-priced market on pm-AMM and list it on PolyLend.
 *
 *   npm run create:market -- --coin solana --hours 6 [--strike 250] [--liquidity 200] [--ceiling 300]
 *
 * Without --strike, the strike is chosen so the fair YES price is ~50%.
 */
import { PublicKey, SystemProgram } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { cfg, loadKeypair, saveMarketMeta } from "../config";
import { getSigma, getUsdPrice } from "../coingecko";
import { fairPrice, strikeForTarget } from "../fair-price";
import { collateralVaultPda, listedMarketPda, makeCtx, poolPda } from "../polylend";
import { args, ensureFunds, riskParamsFor } from "./common";

const fmtStrike = (k: number) => (k >= 100 ? Math.round(k).toString() : k >= 1 ? k.toFixed(2) : k.toPrecision(3));

async function main() {
  const a = args();
  const coin = a.coin ?? "solana";
  const durationSecs = Math.max(Math.round(Number(a.hours ?? 6) * 3600), 600);
  const liquidity = Number(a.liquidity ?? 200);

  const admin = loadKeypair(cfg.adminKeypairPath);
  const ctx = makeCtx(admin);
  await ensureFunds(ctx, admin.publicKey, liquidity + 20);

  // 1. Price the question from CoinGecko.
  const [{ price, evidence: priceEv }, { sigma, evidence: sigmaEv }] = await Promise.all([
    getUsdPrice(coin),
    getSigma(coin),
  ]);
  const strike = a.strike ? Number(a.strike) : Number(fmtStrike(strikeForTarget(price, sigma, durationSecs, 0.5)));
  const fair = fairPrice({ spot: price, strike, sigma, secondsToExpiry: durationSecs });
  const priceBps = Math.min(Math.max(Math.round(fair * 10_000), 100), 9_900);
  const endLabel = new Date((Date.now() / 1000 + durationSecs) * 1000).toISOString().slice(5, 16).replace("T", " ");
  const question = `${coin.toUpperCase()} > $${fmtStrike(strike)} on ${endLabel} UTC?`.slice(0, 64);

  console.log(`${coin}: $${price}  σ ${(sigma * 100).toFixed(0)}%  strike $${fmtStrike(strike)}  fair YES ${(fair * 100).toFixed(1)}%`);
  console.log(`sources: ${priceEv.endpoint} @ ${priceEv.fetchedAt}, ${sigmaEv.endpoint} @ ${sigmaEv.fetchedAt}`);

  // 2. Create the pm-AMM market at the fair price, with liquidity.
  const { marketPda, marketId } = await ctx.pm.send.createMarket({
    name: question,
    durationSecs,
    initialPriceBps: priceBps,
    depositUsdc: liquidity,
  });
  const pmMarket = new PublicKey(marketPda);
  const pm = await ctx.pm.fetchMarket(pmMarket);
  if (!pm) throw new Error("market not found after creation");
  const endTs = pm.endTs.toNumber();
  console.log(`pm-AMM market ${marketPda} (id ${marketId}): "${question}"`);

  saveMarketMeta({
    pmMarket: marketPda,
    marketId,
    coingeckoId: coin,
    strike,
    endTs,
    question,
    createdAt: Math.floor(Date.now() / 1000),
    openingFairPrice: fair,
    sigma,
  });

  // 3. List it on PolyLend.
  const pool = poolPda();
  const listed = listedMarketPda(pool, pmMarket);
  const sig = await ctx.program.methods
    .listMarket(riskParamsFor(durationSecs, Number(a.ceiling ?? 300)))
    .accountsStrict({
      admin: admin.publicKey,
      pool,
      pmMarket,
      yesMint: pm.yesMint,
      noMint: pm.noMint,
      listedMarket: listed,
      yesVault: collateralVaultPda(listed, pm.yesMint),
      noVault: collateralVaultPda(listed, pm.noMint),
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .rpc();
  console.log(`listed on PolyLend ${listed.toBase58()}  tx ${sig}`);
  console.log(`trade it: https://pm-amm-devnet.vercel.app/market/${marketId}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
