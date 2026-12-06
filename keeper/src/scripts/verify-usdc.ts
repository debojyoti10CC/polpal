/** Read-only deployment verification. Exits nonzero if pool/credit/wrapper checks fail.
 * npm run verify:usdc [-- --require-live] [-- --feed https://.../agent-feed.json]
 */
import assert from "node:assert/strict";
import { AnchorProvider, Program, Wallet } from "@anchor-lang/core";
import { Keypair, PublicKey } from "@solana/web3.js";
import { getAccount, getMint } from "@solana/spl-token";
import { cfg } from "../config";
import { makeCtx, poolPda, vaultPda } from "../rugo";
import { creditPda, CREDIT_PROGRAM, WRAPPER_PROGRAM, PM_PROGRAM } from "../prediction-credit";
import creditIdl from "../idl/prediction_credit.json";
import type { PredictionCredit } from "../idl/prediction_credit";

async function main() {
  const ctx = makeCtx(Keypair.generate()); // never loads a funded wallet or sends transactions
  assert.equal(await ctx.connection.getGenesisHash(), "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG", "Devnet only");
  assert.equal(cfg.usdcMint.toBase58(), "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU", "Expected Circle devnet USDC");
  const backing = await getMint(ctx.connection, cfg.usdcMint);
  assert.equal(backing.decimals, 6);
  for (const id of [ctx.program.programId, CREDIT_PROGRAM, WRAPPER_PROGRAM, PM_PROGRAM]) {
    assert.ok((await ctx.connection.getAccountInfo(id))?.executable, `Missing deployed program ${id.toBase58()}`);
  }
  const pool = poolPda();
  const state = await ctx.program.account.pool.fetchNullable(pool);
  assert.ok(state, `Circle USDC pool ${pool.toBase58()} is not initialized. Run setup:pool on the authorized keeper host.`);
  assert.ok(state.usdcMint.equals(cfg.usdcMint), "Pool mint mismatch");
  assert.ok(state.vault.equals(vaultPda(pool)), "Pool vault mismatch");
  const vault = await getAccount(ctx.connection, state.vault);
  assert.ok(vault.mint.equals(cfg.usdcMint) && vault.owner.equals(pool), "Invalid pool vault");
  assert.ok(vault.amount >= BigInt(state.cash.toString()), "Pool cash exceeds backing vault balance");
  const p = (program: PublicKey, seed: string, key: PublicKey) => creditPda(program, Buffer.from(seed), key.toBuffer());
  const config = p(CREDIT_PROGRAM, "config", pool);
  const authority = p(CREDIT_PROGRAM, "authority", config);
  const credit = new Program<PredictionCredit>(creditIdl as PredictionCredit, new AnchorProvider(ctx.connection, new Wallet(Keypair.generate()), { commitment: "confirmed" }));
  const configAccount = (credit.account as unknown as {
    predictionCreditConfig: typeof credit.account["prediction_credit::Config"];
  }).predictionCreditConfig;
  const creditState = await configAccount.fetch(config);
  assert.ok(creditState.pool.equals(pool) && creditState.backingMint.equals(cfg.usdcMint), "Credit adapter pool/mint mismatch");
  const wrapper = p(WRAPPER_PROGRAM, "config", cfg.usdcMint);
  const wrapperInfo = await ctx.connection.getAccountInfo(wrapper);
  assert.ok(wrapperInfo, "Missing wrapper config");
  assert.ok(wrapperInfo.owner.equals(WRAPPER_PROGRAM), "Missing wrapper config");
  assert.ok(new PublicKey(wrapperInfo.data.subarray(8, 40)).equals(authority), "Wrapper redemption authority mismatch");
  assert.ok(new PublicKey(wrapperInfo.data.subarray(40, 72)).equals(cfg.usdcMint), "Wrapper backing mint mismatch");
  const wrappedMint = p(WRAPPER_PROGRAM, "mint", wrapper);
  const wrapped = await getMint(ctx.connection, wrappedMint);
  assert.ok(wrapped.mintAuthority?.equals(wrapper) && wrapped.freezeAuthority?.equals(wrapper), "Wrapped mint authorities mismatch");
  assert.equal(wrapped.decimals, 6);
  const wrapperVault = await getAccount(ctx.connection, p(WRAPPER_PROGRAM, "vault", wrapper));
  assert.ok(wrapperVault.mint.equals(cfg.usdcMint) && wrapperVault.owner.equals(wrapper), "Wrapper vault mint/authority mismatch");
  assert.ok(wrapperVault.amount >= wrapped.supply, "Wrapped credit is undercollateralized");
  const listed = (await ctx.program.account.listedMarket.all()).filter(l => l.account.pool.equals(pool));
  const now = Math.floor(Date.now() / 1000);
  let live = 0;
  for (const entry of listed) {
    const market = await ctx.pm.fetchMarket(entry.account.pmMarket);
    assert.ok(market, "Listed market account missing");
    assert.ok(market.collateralMint.equals(cfg.usdcMint), "Listed market uses a different backing mint");
    if (!market.resolved && market.endTs.toNumber() > now && !entry.account.paused) {
      live++;
      if (process.argv.includes("--require-live")) {
        assert.ok(now - Number(entry.account.priceTs.toString()) <= Number(entry.account.params.maxStalenessSecs.toString()), "Live market oracle is stale; start/check the keeper");
      }
    }
  }
  if (process.argv.includes("--require-live")) {
    assert.ok(live > 0, "No active Circle USDC markets");
    assert.ok(BigInt(state.cash.toString()) > 0n, "Lending pool needs USDC liquidity");
  }
  const feedIndex = process.argv.indexOf("--feed");
  if (feedIndex >= 0) {
    const url = process.argv[feedIndex + 1];
    assert.ok(url?.startsWith("https://"), "--feed requires an HTTPS URL");
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    assert.ok(response.ok, `Feed HTTP ${response.status}`);
    const feed = await response.json() as any;
    assert.equal(feed.collateralMint, cfg.usdcMint.toBase58(), "Hosted keeper still serves the old mint");
    assert.ok(Math.abs(now - feed.updatedAt) < 300, "Hosted keeper feed is stale");
    const onchain = new Set(listed.map(l => l.account.pmMarket.toBase58()));
    assert.ok(Object.keys(feed.markets).every(key => onchain.has(key)), "Feed contains markets outside the selected pool");
    if (process.argv.includes("--require-live")) assert.ok(Object.keys(feed.markets).length > 0, "Feed has no registered markets; restore the new mint-specific registry");
  }
  console.log(JSON.stringify({ cluster: "devnet", mint: cfg.usdcMint.toBase58(), pool: pool.toBase58(), admin: state.admin.toBase58(), oracle: state.oracle.toBase58(), cashRaw: state.cash.toString(), creditConfig: config.toBase58(), wrappedMint: wrappedMint.toBase58(), wrappedSupplyRaw: wrapped.supply.toString(), wrapperBackingRaw: wrapperVault.amount.toString(), listedMarkets: listed.length, liveMarkets: live }, null, 2));
  console.log("PASS: Circle devnet USDC deployment verified (read-only).");
}
main().catch(error => { console.error("FAIL:", error.message); process.exitCode = 1; });
