/** Print pool, listed markets and loans with health.  npm run status */
import { Keypair } from "@solana/web3.js";
import { loadRegistry } from "../config";
import { fetchMarkets, marketState } from "../pm-amm-helpers";
import { big, fmtPct, fmtUsdc, makeCtx, paramsView, poolPda } from "../rugo";
import { loanHealth } from "../risk";

async function main() {
  const ctx = makeCtx(Keypair.generate()); // read-only
  const pool = await ctx.program.account.pool.fetchNullable(poolPda());
  if (!pool) return console.log("no pool yet");
  const index = big(pool.borrowIndex);
  const debt = (big(pool.totalDebtShares) * index + 10n ** 18n - 1n) / 10n ** 18n;
  console.log(`POOL cash ${fmtUsdc(big(pool.cash))}  debt ${fmtUsdc(debt)}  reserves ${fmtUsdc(big(pool.reserves))}`);

  const reg = loadRegistry();
  const listed = (await ctx.program.account.listedMarket.all()).filter(l => l.account.pool.equals(poolPda()));
  const pms = await fetchMarkets(ctx.pm, listed.map((l) => l.account.pmMarket));
  const now = Math.floor(Date.now() / 1000);
  for (const [i, l] of listed.entries()) {
    const pm = pms[i];
    const q = reg[l.account.pmMarket.toBase58()]?.question ?? l.account.pmMarket.toBase58();
    const live = pm ? `${(marketState(pm, now).price * 100).toFixed(1)}%` : "?";
    const age = now - Number(l.account.priceTs.toString());
    console.log(
      `MARKET ${q}\n  pool now ${live} | pushed ${fmtPct(big(l.account.yesPrice))} ema ${fmtPct(big(l.account.yesEma))} ` +
        `fair ${fmtPct(big(l.account.fairPrice))} (${age}s ago)${pm?.resolved ? " RESOLVED" : ""}`,
    );
  }

  const byKey = new Map(listed.map((l, i) => [l.publicKey.toBase58(), { l, pm: pms[i] }]));
  for (const loan of await ctx.program.account.loan.all()) {
    const m = byKey.get(loan.account.listedMarket.toBase58());
    if (!m || !m.pm) continue;
    const h = loanHealth({
      collateral: big(loan.account.collateral),
      debtShares: big(loan.account.debtShares),
      borrowIndex: index,
      side: loan.account.side,
      prices: {
        yesPrice: big(m.l.account.yesPrice),
        yesEma: big(m.l.account.yesEma),
        fairPrice: big(m.l.account.fairPrice),
      },
      pm: { resolved: m.pm.resolved, winningSide: m.pm.winningSide },
      params: paramsView(m.l.account.params),
      endTs: Number(m.l.account.endTs.toString()),
      now,
    });
    console.log(
      `LOAN ${loan.publicKey.toBase58().slice(0, 8)} ${loan.account.side === 1 ? "YES" : "NO"} ` +
        `collateral ${fmtUsdc(big(loan.account.collateral))} value ${fmtUsdc(h.value)} debt ${fmtUsdc(h.debt)} ` +
        `health ${h.health === Infinity ? "∞" : h.health.toFixed(2)}${h.liquidatable ? " LIQUIDATABLE" : ""}`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
