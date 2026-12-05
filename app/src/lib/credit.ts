import { AnchorProvider, BN, BorshInstructionCoder, Program } from "@anchor-lang/core";
import { PROTOCOL_DAO } from "@pm-amm/sdk";
import { Buffer } from "buffer";
import { AddressLookupTableProgram, ComputeBudgetProgram, Keypair, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, unpackAccount } from "@solana/spl-token";
import { ata, big, bn, collateralVaultPda, connection, ensureCreditAta, poolPda, program, type MarketRef } from "./client";
import { config } from "./config";
import type { AppWallet } from "./wallet";
import idl from "./idl/prediction_credit.json";
import type { PredictionCredit } from "./idl/prediction_credit";

export const CREDIT_PROGRAM = new PublicKey(idl.address);
export const WRAPPER_PROGRAM = new PublicKey("BznMEgKBBsKRRcXkomFQXJ4kfHe7mYDQt9vdxWCW8kch");
const readonly = { publicKey: Keypair.generate().publicKey, signTransaction: async <T,>(tx: T) => tx, signAllTransactions: async <T,>(txs: T[]) => txs };
export const creditProgram = new Program<PredictionCredit>(idl as PredictionCredit, new AnchorProvider(connection, readonly as any, { commitment: "confirmed" }));
const coder = new BorshInstructionCoder(idl as any);
// Anchor camel-cases namespaced IDL names at runtime; its generated type keeps `::`.
const configAccount = (creditProgram.account as unknown as {
  predictionCreditConfig: typeof creditProgram.account["prediction_credit::Config"];
}).predictionCreditConfig;
const pda = (pid: PublicKey, name: string, ...keys: PublicKey[]) => PublicKey.findProgramAddressSync([Buffer.from(name), ...keys.map(k => k.toBuffer())], pid)[0];
const meta = (pubkey: PublicKey, isWritable = false, isSigner = false) => ({ pubkey, isWritable, isSigner });
export function creditAddresses(owner: PublicKey, m: MarketRef, side: number) {
  const pool = poolPda();
  const configPda = pda(CREDIT_PROGRAM, "config", pool);
  const position = PublicKey.findProgramAddressSync([Buffer.from("position"), configPda.toBuffer(), owner.toBuffer(), m.listed.toBuffer(), Uint8Array.of(side)], CREDIT_PROGRAM)[0];
  const trader = pda(CREDIT_PROGRAM, "trader", position);
  const wrapperConfig = pda(WRAPPER_PROGRAM, "config", config.usdcMint);
  return { pool, config: configPda, position, trader, authority: pda(CREDIT_PROGRAM, "authority", configPda),
    loan: PublicKey.findProgramAddressSync([Buffer.from("loan"), m.listed.toBuffer(), trader.toBuffer(), Uint8Array.of(side)], config.polylendProgramId)[0],
    escrowBacking: pda(CREDIT_PROGRAM, "backing", position), escrowYes: pda(CREDIT_PROGRAM, "yes", position), escrowNo: pda(CREDIT_PROGRAM, "no", position),
    wrapperConfig, wrappedMint: pda(WRAPPER_PROGRAM, "mint", wrapperConfig), wrapperVault: pda(WRAPPER_PROGRAM, "vault", wrapperConfig), creditBalance: pda(WRAPPER_PROGRAM, "balance", wrapperConfig, trader),
  };
}
export interface CreditState {
  ready: boolean; exists: boolean; settled: boolean; closed: boolean; defaulted: boolean;
  credit: bigint; backing: bigint; yes: bigint; no: bigint; collateral: bigint; debtShares: bigint;
}
export async function readCredit(owner: PublicKey, m: MarketRef, side: number): Promise<CreditState> {
  const a = creditAddresses(owner, m, side);
  const [setup, position, infos, loan] = await Promise.all([
    configAccount.fetchNullable(a.config), creditProgram.account.position.fetchNullable(a.position),
    connection.getMultipleAccountsInfo([a.creditBalance, a.escrowBacking, a.escrowYes, a.escrowNo]), program.account.loan.fetchNullable(a.loan),
  ]);
  const amounts = infos.map((info, i) => info ? unpackAccount([a.creditBalance, a.escrowBacking, a.escrowYes, a.escrowNo][i], info).amount : 0n);
  return { ready: !!setup && setup.pool.equals(a.pool) && setup.backingMint.equals(config.usdcMint), exists: !!position,
    settled: position?.settled ?? false, closed: position?.closed ?? false, defaulted: position?.defaulted ?? false,
    credit: amounts[0], backing: amounts[1], yes: amounts[2], no: amounts[3], collateral: loan ? big(loan.collateral) : 0n, debtShares: loan ? big(loan.debtShares) : 0n };
}
export type CreditAction = "open_position" | "deposit_collateral" | "borrow_credit" | "trade" | "repay_credit" | "repay_wallet" | "settle" | "withdraw" | "sweep_recovery";
export async function creditIxs(owner: PublicKey, m: MarketRef, side: number, action: CreditAction, vault: PublicKey, args: { amount?: bigint; direction?: number; minimum?: bigint } = {}): Promise<TransactionInstruction[]> {
  const a = creditAddresses(owner, m, side);
  const t = TOKEN_PROGRAM_ID, sys = SystemProgram.programId, lending = config.polylendProgramId;
  const cv = collateralVaultPda(m.listed, side === 1 ? m.pm.yesMint : m.pm.noMint);
  const funds = [meta(owner, true, true), meta(a.config), meta(a.position, true), meta(a.trader, true), meta(a.authority), meta(a.pool, true), meta(vault, true), meta(m.listed, true), meta(m.pmMarket, true), meta(a.loan, true), meta(a.escrowBacking, true), meta(a.wrapperConfig), meta(a.wrappedMint, true), meta(a.wrapperVault, true), meta(a.creditBalance, true), meta(lending), meta(WRAPPER_PROGRAM), meta(t), meta(sys)];
  let keys = funds;
  const before: TransactionInstruction[] = [];
  if (action === "open_position") keys = [meta(owner, true, true), meta(a.config), meta(m.listed), meta(a.position, true), meta(a.trader, true), meta(config.usdcMint), meta(m.pm.yesMint), meta(m.pm.noMint), meta(a.escrowBacking, true), meta(a.escrowYes, true), meta(a.escrowNo, true), meta(t), meta(sys)];
  if (action === "deposit_collateral") keys = [meta(owner, false, true), meta(a.position), meta(a.trader, true), meta(a.pool), meta(m.listed), meta(m.pmMarket), meta(a.loan, true), meta(cv, true), meta(ata(side === 1 ? m.pm.yesMint : m.pm.noMint, owner), true), meta(a.escrowYes, true), meta(a.escrowNo, true), meta(lending), meta(t), meta(sys)];
  if (action === "trade") {
    before.push(ensureCreditAta(owner, config.usdcMint, PROTOCOL_DAO, true), ensureCreditAta(owner, config.usdcMint, m.pm.authority, true));
    keys = [...funds, meta(config.usdcMint), meta(m.pm.yesMint, true), meta(m.pm.noMint, true), meta(m.pm.vault, true), meta(a.escrowYes, true), meta(a.escrowNo, true), meta(ata(config.usdcMint, PROTOCOL_DAO, true), true), meta(ata(config.usdcMint, m.pm.authority, true), true), meta(config.pmAmmProgramId)];
  }
  if (action === "repay_wallet") {
    before.push(ensureCreditAta(owner, config.usdcMint, owner));
    keys = [...funds, meta(ata(config.usdcMint, owner), true)];
  }
  if (action === "settle") keys = [...funds, meta(cv, true), meta(config.usdcMint), meta(m.pm.yesMint, true), meta(m.pm.noMint, true), meta(m.pm.vault, true), meta(a.escrowYes, true), meta(a.escrowNo, true), meta(config.pmAmmProgramId)];
  if (action === "withdraw") {
    for (const mint of [config.usdcMint, m.pm.yesMint, m.pm.noMint]) before.push(ensureCreditAta(owner, mint, owner));
    keys = [...funds, meta(cv, true), meta(a.escrowYes, true), meta(a.escrowNo, true), meta(ata(config.usdcMint, owner), true), meta(ata(m.pm.yesMint, owner), true), meta(ata(m.pm.noMint, owner), true)];
  }
  const data: Record<string, unknown> = {};
  if (args.amount !== undefined) data.amount = bn(args.amount);
  if (action === "open_position") data.side = side;
  if (action === "trade") { data.direction = args.direction; data.min_output = bn(args.minimum!); }
  return [...before, { programId: CREDIT_PROGRAM, keys, data: coder.encode(action, data) }];
}

