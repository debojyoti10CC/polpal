import { useCallback, useEffect, useState } from "react";
import { Identicon } from "../components/Identicon";
import { AGENT_SEED } from "../components/agent";
import { Button, Empty, Skeleton } from "../components/ui";
import { explainError, program, recentActivity, type ActivityEvent } from "../lib/client";
import { config, explorerTx } from "../lib/config";
import { useData } from "../lib/data";
import { ago, pct, short, usdc } from "../lib/format";

const big = (x: any) => BigInt(x?.toString?.() ?? "0");

/** Who acted: the wallet behind the event, or the agent for keeper actions. */
function actor(e: ActivityEvent): string {
  const d = e.data;
  const k = d.owner ?? d.payer ?? d.depositor ?? d.lender ?? d.liquidator;
  if (k?.toBase58) return k.toBase58();
  return e.name === "PricePushed" || e.name === "Liquidated" || e.name === "BadDebtWrittenOff" ? AGENT_SEED : e.signature;
}

function describe(e: ActivityEvent, names: Map<string, string>, loanMarket: Map<string, string>) {
  const d = e.data;
  const listed = d.listedMarket?.toBase58?.() ?? loanMarket.get(d.loan?.toBase58?.() ?? "") ?? "";
  const market = names.get(listed) ?? "a market";
  switch (e.name) {
    case "Borrowed":
      return { tone: "", text: `${short(d.owner)} borrowed ${usdc(big(d.amount))} mUSDC on ${market}` };
    case "Repaid":
      return { tone: "yes", text: `${short(d.payer)} repaid ${usdc(big(d.amount))} mUSDC on ${market}` };
    case "Liquidated":
      return {
        tone: "no",
        text: `${d.forced ? "Forced close" : "Liquidation"} on ${market}: ${usdc(big(d.repaid))} mUSDC repaid, ${usdc(big(d.seized))} tokens seized at ${pct(big(d.price))}`,
      };
    case "BadDebtWrittenOff":
      return { tone: "warn", text: `Bad debt written off on ${market}: ${usdc(big(d.amount))} mUSDC` };
    case "PricePushed":
      return { tone: "muted", text: `Oracle: ${market} pool ${pct(big(d.yesPrice))}, fair ${pct(big(d.fairPrice))}` };
    default:
      return { tone: "", text: e.name };
  }
}

export function ActivityPage() {
  const { markets, pool } = useData();
  const [events, setEvents] = useState<ActivityEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showOracle, setShowOracle] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loanMarket, setLoanMarket] = useState(new Map<string, string>());
  const names = new Map(markets.map((m) => [m.listed.toBase58(), m.name]));

  const source = showOracle ? config.polylendProgramId : pool?.vault ?? null;
  const load = useCallback(async () => {
    if (!source) return;
    setLoading(true);
    try {
      const [evs, loans] = await Promise.all([recentActivity(source, 20), program.account.loan.all()]);
      setLoanMarket(new Map(loans.map((l) => [l.publicKey.toBase58(), l.account.listedMarket.toBase58()])));
      setEvents(evs);
      setError(null);
    } catch (e) {
      setError(explainError(e));
    } finally {
      setLoading(false);
    }
  }, [source?.toBase58()]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    load();
  }, [load]);

  const shown = (events ?? []).filter((e) => showOracle || e.name !== "PricePushed");
  const now = Math.floor(Date.now() / 1000);

  return (
    <>
      <div className="page-head">
        <h1>Activity</h1>
        <p>Borrows, repayments and liquidations, read from Rugo Markets (PolyLend program) events on devnet.</p>
      </div>
      <div className="spread" style={{ marginBottom: "var(--space-4)" }}>
        <label className="row small">
          <input type="checkbox" checked={showOracle} onChange={(e) => setShowOracle(e.target.checked)} />
          Show oracle price pushes
        </label>
        <Button size="small" onClick={load} loading={loading}>
          Refresh
        </Button>
      </div>
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      {events === null ? (
        <Skeleton h={240} />
      ) : shown.length === 0 ? (
        <Empty
          icon="activity"
          title="No recent activity"
          action={
            <a className="btn small" href="#/markets">
              Make the first move
            </a>
          }
        >
          <span className="small">Borrows, repayments, deposits and liquidations appear here as they land on-chain.</span>
        </Empty>
      ) : (
        <ul className="list card">
          {shown.map((e, i) => {
            const d = describe(e, names, loanMarket);
            return (
              <li key={`${e.signature}-${i}`} className="spread">
                <span className="row" style={{ gap: "var(--space-6)", flexWrap: "nowrap", minWidth: 0 }}>
                  <Identicon seed={actor(e)} size={24} />
                  <span className={`small break ${d.tone}`}>{d.text}</span>
                </span>
                <a className="xs muted" href={explorerTx(e.signature)} target="_blank" rel="noreferrer" style={{ whiteSpace: "nowrap" }}>
                  {e.time ? ago(now - e.time) : "tx"}
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
