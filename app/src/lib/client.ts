/**
 * PolyLend + pm-AMM client for the browser: program handles, PDAs, the
 * transaction builders behind every action in the UI, and a sender that works
 * with any AppWallet.
 */
import { AnchorProvider, BN, BorshCoder, EventParser, Program } from "@anchor-lang/core";
import { PmAmmClient, PROTOCOL_DAO, type MarketAccount, type SwapDirection } from "@pm-amm/sdk";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { Buffer } from "buffer";
import { config } from "./config";
import idl from "./idl/polylend.json";
import type { Polylend } from "./idl/polylend";
import { minOutput, quoteSwap } from "./pm-amm-helpers";
import { SIDE_YES, type RiskParamsView } from "./risk";
import type { AppWallet } from "./wallet";

export const connection = new Connection(config.rpcUrl, "confirmed");

const readOnlyWallet = {
  publicKey: Keypair.generate().publicKey,
  signTransaction: async <T,>(t: T) => t,
  signAllTransactions: async <T,>(t: T[]) => t,
};
const provider = new AnchorProvider(connection, readOnlyWallet as any, { commitment: "confirmed" });
export const program = new Program<Polylend>(idl as Polylend, provider);
export const pm = PmAmmClient.fromProvider(provider, config.pmAmmProgramId, config.usdcMint);
export type PolylendProgram = typeof program;

// ------------------------------------------------------------------ PDAs

const pda = (seeds: (Buffer | Uint8Array)[]) => PublicKey.findProgramAddressSync(seeds, config.polylendProgramId)[0];
export const poolPda = () => pda([Buffer.from("pool"), config.usdcMint.toBuffer()]);
export const listedMarketPda = (pool: PublicKey, pmMarket: PublicKey) =>
  pda([Buffer.from("market"), pool.toBuffer(), pmMarket.toBuffer()]);
export const collateralVaultPda = (listed: PublicKey, mint: PublicKey) =>
  pda([Buffer.from("collateral"), listed.toBuffer(), mint.toBuffer()]);
export const loanPda = (listed: PublicKey, owner: PublicKey, side: number) =>
  pda([Buffer.from("loan"), listed.toBuffer(), owner.toBuffer(), Uint8Array.of(side)]);
export const lenderPda = (pool: PublicKey, owner: PublicKey) =>
  pda([Buffer.from("lender"), pool.toBuffer(), owner.toBuffer()]);

export const ata = (mint: PublicKey, owner: PublicKey, offCurve = false) =>
  getAssociatedTokenAddressSync(mint, owner, offCurve);
const ensureAta = (payer: PublicKey, mint: PublicKey, owner: PublicKey, offCurve = false) =>
  createAssociatedTokenAccountIdempotentInstruction(payer, ata(mint, owner, offCurve), owner, mint);

export const ensureCreditAta = ensureAta;

// ------------------------------------------------------------- helpers

export const big = (x: { toString(): string }) => BigInt(x.toString());
export const bn = (x: bigint) => new BN(x.toString());
export const toMicro = (human: string | number) => {
  const n = Number(human);
  return Number.isFinite(n) && n > 0 ? BigInt(Math.floor(n * 1e6)) : 0n;
};

export function paramsView(p: any): RiskParamsView {
  const n = (x: any) => (typeof x === "number" ? x : Number(x.toString()));
  return {
    maxLtvBps: n(p.maxLtvBps),
    liqThresholdBps: n(p.liqThresholdBps),
    liqBonusBps: n(p.liqBonusBps),
    closeFactorBps: n(p.closeFactorBps),
    maxDivergenceBps: n(p.maxDivergenceBps),
    ltvRampSecs: n(p.ltvRampSecs),
    borrowCutoffSecs: n(p.borrowCutoffSecs),
    closeBufferSecs: n(p.closeBufferSecs),
    maxStalenessSecs: n(p.maxStalenessSecs),
    emaAlphaBps: n(p.emaAlphaBps),
  };
}

/** pm-AMM stores the market question as a fixed byte array. */
export const marketName = (m: MarketAccount) =>
  new TextDecoder().decode(Uint8Array.from(m.name)).replace(/\0+$/, "").trim();

export async function tokenBalance(mint: PublicKey, owner: PublicKey): Promise<bigint> {
  try {
    const b = await connection.getTokenAccountBalance(ata(mint, owner));
    return BigInt(b.value.amount);
  } catch {
    return 0n;
  }
}

// --------------------------------------------------------------- sender

