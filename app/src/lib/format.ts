export const usdc = (micro: bigint, dp = 2) =>
  (Number(micro) / 1e6).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });

export const tokens = usdc;

/** 6-dp price (1_000_000 = 1.0) as a percentage. */
export const pct = (micro: bigint | number, dp = 1) => `${((Number(micro) / 1e6) * 100).toFixed(dp)}%`;
export const pctNum = (x: number, dp = 1) => `${(x * 100).toFixed(dp)}%`;
export const bps = (b: number, dp = 0) => `${(b / 100).toFixed(dp)}%`;

export const short = (a: { toBase58(): string } | string, n = 4) => {
  const s = typeof a === "string" ? a : a.toBase58();
  return `${s.slice(0, n)}…${s.slice(-n)}`;
};

export function duration(secs: number) {
  if (secs <= 0) return "0m";
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export const ago = (secs: number) => (secs < 60 ? `${secs}s ago` : `${duration(secs)} ago`);

export const dateTime = (ts: number) =>
  new Date(ts * 1000).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });

export const healthText = (h: number) => (h === Infinity ? "∞" : h > 99 ? ">99" : h.toFixed(2));

/** Health colour token: >=1.5 healthy, >=1.1 watch, below that at risk. */
export const healthTone = (h: number) => (h >= 1.5 ? "yes" : h >= 1.1 ? "warn" : "no");
