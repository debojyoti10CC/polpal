/**
 * Decision records: every autonomous action the agent takes (or declines to
 * take) is written down with the inputs it used, where each input came from,
 * the rule it applied and what it did. Nothing in a record is free text the
 * agent made up: every number is either fetched (with its CoinGecko evidence)
 * or read on-chain (with the account it came from), or computed from those by
 * the named formula.
 *
 * Records are appended to DATA_DIR/decisions.json (last 500 kept) and the
 * newest ones are published in the agent feed.
 */
import fs from "fs";
import path from "path";
import { cfg } from "./config";
import type { Evidence } from "./coingecko";

export type DecisionKind =
  | "screen" // scout ranked candidate assets
  | "create" // opened and listed a market
  | "skip" // declined to open a market, with the reason
  | "risk-tier" // chose listing risk parameters from data
  | "guard" // divergence guard tripped or cleared
  | "alert" // borrower guardian raised or changed an alert
  | "liquidate"
  | "resolve"
  | "write-off";

export interface DecisionInput {
  name: string;
  value: number | string;
  unit?: string;
  /** "coingecko" inputs carry the endpoint + params + fetch time; "chain" inputs carry the account. */
  source: { kind: "coingecko"; endpoint: string; params?: Record<string, string>; fetchedAt: string } | { kind: "chain"; account: string } | { kind: "computed"; formula: string };
}

export interface Decision {
  id: string;
  ts: number;
  kind: DecisionKind;
  /** pm-AMM market, loan or asset the decision is about. */
  subject: string;
  title: string;
  inputs: DecisionInput[];
  rule: string;
  outcome: string;
  sig?: string;
  /** Extra structured data for the UI (e.g. the candidate table of a screen). */
  data?: unknown;
}

const FILE = path.join(cfg.dataDir, "decisions.json");
const MAX = 500;
let cache: Decision[] | null = null;

function load(): Decision[] {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    cache = [];
  }
  return cache!;
}

export function recordDecision(d: Omit<Decision, "id" | "ts">): Decision {
  const all = load();
  const ts = Math.floor(Date.now() / 1000);
  const rec: Decision = { id: `${ts.toString(36)}-${Math.random().toString(36).slice(2, 7)}`, ts, ...d };
  all.push(rec);
  if (all.length > MAX) all.splice(0, all.length - MAX);
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(all));
  } catch {
    /* decisions are best-effort; the action itself already happened */
  }
  return rec;
}

export const recentDecisions = (n = 60) => load().slice(-n);
export const decisionsFor = (subject: string) => load().filter((d) => d.subject === subject);

/** Input helpers. */
export const cg = (name: string, value: number | string, ev: Evidence, unit?: string): DecisionInput => ({
  name,
  value,
  unit,
  source: { kind: "coingecko", endpoint: ev.endpoint, params: ev.params, fetchedAt: ev.fetchedAt },
});
export const chain = (name: string, value: number | string, account: string, unit?: string): DecisionInput => ({
  name,
  value,
  unit,
  source: { kind: "chain", account },
});
export const computed = (name: string, value: number | string, formula: string, unit?: string): DecisionInput => ({
  name,
  value,
  unit,
  source: { kind: "computed", formula },
});
