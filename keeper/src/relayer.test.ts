import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair, SystemProgram, Transaction } from "@solana/web3.js";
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
