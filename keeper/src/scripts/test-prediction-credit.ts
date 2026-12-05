// Integration test against a dedicated LOCAL validator with real pm-AMM bytecode.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AnchorProvider, BN, Program, Wallet } from "@anchor-lang/core";
import { PmAmmClient, PROTOCOL_DAO } from "@pm-amm/sdk";
import { AddressLookupTableProgram, ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, createMint, getOrCreateAssociatedTokenAccount, mintTo, getAccount, getMint, createTransferInstruction } from "@solana/spl-token";
import idl from "../idl/polylend.json";
import type { Polylend } from "../idl/polylend";
import { creditAddresses, creditAmount, creditFundsMetas, creditInstruction, creditMeta as m, creditPda, CREDIT_PROGRAM, WRAPPER_PROGRAM, LENDING_PROGRAM, PM_PROGRAM } from "../prediction-credit";
import { minOutput, quoteSwap, marketState } from "../pm-amm-helpers";

const connection = new Connection("http://127.0.0.1:18999", "confirmed");
const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(process.env.HOME + "/.config/solana/id.json", "utf8"))));
const user = Keypair.generate();
const attacker = Keypair.generate();
const provider = new AnchorProvider(connection, new Wallet(admin), { commitment: "confirmed" });
const lending = new Program<Polylend>(idl as Polylend, provider);
let lookup: PublicKey | undefined;
async function send(ixs: TransactionInstruction[], signers: Keypair[] = [admin]) {
  const tables = lookup ? [(await connection.getAddressLookupTable(lookup)).value!] : [];
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();
  const message = new TransactionMessage({ payerKey: signers[0].publicKey, recentBlockhash: blockhash,
    instructions: [ComputeBudgetProgram.setComputeUnitLimit({ units: 1_200_000 }), ...ixs],
  }).compileToV0Message(tables);
  const tx = new VersionedTransaction(message); tx.sign(signers);
  const signature = await connection.sendTransaction(tx);
  const result = await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
  assert.equal(result.value.err, null, JSON.stringify(result.value.err));
  return signature;
}
const pda = (program: PublicKey, seed: string, ...keys: PublicKey[]) => creditPda(program, Buffer.from(seed), ...keys.map(k => k.toBuffer()));
async function main() {
  for (const wallet of [admin, user, attacker]) {
    const signature = await connection.requestAirdrop(wallet.publicKey, 10_000_000_000);
    await connection.confirmTransaction(signature, "confirmed");
  }
  const backing = await createMint(connection, admin, admin.publicKey, null, 6);
  const adminBacking = await getOrCreateAssociatedTokenAccount(connection, admin, backing, admin.publicKey);
  const userBacking = await getOrCreateAssociatedTokenAccount(connection, admin, backing, user.publicKey);
  const dao = await getOrCreateAssociatedTokenAccount(connection, admin, backing, PROTOCOL_DAO, true);
  await mintTo(connection, admin, backing, adminBacking.address, admin, 50_000_000_000n);
  await mintTo(connection, admin, backing, userBacking.address, admin, 500_000_000n);
  const pm = PmAmmClient.fromProvider(provider, PM_PROGRAM, backing);
  const { marketPda } = await pm.send.createMarket({ name: "Restricted credit local integration", durationSecs: 310, depositUsdc: 10_000 });
  const market = new PublicKey(marketPda);
  const pmState = (await pm.fetchMarket(market))!;
  const a = creditAddresses(backing, user.publicKey, market, 1);
  const yesVault = pda(LENDING_PROGRAM, "collateral", a.listed, pmState.yesMint);
  const noVault = pda(LENDING_PROGRAM, "collateral", a.listed, pmState.noMint);
  await lending.methods.initPool(admin.publicKey, { baseBps: 0, slope1Bps: 0, slope2Bps: 0, optimalUtilBps: 8000, reserveFactorBps: 1000 })
    .accountsStrict({ admin: admin.publicKey, usdcMint: backing, pool: a.pool, vault: a.lendingVault, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId }).rpc();
  await lending.methods.deposit(new BN(1000_000_000)).accountsStrict({ lender: admin.publicKey, pool: a.pool, vault: a.lendingVault,
    lenderPosition: pda(LENDING_PROGRAM, "lender", a.pool, admin.publicKey), userUsdc: adminBacking.address, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId }).rpc();
  await lending.methods.listMarket({ maxLtvBps: 4000, liqThresholdBps: 6000, liqBonusBps: 500, closeFactorBps: 5000,
    emaAlphaBps: 10000, maxDivergenceBps: 1000, ltvRampSecs: new BN(0), borrowCutoffSecs: new BN(1), closeBufferSecs: new BN(0), maxStalenessSecs: new BN(3600), debtCeiling: new BN(500_000_000) })
    .accountsStrict({ admin: admin.publicKey, pool: a.pool, pmMarket: market, yesMint: pmState.yesMint, noMint: pmState.noMint,
      listedMarket: a.listed, yesVault, noVault, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId }).rpc();
  await send([creditInstruction("initialize", [m(admin.publicKey, true, true), m(a.pool), m(backing), m(a.config, true), m(a.authority, true),
    m(a.wrapperConfig, true), m(a.wrappedMint, true), m(a.wrapperVault, true), m(WRAPPER_PROGRAM), m(TOKEN_PROGRAM_ID), m(SystemProgram.programId)])]);
  await send([creditInstruction("open_position", [m(user.publicKey, true, true), m(a.config), m(a.listed), m(a.position, true), m(a.trader, true), m(backing), m(pmState.yesMint), m(pmState.noMint),
    m(a.escrowBacking, true), m(a.escrowYes, true), m(a.escrowNo, true), m(TOKEN_PROGRAM_ID), m(SystemProgram.programId)], Buffer.of(1))], [user]);
  const userProvider = new AnchorProvider(connection, new Wallet(user), { commitment: "confirmed" });
  const userPm = PmAmmClient.fromProvider(userProvider, PM_PROGRAM, backing);
  const quote = quoteSwap((await pm.fetchMarket(market))!, "usdcToYes", 100_000_000);
  await userPm.send.swap(market, "usdcToYes", 100_000_000, minOutput(quote, 200));
  const userYes = await getOrCreateAssociatedTokenAccount(connection, admin, pmState.yesMint, user.publicKey);
  const collateral = (await getAccount(connection, userYes.address)).amount;
  await send([creditInstruction("deposit_collateral", [m(user.publicKey, false, true), m(a.position), m(a.trader, true), m(a.pool), m(a.listed), m(market), m(a.loan, true),
    m(yesVault, true), m(userYes.address, true), m(a.escrowYes, true), m(a.escrowNo, true), m(LENDING_PROGRAM), m(TOKEN_PROGRAM_ID), m(SystemProgram.programId)], creditAmount(collateral))], [user]);
  const currentPrice = Math.round(marketState((await pm.fetchMarket(market))!).price * 1e6);
  await lending.methods.pushPrice(new BN(currentPrice), new BN(currentPrice)).accountsStrict({ oracle: admin.publicKey, pool: a.pool, listedMarket: a.listed }).rpc();
  const funds = creditFundsMetas(a, user.publicKey, market);
  const tradeKeys = [...funds, m(backing), m(pmState.yesMint, true), m(pmState.noMint, true), m(pmState.vault, true), m(a.escrowYes, true), m(a.escrowNo, true),
    m(dao.address, true), m(adminBacking.address, true), m(PM_PROGRAM)];
  // Compress the large multi-program account set into a v0 lookup table.
  const slot = await connection.getSlot("finalized");
  const [create, address] = AddressLookupTableProgram.createLookupTable({ authority: admin.publicKey, payer: admin.publicKey, recentSlot: slot });
  await send([create]);
  const addresses = [...new Map(tradeKeys.map(k => [k.pubkey.toBase58(), k.pubkey])).values()];
  for (let i = 0; i < addresses.length; i += 20) await send([AddressLookupTableProgram.extendLookupTable({ lookupTable: address, authority: admin.publicKey, payer: admin.publicKey, addresses: addresses.slice(i, i + 20) })]);
  lookup = address;
  // A confirmed transaction in a later slot makes newly extended entries usable.
  await send([SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: user.publicKey, lamports: 1 })]);
  const walletBefore = (await getAccount(connection, userBacking.address)).amount;
  await send([creditInstruction("borrow_credit", funds, creditAmount(20_000_000n))], [user]);
  assert.equal((await getAccount(connection, userBacking.address)).amount, walletBefore);
  assert.equal((await getAccount(connection, a.escrowBacking)).amount, 0n);
  assert.equal((await getAccount(connection, a.creditBalance)).amount, 20_000_000n);
  assert.equal((await getAccount(connection, a.creditBalance)).isFrozen, true);
  const reserve = async () => assert.equal((await getAccount(connection, a.wrapperVault)).amount, (await getMint(connection, a.wrappedMint)).supply);
  await reserve();
  await assert.rejects(send([creditInstruction("borrow_credit", funds, creditAmount(1_000_000_000n))], [user]));
  assert.equal((await getAccount(connection, a.creditBalance)).amount, 20_000_000n);
  const stolenFunds = funds.map((key, i) => i === 0 ? m(attacker.publicKey, false, true) : key);
  await assert.rejects(send([creditInstruction("borrow_credit", stolenFunds, creditAmount(1n))], [attacker]));
  await assert.rejects(send([createTransferInstruction(a.escrowBacking, userBacking.address, user.publicKey, 1n)], [user]));
  const buy = (direction: number, amount: bigint, minimum: bigint) => creditInstruction("trade", tradeKeys, Buffer.concat([Buffer.of(direction), creditAmount(amount), creditAmount(minimum)]));
  // Impossible slippage must roll back both redemption and the attempted trade.
  await assert.rejects(send([buy(0, 10_000_000n, 1_000_000_000_000n)], [user]));
  assert.equal((await getAccount(connection, a.creditBalance)).amount, 20_000_000n);
  assert.equal((await getAccount(connection, a.creditBalance)).isFrozen, true);
  await reserve();
  const yesQuote = quoteSwap((await pm.fetchMarket(market))!, "usdcToYes", 10_000_000);
  await send([buy(0, 10_000_000n, BigInt(minOutput(yesQuote, 200)))], [user]);
  const yesBought = (await getAccount(connection, a.escrowYes)).amount;
  assert.ok(yesBought > 0n);
  assert.equal((await getAccount(connection, a.escrowYes)).owner.toBase58(), a.trader.toBase58());
  assert.equal((await getAccount(connection, userYes.address)).amount, 0n);
  assert.equal((await getAccount(connection, a.creditBalance)).amount, 10_000_000n);
  await reserve();
  const debtBefore = (await lending.account.loan.fetch(a.loan)).debtShares;
  const sellQuote = quoteSwap((await pm.fetchMarket(market))!, "yesToUsdc", Number(yesBought));
  await send([buy(2, yesBought, BigInt(minOutput(sellQuote, 200)))], [user]);
  assert.ok((await lending.account.loan.fetch(a.loan)).debtShares.lt(debtBefore));
  assert.equal((await getAccount(connection, a.escrowYes)).amount, 0n);
  assert.equal((await getAccount(connection, userBacking.address)).amount, walletBefore);
  await send([creditInstruction("repay_credit", funds, creditAmount(10_000_000n))], [user]);
  assert.equal((await getAccount(connection, a.creditBalance)).amount, 0n);
  assert.equal((await getAccount(connection, a.escrowBacking)).amount, 0n);
  await reserve();
  // Buy NO as well, proving both approved purchase routes use escrow.
  await send([creditInstruction("borrow_credit", funds, creditAmount(5_000_000n))], [user]);
  const noQuote = quoteSwap((await pm.fetchMarket(market))!, "usdcToNo", 5_000_000);
  await send([buy(1, 5_000_000n, BigInt(minOutput(noQuote, 200)))], [user]);
  assert.ok((await getAccount(connection, a.escrowNo)).amount > 0n);
  await assert.rejects(send([createTransferInstruction(a.escrowNo, userYes.address, user.publicKey, 1n)], [user]));
  await reserve();
  const userNo = await getOrCreateAssociatedTokenAccount(connection, admin, pmState.noMint, user.publicKey);
  const withdrawalKeys = [...funds, m(yesVault, true), m(a.escrowYes, true), m(a.escrowNo, true), m(userBacking.address, true), m(userYes.address, true), m(userNo.address, true)];
  await send([AddressLookupTableProgram.extendLookupTable({ lookupTable: address, authority: admin.publicKey, payer: admin.publicKey, addresses: [userBacking.address, userYes.address, userNo.address, yesVault] })]);
  await send([SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: user.publicKey, lamports: 1 })]);
  await assert.rejects(send([creditInstruction("withdraw", withdrawalKeys)], [user]));
  const noHeld = (await getAccount(connection, a.escrowNo)).amount;
  await send([creditInstruction("repay_wallet", [...funds, m(userBacking.address, true)], creditAmount(0xffffffffffffffffn))], [user]);
  assert.equal((await lending.account.loan.fetch(a.loan)).debtShares.toString(), "0");
  await send([creditInstruction("withdraw", withdrawalKeys)], [user]);
  assert.equal((await getAccount(connection, userYes.address)).amount, collateral);
  assert.equal((await getAccount(connection, userNo.address)).amount, noHeld);
  assert.equal((await lending.account.loan.fetch(a.loan)).collateral.toString(), "0");
  await assert.rejects(send([creditInstruction("borrow_credit", funds, creditAmount(1n))], [user]));

  // Two more positions: one genuine loss and one recovery from winning acquired tokens.
  async function prepare(wallet: Keypair, collateralSide: 1 | 2, buyDirection: 0 | 1) {
    const addresses = creditAddresses(backing, wallet.publicKey, market, collateralSide);
    const walletBacking = await getOrCreateAssociatedTokenAccount(connection, admin, backing, wallet.publicKey);
    await mintTo(connection, admin, backing, walletBacking.address, admin, 200_000_000n);
    const walletYes = await getOrCreateAssociatedTokenAccount(connection, admin, pmState.yesMint, wallet.publicKey);
    const walletNo = await getOrCreateAssociatedTokenAccount(connection, admin, pmState.noMint, wallet.publicKey);
    const cv = collateralSide === 1 ? yesVault : noVault;
    const f = creditFundsMetas(addresses, wallet.publicKey, market);
    const fPublic = creditFundsMetas(addresses, wallet.publicKey, market, false);
    const tk = [...f, m(backing), m(pmState.yesMint, true), m(pmState.noMint, true), m(pmState.vault, true), m(addresses.escrowYes, true), m(addresses.escrowNo, true), m(dao.address, true), m(adminBacking.address, true), m(PM_PROGRAM)];
    const extras = [...tk.map(k => k.pubkey), cv, walletBacking.address, walletYes.address, walletNo.address];
    const unique = [...new Map(extras.map(k => [k.toBase58(), k])).values()];
    for (let i = 0; i < unique.length; i += 20) await send([AddressLookupTableProgram.extendLookupTable({ lookupTable: address, authority: admin.publicKey, payer: admin.publicKey, addresses: unique.slice(i, i + 20) })]);
    await send([SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: wallet.publicKey, lamports: 1 })]);
    await send([creditInstruction("open_position", [m(wallet.publicKey, true, true), m(a.config), m(a.listed), m(addresses.position, true), m(addresses.trader, true), m(backing), m(pmState.yesMint), m(pmState.noMint), m(addresses.escrowBacking, true), m(addresses.escrowYes, true), m(addresses.escrowNo, true), m(TOKEN_PROGRAM_ID), m(SystemProgram.programId)], Buffer.of(collateralSide))], [wallet]);
    const client = PmAmmClient.fromProvider(new AnchorProvider(connection, new Wallet(wallet), { commitment: "confirmed" }), PM_PROGRAM, backing);
    const direction = collateralSide === 1 ? "usdcToYes" : "usdcToNo";
    const q = quoteSwap((await pm.fetchMarket(market))!, direction, 100_000_000);
    await client.send.swap(market, direction, 100_000_000, minOutput(q, 200));
    const source = collateralSide === 1 ? walletYes : walletNo;
    const held = (await getAccount(connection, source.address)).amount;
    await send([creditInstruction("deposit_collateral", [m(wallet.publicKey, false, true), m(addresses.position), m(addresses.trader, true), m(a.pool), m(a.listed), m(market), m(addresses.loan, true), m(cv, true), m(source.address, true), m(addresses.escrowYes, true), m(addresses.escrowNo, true), m(LENDING_PROGRAM), m(TOKEN_PROGRAM_ID), m(SystemProgram.programId)], creditAmount(held))], [wallet]);
    const price = Math.round(marketState((await pm.fetchMarket(market))!).price * 1e6);
    await lending.methods.pushPrice(new BN(price), new BN(price)).accountsStrict({ oracle: admin.publicKey, pool: a.pool, listedMarket: a.listed }).rpc();
    await send([creditInstruction("borrow_credit", f, creditAmount(20_000_000n))], [wallet]);
    const boughtQuote = quoteSwap((await pm.fetchMarket(market))!, buyDirection === 0 ? "usdcToYes" : "usdcToNo", 20_000_000);
    await send([creditInstruction("trade", tk, Buffer.concat([Buffer.of(buyDirection), creditAmount(20_000_000n), creditAmount(BigInt(minOutput(boughtQuote, 200)))]))], [wallet]);
    return { addresses, walletBacking, walletYes, walletNo, f, fPublic,
      settlement: [...fPublic, m(cv, true), m(backing), m(pmState.yesMint, true), m(pmState.noMint, true), m(pmState.vault, true), m(addresses.escrowYes, true), m(addresses.escrowNo, true), m(PM_PROGRAM)],
      withdraw: [...f, m(cv, true), m(addresses.escrowYes, true), m(addresses.escrowNo, true), m(walletBacking.address, true), m(walletYes.address, true), m(walletNo.address, true)],
      loss: [...fPublic, m(admin.publicKey, false, true), m(addresses.escrowYes), m(addresses.escrowNo)],
    };
  }
  const losing = await prepare(user, 2, 1);
  const recovery = await prepare(attacker, 2, 0);
  // A winning original collateral position tests the opposite collateral settlement leg.
  const winner = await prepare(attacker, 1, 1);
  await assert.rejects(send([creditInstruction("finalize_loss", losing.loss)]));
  const end = (await pm.fetchMarket(market))!.endTs.toNumber();
  console.log(`Waiting for local market expiry (${Math.max(0, end - Math.floor(Date.now() / 1000))}s)…`);
  while ((await connection.getBlockTime(await connection.getSlot()))! <= end) await new Promise(resolve => setTimeout(resolve, 1000));
  await pm.send.resolveMarket(market, "yes");
  // Even the pool admin cannot erase PDA debt and let winning recovery assets escape.
  await assert.rejects(lending.methods.writeOffBadDebt().accountsStrict({ admin: admin.publicKey, pool: a.pool, listedMarket: a.listed, pmMarket: market, loan: recovery.addresses.loan }).rpc());
  const recoveryWalletBefore = (await getAccount(connection, recovery.walletBacking.address)).amount;
  await send([creditInstruction("settle", recovery.settlement)]); // No borrower signature.
  assert.equal((await lending.account.loan.fetch(recovery.addresses.loan)).debtShares.toString(), "0");
  assert.equal((await lending.account.loan.fetch(recovery.addresses.loan)).collateral.toString(), "0");
  await send([creditInstruction("withdraw", recovery.withdraw)], [attacker]);
  assert.ok((await getAccount(connection, recovery.walletBacking.address)).amount > recoveryWalletBefore);
  await assert.rejects(send([creditInstruction("withdraw", recovery.withdraw)], [attacker]));
  await send([creditInstruction("settle", winner.settlement)]);
  assert.equal((await lending.account.loan.fetch(winner.addresses.loan)).debtShares.toString(), "0");
  await send([creditInstruction("withdraw", winner.withdraw)], [attacker]);
  await send([creditInstruction("settle", losing.settlement)]);
  let badLoan = await lending.account.loan.fetch(losing.addresses.loan);
  assert.ok(badLoan.debtShares.gtn(0));
  assert.equal(badLoan.collateral.toString(), "0");
  await assert.rejects(send([creditInstruction("withdraw", losing.withdraw)], [user]));
  // Dust donations must not permanently block recovery or loss closure.
  await send([createTransferInstruction(adminBacking.address, losing.addresses.escrowBacking, admin.publicKey, 1_000_000n)]);
  await assert.rejects(send([creditInstruction("finalize_loss", losing.loss)]));
  await send([creditInstruction("sweep_recovery", losing.fPublic)]);
  assert.equal((await getAccount(connection, losing.addresses.escrowBacking)).amount, 0n);
  assert.ok((await lending.account.loan.fetch(losing.addresses.loan)).debtShares.lt(badLoan.debtShares));
  badLoan = await lending.account.loan.fetch(losing.addresses.loan);
  const poolBeforeLoss = await lending.account.pool.fetch(a.pool);
  await send([creditInstruction("finalize_loss", losing.loss)]);
  const poolAfterLoss = await lending.account.pool.fetch(a.pool);
  assert.equal((await lending.account.loan.fetch(losing.addresses.loan)).debtShares.toString(), "0");
  assert.equal(poolAfterLoss.cash.toString(), poolBeforeLoss.cash.toString());
  assert.equal(poolBeforeLoss.totalDebtShares.sub(poolAfterLoss.totalDebtShares).toString(), badLoan.debtShares.toString());
  await assert.rejects(send([creditInstruction("withdraw", losing.withdraw)], [user]));
  await assert.rejects(send([creditInstruction("borrow_credit", losing.f, creditAmount(1n))], [user]));
  await reserve();
  console.log("PASS: restricted borrowing/trading, repayment, pre-expiry collateral/token withdrawal, resolved original collateral and acquired-token claims, debt-first profit release, permissionless settlement, write-off bypass protection, admin loss closure, default/replay locks, reserve equality.");
  console.log(JSON.stringify({ cluster: "localnet", program: CREDIT_PROGRAM.toBase58(), market: market.toBase58(), position: a.position.toBase58(), loan: a.loan.toBase58(), wrappedMint: a.wrappedMint.toBase58() }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
