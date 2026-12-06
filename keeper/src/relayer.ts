import { randomUUID } from "crypto";
import { PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { createTransferCheckedInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { cfg } from "./config";
import type { Ctx } from "./rugo";

// Short-lived, server-built messages: never sign arbitrary client transactions.
const pending = new Map<string, { message: Buffer; expires: number; wallet: string; cost: number }>();
const busy = new Set<string>();
let spent = 0;
const last = new Map<string, number>();
export const enabled = () => process.env.RELAYER_ENABLED === "1" && !cfg.dryRun;
const budget = 100_000_000; // shortcut: process-lifetime budget; use durable accounting before multi-instance hosting.

export async function relay(ctx: Ctx, action: string, body: any) {
  if (!enabled()) throw new Error("USDC relayer is disabled; use devnet SOL");
  if (await ctx.connection.getGenesisHash() !== "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG") throw new Error("Relayer requires Solana devnet");
  for (const [id, q] of pending) if (q.expires < Date.now()) pending.delete(id);
  if (action === "prepare") {
    if (pending.size >= 50) throw new Error("Relayer busy; retry shortly");
    const wallet = new PublicKey(body.wallet);
    const key = wallet.toBase58();
    if (wallet.equals(ctx.payer.publicKey)) throw new Error("Invalid wallet");
    if (Date.now() - (last.get(key) ?? 0) < 60_000) throw new Error("Retry after one minute");
    const input = Transaction.from(Buffer.from(body.transaction, "base64"));
    if (input.instructions.length > 16 || input.instructions.length === 0) throw new Error("Invalid instruction count");
    const allowed = new Set([cfg.rugoProgramId.toBase58(), cfg.pmAmmProgramId.toBase58(), "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL", "ComputeBudget111111111111111111111111111111"]);
    if (!input.instructions.some(i => i.programId.equals(cfg.rugoProgramId) || i.programId.equals(cfg.pmAmmProgramId))) throw new Error("No supported app action");
    for (const ix of input.instructions) {
      if (!allowed.has(ix.programId.toBase58()) || ix.keys.some(k => k.pubkey.equals(ctx.payer.publicKey) || (k.isSigner && !k.pubkey.equals(wallet)))) throw new Error("Unsupported instruction or signer");
    }
    const balance = await ctx.connection.getBalance(wallet);
    // Fund the user's instruction-level rent payers atomically; unused SOL remains theirs.
    const funding = Math.max(0, 10_000_000 - balance);
    if (!funding) throw new Error("Wallet has SOL; retry with normal payment");
    const cost = funding + 100_000;
    if (spent + cost > budget) throw new Error("Relayer budget exhausted");
    if (await ctx.connection.getBalance(ctx.payer.publicKey) < cost + cfg.gasReserveSol * 1e9) throw new Error("Relayer reserve is low");
    const fee = 100_000n; // 0.10 Circle devnet USDC, including up to 0.01 SOL account funding.
    const source = getAssociatedTokenAddressSync(cfg.usdcMint, wallet);
    if (BigInt((await ctx.connection.getTokenAccountBalance(source)).value.amount) < fee) throw new Error("Need at least 0.10 USDC for relayed fees");
    const destination = getAssociatedTokenAddressSync(cfg.usdcMint, ctx.payer.publicKey);
    if (!await ctx.connection.getAccountInfo(destination)) throw new Error("Relayer USDC account is not initialized");
    const latest = await ctx.connection.getLatestBlockhash();
    const tx = new Transaction({ feePayer: ctx.payer.publicKey, ...latest }).add(
      SystemProgram.transfer({ fromPubkey: ctx.payer.publicKey, toPubkey: wallet, lamports: funding }),
      createTransferCheckedInstruction(source, cfg.usdcMint, destination, wallet, fee, 6),
      ...input.instructions,
    );
    // Bound client-selected priority fees as well as the SOL top-up. Otherwise
    // a ComputeBudget unit price could exceed the reserved sponsor budget.
    const networkFee = (await ctx.connection.getFeeForMessage(tx.compileMessage(), "confirmed")).value;
    if (networkFee === null || networkFee > 100_000) throw new Error("Relayer network fee exceeds the 0.0001 SOL limit");
    const message = tx.serializeMessage();
    const id = randomUUID();
    pending.set(id, { message, expires: Date.now() + 60_000, wallet: key, cost });
    last.set(key, Date.now());
    return { id, transaction: tx.serialize({ requireAllSignatures: false }).toString("base64"), ...latest, feeUsdc: "0.10", fundingLamports: funding };
  }
  if (action !== "submit") throw new Error("Unknown relayer action");
  const q = pending.get(body.id);
  if (!q || q.expires < Date.now() || busy.has(q.wallet)) throw new Error("Quote expired or wallet busy");
  const tx = Transaction.from(Buffer.from(body.transaction, "base64"));
  if (!tx.serializeMessage().equals(q.message) || !tx.verifySignatures(false) || !tx.signatures.find(s => s.publicKey.toBase58() === q.wallet)?.signature) throw new Error("Invalid wallet signature or changed transaction");
  pending.delete(body.id);
  if (spent + q.cost > budget) throw new Error("Relayer budget exhausted");
  spent += q.cost;
  busy.add(q.wallet);
  try {
    tx.partialSign(ctx.payer);
    const simulation = await ctx.connection.simulateTransaction(tx);
    if (simulation.value.err) throw new Error(`Transaction simulation failed: ${JSON.stringify(simulation.value.err)}`);
    const signature = await ctx.connection.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 2 });
    return { signature };
  } finally { busy.delete(q.wallet); }
}
