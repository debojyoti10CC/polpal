import { MarketCard } from "../components/market";
import { Empty, Skeleton, Stat } from "../components/ui";
import { useData } from "../lib/data";
import { bps, pctNum, usdc } from "../lib/format";

export function MarketsPage() {
  const { pool, markets, loading } = useData();
  const active = markets.filter((m) => m.status !== "resolved");
  const settled = markets.filter((m) => m.status === "resolved");

  return (
    <>
      <div className="page-head">
        <h1>Markets</h1>
      </div>

      <div className="split-30-70">
        <aside className="split-side" aria-labelledby="pool-h">
          <section className="card stack pool-panel">
            <h2 id="pool-h" className="eyebrow">
              rUSDC pool
            </h2>
            {pool ? (
              <>
                <Stat label="Total supplied" value={`$${usdc(pool.lenderAssets)}`} />
                <Stat label="Borrowed" value={`$${usdc(pool.debt)}`} />
                <div className="stack" style={{ gap: "var(--space-2)" }}>
                  <div className="spread xs">
                    <span className="muted">Utilization</span>
                    <span className="num">{bps(pool.utilizationBps, 1)}</span>
                  </div>
                  <div className="util-bar" aria-hidden="true">
                    <span style={{ width: `${Math.min(100, pool.utilizationBps / 100)}%` }} />
                  </div>
                </div>
                <div className="pool-rates">
                  <Stat label="Borrow APR" value={pctNum(pool.borrowApr, 2)} />
                  <Stat label="Supply APR" value={pctNum(pool.supplyApr, 2)} tone="yes" />
                </div>
                <a className="btn primary" href="#/lend">
                  Lend rUSDC
                </a>
              </>
            ) : loading ? (
              <Skeleton h={220} />
            ) : (
              <p className="muted">Pool not found.</p>
            )}
          </section>
        </aside>

      <section aria-labelledby="mk-h" className="stack" style={{ minWidth: 0 }}>
        <div className="spread">
          <h2 id="mk-h">Markets</h2>
          <span className="muted small">{active.length} accepting collateral</span>
        </div>
        {loading && markets.length === 0 ? (
          <div className="grid grid-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} h={220} />
            ))}
          </div>
        ) : active.length === 0 ? (
          <Empty
            icon="markets"
            title="No open markets"
            action={
              <a className="btn small" href="#/agent">
                See what the agent is doing
              </a>
            }
          >
            <span className="small">New markets open automatically.</span>
          </Empty>
        ) : (
          <div className="grid grid-2">
            {active.map((m) => (
              <MarketCard key={m.listed.toBase58()} m={m} />
            ))}
          </div>
        )}
        {settled.length > 0 && (
          <>
            <h2 style={{ marginTop: "var(--space-6)" }}>Resolved</h2>
            <div className="grid grid-2">
              {settled.map((m) => (
                <MarketCard key={m.listed.toBase58()} m={m} />
              ))}
            </div>
          </>
        )}
      </section>
      </div>
    </>
  );
}