/** Map program / wallet errors to a sentence a user can act on. */
export function explainError(e: unknown): string {
  const msg = (e as any)?.error?.errorMessage ?? (e as Error)?.message ?? String(e);
  const logs: string[] = (e as any)?.logs ?? (e as any)?.transactionLogs ?? [];
  const all = `${msg}\n${logs.join("\n")}`;
  const known: [RegExp, string][] = [
    [/PriceDivergence/, "Pool price and CoinGecko fair price disagree by more than the limit. New risk is paused until they converge."],
    [/StalePrice/, "The oracle price is stale. The keeper must push a fresh price first."],
    [/ExceedsLtv/, "This would exceed the max loan-to-value. Borrow less or add collateral."],
    [/BorrowCutoff/, "Borrowing is closed for this market (too close to expiry)."],
    [/DebtCeiling/, "This market reached its debt ceiling."],
    [/InsufficientLiquidity/, "The pool does not have enough USDC cash for this."],
    [/InsufficientCollateral/, "Not enough collateral in this loan."],
    [/InsufficientShares/, "You do not have that many pool shares."],
    [/MarketPaused/, "This market is paused."],
    [/MarketResolved/, "This market is resolved."],
    [/SlippageExceeded|6007/, "Price moved too much. Try again."],
    [/insufficient funds|0x1\b/, "Insufficient token balance."],
    [/Attempt to debit an account but found no record of a prior credit|may not be used to pay transaction fees/, "This wallet has no devnet SOL for fees. Use “Get devnet SOL” in the wallet menu."],
    [/exceeded CUs meter/, "The transaction ran out of compute budget. Try again."],
    [/User rejected|rejected the request/i, "You rejected the transaction in your wallet."],
  ];
  for (const [re, text] of known) if (re.test(all)) return text;
  return msg.length > 220 ? msg.slice(0, 220) + "…" : msg;
}

export async function send(wallet: AppWallet, ixs: TransactionInstruction[], cu = 400_000): Promise<string> {
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: cu }), ...ixs);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.feePayer = wallet.publicKey;
  const balance = await connection.getBalance(wallet.publicKey);
  const networkFee = (await connection.getFeeForMessage(tx.compileMessage())).value;
  if (networkFee === null) throw new Error("Could not estimate network fee; retry.");
  // Instruction-level rent payers remain the user; relay funding covers up to 0.01 SOL.
  const rentReserve = 10_000_000;
  if (balance < Math.max(networkFee, rentReserve)) {
    const base = config.gasUrl.replace(/\/gas$/, "/relay/");
    const post = async (action: string, body: object) => {
      const response = await fetch(base + action, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Relayer unavailable. Get devnet SOL from the wallet menu.");
      return result;
    };
    const quote = await post("prepare", { wallet: wallet.publicKey.toBase58(), transaction: tx.serialize({ requireAllSignatures: false }).toString("base64") });
    if (!window.confirm(`Your SOL balance is low. Pay ${quote.feeMusdc} mUSDC for this transaction? Includes devnet SOL funding for fees and account rent; unused SOL stays in your wallet.`)) throw new Error("You rejected the mUSDC fee.");
    const sponsored = Transaction.from(Buffer.from(quote.transaction, "base64"));
    const signed = await wallet.signTransaction(sponsored);
    const result = await post("submit", { id: quote.id, transaction: signed.serialize({ requireAllSignatures: false }).toString("base64") });
    const confirmed = await connection.confirmTransaction({ signature: result.signature, blockhash: quote.blockhash, lastValidBlockHeight: quote.lastValidBlockHeight }, "confirmed");
    if (confirmed.value.err) throw new Error(`transaction failed: ${JSON.stringify(confirmed.value.err)}`);
    return result.signature;
  }
  const signed = await wallet.signTransaction(tx);
  const sig = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: false });
  const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
  if (res.value.err) throw new Error(`transaction failed: ${JSON.stringify(res.value.err)}`);
  return sig;
}

// ------------------------------------------------------------- actions

export interface MarketRef {
  pmMarket: PublicKey;
  listed: PublicKey;
  pm: MarketAccount;
}

function swapAtas(owner: PublicKey, m: MarketRef) {
  const ixs = [
    ensureAta(owner, m.pm.yesMint, owner),
    ensureAta(owner, m.pm.noMint, owner),
    ensureAta(owner, config.usdcMint, owner),
    ensureAta(owner, config.usdcMint, PROTOCOL_DAO, true),
  ];
  if (!m.pm.authority.equals(owner)) ixs.push(ensureAta(owner, config.usdcMint, m.pm.authority, true));
  return ixs;
}

export async function swapIx(owner: PublicKey, m: MarketRef, direction: SwapDirection, amountIn: bigint, slippageBps = 100) {
  const q = quoteSwap(m.pm, direction, Number(amountIn));
  return {
    quote: q,
    ixs: [
      ...swapAtas(owner, m),
      await pm.ix.swap({
        signer: owner,
        market: m.pmMarket,
        direction,
        amountIn: bn(amountIn),
        minOutput: new BN(minOutput(q, slippageBps)),
        creatorAuthority: m.pm.authority,
        collateralMint: config.usdcMint,
      }),
    ],
  };
}

