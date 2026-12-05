/**
 * Minimal CoinGecko client. Every call returns the data plus an evidence
 * record (endpoint, params, fetch time) so the agent can show where each
 * number came from. The API key stays server-side and is never logged.
 */
import { cfg } from "./config";
import { sigmaFromPrices } from "./fair-price";

export interface Evidence {
  source: "coingecko";
  endpoint: string;
  params: Record<string, string>;
  fetchedAt: string;
}

const BASE = {
  pro: "https://pro-api.coingecko.com/api/v3",
  demo: "https://api.coingecko.com/api/v3",
};

async function get<T>(endpoint: string, params: Record<string, string>): Promise<{ data: T; evidence: Evidence }> {
  if (!cfg.coingeckoApiKey) throw new Error("COINGECKO_API_KEY is not set (see .env.example)");
  const url = new URL(BASE[cfg.coingeckoPlan] + endpoint);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const header = cfg.coingeckoPlan === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key";

  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers: { accept: "application/json", [header]: cfg.coingeckoApiKey } });
    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after") || 10) * 1000;
      await new Promise((r) => setTimeout(r, wait));
      continue;
    }
    if (!res.ok) throw new Error(`CoinGecko ${endpoint} -> HTTP ${res.status}`);
    return {
      data: (await res.json()) as T,
      evidence: { source: "coingecko", endpoint, params, fetchedAt: new Date().toISOString() },
    };
  }
  throw new Error(`CoinGecko ${endpoint} -> rate limited`);
}

/** Current USD price of a CoinGecko coin id. */
export async function getUsdPrice(coinId: string) {
  const { data, evidence } = await get<Record<string, { usd: number; last_updated_at: number }>>(
    "/simple/price",
    { ids: coinId, vs_currencies: "usd", include_last_updated_at: "true" },
  );
  const row = data[coinId];
  if (!row || !(row.usd > 0)) throw new Error(`no CoinGecko price for ${coinId}`);
  return { price: row.usd, updatedAt: row.last_updated_at, evidence };
}

/** USD price history. For 2–90 days CoinGecko returns hourly points. */
export async function getPriceHistory(coinId: string, days = 30) {
  const { data, evidence } = await get<{ prices: [number, number][] }>(`/coins/${coinId}/market_chart`, {
    vs_currency: "usd",
    days: String(days),
  });
  return { prices: data.prices, evidence };
}

/** USD prices in [from, to] (unix seconds). Used for resolution. */
/** Prices in [from, to]. `interval: "5m"` (paid plans) keeps 5-minute granularity for past ranges, which default to hourly. */
export async function getPriceRange(coinId: string, from: number, to: number, interval?: "5m" | "hourly") {
  const { data, evidence } = await get<{ prices: [number, number][] }>(`/coins/${coinId}/market_chart/range`, {
    vs_currency: "usd",
    from: String(from),
    to: String(to),
    ...(interval && { interval }),
  });
  return { prices: data.prices, evidence };
}

const sigmaCache = new Map<string, { sigma: number; at: number; evidence: Evidence }>();

/** Annualised volatility from 30 days of hourly prices, cached for an hour. */
export async function getSigma(coinId: string, floor = 0.3) {
  const hit = sigmaCache.get(coinId);
  if (hit && Date.now() - hit.at < 3600_000) return hit;
  const { prices, evidence } = await getPriceHistory(coinId, 30);
  if (prices.length < 24) throw new Error(`not enough history for ${coinId}`);
  // median spacing between points, in seconds
  const gaps = prices.slice(1).map((p, i) => (p[0] - prices[i][0]) / 1000).sort((a, b) => a - b);
  const interval = gaps[Math.floor(gaps.length / 2)];
  const sigma = sigmaFromPrices(
    prices.map((p) => p[1]),
    interval,
    floor,
  );
  const entry = { sigma, at: Date.now(), evidence };
  sigmaCache.set(coinId, entry);
  return entry;
}

export interface MarketRow {
  id: string;
  symbol: string;
  name: string;
  current_price: number;
  market_cap: number | null;
  total_volume: number | null;
  price_change_percentage_24h: number | null;
  market_cap_rank: number | null;
}

/** Top coins of a CoinGecko category by 24 h volume (e.g. "solana-ecosystem"). */
export async function getCategoryMarkets(category: string, perPage = 50) {
  const { data, evidence } = await get<MarketRow[]>("/coins/markets", {
    vs_currency: "usd",
    category,
    order: "volume_desc",
    per_page: String(perPage),
    page: "1",
  });
  return { rows: data, evidence };
}

/** Market rows for specific coin ids (used for core assets outside the screened category). */
export async function getMarketsByIds(ids: string[]) {
  const { data, evidence } = await get<MarketRow[]>("/coins/markets", { vs_currency: "usd", ids: ids.join(",") });
  return { rows: data, evidence };
}
