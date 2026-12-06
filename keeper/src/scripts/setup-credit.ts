/** Initialize the selected devnet pool's wrapper + credit adapter, without upgrading programs.
 * Read-only preflight by default; npm run setup:credit -- --execute to initialize.
 * Only the pool admin signs. No program/upgrade-authority keypairs are required.
 */
import assert from "node:assert/strict";
import { ComputeBudgetProgram, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, getMint } from "@solana/spl-token";
import { cfg, loadKeypair } from "../config";
import { makeCtx, poolPda } from "../rugo";
import { creditInstruction, creditMeta as m, creditPda, CREDIT_PROGRAM, WRAPPER_PROGRAM, LENDING_PROGRAM } from "../prediction-credit";

async function main() {
  const admin = loadKeypair(cfg.adminKeypairPath);
  const ctx = makeCtx(admin);
  assert.equal(await ctx.connection.getGenesisHash(), "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG", "Devnet only");
  assert.equal((await getMint(ctx.connection, cfg.usdcMint)).decimals, 6, "Backing mint must have 6 decimals");
  const pool = poolPda();
  const state = await ctx.program.account.pool.fetch(pool);
  assert.ok(state.admin.equals(admin.publicKey), "ADMIN_KEYPAIR is not this pool's admin");
  assert.ok(state.usdcMint.equals(cfg.usdcMint), "Pool backing mint mismatch");
  for (const id of [LENDING_PROGRAM, WRAPPER_PROGRAM, CREDIT_PROGRAM]) {
    assert.ok((await ctx.connection.getAccountInfo(id))?.executable, `${id.toBase58()} is not deployed`);
  }
  const p = (program: PublicKey, seed: string, key: PublicKey) => creditPda(program, Buffer.from(seed), key.toBuffer());
  const config = p(CREDIT_PROGRAM, "config", pool);
  const authority = p(CREDIT_PROGRAM, "authority", config);
  const wrapper = p(WRAPPER_PROGRAM, "config", cfg.usdcMint);
  const [credit, existingWrapper] = await ctx.connection.getMultipleAccountsInfo([config, wrapper]);
  console.log(JSON.stringify({ cluster: "devnet", admin: admin.publicKey.toBase58(), mint: cfg.usdcMint.toBase58(), pool: pool.toBase58(), creditConfig: config.toBase58(), wrapperConfig: wrapper.toBase58(), initialized: !!credit }, null, 2));
  if (credit) {
    assert.ok(credit.owner.equals(CREDIT_PROGRAM), "Credit config owner mismatch");
    assert.ok(existingWrapper, "Missing wrapper config");
    assert.ok(existingWrapper.owner.equals(WRAPPER_PROGRAM), "Wrapper missing or wrong owner");
    assert.ok(new PublicKey(existingWrapper.data.subarray(8, 40)).equals(authority), "Wrapper authority mismatch");
    console.log("Already initialized. Run npm run verify:usdc for full checks. No transaction sent.");
    return;
  }
  assert.ok(!existingWrapper, "Wrapper already exists without this adapter. Stop and inspect its authority; do not initialize another wrapper.");
  assert.ok(await ctx.connection.getBalance(admin.publicKey) >= 50_000_000, "Admin needs at least 0.05 devnet SOL for rent and fees");
  if (!process.argv.includes("--execute")) {
    console.log("Preflight passed. Re-run npm run setup:credit -- --execute to initialize. No programs will be upgraded.");
    return;
  }
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), creditInstruction("initialize", [m(admin.publicKey, true, true), m(pool), m(cfg.usdcMint), m(config, true), m(authority, true),
    m(wrapper, true), m(p(WRAPPER_PROGRAM, "mint", wrapper), true), m(p(WRAPPER_PROGRAM, "vault", wrapper), true),
    m(WRAPPER_PROGRAM), m(TOKEN_PROGRAM_ID), m(SystemProgram.programId)]));
  console.log("Initialized:", await sendAndConfirmTransaction(ctx.connection, tx, [admin], { commitment: "confirmed" }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
