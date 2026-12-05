import { useMemo, useState } from "react";
import { AgentAvatar, DecisionCard, GuardianCard } from "../components/agent";
import { Coin } from "../components/market";
import { Empty, Skeleton, Stat } from "../components/ui";
import { config, explorerTx } from "../lib/config";
import { useData, type Decision } from "../lib/data";
import { ago, dateTime, pct, pctNum } from "../lib/format";

/** Evidence JSON is served next to the feed when the keeper is hosted. */
const evidenceUrl = (pm: string) =>
  /^https?:/.test(config.agentFeedUrl) ? config.agentFeedUrl.replace(/agent-feed\.json$/, `evidence/${pm}.json`) : null;

const LOOP = [
  ["Screen", "Picks liquid long-tail tokens"],
  ["Price", "Strike at ~50% odds"],
  ["Tier", "LTV from volatility"],
  ["Guard", "Fair price on-chain, 20 s"],
  ["Protect", "Warns before liquidation"],
  ["Settle", "CoinGecko price + hash"],
] as const;

const FILTERS: { id: string; label: string; kinds: Decision["kind"][] }[] = [
  { id: "all", label: "All", kinds: [] },
  { id: "markets", label: "Markets", kinds: ["screen", "create", "risk-tier", "skip"] },
  { id: "risk", label: "Risk", kinds: ["guard", "alert", "liquidate", "write-off"] },
  { id: "settle", label: "Settlement", kinds: ["resolve"] },
];

