/** Small live-devnet buy/sell smoke test, using an operator-supplied test wallet.
 * npm run smoke:usdc -- --keypair /path/test-wallet.json --market <USDC_MARKET> --amount 1
 * Review the read-only quote, then repeat with --execute. Spends fees/slippage.
 * Never use a market with borrower positions for aggressive price-moving tests.
 */
import assert from "node:assert/strict";
import { PublicKey } from "@solana/web3.js";
import { cfg, loadKeypair } from "../config";
import { args, ensureFunds } from "./common";
import { listedMarketPda, makeCtx, poolPda, tokenBalance } from "../rugo";
import { minOutput, quoteSwap } from "../pm-amm-helpers";

async function main() {
  const a = args();
  assert.ok(a.keypair && a.market, "Supply --keypair /path/to/test-wallet.json and --market <USDC market pubkey>");
  const amount = Number(a.amount ?? 1);
  assert.ok(Number.isFinite(amount) && amount > 0 && amount <= 5, "Smoke amount must be > 0 and <= 5 USDC");
  const raw = Math.floor(amount * 1e6);
  assert.ok(raw > 0, "Amount is below one raw USDC unit");
  const wallet = loadKeypair(a.keypair);
  const ctx = makeCtx(wallet);
  assert.equal(await ctx.connection.getGenesisHash(), "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG", "Devnet only");
  assert.equal(cfg.usdcMint.toBase58(), "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU", "Circle devnet USDC only");
  const market = new PublicKey(a.market);
  const listing = await ctx.program.account.listedMarket.fetch(listedMarketPda(poolPda(), market));
  assert.ok(!listing.paused, "Market is paused");
  const state = await ctx.pm.fetchMarket(market);
  assert.ok(state, "Market not found");
  assert.ok(state.collateralMint.equals(cfg.usdcMint), "Market is not backed by Circle devnet USDC");
  assert.ok(!state.resolved && state.endTs.toNumber() - Math.floor(Date.now() / 1000) > 120, "Choose a live market with at least two minutes remaining");
  await ensureFunds(ctx, wallet.publicKey, amount);
  const quote = quoteSwap(state, "usdcToYes", raw);
  assert.ok(minOutput(quote, 200) > 0, "Trade is too small");
  console.log(JSON.stringify({ wallet: wallet.publicKey.toBase58(), market: market.toBase58(), mint: cfg.usdcMint.toBase58(), spendUsdc: amount, estimatedYesRaw: quote.out, slippageBps: 200 }, null, 2));
  if (!process.argv.includes("--execute")) {
    console.log("Read-only preflight passed. Repeat with --execute to buy YES and sell only those newly purchased tokens. Network/trading fees apply.");
    return;
  }
  const usdcBefore = await tokenBalance(ctx, cfg.usdcMint, wallet.publicKey);
  const yesBefore = await tokenBalance(ctx, state.yesMint, wallet.publicKey);
  console.log("Buy:", await ctx.pm.send.swap(market, "usdcToYes", raw, minOutput(quote, 200)));
  const yesAfter = await tokenBalance(ctx, state.yesMint, wallet.publicKey);
  const bought = yesAfter - yesBefore;
  assert.ok(bought > 0n, "Buy did not credit outcome tokens");
  const next = await ctx.pm.fetchMarket(market);
  assert.ok(next, "Market unavailable after buy");
  const sellQuote = quoteSwap(next, "yesToUsdc", Number(bought));
  const sellMinimum = minOutput(sellQuote, 200);
  assert.ok(sellMinimum > 0, "Sell is too small; newly purchased YES remains in the test wallet");
  console.log("Sell:", await ctx.pm.send.swap(market, "yesToUsdc", Number(bought), sellMinimum));
  assert.equal(await tokenBalance(ctx, state.yesMint, wallet.publicKey), yesBefore, "Round trip changed pre-existing YES holdings");
  const usdcAfter = await tokenBalance(ctx, cfg.usdcMint, wallet.publicKey);
  assert.ok(usdcAfter > usdcBefore - BigInt(raw), "Sell did not return USDC");
  console.log(JSON.stringify({ usdcBeforeRaw: usdcBefore.toString(), usdcAfterRaw: usdcAfter.toString(), roundTripCostRaw: (usdcBefore - usdcAfter).toString() }, null, 2));
  console.log("PASS: Circle devnet USDC buy/sell confirmed. No faucet was requested.");
}
main().catch(error => { console.error("FAIL:", error.message); process.exitCode = 1; });
