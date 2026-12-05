import { RestrictedCreditPanel } from "../components/RestrictedCreditPanel";
import type { SwapDirection } from "@pm-amm/sdk";
import { useEffect, useMemo, useState } from "react";
import { PriceChart, type ChartMarker } from "../components/PriceChart";
import { AgentAvatar, DecisionCard, GuardianCard } from "../components/agent";
import { Coin, GuardBadges, StatusBadge, timeLeft } from "../components/market";
import { AmountInput, Button, Empty, HealthBar, ProbBar, Segmented, Skeleton, useToast } from "../components/ui";
import {
  airdropSol,
  borrowIx,
  claimFaucet,
  explainError,
  depositCollateralIx,
  repayIx,
  swapIx,
  toMicro,
  withdrawCollateralIx,
  type MarketRef,
} from "../lib/client";
import { config, explorerAddr } from "../lib/config";
import { useData, type LoanView, type MarketView } from "../lib/data";
import { ago, bps, dateTime, healthText, pct, pctNum, short, usdc } from "../lib/format";
import { quoteSwap } from "../lib/pm-amm-helpers";
import { BPS, PRICE_ONE, SIDE_NO, SIDE_YES, collateralPrice } from "../lib/risk";
import { useAction } from "../lib/useAction";
import { useWallet } from "../lib/wallet";

type Tab = "trade" | "borrow" | "manage";
type Side = "yes" | "no";

const human = (micro: bigint) => Number(micro) / 1e6;
const sideNum = (s: Side) => (s === "yes" ? SIDE_YES : SIDE_NO);
const sideName = (n: number) => (n === SIDE_YES ? "YES" : "NO");

/** Up-right arrow on a 9×9 pixel grid: thick corner bracket plus a 2-px diagonal. */
const ARROW_PX: [number, number][] = (() => {
  const px = new Set<string>();
  for (let c = 3; c <= 8; c++) for (const r of [0, 1]) px.add(`${r},${c}`);
  for (let r = 0; r <= 5; r++) for (const c of [7, 8]) px.add(`${r},${c}`);
  for (let k = 0; k <= 7; k++) {
    px.add(`${1 + k},${7 - k}`);
    if (6 - k >= 0) px.add(`${1 + k},${6 - k}`);
  }
  return [...px].map((k) => k.split(",").map(Number) as [number, number]);
})();

function PixelArrow({ down }: { down?: boolean }) {
  return (
    <svg className="px-arrow" viewBox="0 0 9 9" shapeRendering="crispEdges" fill="currentColor" aria-hidden="true">
      {ARROW_PX.map(([r, c]) => (
        <rect key={`${r}-${c}`} x={c + 0.08} y={(down ? 8 - r : r) + 0.08} width="0.84" height="0.84" />
      ))}
    </svg>
  );
}

const METER_CELLS = 20;

