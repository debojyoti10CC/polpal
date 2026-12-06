/** Devnet only. Defaults to read-only preflight; --execute explicitly deploys/initializes.
 * npx tsx src/scripts/deploy-restricted-credit.ts --keypair /path/to/upgrade-authority.json [--execute]
 * Optional --wrapper-keypair /path --credit-keypair /path. Never pass secret key material as an argument.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { AnchorProvider, Program, Wallet } from "@anchor-lang/core";
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { creditInstruction, creditMeta as m, creditPda, CREDIT_PROGRAM, WRAPPER_PROGRAM, LENDING_PROGRAM } from "../prediction-credit";
import idl from "../idl/rugo.json";
import type { Rugo } from "../idl/rugo";

const RPC = "https://api.devnet.solana.com";
const backing = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const root = resolve(__dirname, "../../..");
const args = process.argv.slice(2);
const option = (name: string, fallback?: string) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : fallback; };
const load = (path: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));
const pda = (pid: PublicKey, name: string, ...keys: PublicKey[]) => creditPda(pid, Buffer.from(name), ...keys.map(k => k.toBuffer()));
async function main() {
  const keypath = option("--keypair");
  if (!keypath) throw new Error("Supply --keypair with the LOCAL PATH of the existing devnet upgrade authority / pool-admin wallet.");
  const wallet = load(keypath);
  const admin = load(option("--admin-keypair", keypath)!);
  const connection = new Connection(RPC, "confirmed");
  const program = new Program<Rugo>(idl as Rugo, new AnchorProvider(connection, new Wallet(wallet), { commitment: "confirmed" }));
  const pool = pda(LENDING_PROGRAM, "pool", backing);
  const poolState = await program.account.pool.fetch(pool);
  const balance = await connection.getBalance(wallet.publicKey);
  // Upgrade authority from the program data account (no Solana CLI needed).
  const programInfo = await connection.getAccountInfo(LENDING_PROGRAM);
  const programData = programInfo ? await connection.getAccountInfo(new PublicKey(programInfo.data.subarray(4, 36))) : null;
  const shown = { authority: programData && programData.data[12] === 1 ? new PublicKey(programData.data.subarray(13, 45)).toBase58() : null };
  console.log(JSON.stringify({ cluster: "devnet", wallet: wallet.publicKey.toBase58(), balanceSol: balance / 1e9, upgradeAuthority: shown.authority, poolAdmin: poolState.admin.toBase58() }, null, 2));
  assert.equal(shown.authority, wallet.publicKey.toBase58(), "Wrong upgrade-authority wallet. No deployment was attempted.");
  assert.ok(poolState.admin.equals(admin.publicKey), "Supply --admin-keypair with the pool-admin wallet path. No deployment was attempted.");
  assert.ok(await connection.getBalance(admin.publicKey) >= 30_000_000, "Pool admin needs at least 0.03 devnet SOL for initialization.");
  const wrapperKeyPath = option("--wrapper-keypair", resolve(homedir(), ".config/solana/polpal-restricted-usdc.json"))!;
  const creditKeyPath = option("--credit-keypair", resolve(homedir(), ".config/solana/polpal-prediction-credit.json"))!;
  assert.ok(load(wrapperKeyPath).publicKey.equals(WRAPPER_PROGRAM), "Wrapper program keypair mismatch");
  assert.ok(load(creditKeyPath).publicKey.equals(CREDIT_PROGRAM), "Credit program keypair mismatch");
  const binaries = ["rugo", "restricted_usdc", "prediction_credit"].map(name => resolve(root, `target/deploy/${name}.so`));
  if (!args.includes("--init-only")) {
    const required = (await Promise.all(binaries.map(file => connection.getMinimumBalanceForRentExemption(statSync(file).size + 45)))).reduce((a, b) => a + b, 0) + 300_000_000;
    console.log(`Conservative deployment budget: ${(required / 1e9).toFixed(3)} devnet SOL (includes buffers and initialization margin).`);
    assert.ok(balance >= required, "Insufficient devnet SOL for the conservative deployment budget. No deployment was attempted.");
  }
  const wrapperConfig = pda(WRAPPER_PROGRAM, "config", backing);
  const config = pda(CREDIT_PROGRAM, "config", pool);
  const wrapperExisting = await connection.getAccountInfo(wrapperConfig);
  const creditExisting = await connection.getAccountInfo(config);
  assert.ok(!wrapperExisting || creditExisting, "Backing mint already has a wrapper but no adapter config. Inspect its authority before proceeding.");
  if (!args.includes("--execute")) { console.log("Preflight passed. Re-run with --execute to deploy and initialize on devnet."); return; }
  const deploy = (file: string, programId: string) => execFileSync("solana", ["program", "deploy", file, "--program-id", programId,
    "--keypair", keypath, "--upgrade-authority", keypath, "--url", RPC, "--skip-feature-verify", "--max-sign-attempts", "20"], { stdio: "inherit" });
  if (args.includes("--init-only")) {
    // Programs already deployed (scripts/wsl-deploy.sh all): only initialize.
    for (const id of [LENDING_PROGRAM, WRAPPER_PROGRAM, CREDIT_PROGRAM]) assert.ok((await connection.getAccountInfo(id))?.executable, `${id.toBase58()} is not deployed yet`);
  } else {
    // Upgrade the lender FIRST: PDA-write-off protection is essential before enabling the adapter.
    deploy(binaries[0], LENDING_PROGRAM.toBase58());
    deploy(binaries[1], wrapperKeyPath);
    deploy(binaries[2], creditKeyPath);
  }
  if (!creditExisting) {
    const authority = pda(CREDIT_PROGRAM, "authority", config);
    const tx = new Transaction().add(creditInstruction("initialize", [m(admin.publicKey, true, true), m(pool), m(backing), m(config, true), m(authority, true),
      m(wrapperConfig, true), m(pda(WRAPPER_PROGRAM, "mint", wrapperConfig), true), m(pda(WRAPPER_PROGRAM, "vault", wrapperConfig), true),
      m(WRAPPER_PROGRAM), m(TOKEN_PROGRAM_ID), m(SystemProgram.programId)]));
    console.log("Initialized:", await sendAndConfirmTransaction(connection, tx, [admin]));
  }
  assert.ok(await connection.getAccountInfo(config), "Adapter configuration missing after initialization");
  console.log("Devnet contracts initialized. Refresh the frontend Credit tab. No mainnet funds were used.");
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