/** Versioned sender with a wallet-owned lookup table; no unsupported relay fallback. */
export async function sendCredit(wallet: AppWallet, ixs: TransactionInstruction[]): Promise<string> {
  if (await connection.getBalance(wallet.publicKey) < 5_000_000) throw new Error("Get devnet SOL first. Restricted-credit transactions require SOL for fees and account rent.");
  const storageKey = `rugo.credit.lookup.${config.rpcUrl}.${wallet.publicKey}`;
  const saved = localStorage.getItem(storageKey);
  let table = saved ? (await connection.getAddressLookupTable(new PublicKey(saved))).value : null;
  const transact = async (instructions: TransactionInstruction[], useTable: boolean) => {
    const latest = await connection.getLatestBlockhash();
    const tx = new VersionedTransaction(new TransactionMessage({ payerKey: wallet.publicKey, recentBlockhash: latest.blockhash,
      instructions: [ComputeBudgetProgram.setComputeUnitLimit({ units: 1_200_000 }), ...instructions] }).compileToV0Message(useTable && table ? [table] : []));
    const signed = await wallet.signTransaction(tx);
    const sig = await connection.sendRawTransaction(signed.serialize());
    const result = await connection.confirmTransaction({ signature: sig, ...latest }, "confirmed");
    if (result.value.err) throw new Error(`Restricted-credit transaction failed: ${JSON.stringify(result.value.err)}`);
    return sig;
  };
  const keys = [...new Map(ixs.flatMap(ix => [ix.programId, ...ix.keys.filter(k => !k.isSigner).map(k => k.pubkey)]).map(key => [key.toBase58(), key])).values()];
  const missing = keys.filter(k => !table?.state.addresses.some(a => a.equals(k)));
  if (!table || table.state.addresses.length + missing.length > 256) {
    const [create, address] = AddressLookupTableProgram.createLookupTable({ authority: wallet.publicKey, payer: wallet.publicKey, recentSlot: await connection.getSlot("finalized") });
    await transact([create], false);
    localStorage.setItem(storageKey, address.toBase58());
    table = (await connection.getAddressLookupTable(address)).value;
    if (!table) throw new Error("Lookup table creation is not confirmed yet. Retry.");
  }
  const additions = keys.filter(k => !table!.state.addresses.some(a => a.equals(k)));
  for (let i = 0; i < additions.length; i += 20) {
    await transact([AddressLookupTableProgram.extendLookupTable({ lookupTable: table.key, authority: wallet.publicKey, payer: wallet.publicKey, addresses: additions.slice(i, i + 20) })], false);
  }
  if (additions.length) {
    table = (await connection.getAddressLookupTable(table.key)).value;
    if (!table) throw new Error("Lookup table unavailable. Retry.");
    // New entries cannot be used in the slot in which they were added.
    for (let attempt = 0; await connection.getSlot() <= table.state.lastExtendedSlot; attempt++) {
      if (attempt > 30) throw new Error("Waiting for lookup table activation. Retry shortly.");
      await new Promise(resolve => setTimeout(resolve, 400));
    }
  }
  return transact(ixs, true);
}