export function AgentPage() {
  const { agent, markets, loading } = useData();
  const [filter, setFilter] = useState("all");
  const now = Math.floor(Date.now() / 1000);
  const byPm = new Map(markets.map((m) => [m.pmMarket.toBase58(), m]));
  const entries = agent ? Object.entries(agent.markets) : [];
  const decisions = useMemo(() => [...(agent?.decisions ?? [])].reverse(), [agent]);
  const kinds = FILTERS.find((x) => x.id === filter)!.kinds;
  const shown = kinds.length ? decisions.filter((d) => kinds.includes(d.kind)) : decisions;
  const online = agent && now - agent.updatedAt < 120;
  const watched = agent?.guardian ?? [];
  const alerts = watched.filter((a) => a.level !== "ok");
  const count = (k: Decision["kind"]) => decisions.filter((d) => d.kind === k).length;

  return (
    <>
      <header className="agent-head">
        <AgentAvatar size={56} />
        <div className="stack" style={{ gap: "var(--space-2)", flex: 1, minWidth: 0 }}>
          <h1>Rugo market agent</h1>
          <p className="muted">Creates, prices, guards and settles markets from CoinGecko data.</p>
        </div>
        {agent && (
          <span className={`badge ${online ? "yes" : "warn"}`}>
            {online ? "Online" : "Idle"} · {ago(Math.max(0, now - agent.updatedAt))}
          </span>
        )}
      </header>

      <section aria-label="Agent stats" style={{ marginBottom: "var(--space-9)" }}>
        <div className="stat-strip">
          <Stat label="Markets run" value={entries.length} sub={`${entries.filter(([, e]) => !e.resolution).length} open`} />
          <Stat label="Resolved with evidence" value={entries.filter(([, e]) => e.resolution?.hash).length} />
          <Stat label="Decisions recorded" value={decisions.length} sub={`${count("screen")} screens · ${count("guard")} guard events`} />
          <Stat
            label="Loans watched"
            value={watched.length}
            sub={alerts.length ? `${alerts.length} need attention` : "all safe"}
            tone={alerts.length ? "warn" : undefined}
          />
        </div>
      </section>

      <section className="agent-loop" aria-label="Agent loop" style={{ marginBottom: "var(--space-9)" }}>
        <ol>
          {LOOP.map(([t, d], i) => (
            <li key={t}>
              <span className="num step-n">{String(i + 1).padStart(2, "0")}</span>
              <strong>{t}</strong>
              <span className="xs muted">{d}</span>
            </li>
          ))}
        </ol>
      </section>

      {!agent ? (
        loading ? (
          <Skeleton h={240} />
        ) : (
          <Empty icon="agent" title="Agent feed unavailable">
            <span className="small muted">Markets and loans still work.</span>
          </Empty>
        )
      ) : (
        <div className="agent-grid">
          <section aria-labelledby="trace-h" className="stack" style={{ minWidth: 0 }}>
            <div className="spread" style={{ flexWrap: "wrap", gap: "var(--space-4)" }}>
              <h2 id="trace-h">Decision trace</h2>
              <div className="segmented mini" role="radiogroup" aria-label="Filter decisions">
                {FILTERS.map((x) => (
                  <button key={x.id} type="button" role="radio" aria-checked={filter === x.id} onClick={() => setFilter(x.id)}>
                    {x.label}
                  </button>
                ))}
              </div>
            </div>
            {shown.length === 0 ? (
              <Empty icon="agent" title="No decisions yet">
                <span className="small muted">Nothing recorded yet.</span>
              </Empty>
            ) : (
              <div className="decisions">
                {shown.slice(0, 40).map((d, i) => (
                  <DecisionCard key={d.id} d={d} defaultOpen={i === 0} />
                ))}
              </div>
            )}
          </section>

          <aside className="stack" style={{ gap: "var(--space-9)", minWidth: 0 }}>
            <section aria-labelledby="guard-h" className="stack">
              <h2 id="guard-h">Borrower guardian</h2>
              {watched.length === 0 ? (
                <p className="small muted">No open loans to watch.</p>
              ) : (
                watched.map((a) => <GuardianCard key={a.loan} a={a} />)
              )}
            </section>

            <section aria-labelledby="mk-h" className="stack">
              <h2 id="mk-h">Markets it runs</h2>
              {entries.length === 0 ? (
                <p className="small muted">None yet.</p>
              ) : (
                <ul className="list card agent-markets">
                  {entries
                    .sort(([, a], [, b]) => Number(!!a.resolution) - Number(!!b.resolution) || b.endTs - a.endTs)
                    .slice(0, 12)
                    .map(([pmKey, e]) => {
                      const m = byPm.get(pmKey);
                      const r = e.resolution;
                      return (
                        <li key={pmKey} className="stack" style={{ gap: "var(--space-2)" }}>
                          <div className="row" style={{ gap: "var(--space-4)", flexWrap: "nowrap" }}>
                            <Coin name={e.question} />
                            <div className="stack" style={{ gap: 0, minWidth: 0, flex: 1 }}>
                              <a className="small break" href={`#/market/${pmKey}`} style={{ textDecoration: "none" }}>
                                {e.question}
                              </a>
                              <span className="xs muted">
                                {e.group ?? "core"}
                                {e.tier && ` · tier ${e.tier.tier}`} · σ {pctNum(e.sigma, 0)} · ends {dateTime(e.endTs)}
                              </span>
                            </div>
                            {r ? (
                              <span className={`badge ${r.side === "yes" ? "yes" : "no"}`}>{r.side.toUpperCase()}</span>
                            ) : m ? (
                              <span className="num small">{pctNum(m.state.price, 0)}</span>
                            ) : null}
                          </div>
                          {!r && m && (
                            <span className="xs muted">
                              Pool {pctNum(m.state.price)} · fair {m.fairPrice > 0n ? pct(m.fairPrice) : "—"}
                              {e.spot !== undefined && <> · spot ${e.spot.toLocaleString("en-US", { maximumFractionDigits: 4 })}</>}
                            </span>
                          )}
                          {r && (
                            <span className="xs muted break">
                              {r.priceUsd !== undefined && (
                                <>
                                  CoinGecko ${r.priceUsd.toLocaleString("en-US", { maximumFractionDigits: 4 })} vs strike $
                                  {e.strike.toLocaleString("en-US")}
                                </>
                              )}
                              {r.hash && <> · sha256 {r.hash.slice(0, 12)}…</>}
                              {r.hash && evidenceUrl(pmKey) && (
                                <>
                                  {" · "}
                                  <a href={evidenceUrl(pmKey)!} target="_blank" rel="noreferrer">
                                    evidence
                                  </a>
                                </>
                              )}
                              {r.sig && r.sig !== "dry-run" && (
                                <>
                                  {" · "}
                                  <a href={explorerTx(r.sig)} target="_blank" rel="noreferrer">
                                    tx
                                  </a>
                                </>
                              )}
                            </span>
                          )}
                        </li>
                      );
                    })}
                </ul>
              )}
            </section>

            {agent.events && agent.events.length > 0 && (
              <section aria-labelledby="log-h" className="stack">
                <h2 id="log-h">Activity log</h2>
                <ul className="list card agent-markets">
                  {[...agent.events]
                    .reverse()
                    .slice(0, 10)
                    .map((ev, i) => (
                      <li key={i} className="spread" style={{ alignItems: "flex-start" }}>
                        <span className={`xs break ${ev.kind === "error" || ev.kind === "resolve-delayed" ? "warn" : ev.kind === "resolved" ? "yes" : ""}`}>
                          {ev.text}
                        </span>
                        {ev.sig && ev.sig !== "dry-run" ? (
                          <a className="xs muted nowrap" href={explorerTx(ev.sig)} target="_blank" rel="noreferrer">
                            {ago(Math.max(0, now - ev.ts))}
                          </a>
                        ) : (
                          <span className="xs muted nowrap">{ago(Math.max(0, now - ev.ts))}</span>
                        )}
                      </li>
                    ))}
                </ul>
              </section>
            )}
          </aside>
        </div>
      )}
      <p className="xs muted" style={{ marginTop: "var(--space-9)" }}>
        Price data provided by{" "}
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
          CoinGecko
        </a>
        .
      </p>
    </>
  );
}
