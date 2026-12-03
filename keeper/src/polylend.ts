/** PolyLend + pm-AMM clients, PDAs and account helpers shared by keeper and scripts. */
import { AnchorProvider, Program, Wallet } from "@anchor-lang/core";
import { PmAmmClient, PROTOCOL_DAO } from "@pm-amm/sdk";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { cfg } from "./config";
import idl from "./idl/polylend.json";
import type { Polylend } from "./idl/polylend";
import type { RiskParamsView } from "./risk";

export type PolylendProgram = Program<Polylend>;

export interface Ctx {
  connection: Connection;
  payer: Keypair;
  provider: AnchorProvider;
  program: PolylendProgram;
  pm: PmAmmClient;
}

export function makeCtx(payer: Keypair): Ctx {
  const connection = new Connection(cfg.rpcUrl, "confirmed");
  const provider = new AnchorProvider(connection, new Wallet(payer), { commitment: "confirmed" });
  const program = new Program<Polylend>(idl as Polylend, provider);
  const pm = PmAmmClient.fromProvider(provider, cfg.pmAmmProgramId, cfg.usdcMint);
  return { connection, payer, provider, program, pm };
}

// ------------------------------------------------------------------ PDAs

const pid = () => cfg.polylendProgramId;
const pda = (seeds: (Buffer | Uint8Array)[]) => PublicKey.findProgramAddressSync(seeds, pid())[0];

export const poolPda = (usdcMint = cfg.usdcMint) => pda([Buffer.from("pool"), usdcMint.toBuffer()]);
export const vaultPda = (pool: PublicKey) => pda([Buffer.from("vault"), pool.toBuffer()]);
export const listedMarketPda = (pool: PublicKey, pmMarket: PublicKey) =>
  pda([Buffer.from("market"), pool.toBuffer(), pmMarket.toBuffer()]);
export const collateralVaultPda = (listed: PublicKey, mint: PublicKey) =>
  pda([Buffer.from("collateral"), listed.toBuffer(), mint.toBuffer()]);
export const loanPda = (listed: PublicKey, owner: PublicKey, side: number) =>
  pda([Buffer.from("loan"), listed.toBuffer(), owner.toBuffer(), Uint8Array.of(side)]);
export const lenderPda = (pool: PublicKey, owner: PublicKey) =>
  pda([Buffer.from("lender"), pool.toBuffer(), owner.toBuffer()]);

// --------------------------------------------------------------- helpers

/** Convert the Anchor-decoded RiskParams (BN fields) into plain numbers. */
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

export const big = (x: { toString(): string }) => BigInt(x.toString());

export const ata = (mint: PublicKey, owner: PublicKey, offCurve = false) =>
  getAssociatedTokenAddressSync(mint, owner, offCurve);

export const ensureAtaIx = (payer: PublicKey, mint: PublicKey, owner: PublicKey, offCurve = false) =>
  createAssociatedTokenAccountIdempotentInstruction(payer, ata(mint, owner, offCurve), owner, mint);

/** ATAs a pm-AMM swap needs: user YES/NO/USDC, DAO fee USDC, creator fee USDC. */
export function swapAtaIxs(payer: PublicKey, pmMarket: PublicKey, pm: PmAmmClient, creator: PublicKey) {
  const ixs = [
    ensureAtaIx(payer, pm.yesMint(pmMarket), payer),
    ensureAtaIx(payer, pm.noMint(pmMarket), payer),
    ensureAtaIx(payer, cfg.usdcMint, payer),
    ensureAtaIx(payer, cfg.usdcMint, PROTOCOL_DAO, true),
  ];
  if (!creator.equals(payer)) ixs.push(ensureAtaIx(payer, cfg.usdcMint, creator, true));
  return ixs;
}

export async function sendIxs(ctx: Ctx, ixs: TransactionInstruction[], cu = 400_000): Promise<string> {
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: cu }), ...ixs);
  return sendAndConfirmTransaction(ctx.connection, tx, [ctx.payer], { commitment: "confirmed" });
}

export async function tokenBalance(ctx: Ctx, mint: PublicKey, owner: PublicKey): Promise<bigint> {
  try {
    const b = await ctx.connection.getTokenAccountBalance(ata(mint, owner));
    return BigInt(b.value.amount);
  } catch {
    return 0n;
  }
}

/** Claim 1,000 mUSDC (and sometimes devnet SOL) from the pm-AMM devnet faucet. */
export async function faucet(ctx: Ctx, owner: PublicKey) {
  const res = await fetch(cfg.faucetUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: owner.toBase58() }),
  });
  const body: any = await res.json();
  if (!res.ok) throw new Error(`faucet ${res.status}: ${body.error ?? JSON.stringify(body)}`);
  await ctx.connection.confirmTransaction(body.signature, "confirmed");
  return body as { amount: number; sol: number };
}

export const fmtUsdc = (x: bigint) => (Number(x) / 1e6).toFixed(2);
export const fmtPct = (micro: bigint) => (Number(micro) / 1e4).toFixed(1) + "%";
