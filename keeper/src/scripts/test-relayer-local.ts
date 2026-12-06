// Dedicated local validator only: actual atomic SOL sponsorship + token fee + lending deposit.
// The connection adapter reports devnet genesis ONLY to exercise relay execution locally;
// production network rejection is covered independently by relayer.test.ts. No devnet writes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AnchorProvider, BN, Program, Wallet } from "@anchor-lang/core";
import { Connection, Keypair, SystemProgram, Transaction } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, createMint, getAccount, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { cfg } from "../config";
import { relay } from "../relayer";
import { lenderPda, poolPda, vaultPda } from "../rugo";
import idl from "../idl/rugo.json";
import type { Rugo } from "../idl/rugo";

async function main() {
  const connection = new Connection("http://127.0.0.1:18999", "confirmed");
  const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(process.env.HOME + "/.config/solana/id.json", "utf8"))));
  const drop = await connection.requestAirdrop(payer.publicKey, 10_000_000_000);
  await connection.confirmTransaction(drop, "confirmed");
  const program = new Program<Rugo>(idl as Rugo, new AnchorProvider(connection, new Wallet(payer), { commitment: "confirmed" }));
  const backing = await createMint(connection, payer, payer.publicKey, null, 6);
  cfg.usdcMint = backing;
  cfg.dryRun = false;
  cfg.gasReserveSol = 0.05;
  process.env.RELAYER_ENABLED = "1";
  const pool = poolPda();
  const vault = vaultPda(pool);
  await program.methods.initPool(payer.publicKey, { baseBps: 0, slope1Bps: 0, slope2Bps: 0, optimalUtilBps: 8000, reserveFactorBps: 1000 })
    .accountsStrict({ admin: payer.publicKey, usdcMint: backing, pool, vault, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId }).rpc();
  const sponsorAta = await getOrCreateAssociatedTokenAccount(connection, payer, backing, payer.publicKey);
  const adapter = new Proxy(connection, {
    get(target, key) {
      if (key === "getGenesisHash") return async () => "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
      const value = Reflect.get(target, key);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const ctx = { payer, connection: adapter } as any;
  async function attempt(deposit: number) {
    const user = Keypair.generate();
    const ata = await getOrCreateAssociatedTokenAccount(connection, payer, backing, user.publicKey);
    await mintTo(connection, payer, backing, ata.address, payer, 2_000_000n);
    assert.equal(await connection.getBalance(user.publicKey), 0);
    const ix = await program.methods.deposit(new BN(deposit)).accountsStrict({ lender: user.publicKey, pool, vault,
      lenderPosition: lenderPda(pool, user.publicKey), userUsdc: ata.address, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId }).instruction();
    const latest = await connection.getLatestBlockhash();
    const original = new Transaction({ feePayer: user.publicKey, ...latest }).add(ix);
    const quote = await relay(ctx, "prepare", { wallet: user.publicKey.toBase58(), transaction: original.serialize({ requireAllSignatures: false }).toString("base64") }) as any;
    assert.equal(quote.feeUsdc, "0.10");
    assert.equal(quote.fundingLamports, 10_000_000);
    const tx = Transaction.from(Buffer.from(quote.transaction, "base64"));
    tx.partialSign(user);
    const body = { id: quote.id, transaction: tx.serialize({ requireAllSignatures: false }).toString("base64") };
    return { user, ata, quote, body };
  }
  const success = await attempt(1_000_000);
  const result = await relay(ctx, "submit", success.body) as any;
  const confirmed = await connection.confirmTransaction({ signature: result.signature, blockhash: success.quote.blockhash, lastValidBlockHeight: success.quote.lastValidBlockHeight }, "confirmed");
  assert.equal(confirmed.value.err, null);
  assert.equal((await getAccount(connection, success.ata.address)).amount, 900_000n);
  assert.equal((await getAccount(connection, sponsorAta.address)).amount, 100_000n);
  assert.ok((await program.account.lenderPosition.fetch(lenderPda(pool, success.user.publicKey))).shares.gtn(0));
  assert.ok(await connection.getBalance(success.user.publicKey) > 0);
  await assert.rejects(relay(ctx, "submit", success.body), /expired/);
  const failure = await attempt(20_000_000); // Has only 2 tokens; simulation must roll back everything.
  const sponsorSol = await connection.getBalance(payer.publicKey);
  await assert.rejects(relay(ctx, "submit", failure.body), /simulation failed/);
  assert.equal(await connection.getBalance(payer.publicKey), sponsorSol);
  assert.equal(await connection.getBalance(failure.user.publicKey), 0);
  assert.equal((await getAccount(connection, failure.ata.address)).amount, 2_000_000n);
  assert.equal((await getAccount(connection, sponsorAta.address)).amount, 100_000n);
  assert.equal((await getAccount(connection, vault)).amount, 1_000_000n);
  console.log("PASS: local zero-SOL wallet deposited 1 token, paid 0.10 token, received SOL/rent funding; replay rejected; failed app action did not charge or fund the user. Local 6-decimal test mint only.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
