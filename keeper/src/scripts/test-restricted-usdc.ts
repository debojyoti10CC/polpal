// Local validator only. No real funds or existing lending pools are touched.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction, sendAndConfirmTransaction } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, createMint, getOrCreateAssociatedTokenAccount, mintTo, getAccount, getMint, createTransferInstruction } from "@solana/spl-token";

const connection = new Connection("http://127.0.0.1:18999", "confirmed");
const program = new PublicKey("BznMEgKBBsKRRcXkomFQXJ4kfHe7mYDQt9vdxWCW8kch");
const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(process.env.HOME + "/.config/solana/id.json", "utf8"))));
const user = Keypair.generate();
const pda = (...seeds: Buffer[]) => PublicKey.findProgramAddressSync(seeds, program)[0];
const meta = (pubkey: PublicKey, isWritable = false, isSigner = false) => ({ pubkey, isWritable, isSigner });
const ix = (name: string, keys: ReturnType<typeof meta>[], amount?: bigint) => {
  const discriminator = createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
  const value = Buffer.alloc(amount === undefined ? 0 : 8);
  if (amount !== undefined) value.writeBigUInt64LE(amount);
  return new TransactionInstruction({ programId: program, keys, data: Buffer.concat([discriminator, value]) });
};
async function main() {
  for (const wallet of [admin, user]) {
    const signature = await connection.requestAirdrop(wallet.publicKey, 2_000_000_000);
    await connection.confirmTransaction(signature, "confirmed");
  }
  const backing = await createMint(connection, admin, admin.publicKey, null, 6);
  const config = pda(Buffer.from("config"), backing.toBuffer());
  const wrapped = pda(Buffer.from("mint"), config.toBuffer());
  const vault = pda(Buffer.from("vault"), config.toBuffer());
  const balance = pda(Buffer.from("balance"), config.toBuffer(), user.publicKey.toBuffer());
  await sendAndConfirmTransaction(connection, new Transaction().add(ix("initialize", [
    meta(admin.publicKey, true, true), meta(backing), meta(config, true), meta(wrapped, true), meta(vault, true), meta(TOKEN_PROGRAM_ID), meta(SystemProgram.programId),
  ])), [admin]);
  const userBacking = await getOrCreateAssociatedTokenAccount(connection, admin, backing, user.publicKey);
  const recipient = await getOrCreateAssociatedTokenAccount(connection, admin, wrapped, admin.publicKey);
  await mintTo(connection, admin, backing, userBacking.address, admin, 100_000_000n);
  const funds = [meta(user.publicKey, true, true), meta(config), meta(wrapped, true), meta(vault, true), meta(userBacking.address, true), meta(balance, true), meta(TOKEN_PROGRAM_ID), meta(SystemProgram.programId)];
  const deposit = (amount: bigint) => sendAndConfirmTransaction(connection, new Transaction().add(ix("deposit", funds, amount)), [user]);
  await deposit(60_000_000n);
  await deposit(40_000_000n); // A second deposit must thaw and re-freeze atomically.
  assert.equal((await getAccount(connection, balance)).amount, 100_000_000n);
  assert.equal((await getAccount(connection, balance)).isFrozen, true);
  assert.equal((await getAccount(connection, vault)).amount, (await getMint(connection, wrapped)).supply);
  await assert.rejects(sendAndConfirmTransaction(connection, new Transaction().add(createTransferInstruction(balance, recipient.address, user.publicKey, 1n)), [user]));
  await assert.rejects(sendAndConfirmTransaction(connection, new Transaction().add(ix("redeem", [...funds, meta(user.publicKey, false, true)], 1n)), [user]));
  await assert.rejects(deposit(1n)); // Insufficient backing cannot create tokens.
  await assert.rejects(sendAndConfirmTransaction(connection, new Transaction().add(ix("redeem", [...funds, meta(admin.publicKey, false, true)], 100_000_001n)), [user, admin]));
  assert.equal((await getAccount(connection, balance)).isFrozen, true); // Failed redemption rolled back thaw.
  await sendAndConfirmTransaction(connection, new Transaction().add(ix("redeem", [...funds, meta(admin.publicKey, false, true)], 25_000_000n)), [user, admin]);
  assert.equal((await getAccount(connection, balance)).amount, 75_000_000n);
  assert.equal((await getAccount(connection, balance)).isFrozen, true);
  assert.equal((await getAccount(connection, vault)).amount, 75_000_000n);
  assert.equal((await getMint(connection, wrapped)).supply, 75_000_000n);
  assert.equal((await getAccount(connection, userBacking.address)).amount, 25_000_000n);
  console.log("PASS: 1:1 backing, repeat deposits, blocked transfers, blocked unapproved redemption, insufficient backing, atomic rollback, approved redemption.");
  console.log(JSON.stringify({ cluster: "localnet", program: program.toBase58(), backing: backing.toBase58(), wrapped: wrapped.toBase58(), vault: vault.toBase58() }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
