import type { MarketStatus, MarketView } from "../lib/data";
import { bps, duration, pct, pctNum } from "../lib/format";
import { ProbBar } from "./ui";

const STATUS: Record<MarketStatus, { text: string; tone: string; help: string }> = {
  live: { text: "Borrowing open", tone: "yes", help: "Full max LTV available." },
  ramping: { text: "LTV ramping down", tone: "warn", help: "Max LTV falls linearly to zero at the borrow cutoff." },
  "borrow-closed": { text: "Borrowing closed", tone: "warn", help: "Past the borrow cutoff. Repay or add collateral only." },
  closing: { text: "Closing", tone: "no", help: "Inside the close buffer: any open loan may be liquidated." },
  expired: { text: "Awaiting resolution", tone: "warn", help: "Market ended; the agent resolves it from CoinGecko data." },
  resolved: { text: "Resolved", tone: "", help: "Settled. Collateral is valued at 1 or 0." },
  paused: { text: "Paused", tone: "no", help: "Admin paused this market." },
};

export function StatusBadge({ m }: { m: MarketView }) {
  const s = STATUS[m.status];
  return (
    <span className={`badge ${s.tone}`} title={s.help}>
      {s.text}
    </span>
  );
}

export function GuardBadges({ m }: { m: MarketView }) {
  return (
    <>
      {m.divergenceBlocked && (
        <span className="badge no" title="Pool price and CoinGecko fair price disagree by more than the limit. New borrows are paused.">
          Divergence guard on
        </span>
      )}
      {m.stale && !m.state.resolved && (
        <span className="badge warn" title="Oracle price older than the staleness limit. Borrowing waits for the keeper.">
          Price stale
        </span>
      )}
    </>
  );
}

export function timeLeft(m: MarketView) {
  if (m.state.resolved) return m.state.winner === "yes" ? "Resolved YES" : "Resolved NO";
  const s = m.endTs - Math.floor(Date.now() / 1000);
  return s > 0 ? `Ends in ${duration(s)}` : "Ended";
}

export function MarketCard({ m }: { m: MarketView }) {
  const spot = m.state.price;
  return (
    <a className="card stack" href={`#/market/${m.pmMarket.toBase58()}`} aria-label={`${m.name}. YES ${pctNum(spot)}. ${timeLeft(m)}.`}>
      <div className="row">
        <StatusBadge m={m} />
        <GuardBadges m={m} />
      </div>
      <h2 className="break">{m.name || "Untitled market"}</h2>
      <div className="spread">
        <span className="yes num">YES {pctNum(spot)}</span>
        <span className="no num">NO {pctNum(1 - spot)}</span>
      </div>
      <ProbBar yes={spot} label={`${m.name} YES probability`} />
      <dl className="kv">
        <dt>CoinGecko fair value</dt>
        <dd>{m.fairPrice > 0n ? pct(m.fairPrice) : "—"}</dd>
        <dt>Max LTV now</dt>
        <dd>{bps(m.effectiveLtvBps)}</dd>
        <dt>{timeLeft(m).startsWith("Ends") ? "Time left" : "Status"}</dt>
        <dd>{timeLeft(m).replace("Ends in ", "")}</dd>
      </dl>
    </a>
  );
}
