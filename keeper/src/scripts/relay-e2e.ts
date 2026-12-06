import assert from "node:assert/strict";
import fs from "fs";
import { BN } from "@anchor-lang/core";
import { ComputeBudgetProgram, Keypair, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, createTransferCheckedInstruction, getOrCreateAssociatedTokenAccount } from "@solana/spl-token";
import { cfg, loadKeypair } from "../config";
import { ata, lenderPda, makeCtx, poolPda, vaultPda } from "../rugo";

async function main() {
  const payer = loadKeypair(cfg.keeperKeypairPath);
  const ctx = makeCtx(payer);
  assert.equal(await ctx.connection.getGenesisHash(), "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG");
  const user = Keypair.generate();
  const file = `/tmp/polpal-relay-test-${user.publicKey.toBase58()}.json`;
  fs.writeFileSync(file, JSON.stringify([...user.secretKey]), { mode: 0o600 });
  console.log("Test wallet", user.publicKey.toBase58(), "recovery file", file);
  const sponsorAta = await getOrCreateAssociatedTokenAccount(ctx.connection, payer, cfg.usdcMint, payer.publicKey);
  assert.ok(sponsorAta.amount >= 2_000_000n, `Fund the sponsor with at least 2 Circle devnet USDC at ${cfg.faucetUrl} (Solana Devnet)`);
  const userAta = await getOrCreateAssociatedTokenAccount(ctx.connection, payer, cfg.usdcMint, user.publicKey);
  await sendAndConfirmTransaction(ctx.connection, new Transaction().add(createTransferCheckedInstruction(sponsorAta.address, cfg.usdcMint, userAta.address, payer.publicKey, 2_000_000n, 6)), [payer]);
  assert.equal(await ctx.connection.getBalance(user.publicKey), 0);
  const pool = poolPda();
  const ix = await ctx.program.methods.deposit(new BN(1_000_000)).accountsStrict({ lender: user.publicKey, pool, vault: vaultPda(pool), lenderPosition: lenderPda(pool, user.publicKey), userUsdc: userAta.address, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId }).instruction();
  const latest = await ctx.connection.getLatestBlockhash();
  const original = new Transaction({ feePayer: user.publicKey, ...latest }).add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), ix);
  const post = async (action: string, body: object) => {
    const r = await fetch(`http://localhost:5173/relay/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const result: any = await r.json();
    if (!r.ok) throw new Error(JSON.stringify(result));
    return result;
  };
  const quote = await post("prepare", { wallet: user.publicKey.toBase58(), transaction: original.serialize({ requireAllSignatures: false }).toString("base64") });
  assert.equal(quote.feeUsdc, "0.10");
  const tx = Transaction.from(Buffer.from(quote.transaction, "base64"));
  assert.equal(tx.feePayer?.toBase58(), payer.publicKey.toBase58());
  tx.partialSign(user);
  const result = await post("submit", { id: quote.id, transaction: tx.serialize({ requireAllSignatures: false }).toString("base64") });
  const confirmed = await ctx.connection.confirmTransaction({ signature: result.signature, blockhash: quote.blockhash, lastValidBlockHeight: quote.lastValidBlockHeight }, "confirmed");
  assert.equal(confirmed.value.err, null);
  assert.equal((await ctx.connection.getTokenAccountBalance(userAta.address)).value.amount, "900000");
  const position = await ctx.program.account.lenderPosition.fetch(lenderPda(pool, user.publicKey));
  assert(BigInt(position.shares.toString()) > 0n);
  console.log("PASS: zero-SOL wallet deposited 1 USDC and paid 0.10 USDC; shares", position.shares.toString());
  console.log(`https://explorer.solana.com/tx/${result.signature}?cluster=devnet`);
  console.log("Remaining SOL", await ctx.connection.getBalance(user.publicKey));
}
main().catch(e => { console.error(e); process.exit(1); });
