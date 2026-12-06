import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Keypair } from "@solana/web3.js";
import { cfg, loadKeypair, loadRegistry } from "./config";
import { ensureFunds } from "./scripts/common";
import { poolPda } from "./rugo";

const circleMint = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

test("default Circle devnet USDC derives a separate lending pool", { skip: !!process.env.USDC_MINT }, () => {
  assert.equal(cfg.usdcMint.toBase58(), circleMint);
  assert.equal(poolPda().toBase58(), "6rRD4mFX1CGDTPb2xidhXyRr8cYHb3G5nYB8c3dUUF2t");
  assert.ok(cfg.marketsFile.endsWith(`markets-${circleMint}.json`));
  assert.equal(cfg.faucetUrl, "https://faucet.circle.com/");
});

test("missing keypair paths fail instead of silently creating a new admin", () => {
  assert.throws(() => loadKeypair(join(tmpdir(), `missing-polpal-${Date.now()}.json`)), /No wallet was created/);
});

test("registry excludes legacy and foreign-mint markets", () => {
  const dir = mkdtempSync(join(tmpdir(), "polpal-usdc-registry-"));
  const old = cfg.marketsFile;
  try {
    cfg.marketsFile = join(dir, "markets.json");
    writeFileSync(cfg.marketsFile, JSON.stringify({
      legacy: { pmMarket: "old" },
      foreign: { collateralMint: "other", pmMarket: "foreign" },
      selected: { collateralMint: cfg.usdcMint.toBase58(), pmMarket: "new" },
    }));
    assert.deepEqual(Object.keys(loadRegistry()), ["selected"]);
  } finally {
    cfg.marketsFile = old;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("insufficient USDC fails with Circle funding instructions, without claiming mock tokens", async () => {
  const ctx = { connection: { getTokenAccountBalance: async () => ({ value: { amount: "999999" } }) } };
  await assert.rejects(ensureFunds(ctx as any, Keypair.generate().publicKey, 1), /needs at least 1 Circle devnet USDC.*faucet.circle.com/);
});

test("funded USDC wallet still needs devnet SOL", async () => {
  const ctx = { connection: {
    getTokenAccountBalance: async () => ({ value: { amount: "1000000" } }),
    getBalance: async () => 0,
  } };
  await assert.rejects(ensureFunds(ctx as any, Keypair.generate().publicKey, 1), /needs devnet SOL/);
});
