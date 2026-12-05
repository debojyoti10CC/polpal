/** Local prototype client. Credit and purchased positions are PDA-custodied, not withdrawable. */
import { createHash } from "node:crypto";
import { PublicKey, SystemProgram, TransactionInstruction, type AccountMeta } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";

export const CREDIT_PROGRAM = new PublicKey("BZFi63oBcx3tN9aSWWAVyF6zAYNC3XWxYtCaugeZ9uFc");
export const WRAPPER_PROGRAM = new PublicKey("BznMEgKBBsKRRcXkomFQXJ4kfHe7mYDQt9vdxWCW8kch");
export const LENDING_PROGRAM = new PublicKey("5ek6w3HW8GXdMcdnWS6R8FtEZVHGvHb6gj5mMRqvuJcj");
export const PM_PROGRAM = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
export const creditPda = (program: PublicKey, ...seeds: (Buffer | Uint8Array)[]) => PublicKey.findProgramAddressSync(seeds, program)[0];
export const creditMeta = (pubkey: PublicKey, isWritable = false, isSigner = false): AccountMeta => ({ pubkey, isWritable, isSigner });
const b = (s: string) => Buffer.from(s);
export function creditAddresses(backing: PublicKey, owner: PublicKey, market: PublicKey, side: 1 | 2) {
  const p = (program: PublicKey, name: string, ...keys: PublicKey[]) => creditPda(program, b(name), ...keys.map(k => k.toBuffer()));
  const pool = p(LENDING_PROGRAM, "pool", backing);
  const listed = p(LENDING_PROGRAM, "market", pool, market);
  const config = p(CREDIT_PROGRAM, "config", pool);
  const authority = p(CREDIT_PROGRAM, "authority", config);
  const position = creditPda(CREDIT_PROGRAM, b("position"), config.toBuffer(), owner.toBuffer(), listed.toBuffer(), Uint8Array.of(side));
  const trader = p(CREDIT_PROGRAM, "trader", position);
  const wrapperConfig = p(WRAPPER_PROGRAM, "config", backing);
  return {
    pool, listed, config, authority, position, trader, wrapperConfig,
    lendingVault: p(LENDING_PROGRAM, "vault", pool),
    loan: creditPda(LENDING_PROGRAM, b("loan"), listed.toBuffer(), trader.toBuffer(), Uint8Array.of(side)),
    wrappedMint: p(WRAPPER_PROGRAM, "mint", wrapperConfig), wrapperVault: p(WRAPPER_PROGRAM, "vault", wrapperConfig),
    creditBalance: p(WRAPPER_PROGRAM, "balance", wrapperConfig, trader),
    escrowBacking: p(CREDIT_PROGRAM, "backing", position), escrowYes: p(CREDIT_PROGRAM, "yes", position), escrowNo: p(CREDIT_PROGRAM, "no", position),
  };
}
export type CreditAddresses = ReturnType<typeof creditAddresses>;
export function creditInstruction(name: "initialize" | "open_position" | "deposit_collateral" | "borrow_credit" | "trade" | "repay_credit" | "repay_wallet" | "settle" | "withdraw" | "finalize_loss" | "sweep_recovery", keys: AccountMeta[], data: Buffer = Buffer.alloc(0)) {
  return new TransactionInstruction({ programId: CREDIT_PROGRAM, keys,
    data: Buffer.concat([createHash("sha256").update(`global:${name}`).digest().subarray(0, 8), data]),
  });
}
export function creditAmount(amount: bigint): Buffer {
  const data = Buffer.alloc(8); data.writeBigUInt64LE(amount); return data;
}
export function creditFundsMetas(a: CreditAddresses, owner: PublicKey, market: PublicKey, ownerSigns = true): AccountMeta[] {
  const m = creditMeta;
  return [m(owner, true, ownerSigns), m(a.config), m(a.position, true), m(a.trader, true), m(a.authority),
    m(a.pool, true), m(a.lendingVault, true), m(a.listed, true), m(market, true), m(a.loan, true), m(a.escrowBacking, true),
    m(a.wrapperConfig), m(a.wrappedMint, true), m(a.wrapperVault, true), m(a.creditBalance, true),
    m(LENDING_PROGRAM), m(WRAPPER_PROGRAM), m(TOKEN_PROGRAM_ID), m(SystemProgram.programId)];
}
