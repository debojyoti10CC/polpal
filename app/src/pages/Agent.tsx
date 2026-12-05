import { Empty, Skeleton } from "../components/ui";
import { config, explorerTx } from "../lib/config";

/** Evidence JSON is served next to the feed when the keeper is hosted. */
const evidenceUrl = (pm: string) =>
  /^https?:/.test(config.agentFeedUrl) ? config.agentFeedUrl.replace(/agent-feed\.json$/, `evidence/${pm}.json`) : null;
import { useData } from "../lib/data";
import { ago, dateTime, pct, pctNum } from "../lib/format";

const STEPS = [
  ["Scout", "Reads CoinGecko prices and 30-day history for liquid assets."],
  ["Design", "Picks a strike so the opening fair price is near 50%, using annualized volatility."],
  ["Create", "Opens a pm-AMM market seeded at the fair price, then lists it on Rugo Markets with risk limits."],
  ["Monitor", "Every ~20 s pushes the pool price and CoinGecko fair value on-chain and liquidates unhealthy loans."],
  ["Resolve", "Settles from the first CoinGecko data point at or after expiry, with the evidence hash in a memo."],
] as const;

export function AgentPage() {
  const { agent, markets, loading } = useData();
  const now = Math.floor(Date.now() / 1000);
  const byPm = new Map(markets.map((m) => [m.pmMarket.toBase58(), m]));
  const entries = agent ? Object.entries(agent.markets) : [];

  return (
    <>
      <div className="page-head">
        <h1>Market agent</h1>
        <p>
          An autonomous agent creates, prices and resolves crypto price markets from CoinGecko data. Its fair value is also
          the oracle guard that protects Rugo Markets lenders from pool manipulation.
        </p>
      </div>

      <section className="card" aria-labelledby="loop-h" style={{ marginBottom: "var(--space-7)" }}>
        <h3 id="loop-h" style={{ marginBottom: "var(--space-4)" }}>
          Agent loop
        </h3>
        <ol className="grid grid-4" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {STEPS.map(([t, d], i) => (
            <li key={t} className="stack" style={{ gap: 4 }}>
              <span className="small">
                <span className="muted num">{i + 1}.</span> <strong>{t}</strong>
              </span>
              <span className="xs muted">{d}</span>
            </li>
          ))}
        </ol>
      </section>

      <div className="spread" style={{ marginBottom: "var(--space-4)" }}>
        <h2>Markets it runs</h2>
        {agent && (
          <span className={`badge ${now - agent.updatedAt < 120 ? "yes" : "warn"}`}>
            {now - agent.updatedAt < 120 ? "Agent online" : "Agent idle"} · last tick {ago(now - agent.updatedAt)}
          </span>
        )}
      </div>

      {!agent ? (
        loading ? (
          <Skeleton h={200} />
        ) : (
          <Empty icon="agent" title="Agent feed unavailable">
            <span className="small">
              The keeper publishes this feed while it runs. On-chain markets and loans still work; only the agent's pricing
              inputs and log are missing. Operators: run npm run keeper in keeper/.
            </span>
          </Empty>
        )
      ) : entries.length === 0 ? (
        <Empty icon="markets" title="No markets yet">
          <span className="small">The agent creates its first market on its next scout run (every 10 minutes).</span>
        </Empty>
      ) : (
        <div className="grid grid-2">
          {entries.map(([pmKey, e]) => {
            const m = byPm.get(pmKey);
            return (
              <article key={pmKey} className="card stack" aria-label={e.question}>
                <h2 className="break">
                  {m ? <a href={`#/market/${pmKey}`}>{m.name || e.question}</a> : e.question}
                </h2>
                <dl className="kv">
                  <dt>CoinGecko asset</dt>
                  <dd>{e.coingeckoId}</dd>
                  <dt>Strike</dt>
                  <dd>${e.strike.toLocaleString("en-US")}</dd>
                  {e.spot !== undefined && (
                    <>
                      <dt>Spot (CoinGecko)</dt>
                      <dd>${e.spot.toLocaleString("en-US", { maximumFractionDigits: 4 })}</dd>
                    </>
                  )}
                  <dt>Volatility (30d, annualized)</dt>
                  <dd>{pctNum(e.sigma, 0)}</dd>
                  {e.fair !== undefined && (
                    <>
                      <dt>Fair YES now</dt>
                      <dd>{pctNum(e.fair)}</dd>
                    </>
                  )}
                  {m && (
                    <>
                      <dt>Pool YES now</dt>
                      <dd>{pctNum(m.state.price)}</dd>
                      <dt>On-chain fair (last push)</dt>
                      <dd>{m.fairPrice > 0n ? pct(m.fairPrice) : "—"}</dd>
                    </>
                  )}
                  <dt>Expiry</dt>
                  <dd>{dateTime(e.endTs)}</dd>
                </dl>
                {e.resolution && (
                  <div className="notice">
                    <strong className={e.resolution.side === "yes" ? "yes" : "no"}>Resolved {e.resolution.side.toUpperCase()}</strong>
                    {e.resolution.priceUsd !== undefined && (
                      <>
                        {" "}
                        · CoinGecko ${e.resolution.priceUsd.toLocaleString("en-US", { maximumFractionDigits: 4 })} at{" "}
                        {e.resolution.pointTs ? dateTime(e.resolution.pointTs) : "expiry"}
                      </>
                    )}
                    {e.resolution.hash && (
                      <div className="xs mono break muted" style={{ marginTop: 4 }}>
                        evidence sha256 {e.resolution.hash}
                      </div>
                    )}
                    {evidenceUrl(pmKey) && e.resolution.hash && (
                      <div>
                        <a className="xs" href={evidenceUrl(pmKey)!} target="_blank" rel="noreferrer">
                          Evidence JSON (hash it to check the memo)
                        </a>
                      </div>
                    )}
                    {e.resolution.sig && e.resolution.sig !== "dry-run" && (
                      <a className="xs" href={explorerTx(e.resolution.sig)} target="_blank" rel="noreferrer">
                        Resolution transaction (memo holds the hash)
                      </a>
                    )}
                  </div>
                )}
                {e.evidence && !e.resolution && (
                  <details>
                    <summary className="small">CoinGecko evidence</summary>
                    <ul className="list xs mono" style={{ marginTop: "var(--space-2)" }}>
                      {e.evidence.map((ev, i) => (
                        <li key={i} className="break">
                          GET {ev.endpoint} · {new Date(ev.fetchedAt).toLocaleTimeString()}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </article>
            );
          })}
        </div>
      )}
      {agent?.events && agent.events.length > 0 && (
        <section aria-labelledby="log-h" className="stack" style={{ marginTop: "var(--space-7)" }}>
          <h2 id="log-h">Agent log</h2>
          <ul className="list card">
            {[...agent.events].reverse().map((ev, i) => (
              <li key={i} className="spread">
                <span className={`small break ${ev.kind === "error" || ev.kind === "resolve-delayed" ? "warn" : ev.kind === "resolved" ? "yes" : ""}`}>
                  {ev.text}
                </span>
                {ev.sig && ev.sig !== "dry-run" ? (
                  <a className="xs muted" href={explorerTx(ev.sig)} target="_blank" rel="noreferrer" style={{ whiteSpace: "nowrap" }}>
                    {ago(now - ev.ts)}
                  </a>
                ) : (
                  <span className="xs muted" style={{ whiteSpace: "nowrap" }}>
                    {ago(now - ev.ts)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="xs muted" style={{ marginTop: "var(--space-6)" }}>
        Price data provided by{" "}
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
          CoinGecko
        </a>
        .
      </p>
    </>
  );
}
