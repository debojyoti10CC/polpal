import type { MarketStatus, MarketView } from "../lib/data";
import { bps, duration, pct, pctNum } from "../lib/format";
import { useState } from "react";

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

const COINS: Record<string, { bg: string; img?: string }> = {
  SOL: { bg: "linear-gradient(135deg,#9945ff,#14f195)", img: "https://coin-images.coingecko.com/coins/images/4128/large/solana.png" },
  BTC: { bg: "#f7931a", img: "https://coin-images.coingecko.com/coins/images/1/large/bitcoin.png" },
  ETH: { bg: "#627eea", img: "https://coin-images.coingecko.com/coins/images/279/large/ethereum.png" },
  ENA: { bg: "#2b2b2b", img: "https://coin-images.coingecko.com/coins/images/36530/large/ethena.png" },
  JUP: { bg: "linear-gradient(135deg,#c7f284,#00bef0)" },
  BONK: { bg: "#f8a32b" },
};

/** Ticker from a market question like "SOL > $55.02 on ...". */
export const tickerOf = (name: string) => (name.match(/^([A-Z0-9]{2,6})/)?.[1] ?? name.slice(0, 3).toUpperCase());

/** Asset avatar: CoinGecko logo when known, else a coloured ticker tile. */
export function Coin({ name, large }: { name: string; large?: boolean }) {
  const t = tickerOf(name);
  const c = COINS[t];
  const [broken, setBroken] = useState(false);
  return (
    <span
      className={`coin${large ? " lg" : ""}${c?.img && !broken ? " has-img" : ""}`}
      style={c?.img && !broken ? undefined : { background: c?.bg ?? "var(--color-surface-strong)" }}
      aria-hidden="true"
    >
      {c?.img && !broken ? <img src={c.img} alt="" loading="lazy" onError={() => setBroken(true)} /> : t.slice(0, 4)}
    </span>
  );
}

export function MarketCard({ m }: { m: MarketView }) {
  const spot = m.state.price;
  const tl = timeLeft(m);
  return (
    <a
      className="card market-card"
      href={`#/market/${m.pmMarket.toBase58()}`}
      aria-label={`${m.name}. YES ${pctNum(spot)}. ${tl}.`}
    >
      <div className="q">
        <Coin name={m.name} />
        <h2 className="break" style={{ flex: 1 }}>
          {m.name || "Untitled market"}
        </h2>
        <div className="big-pct">
          {pctNum(spot, 0)}
          <small>chance</small>
        </div>
      </div>
      <div className="row">
        <StatusBadge m={m} />
        <GuardBadges m={m} />
      </div>
      <div className="odds">
        <span className="odd yes" style={{ ["--p" as string]: `${spot * 100}%` }}>
          <span className="odd-label">Buy Yes</span>
          <span className="num odd-price">{(spot * 100).toFixed(1)}¢</span>
        </span>
        <span className="odd no" style={{ ["--p" as string]: `${(1 - spot) * 100}%` }}>
          <span className="odd-label">Buy No</span>
          <span className="num odd-price">{((1 - spot) * 100).toFixed(1)}¢</span>
        </span>
      </div>
      <div className="meta">
        <span>
          Fair <span className="num" style={{ color: "var(--color-text-primary)" }}>{m.fairPrice > 0n ? pct(m.fairPrice) : "—"}</span>
        </span>
        <span>
          Max LTV <span className="num" style={{ color: "var(--color-text-primary)" }}>{bps(m.effectiveLtvBps)}</span>
        </span>
        <span>{tl.replace("Ends in ", "") + (tl.startsWith("Ends") ? " left" : "")}</span>
      </div>
    </a>
  );
}
