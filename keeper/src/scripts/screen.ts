/**
 * Print the agent's current market screen without creating anything:
 *
 *   npm run screen
 *
 * Shows every candidate (core + long-tail Solana ecosystem from CoinGecko),
 * why each was filtered, which one the agent would open next, and its risk tier.
 */
import { loadRegistry } from "../config";
import { getSigma } from "../coingecko";
import { riskTier, screenUniverse } from "../research";
import { cfg } from "../config";

async function main() {
  const now = Math.floor(Date.now() / 1000);
  const live = Object.values(loadRegistry()).filter((m) => !m.resolution && m.endTs > now);
  const r = await screenUniverse(live);
  console.log(`category: ${cfg.agentCategory || "(none)"}  live markets: ${live.length}  long-tail slots: ${cfg.agentLongTailSlots}`);
  for (const x of r.rows) {
    console.log(
      `${x.status.padEnd(9)}${x.group.padEnd(10)}${x.symbol.padEnd(10)}vol $${(x.volume / 1e6).toFixed(1).padStart(8)}M  mcap $${(x.mcap / 1e6).toFixed(0).padStart(7)}M  ${x.reason ?? ""}`,
    );
  }
  if (!r.pick) return console.log("nothing eligible");
  const s = await getSigma(r.pick.id);
  const t = riskTier(s.sigma, r.pick.volume, cfg.agentCeiling);
  console.log(`\nnext: ${r.pick.symbol} (${r.pick.group})  σ ${(s.sigma * 100).toFixed(0)}%  tier ${t.tier}: LTV ${t.maxLtvBps / 100}%, threshold ${t.liqThresholdBps / 100}%, ceiling ${t.ceiling}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
