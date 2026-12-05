import { getOrCreateAssociatedTokenAccount } from "@solana/spl-token";
import { cfg, loadKeypair } from "../config";
import { makeCtx } from "../polylend";
import { startServer } from "../server";

async function main() {
  if (process.env.RELAYER_ENABLED !== "1" || cfg.dryRun || !cfg.port) throw new Error("Set RELAYER_ENABLED=1, DRY_RUN=0 and PORT");
  const payer = loadKeypair(cfg.keeperKeypairPath);
  const ctx = makeCtx(payer);
  if (await ctx.connection.getGenesisHash() !== "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG") throw new Error("Devnet only");
  await getOrCreateAssociatedTokenAccount(ctx.connection, payer, cfg.usdcMint, payer.publicKey);
  console.log(`Standalone devnet relayer: ${payer.publicKey.toBase58()}; market agent disabled`);
  startServer(() => Math.floor(Date.now() / 1000), ctx);
}
main().catch(e => { console.error(e); process.exit(1); });