export function MarketPage({ id }: { id: string }) {
  const { markets, loading, user, agent } = useData();
  const m = markets.find((x) => x.pmMarket.toBase58() === id);
  const [tab, setTab] = useState<Tab>("borrow");
  const [side, setSide] = useState<Side>("yes");

  if (!m) {
    return loading ? (
      <div className="stack">
        <Skeleton h={28} w="60%" />
        <Skeleton h={240} />
      </div>
    ) : (
      <Empty
        icon="search"
        title="Market not found"
        action={
          <a className="btn" href="#/markets">
            Browse markets
          </a>
        }
      >
        <span className="small">This market is not listed on Rugo Markets, or it was created on another cluster.</span>
      </Empty>
    );
  }

  const loans = user?.loans.filter((l) => l.market.listed.equals(m.listed)) ?? [];
  const loan = loans.find((l) => l.side === sideNum(side)) ?? null;
  const meta = agent?.markets[m.pmMarket.toBase58()];
  const pmKey = m.pmMarket.toBase58();
  const memo = (agent?.decisions ?? []).filter((d) => d.subject === pmKey).reverse().slice(0, 6);
  const mine = new Set((user?.loans ?? []).map((l) => l.address.toBase58()));
  const myAlerts = (agent?.guardian ?? []).filter((a) => mine.has(a.loan));
  const ref: MarketRef = { pmMarket: m.pmMarket, listed: m.listed, pm: m.pm };
  const markers: ChartMarker[] = loans
    .filter((l) => l.liqYesPrice !== null)
    .map((l) => ({ value: Number(l.liqYesPrice) / 1e6, label: `${sideName(l.side)} loan liquidation`, tone: "no" as const }));
  if (m.fairPrice > 0n) markers.push({ value: Number(m.fairPrice) / 1e6, label: "Fair", tone: "muted" });
  const strike = meta?.strike;
  const odds = (s: Side) => (s === "yes" ? m.state.price : 1 - m.state.price);

  const tabs: { id: Tab; label: string }[] = [
    { id: "trade", label: "Trade" },
    { id: "borrow", label: "Credit" },
    { id: "manage", label: "Legacy repay" },
  ];

  return (
    <>
      <header className="market-head">
        <Coin name={m.name} large />
        <div className="stack" style={{ gap: "var(--space-2)", flex: 1 }}>
          <h1 className="break">{m.name}</h1>
          <div className="row">
            <StatusBadge m={m} />
            <GuardBadges m={m} />
            <span className="badge plain">{timeLeft(m)}</span>
            <span className="xs muted">
              Ends {dateTime(m.endTs)} ·{" "}
              <a href={`${config.pmAmmAppUrl}/market/${m.pm.marketId.toString()}`} target="_blank" rel="noreferrer">
                pm-AMM
              </a>{" "}
              ·{" "}
              <a href={explorerAddr(m.listed.toBase58())} target="_blank" rel="noreferrer">
                listing {short(m.listed)}
              </a>
            </span>
          </div>
        </div>
      </header>

      <div className="market-layout">
        <div className="stack" style={{ gap: "var(--space-5)" }}>
          <section className="card stack" aria-labelledby="chart-h" style={{ gap: "var(--space-5)" }}>
            <div className="market-odds">
              <span className="big yes">{pctNum(m.state.price)}</span>
              <span className="muted">chance YES</span>
              {m.fairPrice > 0n && (
                <span className="small muted" style={{ marginLeft: "auto" }}>
                  CoinGecko fair <span className="num brand-text">{pct(m.fairPrice)}</span>
                </span>
              )}
            </div>
            <h3 id="chart-h" className="sr-only">
              Price history
            </h3>
            <PriceChart m={m} markers={markers} />
          </section>
          <PricePanel m={m} />
          {meta && (
            <section className="card stack" aria-labelledby="agent-h">
              <div className="row" style={{ gap: "var(--space-6)", flexWrap: "nowrap" }}>
                <AgentAvatar size={28} />
                <h3 id="agent-h" style={{ flex: 1 }}>
                  Agent memo
                </h3>
                {meta.tier && <span className="badge brand">Tier {meta.tier.tier}</span>}
                {meta.group && <span className="badge plain">{meta.group}</span>}
              </div>
              <dl className="kv">
                <dt>Asset (CoinGecko id)</dt>
                <dd>{meta.coingeckoId}</dd>
                <dt>Strike</dt>
                <dd>${meta.strike.toLocaleString("en-US")}</dd>
                {meta.spot !== undefined && (
                  <>
                    <dt>Spot now</dt>
                    <dd>${meta.spot.toLocaleString("en-US", { maximumFractionDigits: 4 })}</dd>
                  </>
                )}
                <dt>30-day volatility (annualized)</dt>
                <dd>{pctNum(meta.sigma, 0)}</dd>
                {meta.openingFairPrice !== undefined && (
                  <>
                    <dt>Opening fair price</dt>
                    <dd>{pctNum(meta.openingFairPrice)}</dd>
                  </>
                )}
                {meta.tier && (
                  <>
                    <dt>Risk limits</dt>
                    <dd>
                      Max LTV {bps(meta.tier.maxLtvBps)} · liquidation {bps(meta.tier.liqThresholdBps)} · ceiling $
                      {meta.tier.ceiling.toLocaleString("en-US")}
                    </dd>
                    <dt>Why this tier</dt>
                    <dd className="break">{meta.tier.reason}</dd>
                  </>
                )}
              </dl>
              {memo.length > 0 && (
                <div className="decisions">
                  {memo.map((d) => (
                    <DecisionCard key={d.id} d={d} />
                  ))}
                </div>
              )}
              {myAlerts.map((a) => (
                <GuardianCard key={a.loan} a={a} showOwner={false} />
              ))}
            </section>
          )}
          <RiskPanel m={m} />
        </div>

        <aside className="stack" style={{ gap: "var(--space-5)" }}>
          <section className="card stack action-panel" aria-label="Actions">
            <div
              className="tabs"
              role="tablist"
              aria-label="Market actions"
              onKeyDown={(e) => {
                const i = tabs.findIndex((t) => t.id === tab);
                if (e.key === "ArrowRight") setTab(tabs[(i + 1) % tabs.length].id);
                if (e.key === "ArrowLeft") setTab(tabs[(i + tabs.length - 1) % tabs.length].id);
              }}
            >
              {tabs.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  id={`tab-${t.id}`}
                  aria-selected={tab === t.id}
                  aria-controls={`panel-${t.id}`}
                  tabIndex={tab === t.id ? 0 : -1}
                  onClick={() => setTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="oc-grid" role="radiogroup" aria-label="Outcome side">
              {(["yes", "no"] as Side[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  className={`oc ${s}`}
                  aria-checked={side === s}
                  onClick={() => setSide(s)}
                  onKeyDown={(e) => {
                    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
                      e.preventDefault();
                      setSide(side === "yes" ? "no" : "yes");
                    }
                  }}
                  tabIndex={side === s ? 0 : -1}
                >
                  <span className="oc-top">
                    <PixelArrow down={s === "no"} />
                    <span className="num oc-price">{(odds(s) * 100).toFixed(1)}¢</span>
                  </span>
                  <span className="oc-name">{s === "yes" ? "Yes" : "No"}</span>
                  <span className="oc-sub">
                    {strike !== undefined
                      ? `${s === "yes" ? "Ends above" : "Ends below"} $${strike.toLocaleString("en-US")}`
                      : s === "yes"
                        ? "Event happens"
                        : "Event does not happen"}
                  </span>
                  <span className="oc-meter" aria-hidden="true">
                    {Array.from({ length: METER_CELLS }, (_, i) => (
                      <i key={i} className={i < Math.round(odds(s) * METER_CELLS) ? "on" : undefined} />
                    ))}
                  </span>
                </button>
              ))}
            </div>
            <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="stack">
              {tab === "trade" && <TradeForm m={m} mref={ref} side={side} />}
              {tab === "borrow" && <RestrictedCreditPanel m={m} side={sideNum(side)} />}
              {tab === "manage" && <ManageForm m={m} mref={ref} side={side} loan={loan} />}
            </div>
          </section>
          <PositionPanel m={m} loans={loans} />
        </aside>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- panels

function PricePanel({ m }: { m: MarketView }) {
  const now = Math.floor(Date.now() / 1000);
  return (
    <section className="card stack" aria-labelledby="price-h">
      <div className="spread">
        <h3 id="price-h">Prices</h3>
        <span className="xs muted">{m.priceTs ? `oracle push ${ago(now - m.priceTs)}` : "no oracle push yet"}</span>
      </div>
      <ProbBar yes={m.state.price} label="Pool YES probability" />
      <div className="price-compare">
        <div className="stat">
          <span className="label">Pool price (pm-AMM)</span>
          <span className="value yes">{pctNum(m.state.price)}</span>
          <span className="sub">live</span>
        </div>
        <div className="stat">
          <span className="label">Moving average</span>
          <span className="value">{m.yesEma > 0n ? pct(m.yesEma) : "—"}</span>
          <span className="sub">EMA α {bps(m.params.emaAlphaBps)}</span>
        </div>
        <div className="stat">
          <span className="label">CoinGecko fair value</span>
          <span className="value">{m.fairPrice > 0n ? pct(m.fairPrice) : "—"}</span>
          <span className={`sub ${m.divergenceBlocked ? "no" : ""}`}>
            gap at last push {bps(m.divergenceBps, 1)} / limit {bps(m.params.maxDivergenceBps)}
          </span>
        </div>
      </div>
    </section>
  );
}

function RiskPanel({ m }: { m: MarketView }) {
  const cutoff = m.endTs - m.params.borrowCutoffSecs;
  return (
    <section className="card stack" aria-labelledby="risk-h">
      <h3 id="risk-h">Risk parameters</h3>
      <dl className="kv">
        <dt>Max LTV (now / base)</dt>
        <dd>
          {bps(m.effectiveLtvBps)} / {bps(m.params.maxLtvBps)}
        </dd>
        <dt>Liquidation threshold</dt>
        <dd>{bps(m.params.liqThresholdBps)}</dd>
        <dt>Liquidation bonus</dt>
        <dd>{bps(m.params.liqBonusBps)}</dd>
        <dt>Debt used / ceiling</dt>
        <dd>
          ${usdc(m.debt)} / ${usdc(m.debtCeiling, 0)}
        </dd>
        <dt>LTV ramp starts</dt>
        <dd>{dateTime(cutoff - m.params.ltvRampSecs)}</dd>
        <dt>Borrow cutoff</dt>
        <dd>{dateTime(cutoff)}</dd>
        <dt>Forced close from</dt>
        <dd>{dateTime(m.endTs - m.params.closeBufferSecs)}</dd>
      </dl>
    </section>
  );
}

function PositionPanel({ m, loans }: { m: MarketView; loans: LoanView[] }) {
  const { user } = useData();
  const { wallet } = useWallet();
  if (!wallet) return null;
  const yesBal = user?.tokens.get(m.pm.yesMint.toBase58()) ?? 0n;
  const noBal = user?.tokens.get(m.pm.noMint.toBase58()) ?? 0n;
  return (
    <section className="card stack" aria-labelledby="pos-h">
      <h3 id="pos-h">Your position</h3>
      <dl className="kv">
        <dt>Wallet YES</dt>
        <dd className="yes">{usdc(yesBal)}</dd>
        <dt>Wallet NO</dt>
        <dd className="no">{usdc(noBal)}</dd>
        <dt>Wallet mUSDC</dt>
        <dd>{usdc(user?.usdc ?? 0n)}</dd>
      </dl>
      {loans.length === 0 ? (
        <p className="small muted">No loan on this market yet.</p>
      ) : (
        loans.map((l) => <LoanSummary key={l.address.toBase58()} l={l} />)
      )}
    </section>
  );
}

export function LoanSummary({ l }: { l: LoanView }) {
  return (
    <div className="card raised stack" style={{ padding: "var(--space-5)" }}>
      <div className="spread">
        <span className={`badge ${l.side === SIDE_YES ? "yes" : "no"}`}>{sideName(l.side)} loan</span>
        {l.health.liquidatable && <span className="badge no">Liquidatable</span>}
      </div>
      <dl className="kv">
        <dt>Collateral</dt>
        <dd>
          {usdc(l.collateral)} {sideName(l.side)}
        </dd>
        <dt>Collateral value</dt>
        <dd>${usdc(l.health.value)}</dd>
        <dt>Debt</dt>
        <dd>${usdc(l.health.debt)}</dd>
        <dt>Borrow limit</dt>
        <dd>${usdc(l.health.maxDebt)}</dd>
        {l.liqYesPrice !== null && (
          <>
            <dt>Liquidated if YES {l.side === SIDE_YES ? "≤" : "≥"}</dt>
            <dd>{pct(l.liqYesPrice)}</dd>
          </>
        )}
      </dl>
      {l.health.debt > 0n && <HealthBar health={l.health.health} />}
    </div>
  );
}

// ----------------------------------------------------------------- forms

function TradeForm({ m, mref, side }: { m: MarketView; mref: MarketRef; side: Side }) {
  const { user } = useData();
  const { wallet } = useWallet();
  const { run, pending } = useAction();
  const [mode, setMode] = useState<"buy" | "sell">("buy");
  const [amount, setAmount] = useState("");
  const tradable = !m.state.resolved && !m.state.expired;
  const S = side.toUpperCase();
  const mint = side === "yes" ? m.pm.yesMint : m.pm.noMint;
  const tokenBal = user?.tokens.get(mint.toBase58()) ?? 0n;
  const balance = mode === "buy" ? user?.usdc ?? 0n : tokenBal;
  const raw = toMicro(amount);
  const direction = (mode === "buy" ? `usdcTo${side === "yes" ? "Yes" : "No"}` : `${side}ToUsdc`) as SwapDirection;
  const quote = useMemo(() => {
    if (!tradable || raw === 0n) return null;
    try {
      return quoteSwap(m.pm, direction, Number(raw));
    } catch {
      return null;
    }
  }, [m.pm, direction, raw, tradable]);
  const err = raw > balance && wallet ? `Not enough ${mode === "buy" ? "mUSDC" : S}.` : null;

  return (
    <>
      <Segmented
        label="Buy or sell"
        value={mode}
        onChange={(v) => (setMode(v), setAmount(""))}
        options={[
          { value: "buy", label: "Buy" },
          { value: "sell", label: "Sell" },
        ]}
      />
      <AmountInput
        label={mode === "buy" ? "You pay" : "You sell"}
        unit={mode === "buy" ? "mUSDC" : S}
        value={amount}
        onChange={setAmount}
        max={wallet ? human(balance) : undefined}
        maxLabel="Balance"
        presets={mode === "buy" ? [10, 50, 100, 250] : undefined}
        error={err}
        disabled={!tradable}
      />
      {quote && (
        <dl className="kv">
          <dt>You receive (est.)</dt>
          <dd>
            {usdc(BigInt(quote.out))} {mode === "buy" ? S : "mUSDC"}
          </dd>
          <dt>Average price</dt>
          <dd>{mode === "buy" ? (Number(raw) / Math.max(quote.out, 1)).toFixed(3) : quote.avgPrice.toFixed(3)} mUSDC</dd>
          <dt>Fee (2%)</dt>
          <dd>{usdc(BigInt(quote.fee))} mUSDC</dd>
          <dt>Slippage tolerance</dt>
          <dd>1%</dd>
        </dl>
      )}
      {!tradable && <div className="notice">Trading is closed: the market has ended.</div>}
      <Button
        variant={side === "yes" ? "yes" : "no"}
        block
        disabled={!wallet || !quote || !!err}
        loading={pending === "trade"}
        onClick={async () => {
          const ok = await run(
            "trade",
            mode === "buy" ? `Bought ${S} for ${amount} mUSDC.` : `Sold ${amount} ${S}.`,
            async () => (await swapIx(wallet!.publicKey, mref, direction, raw)).ixs,
            1_000_000, // pm-AMM swaps solve the curve on-chain: ~350k+ CU
          );
          if (ok) setAmount("");
        }}
      >
        {!wallet ? "Connect a wallet to trade" : `${mode === "buy" ? "Buy" : "Sell"} ${S}`}
      </Button>
    </>
  );
}

/** Health, value and limits after adding `addCollateral` and borrowing `addDebt`. */
function project(m: MarketView, side: number, loan: LoanView | null, addCollateral: bigint, addDebt: bigint) {
  const price = (() => {
    try {
      return collateralPrice(
        { yesPrice: m.yesPrice, yesEma: m.yesEma, fairPrice: m.fairPrice },
        { resolved: m.pm.resolved, winningSide: m.pm.winningSide },
        side,
      );
    } catch {
      return 0n;
    }
  })();
  const collateral = (loan?.collateral ?? 0n) + addCollateral;
  const debt = (loan?.health.debt ?? 0n) + addDebt;
  const value = (collateral * price) / PRICE_ONE;
  const maxDebt = (value * BigInt(m.effectiveLtvBps)) / BPS;
  const liqValue = (value * BigInt(m.params.liqThresholdBps)) / BPS;
  const health = debt === 0n ? Infinity : Number(liqValue) / Number(debt);
  return { price, collateral, debt, value, maxDebt, health, available: maxDebt > debt ? maxDebt - debt : 0n };
}

function BorrowForm({
  m,
  mref,
  side,
  loan,
  initialLock = "",
}: {
  m: MarketView;
  mref: MarketRef;
  side: Side;
  loan: LoanView | null;
  initialLock?: string;
}) {
  const { user, pool } = useData();
  const { wallet } = useWallet();
  const { run, pending } = useAction();
  const [lock, setLock] = useState(initialLock);
  useEffect(() => setLock(initialLock), [initialLock]);
  const [borrow, setBorrow] = useState("");
  const n = sideNum(side);
  const S = side.toUpperCase();
  const mint = side === "yes" ? m.pm.yesMint : m.pm.noMint;
  const tokenBal = user?.tokens.get(mint.toBase58()) ?? 0n;
  const lockRaw = toMicro(lock);
  const borrowRaw = toMicro(borrow);

  const after = project(m, n, loan, lockRaw, 0n);
  const cash = pool?.cash ?? 0n;
  const ceilingLeft = m.debtCeiling > m.debt ? m.debtCeiling - m.debt : 0n;
  const borrowMax = [after.available, cash, ceilingLeft].reduce((a, b) => (a < b ? a : b));
  const final = project(m, n, loan, lockRaw, borrowRaw);

  const blocked =
    m.status === "borrow-closed" || m.status === "closing" || m.status === "expired" || m.status === "resolved" || m.paused
      ? "Borrowing is closed for this market. You can still repay and withdraw."
      : m.divergenceBlocked
        ? `Divergence guard: pool price ${pctNum(m.state.price)} vs CoinGecko fair ${pct(m.fairPrice)}. New borrows pause until they converge.`
        : m.stale
          ? "Waiting for a fresh oracle price from the keeper."
          : null;

  const lockErr = lockRaw > tokenBal && wallet ? `You hold ${usdc(tokenBal)} ${S}. Buy more in the Trade tab.` : null;
  const borrowErr = borrowRaw > 0n && borrowRaw > borrowMax ? `Max you can borrow now is ${usdc(borrowMax)} mUSDC.` : null;
  const nothing = lockRaw === 0n && borrowRaw === 0n;

  return (
    <>
      {blocked && <div className="notice warn">{blocked}</div>}
      <AmountInput
        label={`Lock ${S} as collateral`}
        unit={S}
        value={lock}
        onChange={setLock}
        max={wallet ? human(tokenBal) : undefined}
        maxLabel="In wallet"
        error={lockErr}
        hint={`Valued at ${after.price > 0n ? pct(after.price) : "—"} per token (conservative price).`}
      />
      <AmountInput
        label="Borrow"
        unit="mUSDC"
        value={borrow}
        onChange={setBorrow}
        max={wallet && !blocked ? human(borrowMax) : undefined}
        maxLabel="Available"
        error={borrowErr}
        disabled={!!blocked}
        hint={`Max LTV ${bps(m.effectiveLtvBps)} · pool cash $${usdc(cash)}`}
      />
      <dl className="kv">
        <dt>Collateral after</dt>
        <dd>
          {usdc(final.collateral)} {S} (${usdc(final.value)})
        </dd>
        <dt>Debt after</dt>
        <dd>${usdc(final.debt)}</dd>
        <dt>Health after</dt>
        <dd className={final.health < 1.1 ? "no" : final.health < 1.5 ? "warn" : "yes"}>{healthText(final.health)}</dd>
        <dt>Borrow APR</dt>
        <dd>{pool ? pctNum(pool.borrowApr, 2) : "—"}</dd>
      </dl>
      <Button
        variant="primary"
        block
        disabled={!wallet || nothing || !!lockErr || !!borrowErr || (borrowRaw > 0n && !!blocked)}
        loading={pending === "borrow"}
        onClick={async () => {
          const owner = wallet!.publicKey;
          const msg =
            lockRaw > 0n && borrowRaw > 0n
              ? `Locked ${lock} ${S} and borrowed ${borrow} mUSDC.`
              : lockRaw > 0n
                ? `Locked ${lock} ${S} as collateral.`
                : `Borrowed ${borrow} mUSDC.`;
          const ok = await run("borrow", msg, async () => [
            ...(lockRaw > 0n ? [await depositCollateralIx(owner, mref, n, lockRaw)] : []),
            ...(borrowRaw > 0n ? await borrowIx(owner, mref, n, borrowRaw, pool!.vault) : []),
          ]);
          if (ok) (setLock(""), setBorrow(""));
        }}
      >
        {!wallet
          ? "Connect a wallet to borrow"
          : lockRaw > 0n && borrowRaw > 0n
            ? "Lock collateral and borrow"
            : lockRaw > 0n
              ? "Lock collateral"
              : "Borrow"}
      </Button>
      <p className="xs muted">Liquidated below health 1.0. All loans close near expiry.</p>
    </>
  );
}

// ---------------------------------------------------------- guided borrow

const STEPS = ["Get tokens", "Lock collateral", "Borrow mUSDC"] as const;

/**
 * Borrow in three steps: buy YES/NO with mUSDC, lock them, borrow. Progress is
 * derived from chain state, so the guide picks up where the user left off.
 */
function BorrowGuide({ m, mref, side, loan }: { m: MarketView; mref: MarketRef; side: Side; loan: LoanView | null }) {
  const { user } = useData();
  const { wallet } = useWallet();
  const S = side.toUpperCase();
  const mint = side === "yes" ? m.pm.yesMint : m.pm.noMint;
  const tokenBal = user?.tokens.get(mint.toBase58()) ?? 0n;
  const locked = loan?.collateral ?? 0n;
  const debt = loan?.health.debt ?? 0n;
  const done = [tokenBal > 0n || locked > 0n, locked > 0n, debt > 0n];
  const current = done.findIndex((d) => !d);
  const [view, setView] = useState<number | null>(null);
  const step = view ?? (current === -1 ? 3 : current);
  useEffect(() => setView(null), [current, side]);

  return (
    <>
      <ol className="stepper" aria-label="Borrow steps">
        {STEPS.map((t, i) => (
          <li key={t} data-state={done[i] ? "done" : i === step ? "current" : "todo"}>
            <button type="button" onClick={() => setView(i === 0 ? 0 : 1)} aria-current={i === step ? "step" : undefined}>
              <span className="dot num">{done[i] ? "✓" : i + 1}</span>
              <span>{t.replace("tokens", `${S} tokens`)}</span>
            </button>
          </li>
        ))}
      </ol>
      {!wallet ? (
        <div className="notice">
          Connect a wallet (top right) to start. A browser burner wallet works, and the wallet menu gives you free test
          mUSDC and devnet SOL.
        </div>
      ) : step === 0 ? (
        <BuyStep m={m} mref={mref} side={side} />
      ) : step === 3 ? (
        <div className="stack">
          <div className="notice success">
            <strong>Loan open.</strong> You borrowed ${usdc(debt)} against {usdc(locked)} {S}. Keep health above 1.0; the
            agent liquidates loans below it.
          </div>
          {loan && <HealthBar health={loan.health.health} />}
          <div className="row">
            <Button size="small" onClick={() => setView(1)}>
              Borrow more
            </Button>
            <a className="btn small ghost" href="#/portfolio">
              View portfolio
            </a>
          </div>
        </div>
      ) : (
        <BorrowForm
          m={m}
          mref={mref}
          side={side}
          loan={loan}
          initialLock={tokenBal > 0n && locked === 0n ? String(Number(tokenBal) / 1e6) : ""}
        />
      )}
    </>
  );
}

function BuyStep({ m, mref, side }: { m: MarketView; mref: MarketRef; side: Side }) {
  const { user, refresh } = useData();
  const { wallet } = useWallet();
  const { run, pending } = useAction();
  const toast = useToast();
  const [amount, setAmount] = useState("50");
  const [funding, setFunding] = useState<"usdc" | "sol" | null>(null);
  const S = side.toUpperCase();
  const raw = toMicro(amount);
  const bal = user?.usdc ?? 0n;
  const tradable = !m.state.resolved && !m.state.expired;
  const direction = (side === "yes" ? "usdcToYes" : "usdcToNo") as SwapDirection;
  const quote = useMemo(() => {
    if (!tradable || raw === 0n) return null;
    try {
      return quoteSwap(m.pm, direction, Number(raw));
    } catch {
      return null;
    }
  }, [m.pm, direction, raw, tradable]);
  const est = quote ? project(m, sideNum(side), null, BigInt(quote.out), 0n) : null;

  if (!tradable) return <div className="notice">This market has ended, so there are no tokens to buy.</div>;

  const needSol = (user?.sol ?? 0) < 0.005;
  if (bal === 0n || needSol) {
    const fund = async (kind: "usdc" | "sol") => {
      setFunding(kind);
      try {
        if (kind === "usdc") {
          const r = await claimFaucet(wallet!.publicKey);
          toast({ tone: "success", text: `Received ${r.amount ?? 1000} mUSDC${r.sol ? ` and ${r.sol} SOL` : ""}.`, sig: r.signature });
        } else {
          const [sig, sol] = await airdropSol(wallet!.publicKey);
          toast({ tone: "success", text: `Received ${sol} devnet SOL for fees.`, sig });
        }
        await refresh();
      } catch (e) {
        toast({ tone: "error", text: explainError(e) });
      } finally {
        setFunding(null);
      }
    };
    return (
      <div className="stack">
        <p className="small">Get free test funds first.</p>
        <ul className="checklist">
          <li data-state={needSol ? "current" : "done"}>
            <span className="dot num">{needSol ? "a" : "✓"}</span>
            <span className="small" style={{ flex: 1 }}>
              Devnet SOL for fees
            </span>
            {needSol && (
              <Button size="small" variant="primary" disabled={funding !== null} loading={funding === "sol"} onClick={() => fund("sol")}>
                Get SOL
              </Button>
            )}
          </li>
          <li data-state={bal === 0n ? "current" : "done"}>
            <span className="dot num">{bal === 0n ? "b" : "✓"}</span>
            <span className="small" style={{ flex: 1 }}>
              1,000 test mUSDC
            </span>
            {bal === 0n && (
              <Button size="small" variant="primary" disabled={funding !== null} loading={funding === "usdc"} onClick={() => fund("usdc")}>
                Claim mUSDC
              </Button>
            )}
          </li>
        </ul>
      </div>
    );
  }

  const err = raw > bal ? "Not enough mUSDC." : null;
  return (
    <>
      <p className="small muted">Buy {S} tokens to use as collateral.</p>
      <AmountInput
        label="Spend"
        unit="mUSDC"
        value={amount}
        onChange={setAmount}
        max={human(bal)}
        maxLabel="Balance"
        presets={[10, 50, 100, 250]}
        error={err}
      />
      {quote && est && (
        <dl className="kv">
          <dt>You get (est.)</dt>
          <dd>
            {usdc(BigInt(quote.out))} {S}
          </dd>
          <dt>Then you can borrow up to</dt>
          <dd className="yes">${usdc(est.maxDebt)}</dd>
        </dl>
      )}
      <Button
        variant={side === "yes" ? "yes" : "no"}
        block
        disabled={!quote || !!err}
        loading={pending === "buy"}
        onClick={() =>
          run("buy", `Bought ${S} for ${amount} mUSDC. Next: lock them as collateral.`, async () => (await swapIx(wallet!.publicKey, mref, direction, raw)).ixs, 1_000_000)
        }
      >
        Buy {S}
      </Button>
    </>
  );
}

function ManageForm({ m, mref, side, loan }: { m: MarketView; mref: MarketRef; side: Side; loan: LoanView | null }) {
  const { user, pool } = useData();
  const { wallet } = useWallet();
  const { run, pending } = useAction();
  const [repay, setRepay] = useState("");
  const [withdraw, setWithdraw] = useState("");
  const S = side.toUpperCase();
  const n = sideNum(side);

  if (!wallet) return <p className="small muted">Connect a wallet to manage a loan.</p>;
  if (!loan) return <p className="small muted">You have no {S} loan on this market.</p>;

  const debt = loan.health.debt;
  const repayRaw = toMicro(repay);
  const repayMax = debt < (user?.usdc ?? 0n) ? debt : user?.usdc ?? 0n;
  const repayErr = repayRaw > (user?.usdc ?? 0n) ? "Not enough mUSDC in wallet." : null;

  // Withdrawable: everything when debt-free; otherwise keep enough to stay within max LTV.
  const proj = project(m, n, loan, 0n, 0n);
  let withdrawMax = loan.collateral;
  if (debt > 0n) {
    const needValue = m.effectiveLtvBps > 0 ? (debt * BPS) / BigInt(m.effectiveLtvBps) : proj.value + 1n;
    const needTokens = proj.price > 0n ? (needValue * PRICE_ONE + proj.price - 1n) / proj.price : loan.collateral;
    withdrawMax = loan.collateral > needTokens ? loan.collateral - needTokens : 0n;
  }
  const withdrawRaw = toMicro(withdraw);
  const withdrawErr = withdrawRaw > withdrawMax ? `Max withdrawable now is ${usdc(withdrawMax)} ${S}.` : null;
  const guard = debt > 0n && m.divergenceBlocked;

  return (
    <>
      <LoanSummary l={loan} />
      <AmountInput
        label="Repay"
        unit="mUSDC"
        value={repay}
        onChange={setRepay}
        max={human(repayMax)}
        maxLabel="Owed"
        error={repayErr}
        disabled={debt === 0n}
        hint={debt === 0n ? "No debt to repay." : undefined}
      />
      <div className="row">
        <Button
          disabled={repayRaw === 0n || !!repayErr}
          loading={pending === "repay"}
          onClick={async () => {
            const ok = await run("repay", `Repaid ${repay} mUSDC.`, async () => [
              await repayIx(wallet.publicKey, m.listed, loan.address, repayRaw, pool!.vault),
            ]);
            if (ok) setRepay("");
          }}
        >
          Repay amount
        </Button>
        <Button
          variant="primary"
          disabled={debt === 0n || (user?.usdc ?? 0n) < debt + 10_000n}
          loading={pending === "repay-all"}
          onClick={() =>
            run("repay-all", "Debt repaid in full.", async () => [
              await repayIx(wallet.publicKey, m.listed, loan.address, null, pool!.vault),
            ])
          }
        >
          Repay all (${usdc(debt)})
        </Button>
      </div>
      <hr style={{ border: 0, borderTop: "1px solid var(--color-border-strong)", width: "100%" }} />
      {guard && <div className="notice warn">Divergence guard is on: withdrawals with open debt are paused.</div>}
      <AmountInput
        label={`Withdraw ${S} collateral`}
        unit={S}
        value={withdraw}
        onChange={setWithdraw}
        max={human(withdrawMax)}
        maxLabel="Withdrawable"
        error={withdrawErr}
        disabled={guard}
      />
      <Button
        block
        disabled={withdrawRaw === 0n || !!withdrawErr || guard}
        loading={pending === "withdraw"}
        onClick={async () => {
          const ok = await run("withdraw", `Withdrew ${withdraw} ${S}.`, () =>
            withdrawCollateralIx(wallet.publicKey, mref, n, withdrawRaw),
          );
          if (ok) setWithdraw("");
        }}
      >
        Withdraw collateral
      </Button>
    </>
  );
}

