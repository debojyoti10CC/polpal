/**
 * Create a CoinGecko-priced market on pm-AMM and list it on Rugo Markets.
 * Shared by the create:market script and the agent's scout.
 */
import assert from "node:assert/strict";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { cfg, saveMarketMeta, type MarketMeta } from "./config";
import { getSigma, getUsdPrice } from "./coingecko";
import { fairPrice, strikeForTarget } from "./fair-price";
import { collateralVaultPda, listedMarketPda, poolPda, type Ctx } from "./rugo";
import { riskParamsFor } from "./scripts/common";
import type { Tier } from "./research";

export const fmtStrike = (k: number) => (k >= 100 ? Math.round(k).toString() : k >= 1 ? k.toFixed(2) : k.toPrecision(3));

export interface CreateMarketOpts {
  coin: string;
  /** CoinGecko symbol for the question text, e.g. "SOL". Defaults to the id. */
  symbol?: string;
  durationSecs: number;
  liquidity: number;
  ceiling: number;
  /** Fixed strike; default puts the opening fair YES price at ~50%. */
  strike?: number;
  /** Agent-chosen listing limits (risk tier). */
  tier?: Tier;
  group?: string;
}

export async function createAndListMarket(ctx: Ctx, o: CreateMarketOpts, log: (...a: unknown[]) => void = console.log) {
  assert.equal(await ctx.connection.getGenesisHash(), "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG", "Market creation is devnet only");
  const poolState = await ctx.program.account.pool.fetch(poolPda());
  assert.ok(poolState.admin.equals(ctx.payer.publicKey), "Market creator must be the configured pool admin");
  assert.ok(poolState.usdcMint.equals(cfg.usdcMint), "Pool backing mint mismatch");
  assert.ok(Number.isFinite(o.liquidity) && o.liquidity > 0, "Liquidity must be a positive USDC amount");
  const durationSecs = Math.max(Math.round(o.durationSecs), 600);

  // 1. Price the question from CoinGecko.
  const [px, sg] = await Promise.all([getUsdPrice(o.coin), getSigma(o.coin)]);
  const strike = o.strike ?? Number(fmtStrike(strikeForTarget(px.price, sg.sigma, durationSecs, 0.5)));
  const fair = fairPrice({ spot: px.price, strike, sigma: sg.sigma, secondsToExpiry: durationSecs });
  const priceBps = Math.min(Math.max(Math.round(fair * 10_000), 100), 9_900);
  const endLabel = new Date((Date.now() / 1000 + durationSecs) * 1000).toISOString().slice(5, 16).replace("T", " ");
  const label = (o.symbol ?? o.coin).toUpperCase();
  const question = `${label} > $${fmtStrike(strike)} on ${endLabel} UTC?`.slice(0, 64);
  log(`${o.coin}: $${px.price}  σ ${(sg.sigma * 100).toFixed(0)}%  strike $${fmtStrike(strike)}  fair YES ${(fair * 100).toFixed(1)}%`);

  // 2. Create the pm-AMM market at the fair price, with liquidity.
  const { marketPda, marketId } = await ctx.pm.send.createMarket({
    name: question,
    durationSecs,
    initialPriceBps: priceBps,
    depositUsdc: o.liquidity,
    collateralMint: cfg.usdcMint,
  });
  const pmMarket = new PublicKey(marketPda);
  const pm = await ctx.pm.fetchMarket(pmMarket);
  if (!pm) throw new Error("market not found after creation");
  assert.ok(pm.collateralMint.equals(cfg.usdcMint), "Created market uses the wrong backing mint");

  const meta: MarketMeta = {
    collateralMint: cfg.usdcMint.toBase58(),
    pmMarket: marketPda.toString(),
    marketId,
    coingeckoId: o.coin,
    strike,
    endTs: pm.endTs.toNumber(),
    question,
    createdAt: Math.floor(Date.now() / 1000),
    openingFairPrice: fair,
    sigma: sg.sigma,
    ...(o.tier && {
      tier: { tier: o.tier.tier, maxLtvBps: o.tier.maxLtvBps, liqThresholdBps: o.tier.liqThresholdBps, ceiling: o.tier.ceiling, reason: o.tier.reason },
    }),
    ...(o.group && { group: o.group }),
  };
  saveMarketMeta(meta);

  // 3. List it on Rugo Markets.
  const pool = poolPda();
  const listed = listedMarketPda(pool, pmMarket);
  const sig = await ctx.program.methods
    .listMarket(riskParamsFor(durationSecs, o.tier?.ceiling ?? o.ceiling, o.tier ?? {}))
    .accountsStrict({
      admin: ctx.payer.publicKey,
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
  log(`created "${question}" pm-AMM ${marketPda} (id ${marketId}), listed ${listed.toBase58()} tx ${sig}`);
  return { meta, listed, sig, evidence: [px.evidence, sg.evidence], spot: px.price, fair, sigma: sg.sigma, px, sg };
}
