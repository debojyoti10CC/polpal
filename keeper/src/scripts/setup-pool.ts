/**
 * Create the Rugo Markets USDC pool (admin = ADMIN_KEYPAIR, oracle = KEEPER_KEYPAIR)
 * and seed it with lender liquidity.
 *
 *   npm run setup:pool -- --deposit 500
 */
import { BN } from "@anchor-lang/core";
import { SystemProgram } from "@solana/web3.js";
import assert from "node:assert/strict";
import { TOKEN_PROGRAM_ID, getMint } from "@solana/spl-token";
import { cfg, loadKeypair } from "../config";
import { ata, fmtUsdc, lenderPda, makeCtx, poolPda, vaultPda } from "../rugo";
import { DEFAULT_RATES, args, ensureFunds } from "./common";

async function main() {
  const a = args();
  const admin = loadKeypair(cfg.adminKeypairPath);
  const oracle = loadKeypair(cfg.keeperKeypairPath).publicKey;
  const ctx = makeCtx(admin);
  assert.equal(await ctx.connection.getGenesisHash(), "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG", "Devnet only");
  assert.equal((await getMint(ctx.connection, cfg.usdcMint)).decimals, 6, "USDC mint must have 6 decimals");
  const deposit = Number(a.deposit ?? 500);
  if (!Number.isFinite(deposit) || deposit < 0) throw new Error("--deposit must be a non-negative USDC amount");
  await ensureFunds(ctx, admin.publicKey, deposit);

  const pool = poolPda();
  const vault = vaultPda(pool);
  if (!(await ctx.program.account.pool.fetchNullable(pool))) {
    const sig = await ctx.program.methods
      .initPool(oracle, DEFAULT_RATES)
      .accountsStrict({
        admin: admin.publicKey,
        usdcMint: cfg.usdcMint,
        pool,
        vault,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    console.log(`pool created ${pool.toBase58()}  tx ${sig}`);
  } else {
    const existing = await ctx.program.account.pool.fetch(pool);
    assert.ok(existing.admin.equals(admin.publicKey), "Existing pool admin does not match ADMIN_KEYPAIR");
    assert.ok(existing.oracle.equals(oracle), "Existing pool oracle does not match KEEPER_KEYPAIR");
    console.log(`pool exists ${pool.toBase58()}`);
  }

  if (deposit > 0) {
    const sig = await ctx.program.methods
      .deposit(new BN(Math.floor(deposit * 1e6)))
      .accountsStrict({
        lender: admin.publicKey,
        pool,
        vault,
        lenderPosition: lenderPda(pool, admin.publicKey),
        userUsdc: ata(cfg.usdcMint, admin.publicKey),
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    console.log(`deposited ${deposit} USDC  tx ${sig}`);
  }
  const p = await ctx.program.account.pool.fetch(pool);
  console.log(`pool cash ${fmtUsdc(BigInt(p.cash.toString()))} USDC, oracle ${p.oracle.toBase58()}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
