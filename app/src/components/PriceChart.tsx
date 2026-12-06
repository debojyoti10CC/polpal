import { useId, useMemo, useRef, useState } from "react";
import { localHistory, useData, type HistPoint, type MarketView } from "../lib/data";
import { pctNum } from "../lib/format";

const W = 720;
const H = 260;
const PAD = { l: 12, r: 64, t: 18, b: 28 };

type Range = "1h" | "6h" | "all";
const RANGE_SECS: Record<Range, number> = { "1h": 3600, "6h": 21_600, all: Infinity };
const RANGES: Range[] = ["1h", "6h", "all"];

const time = (ts: number) => new Date(ts * 1000).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });

export interface ChartMarker {
  /** YES probability, 0..1. */
  value: number;
  label: string;
  tone: "yes" | "no" | "warn" | "muted";
}

/** Smooth path through points (monotone cubic, no overshoot). */
function smooth(p: [number, number][]): string {
  if (p.length < 2) return "";
  const n = p.length;
  const dx: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(p[i + 1][0] - p[i][0]);
    m.push(dx[i] === 0 ? 0 : (p[i + 1][1] - p[i][1]) / dx[i]);
  }
  const t: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  t.push(m[n - 2]);
  let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${(p[i][0] + h).toFixed(1)},${(p[i][1] + t[i] * h).toFixed(1)} ${(p[i + 1][0] - h).toFixed(1)},${(p[i + 1][1] - t[i + 1] * h).toFixed(1)} ${p[i + 1][0].toFixed(1)},${p[i + 1][1].toFixed(1)}`;
  }
  return d;
}

/** Pick a "nice" tick step for a span of probabilities. */
function niceStep(span: number) {
  for (const s of [0.005, 0.01, 0.02, 0.025, 0.05, 0.1, 0.2, 0.25]) if (span / s <= 5) return s;
  return 0.25;
}

/**
 * Pool YES price vs CoinGecko fair value over time. Uses the keeper's history
 * (one point every ~2 min) and falls back to samples this browser has seen.
 * The y-axis scales to the visible data so small moves are readable.
 */
export function PriceChart({ m, markers = [] }: { m: MarketView; markers?: ChartMarker[] }) {
  const { agent } = useData();
  const key = m.pmMarket.toBase58();
  const uid = useId().replace(/:/g, "");
  const [range, setRange] = useState<Range>("all");
  const [hover, setHover] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  const all: HistPoint[] = useMemo(() => {
    const feed = agent?.markets[key]?.history ?? [];
    const loc = localHistory(key);
    const lastFeed = feed.length ? feed[feed.length - 1][0] : 0;
    const merged = [...feed, ...loc.filter((p) => p[0] > lastFeed)];
    const now = Math.floor(Date.now() / 1000);
    const end = Math.min(now, m.endTs);
    if (!m.state.resolved && (!merged.length || end - merged[merged.length - 1][0] > 5)) {
      merged.push([end, m.state.price, m.fairPrice > 0n ? Number(m.fairPrice) / 1e6 : null, null]);
    }
    return merged;
  }, [agent, key, m.state.price, m.fairPrice, m.endTs, m.state.resolved]);

  const span = all.length > 1 ? all[all.length - 1][0] - all[0][0] : 0;
  // A range is only useful if the history is longer than it.
  const usable = (r: Range) => r === "all" || span > RANGE_SECS[r];
  const active: Range = usable(range) ? range : "all";

  const pts = useMemo(() => {
    if (!all.length) return all;
    const last = all[all.length - 1][0];
    return all.filter((p) => p[0] >= last - RANGE_SECS[active]);
  }, [all, active]);

  const header = (extra?: React.ReactNode) => (
    <div className="spread chart-head">
      <div className="row legend xs">
        <span><i className="swatch pool" /> Pool YES</span>
        <span><i className="swatch fair" /> CoinGecko fair</span>
        {extra}
      </div>
      <div className="segmented mini" role="radiogroup" aria-label="Chart range">
        {RANGES.map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={active === r}
            disabled={!usable(r)}
            title={usable(r) ? undefined : "Not enough history yet"}
            onClick={() => setRange(r)}
          >
            {r === "all" ? "All" : r.toUpperCase()}
          </button>
        ))}
      </div>
    </div>
  );

  if (pts.length < 2) {
    return (
      <div className="stack" style={{ gap: "var(--space-3)" }}>
        {header()}
        <div className="chart-empty small muted">
          Price history builds up as the agent pushes prices (about every 2 minutes). Check back shortly.
        </div>
      </div>
    );
  }

  // Y domain: visible pool + fair values + markers, padded, snapped to nice ticks.
  const vals: number[] = [];
  for (const p of pts) {
    vals.push(p[1]);
    if (p[2] !== null) vals.push(p[2]);
  }
  for (const mk of markers) vals.push(mk.value);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.2, 0.02);
  lo = Math.max(0, lo - pad);
  hi = Math.min(1, hi + pad);
  const step = niceStep(hi - lo);
  lo = Math.max(0, Math.floor(lo / step) * step);
  hi = Math.min(1, Math.ceil(hi / step) * step);
  const ticks: number[] = [];
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(+v.toFixed(4));

  const t0 = pts[0][0];
  const t1 = pts[pts.length - 1][0];
  const x = (t: number) => PAD.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / Math.max(1e-6, hi - lo)) * (H - PAD.t - PAD.b);

  const series = (sel: (p: HistPoint) => number | null) => {
    // Split into runs where the value exists, smooth each run.
    const out: string[] = [];
    let run: [number, number][] = [];
    for (const p of pts) {
      const v = sel(p);
      if (v === null) {
        if (run.length > 1) out.push(smooth(run));
        run = [];
        continue;
      }
      run.push([x(p[0]), y(v)]);
    }
    if (run.length > 1) out.push(smooth(run));
    return out.join("");
  };
  const pool = series((p) => p[1]);
  const fair = series((p) => p[2]);
  const area = `${pool}L${x(t1).toFixed(1)},${H - PAD.b}L${x(t0).toFixed(1)},${H - PAD.b}Z`;
  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => t0 + (t1 - t0) * f);

  const lastP = pts[pts.length - 1];
  const lastFair = [...pts].reverse().find((p) => p[2] !== null)?.[2] ?? null;
  const first = pts[0][1];
  const change = lastP[1] - first;
  const h = hover !== null ? pts[hover] : null;

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = svg.current!.getBoundingClientRect();
    const t = t0 + ((((e.clientX - r.left) / r.width) * W - PAD.l) / (W - PAD.l - PAD.r)) * (t1 - t0);
    let best = 0;
    for (let i = 1; i < pts.length; i++) if (Math.abs(pts[i][0] - t) < Math.abs(pts[best][0] - t)) best = i;
    setHover(best);
  };

  // Keep the two right-edge price tags from overlapping.
  let tagPool = y(lastP[1]);
  let tagFair = lastFair !== null ? y(lastFair) : null;
  if (tagFair !== null && Math.abs(tagPool - tagFair) < 20) {
    const mid = (tagPool + tagFair) / 2;
    const up = tagPool <= tagFair;
    tagPool = mid + (up ? -10 : 10);
    tagFair = mid + (up ? 10 : -10);
  }

  return (
    <div className="stack" style={{ gap: "var(--space-3)" }}>
      {header(
        <span className={`num ${change >= 0 ? "yes" : "no"}`}>
          {change >= 0 ? "▲" : "▼"} {Math.abs(change * 100).toFixed(1)} pts
        </span>,
      )}
      <div className="chart">
        <svg
          ref={svg}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Pool YES price moved from ${pctNum(first)} to ${pctNum(lastP[1])} between ${time(t0)} and ${time(t1)}.`}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          <defs>
            <linearGradient id={`fill${uid}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="var(--color-status-yes)" stopOpacity="0.28" />
              <stop offset="0.7" stopColor="var(--color-status-yes)" stopOpacity="0.04" />
              <stop offset="1" stopColor="var(--color-status-yes)" stopOpacity="0" />
            </linearGradient>
            <filter id={`glow${uid}`} x="-10%" y="-50%" width="120%" height="200%">
              <feGaussianBlur stdDeviation="4" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="grid-line" />
              <text x={W - PAD.r + 8} y={y(v) + 4} className="axis">
                {pctNum(v, step < 0.01 ? 1 : 0)}
              </text>
            </g>
          ))}
          {xTicks.map((t, i) => (
            <text key={i} x={x(t)} y={H - 8} textAnchor={i === 0 ? "start" : i === 4 ? "end" : "middle"} className="axis">
              {time(t)}
            </text>
          ))}
          {markers.map((mk) => (
            <g key={mk.label} className={`marker ${mk.tone}`}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(mk.value)} y2={y(mk.value)} />
              <text x={PAD.l + 6} y={y(mk.value) - 6}>
                {mk.label} {pctNum(mk.value, 1)}
              </text>
            </g>
          ))}
          <path d={area} fill={`url(#fill${uid})`} />
          {fair && <path d={fair} className="line fair" />}
          <path d={pool} className="line pool" filter={`url(#glow${uid})`} />

          {!h && (
            <g>
              <circle cx={x(lastP[0])} cy={y(lastP[1])} r={9} className="pulse" />
              <circle cx={x(lastP[0])} cy={y(lastP[1])} r={4} className="dot pool" />
            </g>
          )}
          <g className="tag pool">
            <rect x={W - PAD.r + 4} y={tagPool - 10} width={PAD.r - 6} height={20} rx={5} />
            <text x={W - PAD.r + 4 + (PAD.r - 6) / 2} y={tagPool + 4} textAnchor="middle">{pctNum(lastP[1], 1)}</text>
          </g>
          {tagFair !== null && lastFair !== null && (
            <g className="tag fair">
              <rect x={W - PAD.r + 4} y={tagFair - 10} width={PAD.r - 6} height={20} rx={5} />
              <text x={W - PAD.r + 4 + (PAD.r - 6) / 2} y={tagFair + 4} textAnchor="middle">{pctNum(lastFair, 1)}</text>
            </g>
          )}

          {h && (
            <g>
              <line x1={x(h[0])} x2={x(h[0])} y1={PAD.t} y2={H - PAD.b} className="cross" />
              <circle cx={x(h[0])} cy={y(h[1])} r={4.5} className="dot pool" />
              {h[2] !== null && <circle cx={x(h[0])} cy={y(h[2])} r={4.5} className="dot fair" />}
            </g>
          )}
        </svg>
        {h && (
          <div
            className="chart-tip xs"
            style={{ left: `${(x(h[0]) / W) * 100}%`, transform: x(h[0]) > W * 0.7 ? "translateX(-105%)" : "translateX(5%)" }}
          >
            <div className="muted">{time(h[0])}</div>
            <div className="yes num">Pool {pctNum(h[1], 1)}</div>
            {h[2] !== null && <div className="fair-c num">Fair {pctNum(h[2], 1)}</div>}
            {h[3] !== null && <div className="muted num">Spot ${h[3].toLocaleString("en-US", { maximumFractionDigits: 4 })}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
