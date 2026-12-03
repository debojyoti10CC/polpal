/**
 * Demo borrower: buy YES on a listed market, lock it, borrow near the limit.
 *
 *   npm run demo:borrow -- --market <pmMarket> [--buy 50] [--side yes|no] [--use 0.9]
 *
 * Uses BORROWER_KEYPAIR (default ./borrower-wallet.json). Needs a fresh price
 * on-chain, so run the keeper in another terminal first.
 */
import { BN } from "@anchor-lang/core";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { cfg, loadKeypair } from "../config";
import { marketState, minOutput, quoteSwap } from "../pm-amm-helpers";
import {
  ata,
  big,
  collateralVaultPda,
  fmtUsdc,
  listedMarketPda,
  loanPda,
  makeCtx,
  paramsView,
  poolPda,
  tokenBalance,
} from "../polylend";
import { SIDE_NO, SIDE_YES, loanHealth } from "../risk";
import { args, ensureFunds } from "./common";

async function main() {
  const a = args();
  if (!a.market) throw new Error("--market <pm-AMM market address> is required");
  const pmMarket = new PublicKey(a.market);
  const side = a.side === "no" ? SIDE_NO : SIDE_YES;
  const buyUsdc = Number(a.buy ?? 50);
  const use = Math.min(Number(a.use ?? 0.9), 0.99);

  const borrower = loadKeypair(process.env.BORROWER_KEYPAIR || "./borrower-wallet.json");
  const ctx = makeCtx(borrower);
  await ensureFunds(ctx, borrower.publicKey, buyUsdc + 5);

  const pool = poolPda();
  const listed = listedMarketPda(pool, pmMarket);
  const pm = await ctx.pm.fetchMarket(pmMarket);
  if (!pm) throw new Error("pm-AMM market not found");
  const mint = side === SIDE_YES ? pm.yesMint : pm.noMint;

  // 1. Buy the outcome token on pm-AMM.
  const direction = side === SIDE_YES ? "usdcToYes" : "usdcToNo";
  const raw = Math.floor(buyUsdc * 1e6);
  const q = quoteSwap(pm, direction, raw);
  await ctx.pm.send.swap(pmMarket, direction, raw, minOutput(q, 100));
  const tokens = await tokenBalance(ctx, mint, borrower.publicKey);
  console.log(`bought ${fmtUsdc(tokens)} ${side === SIDE_YES ? "YES" : "NO"} for ${buyUsdc} mUSDC`);

  // 2. Lock it as collateral.
  const loan = loanPda(listed, borrower.publicKey, side);
  await ctx.program.methods
    .depositCollateral(side, new BN(tokens.toString()))
    .accountsStrict({
      owner: borrower.publicKey,
      pool,
      listedMarket: listed,
      pmMarket,
      loan,
      collateralVault: collateralVaultPda(listed, mint),
      userToken: ata(mint, borrower.publicKey),
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .rpc();
  console.log(`deposited collateral into loan ${loan.toBase58()}`);

  // 3. Borrow `use` × the current limit.
  const [lm, poolAcc, loanAcc] = await Promise.all([
    ctx.program.account.listedMarket.fetch(listed),
    ctx.program.account.pool.fetch(pool),
    ctx.program.account.loan.fetch(loan),
  ]);
  const now = Math.floor(Date.now() / 1000);
  const h = loanHealth({
    collateral: big(loanAcc.collateral),
    debtShares: big(loanAcc.debtShares),
    borrowIndex: big(poolAcc.borrowIndex),
    side,
    prices: { yesPrice: big(lm.yesPrice), yesEma: big(lm.yesEma), fairPrice: big(lm.fairPrice) },
    pm: { resolved: pm.resolved, winningSide: pm.winningSide },
    params: paramsView(lm.params),
    endTs: Number(lm.endTs.toString()),
    now,
  });
  if (big(lm.priceTs) === 0n) throw new Error("no price on-chain yet: start the keeper first");
  const amount = ((h.maxDebt - h.debt) * BigInt(Math.round(use * 1000))) / 1000n;
  if (amount <= 0n) throw new Error(`nothing to borrow (max debt ${fmtUsdc(h.maxDebt)})`);
  const sig = await ctx.program.methods
    .borrow(new BN(amount.toString()))
    .accountsStrict({
      owner: borrower.publicKey,
      pool,
      vault: poolAcc.vault,
      listedMarket: listed,
      pmMarket,
      loan,
      userUsdc: ata(cfg.usdcMint, borrower.publicKey),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .rpc();
  console.log(
    `borrowed ${fmtUsdc(amount)} mUSDC against ${fmtUsdc(h.value)} collateral value ` +
      `(pool ${fmtUsdc(big(lm.yesPrice))}, fair ${fmtUsdc(big(lm.fairPrice))}, spot now ${(marketState(pm).price * 100).toFixed(1)}%)  tx ${sig}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
