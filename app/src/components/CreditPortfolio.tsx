import { useEffect, useState } from "react";
import { CREDIT_PROGRAM, creditProgram, readCredit, type CreditState } from "../lib/credit";
import { connection } from "../lib/client";
import { useData, type MarketView } from "../lib/data";
import { useWallet } from "../lib/wallet";
import { config } from "../lib/config";
import { usdc } from "../lib/format";
import { debtFromShares } from "../lib/risk";

export function CreditPortfolio() {
  const { wallet } = useWallet();
  const { markets, pool } = useData();
  const [rows, setRows] = useState<{ market: MarketView; side: number; state: CreditState }[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setRows([]);
    const load = async () => {
      if (!wallet) return;
      try {
        if (!await connection.getAccountInfo(CREDIT_PROGRAM)) return;
        const positions = await creditProgram.account.position.all([{ memcmp: { offset: 8, bytes: wallet.publicKey.toBase58() } }]);
        const next = await Promise.all(positions.map(async p => {
          const market = markets.find(m => m.listed.equals(p.account.listedMarket));
          return market ? { market, side: p.account.side, state: await readCredit(wallet.publicKey, { pmMarket: market.pmMarket, listed: market.listed, pm: market.pm }, p.account.side) } : null;
        }));
        if (active) { setRows(next.filter((p): p is NonNullable<typeof p> => p !== null)); setError(""); }
      } catch { if (active) setError("Could not refresh restricted positions. Check your RPC connection."); }
    };
    void load();
    const timer = setInterval(load, config.pollMs);
    return () => { active = false; clearInterval(timer); };
  }, [wallet, markets]);
  return <section className="card stack" aria-label="Restricted credit positions" style={{ marginBottom: "var(--space-7)" }}>
    <h2>Restricted credit</h2>
    {error && <p role="alert" className="small muted">{error}</p>}
    {rows.length === 0 ? <p className="small muted">No restricted positions found. Open one from a market’s Credit tab when devnet contracts are ready.</p> : rows.map(({ market, side, state }) => <div className="stack" key={`${market.listed}:${side}`}>
      <a href={`#/market/${market.pmMarket}`}>{market.name} · {side === 1 ? "YES" : "NO"} collateral</a>
      <span className="small">{state.defaulted ? "Defaulted" : state.closed ? "Closed" : state.settled ? "Settled" : "Open"} · credit {usdc(state.credit)} · debt {pool ? usdc(debtFromShares(state.debtShares, pool.borrowIndex)) : "—"} mUSDC · escrow YES / NO {usdc(state.yes)} / {usdc(state.no)}</span>
    </div>)}
  </section>;
}
