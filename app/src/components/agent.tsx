import { useState } from "react";
import { explorerAddr, explorerTx } from "../lib/config";
import type { Decision, DecisionInput, GuardianAlert } from "../lib/data";
import { ago, short } from "../lib/format";
import { Identicon } from "./Identicon";

export const AGENT_SEED = "rugo-market-agent";

const KIND: Record<Decision["kind"], { label: string; tone: string }> = {
  screen: { label: "Screen", tone: "brand" },
  create: { label: "Create", tone: "yes" },
  skip: { label: "Skip", tone: "" },
  "risk-tier": { label: "Risk tier", tone: "brand" },
  guard: { label: "Guard", tone: "warn" },
  alert: { label: "Guardian", tone: "warn" },
  liquidate: { label: "Liquidate", tone: "no" },
  resolve: { label: "Resolve", tone: "yes" },
  "write-off": { label: "Write-off", tone: "no" },
};

const fmtValue = (i: DecisionInput) => {
  const v = typeof i.value === "number" ? i.value.toLocaleString("en-US", { maximumFractionDigits: 6 }) : i.value;
  if (i.unit === "USD") return `$${v}`;
  if (i.unit === "%") return `${v}%`;
  return i.unit ? `${v} ${i.unit}` : String(v);
};

/** Where a number came from: a CoinGecko endpoint, an on-chain account, or a formula. */
export function SourceChip({ s }: { s: DecisionInput["source"] }) {
  if (s.kind === "coingecko") {
    const q = s.params ? new URLSearchParams(s.params).toString() : "";
    return (
      <span className="src cg" title={`GET ${s.endpoint}${q ? `?${q}` : ""} at ${s.fetchedAt}`}>
        CoinGecko {s.endpoint}
      </span>
    );
  }
  if (s.kind === "chain") {
    return (
      <a className="src chain" href={explorerAddr(s.account)} target="_blank" rel="noreferrer" title="On-chain account">
        on-chain {short(s.account)}
      </a>
    );
  }
  return (
    <span className="src calc" title={s.formula}>
      {s.formula.length > 48 ? s.formula.slice(0, 46) + "…" : s.formula}
    </span>
  );
}

export function DecisionCard({ d, defaultOpen = false }: { d: Decision; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const now = Math.floor(Date.now() / 1000);
  const k = KIND[d.kind];
  const rows = d.data?.rows;
  return (
    <article className={`decision${open ? " open" : ""}`}>
      <button type="button" className="decision-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className={`badge ${k.tone}`}>{k.label}</span>
        <span className="decision-title">{d.title}</span>
        <span className="xs muted num" style={{ whiteSpace: "nowrap" }}>
          {ago(now - d.ts)}
        </span>
        <span className="chev" aria-hidden="true">
          ›
        </span>
      </button>
      {open && (
        <div className="decision-body">
          <table className="inputs">
            <thead>
              <tr>
                <th>Input</th>
                <th>Value</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {d.inputs.map((i, n) => (
                <tr key={n}>
                  <td>{i.name}</td>
                  <td className="num">{fmtValue(i)}</td>
                  <td>
                    <SourceChip s={i.source} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows && rows.length > 0 && (
            <div className="screen-table">
              <table className="inputs">
                <thead>
                  <tr>
                    <th>Asset</th>
                    <th>Group</th>
                    <th>24h volume</th>
                    <th>Market cap</th>
                    <th>24h</th>
                    <th>Verdict</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} data-status={r.status}>
                      <td>
                        <strong>{r.symbol}</strong>
                      </td>
                      <td className="muted">{r.group}</td>
                      <td className="num">${(r.volume / 1e6).toLocaleString("en-US", { maximumFractionDigits: 1 })}M</td>
                      <td className="num">${(r.mcap / 1e6).toLocaleString("en-US", { maximumFractionDigits: 0 })}M</td>
                      <td className={`num ${r.change24h >= 0 ? "yes" : "no"}`}>
                        {r.change24h >= 0 ? "+" : ""}
                        {r.change24h.toFixed(1)}%
                      </td>
                      <td className={r.status === "picked" ? "yes" : r.status === "filtered" ? "muted" : ""}>
                        {r.status === "filtered" ? r.reason : r.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <dl className="rule">
            <dt>Rule</dt>
            <dd>{d.rule}</dd>
            <dt>Outcome</dt>
            <dd>{d.outcome}</dd>
          </dl>
          {d.sig && d.sig !== "dry-run" && (
            <a className="xs" href={explorerTx(d.sig)} target="_blank" rel="noreferrer">
              View transaction ↗
            </a>
          )}
        </div>
      )}
    </article>
  );
}

const LEVEL: Record<GuardianAlert["level"], { label: string; tone: string }> = {
  ok: { label: "Safe", tone: "yes" },
  watch: { label: "Watch", tone: "warn" },
  critical: { label: "Critical", tone: "no" },
  liquidatable: { label: "Liquidatable", tone: "no" },
};

export function GuardianCard({ a, showOwner = true }: { a: GuardianAlert; showOwner?: boolean }) {
  const l = LEVEL[a.level];
  const pct = Math.max(0, Math.min(1, a.distance / 0.25));
  return (
    <article className={`guardian ${a.level}`}>
      <div className="spread">
        <div className="row" style={{ gap: "var(--space-3)", minWidth: 0 }}>
          {showOwner && <Identicon seed={a.owner} size={28} title={`Borrower ${short(a.owner)}`} />}
          <div className="stack" style={{ gap: 0, minWidth: 0 }}>
            <a className="small truncate" href={`#/market/${a.market}`} style={{ textDecoration: "none" }}>
              {a.question}
            </a>
            <span className="xs muted">
              {a.side} loan · {showOwner ? `${short(a.owner)} · ` : ""}${a.debt.toFixed(2)} debt
            </span>
          </div>
        </div>
        <span className={`badge ${l.tone}`}>{l.label}</span>
      </div>
      <p className="small">{a.text}</p>
      <div className="dist" aria-hidden="true">
        <span style={{ width: `${pct * 100}%` }} />
      </div>
    </article>
  );
}

export function AgentAvatar({ size = 40 }: { size?: number }) {
  return (
    <span className="agent-avatar">
      <Identicon seed={AGENT_SEED} size={size} title="Rugo market agent" />
    </span>
  );
}