export async function depositCollateralIx(owner: PublicKey, m: MarketRef, side: number, amount: bigint) {
  const pool = poolPda();
  const mint = side === SIDE_YES ? m.pm.yesMint : m.pm.noMint;
  return program.methods
    .depositCollateral(side, bn(amount))
    .accountsStrict({
      owner,
      pool,
      listedMarket: m.listed,
      pmMarket: m.pmMarket,
      loan: loanPda(m.listed, owner, side),
      collateralVault: collateralVaultPda(m.listed, mint),
      userToken: ata(mint, owner),
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export async function withdrawCollateralIx(owner: PublicKey, m: MarketRef, side: number, amount: bigint) {
  const mint = side === SIDE_YES ? m.pm.yesMint : m.pm.noMint;
  return [
    ensureAta(owner, mint, owner),
    await program.methods
      .withdrawCollateral(bn(amount))
      .accountsStrict({
        owner,
        pool: poolPda(),
        listedMarket: m.listed,
        pmMarket: m.pmMarket,
        loan: loanPda(m.listed, owner, side),
        collateralVault: collateralVaultPda(m.listed, mint),
        userToken: ata(mint, owner),
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction(),
  ];
}

export async function borrowIx(owner: PublicKey, m: MarketRef, side: number, amount: bigint, vault: PublicKey) {
  return [
    ensureAta(owner, config.usdcMint, owner),
    await program.methods
      .borrow(bn(amount))
      .accountsStrict({
        owner,
        pool: poolPda(),
        vault,
        listedMarket: m.listed,
        pmMarket: m.pmMarket,
        loan: loanPda(m.listed, owner, side),
        userUsdc: ata(config.usdcMint, owner),
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction(),
  ];
}

/** `amount = null` repays the full debt (program treats u64::MAX as "all"). */
export async function repayIx(owner: PublicKey, listed: PublicKey, loan: PublicKey, amount: bigint | null, vault: PublicKey) {
  return program.methods
    .repay(amount === null ? new BN("18446744073709551615") : bn(amount))
    .accountsStrict({
      payer: owner,
      pool: poolPda(),
      vault,
      listedMarket: listed,
      loan,
      payerUsdc: ata(config.usdcMint, owner),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export async function lendDepositIx(owner: PublicKey, amount: bigint, vault: PublicKey) {
  const pool = poolPda();
  return program.methods
    .deposit(bn(amount))
    .accountsStrict({
      lender: owner,
      pool,
      vault,
      lenderPosition: lenderPda(pool, owner),
      userUsdc: ata(config.usdcMint, owner),
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export async function lendWithdrawIx(owner: PublicKey, shares: bigint, vault: PublicKey) {
  const pool = poolPda();
  return [
    ensureAta(owner, config.usdcMint, owner),
    await program.methods
      .withdraw(bn(shares))
      .accountsStrict({
        lender: owner,
        pool,
        vault,
        lenderPosition: lenderPda(pool, owner),
        userUsdc: ata(config.usdcMint, owner),
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .instruction(),
  ];
}

/** 1,000 mUSDC from the pm-AMM devnet faucet (once per hour per wallet). */
export async function claimFaucet(owner: PublicKey): Promise<{ signature: string; amount: number; sol?: number }> {
  const res = await fetch(config.faucetUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: owner.toBase58() }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `faucet returned ${res.status}`);
  await connection.confirmTransaction(body.signature, "confirmed");
  return body;
}

/** Devnet SOL for fees: the keeper's gas drip first, then the RPC airdrop. Returns [signature, SOL received]. */
export async function airdropSol(owner: PublicKey): Promise<[string, number]> {
  let dripError = "";
  try {
    const res = await fetch(config.gasUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallet: owner.toBase58() }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.signature) {
      await connection.confirmTransaction(body.signature, "confirmed");
      return [body.signature, body.sol];
    }
    dripError = body.error ?? `gas drip returned ${res.status}`;
  } catch (e) {
    dripError = (e as Error).message;
  }
  try {
    const sig = await connection.requestAirdrop(owner, 1e9);
    await connection.confirmTransaction(sig, "confirmed");
    return [sig, 1];
  } catch {
    throw new Error(`Could not get devnet SOL (${dripError}). Request some at faucet.solana.com.`);
  }
}

// -------------------------------------------------------------- events

export interface ActivityEvent {
  name: string;
  data: Record<string, any>;
  signature: string;
  time: number | null;
}

const coder = new BorshCoder(idl as any);
const parser = new EventParser(config.polylendProgramId, coder);

/**
 * Recent PolyLend events, newest first. `address` picks the history to read:
 * the pool vault sees only money movements (borrow, repay, liquidate, lend),
 * the program id also sees every oracle push. Transactions are fetched in small
 * batches because the public devnet RPC rate-limits bulk getTransactions.
 */
export async function recentActivity(address: PublicKey, limit = 20): Promise<ActivityEvent[]> {
  const sigs = (await connection.getSignaturesForAddress(address, { limit })).filter((s) => !s.err);
  const out: ActivityEvent[] = [];
  for (let i = 0; i < sigs.length; i += 4) {
    const batch = sigs.slice(i, i + 4);
    const txs = await Promise.all(
      batch.map((s) =>
        connection
          .getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" })
          .catch(() => null),
      ),
    );
    txs.forEach((tx, j) => {
      const logs = tx?.meta?.logMessages;
      if (!logs) return;
      for (const ev of parser.parseLogs(logs)) {
        out.push({ name: ev.name, data: ev.data as any, signature: batch[j].signature, time: batch[j].blockTime ?? null });
      }
    });
    if (i + 4 < sigs.length) await new Promise((r) => setTimeout(r, 250));
  }
  return out;
}
