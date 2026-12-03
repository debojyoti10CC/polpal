/**
 * Move devnet SOL from the keeper wallet to another address (e.g. the deployer).
 *
 *   npx tsx src/scripts/send-sol.ts --to <address> --sol 4
 *   npx tsx src/scripts/send-sol.ts            (balance only)
 */
import { Connection, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { cfg, loadKeypair } from "../config";
import { args } from "./common";

async function main() {
  const a = args();
  const conn = new Connection(cfg.rpcUrl, "confirmed");
  const from = loadKeypair(cfg.keeperKeypairPath);
  const bal = async (k: PublicKey) => (await conn.getBalance(k)) / LAMPORTS_PER_SOL;
  console.log(`keeper ${from.publicKey.toBase58()} ${await bal(from.publicKey)} SOL`);
  if (!a.to) return;
  const to = new PublicKey(a.to);
  const lamports = Math.round(Number(a.sol) * LAMPORTS_PER_SOL);
  if (!(lamports > 0)) throw new Error("--sol must be > 0");
  const sig = await sendAndConfirmTransaction(
    conn,
    new Transaction().add(SystemProgram.transfer({ fromPubkey: from.publicKey, toPubkey: to, lamports })),
    [from],
  );
  console.log(`sent ${a.sol} SOL -> ${to.toBase58()}  ${sig}`);
  console.log(`keeper ${await bal(from.publicKey)} SOL, recipient ${await bal(to)} SOL`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
