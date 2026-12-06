/**
 * Check what is deployed on devnet: whether each program exists, when it was
 * last upgraded, and whether the rugo program already has the instructions
 * added since the last deploy (probed by simulating each one with no accounts:
 * a known instruction fails on missing accounts, an unknown one fails with
 * InstructionFallbackNotFound).
 *
 * Usage: npx tsx src/scripts/check-deploy.ts
 */
import { createHash } from "node:crypto";
import { Connection, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { cfg } from "../config";

const PROGRAMS: Record<string, string> = {
  rugo: "5ek6w3HW8GXdMcdnWS6R8FtEZVHGvHb6gj5mMRqvuJcj",
  prediction_credit: "Cqoqz9VJ3AxKQDw83Tz2xNHZfWvvrxbb27j9M7KbiABN",
  restricted_usdc: "EnF4LMkStK1uZ4FqLzDKKFY1TmCbRBb6cR9c3SVFHhBB",
};
const PROBE = ["borrow", "settle_resolved_loan", "write_off_bad_debt"];
const UPGRADEABLE_LOADER = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");

const conn = new Connection(cfg.rpcUrl, "confirmed");

async function lastDeploySlot(program: PublicKey) {
  const info = await conn.getAccountInfo(program);
  if (!info) return null;
  if (!info.owner.equals(UPGRADEABLE_LOADER)) return { slot: null as number | null };
  const data = new PublicKey(info.data.subarray(4, 36));
  const pd = await conn.getAccountInfo(data);
  const slot = pd ? Number(pd.data.readBigUInt64LE(4)) : null;
  return { slot };
}

async function probe(program: PublicKey, ix: string) {
  const disc = createHash("sha256").update(`global:${ix}`).digest().subarray(0, 8);
  const payer = { publicKey: new PublicKey(process.env.PROBE_PAYER || "92ETnHNkEQhDc87HrbhsGo3U2KkKjNT5cn5P8cheUgHF") };
  const { blockhash } = await conn.getLatestBlockhash();
  const msg = new TransactionMessage({
    payerKey: payer.publicKey,
    recentBlockhash: blockhash,
    instructions: [new TransactionInstruction({ programId: program, keys: [], data: Buffer.from(disc) })],
  }).compileToV0Message();
  const sim = await conn.simulateTransaction(new VersionedTransaction(msg), { sigVerify: false, replaceRecentBlockhash: true });
  const logs = (sim.value.logs ?? []).join("\n");
  if (/InstructionFallbackNotFound|Fallback functions are not supported/.test(logs)) return "missing";
  if (/AccountNotEnoughKeys|NotEnoughAccountKeys|Instruction: /i.test(logs)) return "present";
  return `unclear (${JSON.stringify(sim.value.err)})`;
}

(async () => {
  for (const [name, id] of Object.entries(PROGRAMS)) {
    const pk = new PublicKey(id);
    const d = await lastDeploySlot(pk);
    if (!d) {
      console.log(`${name.padEnd(18)} ${id}  NOT DEPLOYED`);
      continue;
    }
    const when = d.slot ? await conn.getBlockTime(d.slot).catch(() => null) : null;
    console.log(`${name.padEnd(18)} ${id}  deployed, last upgrade ${when ? new Date(when * 1000).toISOString() : "unknown"}`);
  }
  const rugo = new PublicKey(PROGRAMS.rugo);
  for (const ix of PROBE) console.log(`  rugo.${ix.padEnd(22)} ${await probe(rugo, ix)}`);
})();
