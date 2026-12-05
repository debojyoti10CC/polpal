import { useMemo, useRef, useState } from "react";
import { localHistory, useData, type HistPoint, type MarketView } from "../lib/data";
import { pctNum } from "../lib/format";

const W = 640;
const H = 220;
const PAD = { l: 40, r: 12, t: 12, b: 26 };

type Range = "1h" | "6h" | "all";
const RANGE_SECS: Record<Range, number> = { "1h": 3600, "6h": 21_600, all: Infinity };

const time = (ts: number) => new Date(ts * 1000).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });

/**
 * Pool YES price vs CoinGecko fair value over time. Uses the keeper's history
 * (one point every ~2 min) and falls back to samples this browser has seen.
 * The gap between the two lines is what the divergence guard watches.
 */
export interface ChartMarker {
  /** YES probability, 0..1. */
  value: number;
  label: string;
  tone: "yes" | "no" | "warn" | "muted";
}

export function PriceChart({ m, markers = [] }: { m: MarketView; markers?: ChartMarker[] }) {
  const { agent } = useData();
  const key = m.pmMarket.toBase58();
  const [range, setRange] = useState<Range>("all");
  const [hover, setHover] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  const all: HistPoint[] = useMemo(() => {
    const feed = agent?.markets[key]?.history ?? [];
    const loc = localHistory(key);
    // Feed first; add local points newer than the feed's last one.
    const lastFeed = feed.length ? feed[feed.length - 1][0] : 0;
    const merged = [...feed, ...loc.filter((p) => p[0] > lastFeed)];
    // Always end at the live pool price.
    const now = Math.floor(Date.now() / 1000);
    const end = Math.min(now, m.endTs);
    if (!m.state.resolved && (!merged.length || end - merged[merged.length - 1][0] > 5)) {
      merged.push([end, m.state.price, m.fairPrice > 0n ? Number(m.fairPrice) / 1e6 : null, null]);
    }
    return merged;
  }, [agent, key, m.state.price, m.fairPrice, m.endTs, m.state.resolved]);

  const pts = useMemo(() => {
    if (!all.length) return all;
    const last = all[all.length - 1][0];
    return all.filter((p) => p[0] >= last - RANGE_SECS[range]);
  }, [all, range]);

  if (pts.length < 2) {
    return (
      <div className="chart-empty small muted">
        Price history builds up as the agent pushes prices (about every 2 minutes). Check back shortly.
      </div>
    );
  }

  const t0 = pts[0][0];
  const t1 = pts[pts.length - 1][0];
  const x = (t: number) => PAD.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - v) * (H - PAD.t - PAD.b);
  const line = (sel: (p: HistPoint) => number | null) => {
    let d = "";
    let pen = false;
    for (const p of pts) {
      const v = sel(p);
      if (v === null) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${x(p[0]).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  const pool = line((p) => p[1]);
  const fair = line((p) => p[2]);
  const area = `${pool}L${x(t1).toFixed(1)},${y(0)}L${x(t0).toFixed(1)},${y(0)}Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const xTicks = [t0, t0 + (t1 - t0) / 2, t1];
  const h = hover !== null ? pts[hover] : null;
  const first = pts[0][1];
  const last = pts[pts.length - 1][1];
  const change = last - first;

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = svg.current!.getBoundingClientRect();
    const t = t0 + (((e.clientX - r.left) / r.width) * W - PAD.l) / (W - PAD.l - PAD.r) * (t1 - t0);
    let best = 0;
    for (let i = 1; i < pts.length; i++) if (Math.abs(pts[i][0] - t) < Math.abs(pts[best][0] - t)) best = i;
    setHover(best);
  };

  return (
    <div className="stack" style={{ gap: "var(--space-3)" }}>
      <div className="spread">
        <div className="row legend xs">
          <span>
            <i className="swatch pool" /> Pool YES
          </span>
          <span>
            <i className="swatch fair" /> CoinGecko fair
          </span>
          <span className={`num ${change >= 0 ? "yes" : "no"}`}>
            {change >= 0 ? "+" : ""}
            {(change * 100).toFixed(1)} pts
          </span>
        </div>
        <div className="segmented mini" role="radiogroup" aria-label="Chart range">
          {(["1h", "6h", "all"] as Range[]).map((r) => (
            <button key={r} type="button" role="radio" aria-checked={range === r} onClick={() => setRange(r)}>
              {r === "all" ? "All" : r.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      <div className="chart">
        <svg
          ref={svg}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Pool YES price moved from ${pctNum(first)} to ${pctNum(last)} between ${time(t0)} and ${time(t1)}.`}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          <defs>
            <linearGradient id="poolFill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="var(--color-status-yes)" stopOpacity="0.22" />
              <stop offset="1" stopColor="var(--color-status-yes)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="grid-line" />
              <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end" className="axis">
                {v * 100}%
              </text>
            </g>
          ))}
          {xTicks.map((t, i) => (
            <text key={i} x={x(t)} y={H - 6} textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"} className="axis">
              {time(t)}
            </text>
          ))}
          {markers.map((mk) => (
            <g key={mk.label} className={`marker ${mk.tone}`}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(mk.value)} y2={y(mk.value)} />
              <text x={PAD.l + 6} y={y(mk.value) - 5}>
                {mk.label} {pctNum(mk.value, 1)}
              </text>
            </g>
          ))}
          <path d={area} fill="url(#poolFill)" />
          {fair && <path d={fair} className="line fair" />}
          <path d={pool} className="line pool" />
          {h && (
            <g>
              <line x1={x(h[0])} x2={x(h[0])} y1={PAD.t} y2={H - PAD.b} className="cross" />
              <circle cx={x(h[0])} cy={y(h[1])} r={4} className="dot pool" />
              {h[2] !== null && <circle cx={x(h[0])} cy={y(h[2])} r={4} className="dot fair" />}
            </g>
          )}
        </svg>
        {h && (
          <div className="chart-tip xs" style={{ left: `${(x(h[0]) / W) * 100}%` }}>
            <div className="muted">{time(h[0])}</div>
            <div className="yes num">Pool {pctNum(h[1])}</div>
            {h[2] !== null && <div className="info num">Fair {pctNum(h[2])}</div>}
            {h[3] !== null && <div className="muted num">Spot ${h[3].toLocaleString("en-US", { maximumFractionDigits: 4 })}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
