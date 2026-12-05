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
        <span className="eyebrow">Markets</span>
        <h1>Borrow against your predictions</h1>
        <p>
          Lock YES or NO tokens from pm-AMM prediction markets and borrow USDC against them. Collateral is valued at the lowest
          of the pool price, its moving average and a CoinGecko-derived fair value, so a manipulated pool cannot inflate it.
          Loans below health 1.0 are liquidated by a keeper.
        </p>
      </div>

      <section aria-labelledby="pool-h" style={{ marginBottom: "var(--space-9)" }}>
        <h3 id="pool-h" className="sr-only">
          USDC lending pool
        </h3>
        {pool ? (
          <div className="stat-strip">
            <Stat label="Total supplied" value={`$${usdc(pool.lenderAssets)}`} />
            <Stat label="Borrowed" value={`$${usdc(pool.debt)}`} sub={`Utilization ${bps(pool.utilizationBps, 1)}`} />
            <Stat label="Borrow APR" value={pctNum(pool.borrowApr, 2)} />
            <Stat label="Supply APR" value={pctNum(pool.supplyApr, 2)} tone="yes" sub={<a href="#/lend">Lend USDC</a>} />
          </div>
        ) : loading ? (
          <div className="grid grid-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} h={48} />
            ))}
          </div>
        ) : (
          <p className="muted">Pool not found.</p>
        )}
      </section>

      <section aria-labelledby="mk-h" className="stack">
        <div className="spread">
          <h2 id="mk-h">Markets</h2>
          <span className="muted small">{active.length} accepting collateral</span>
        </div>
        {loading && markets.length === 0 ? (
          <div className="grid grid-3">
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
            <span className="small">
              The agent opens a new CoinGecko-priced market whenever fewer than three are live. Resolved markets stay listed
              below.
            </span>
          </Empty>
        ) : (
          <div className="grid grid-3">
            {active.map((m) => (
              <MarketCard key={m.listed.toBase58()} m={m} />
            ))}
          </div>
        )}
        {settled.length > 0 && (
          <>
            <h2 style={{ marginTop: "var(--space-6)" }}>Resolved</h2>
            <div className="grid grid-3">
              {settled.map((m) => (
                <MarketCard key={m.listed.toBase58()} m={m} />
              ))}
            </div>
          </>
        )}
      </section>
    </>
  );
}
