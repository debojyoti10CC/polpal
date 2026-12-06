import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { relay } from "./relayer";
import { cfg } from "./config";

test("relayer rejects disabled operation, wrong network, and arbitrary transfers", async () => {
  const old = process.env.RELAYER_ENABLED;
  const dry = cfg.dryRun;
  cfg.dryRun = false;
  try {
    process.env.RELAYER_ENABLED = "0";
    await assert.rejects(relay({} as any, "prepare", {}), /disabled/);
    process.env.RELAYER_ENABLED = "1";
    await assert.rejects(relay({ connection: { getGenesisHash: async () => "mainnet" } } as any, "prepare", {}), /devnet/);
    const wallet = Keypair.generate().publicKey;
    const payer = Keypair.generate();
    const tx = new Transaction({ feePayer: wallet, recentBlockhash: Keypair.generate().publicKey.toBase58() }).add(SystemProgram.transfer({ fromPubkey: wallet, toPubkey: payer.publicKey, lamports: 1 }));
    await assert.rejects(relay({ payer, connection: { getGenesisHash: async () => "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG" } } as any, "prepare", { wallet: wallet.toBase58(), transaction: tx.serialize({ requireAllSignatures: false }).toString("base64") }), /supported app action/);
  } finally {
    cfg.dryRun = dry;
    if (old === undefined) delete process.env.RELAYER_ENABLED; else process.env.RELAYER_ENABLED = old;
  }
});

test("relayer quotes Circle USDC, verifies signatures, prevents replay and bounds priority fees", async () => {
  const old = process.env.RELAYER_ENABLED;
  const dry = cfg.dryRun;
  cfg.dryRun = false;
  process.env.RELAYER_ENABLED = "1";
  try {
    const payer = Keypair.generate();
    let fee: number | null = 10_000;
    let simulationError: object | null = null;
    let submitted = 0;
    const connection = {
      getGenesisHash: async () => "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
      getBalance: async (key: any) => key.equals(payer.publicKey) ? 10_000_000_000 : 0,
      getTokenAccountBalance: async () => ({ value: { amount: "1000000" } }),
      getAccountInfo: async () => ({}),
      getLatestBlockhash: async () => ({ blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 123 }),
      getFeeForMessage: async () => ({ value: fee }),
      simulateTransaction: async (tx: Transaction) => {
        assert.ok(tx.verifySignatures());
        return { value: { err: simulationError } };
      },
      sendRawTransaction: async (raw: Buffer) => {
        assert.ok(Transaction.from(raw).verifySignatures());
        submitted++;
        return "mock-signature";
      },
    };
    const ctx = { payer, connection } as any;
    const prepare = async (user = Keypair.generate(), extraSigner?: Keypair) => {
      const tx = new Transaction({ feePayer: user.publicKey, recentBlockhash: Keypair.generate().publicKey.toBase58() }).add(new TransactionInstruction({
        programId: cfg.rugoProgramId,
        keys: [{ pubkey: user.publicKey, isWritable: true, isSigner: true }, ...(extraSigner ? [{ pubkey: extraSigner.publicKey, isWritable: false, isSigner: true }] : [])],
        data: Buffer.of(1),
      }));
      const q = await relay(ctx, "prepare", { wallet: user.publicKey.toBase58(), transaction: tx.serialize({ requireAllSignatures: false }).toString("base64") });
      return { q: q as any, user };
    };
    const { q, user } = await prepare();
    assert.equal(q.feeUsdc, "0.10");
    assert.equal(q.fundingLamports, 10_000_000);
    const tx = Transaction.from(Buffer.from(q.transaction, "base64"));
    assert.ok(tx.feePayer?.equals(payer.publicKey));
    assert.ok(tx.instructions[1].keys[1].pubkey.equals(cfg.usdcMint));
    assert.equal(tx.instructions[1].data.readBigUInt64LE(1), 100_000n);
    await assert.rejects(relay(ctx, "submit", { id: q.id, transaction: q.transaction }), /signature/);
    const changed = Transaction.from(Buffer.from(q.transaction, "base64"));
    changed.instructions[2].data = Buffer.of(2);
    changed.partialSign(user);
    await assert.rejects(relay(ctx, "submit", { id: q.id, transaction: changed.serialize({ requireAllSignatures: false }).toString("base64") }), /changed transaction/);
    tx.partialSign(user);
    const body = { id: q.id, transaction: tx.serialize({ requireAllSignatures: false }).toString("base64") };
    assert.deepEqual(await relay(ctx, "submit", body), { signature: "mock-signature" });
    assert.equal(submitted, 1);
    await assert.rejects(relay(ctx, "submit", body), /expired/);
    await assert.rejects(prepare(Keypair.generate(), Keypair.generate()), /Unsupported instruction or signer/);
    fee = 100_001;
    await assert.rejects(prepare(), /network fee exceeds/);
    fee = null;
    await assert.rejects(prepare(), /network fee exceeds/);
    fee = 10_000;
    const failing = await prepare();
    const failingTx = Transaction.from(Buffer.from(failing.q.transaction, "base64"));
    failingTx.partialSign(failing.user);
    simulationError = { InstructionError: [2, "Custom"] };
    await assert.rejects(relay(ctx, "submit", { id: failing.q.id, transaction: failingTx.serialize({ requireAllSignatures: false }).toString("base64") }), /simulation failed/);
    assert.equal(submitted, 1, "Failed simulation must not submit");
  } finally {
    cfg.dryRun = dry;
    if (old === undefined) delete process.env.RELAYER_ENABLED; else process.env.RELAYER_ENABLED = old;
  }
});
