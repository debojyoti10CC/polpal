import { useState } from "react";
import { MarketCard } from "../components/market";
import { Button, Empty, Skeleton, Stat, useToast } from "../components/ui";
import { airdropSol, claimFaucet, explainError } from "../lib/client";
import { useData } from "../lib/data";
import { ago, pctNum, usdc } from "../lib/format";
import { INJECTED, useWallet } from "../lib/wallet";

const HOW = [
  {
    n: "01",
    t: "Pick a side",
    d: "Buy YES or NO on a crypto price question, priced by a pm-AMM pool. The agent creates fresh markets from CoinGecko data.",
  },
  {
    n: "02",
    t: "Borrow against it",
    d: "Lock your outcome tokens and borrow up to 40% of their value in USDC, without selling your position.",
  },
  {
    n: "03",
    t: "Stay protected",
    d: "Collateral is valued at the lowest of pool price, moving average and CoinGecko fair value, so pool manipulation cannot inflate it.",
  },
];

export function HomePage() {
  const { pool, markets, user, agent, loading, refresh } = useData();
  const { wallet, connectBurner, connectInjected } = useWallet();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const now = Math.floor(Date.now() / 1000);

  const open = markets.filter((m) => m.status === "live" || m.status === "ramping");
  const featured = (open.length ? open : markets.filter((m) => m.status !== "resolved")).slice(0, 3);
  const firstMarket = open[0] ?? featured[0];
  const holdsOutcome =
    !!user &&
    markets.some((m) => (user.tokens.get(m.pm.yesMint.toBase58()) ?? 0n) > 0n || (user.tokens.get(m.pm.noMint.toBase58()) ?? 0n) > 0n);
  const hasLoan = !!user?.loans.some((l) => l.health.debt > 0n);
  const funded = !!user && user.usdc > 0n && user.sol > 0.01;
  const injected = INJECTED.find((x) => x.get());
  const agentOnline = agent && now - agent.updatedAt < 120;

  const act = async (key: string, fn: () => Promise<string>) => {
    setBusy(key);
    try {
      toast({ tone: "success", text: await fn() });
      await refresh();
    } catch (e) {
      toast({ tone: "error", text: explainError(e) });
    } finally {
      setBusy(null);
    }
  };

  const steps = [
    {
      title: "Connect a wallet",
      body: "Phantom, Solflare or Backpack on devnet, or a one-click burner wallet kept in this browser.",
      done: !!wallet,
      action: (
        <div className="row">
          {injected && (
            <Button size="small" variant="primary" onClick={() => connectInjected(injected.name)}>
              {injected.name}
            </Button>
          )}
          <Button size="small" variant={injected ? "secondary" : "primary"} onClick={connectBurner}>
            Burner wallet
          </Button>
        </div>
      ),
    },
    {
      title: "Get test funds",
      body: "Free devnet SOL for network fees and 1,000 mUSDC to trade with.",
      done: funded,
      action: (
        <div className="row">
          <Button
            size="small"
            variant="primary"
            disabled={!wallet || busy !== null}
            loading={busy === "usdc"}
            onClick={() =>
              act("usdc", async () => {
                const r = await claimFaucet(wallet!.publicKey);
                return `Received ${r.amount ?? 1000} mUSDC${r.sol ? ` and ${r.sol} SOL` : ""}.`;
              })
            }
          >
            1,000 mUSDC
          </Button>
          <Button
            size="small"
            disabled={!wallet || busy !== null}
            loading={busy === "sol"}
            onClick={() =>
              act("sol", async () => {
                const [, sol] = await airdropSol(wallet!.publicKey);
                return `Received ${sol} devnet SOL for fees.`;
              })
            }
          >
            Devnet SOL
          </Button>
        </div>
      ),
    },
    {
      title: "Buy an outcome",
      body: "Open a market and buy YES or NO. The guided Borrow tab walks you through it.",
      done: holdsOutcome || hasLoan,
      action: firstMarket ? (
        <a className="btn small primary" href={`#/market/${firstMarket.pmMarket.toBase58()}`}>
          Open a market
        </a>
      ) : (
        <a className="btn small" href="#/markets">
          Browse markets
        </a>
      ),
    },
    {
      title: "Borrow USDC",
      body: "Lock the tokens and borrow. Watch the health factor; below 1.0 the agent liquidates.",
      done: hasLoan,
      action: hasLoan ? (
        <a className="btn small" href="#/portfolio">
          View loan
        </a>
      ) : null,
    },
  ];
  const next = steps.findIndex((s) => !s.done);

  return (
    <>
      <section className="hero" aria-labelledby="hero-h">
        <div className="hero-copy">
          <span className="badge brand">Live on Solana devnet</span>
          <h1 id="hero-h">
            Borrow against your <span className="grad">predictions</span>
          </h1>
          <p>
            Keep your YES or NO position and borrow USDC against it. An autonomous agent prices, guards and settles every
            market from CoinGecko data.
          </p>
          <div className="row" style={{ gap: "var(--space-3)" }}>
            <a className="btn primary large" href={firstMarket ? `#/market/${firstMarket.pmMarket.toBase58()}` : "#/markets"}>
              Start borrowing
            </a>
            <a className="btn large" href="#/lend">
              Earn as a lender
            </a>
          </div>
          <span className="xs muted">Built on pm-AMM · Prices by CoinGecko · Free test funds</span>
        </div>

        <div className="hero-visual">
          <section className="card stack" aria-labelledby="start-h" style={{ gap: "var(--space-4)" }}>
            <div className="spread">
              <h2 id="start-h">Get started</h2>
              <span className="xs muted num">
                {steps.filter((s) => s.done).length}/{steps.length}
              </span>
            </div>
            <div className="progress" aria-hidden="true">
              <span style={{ width: `${(steps.filter((s) => s.done).length / steps.length) * 100}%` }} />
            </div>
            <ol className="checklist">
              {steps.map((s, i) => (
                <li key={s.title} data-state={s.done ? "done" : i === next ? "current" : "todo"}>
                  <span className="dot num" aria-hidden="true">
                    {s.done ? "✓" : i + 1}
                  </span>
                  <div className="stack" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                    <strong className="small">
                      {s.title}
                      {s.done && <span className="sr-only"> (done)</span>}
                    </strong>
                    {i === next && <span className="xs muted">{s.body}</span>}
                  </div>
                  {!s.done && i === next && s.action}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </section>

      <section aria-label="Pool stats" style={{ marginBottom: "var(--space-10)" }}>
        {pool ? (
          <div className="stat-strip">
            <Stat label="Total supplied" value={`$${usdc(pool.lenderAssets, 0)}`} />
            <Stat label="Borrowed" value={`$${usdc(pool.debt, 0)}`} />
            <Stat label="Supply APR" value={pctNum(pool.supplyApr, 2)} tone="yes" />
            <Stat label="Markets open" value={open.length} sub={agentOnline ? "agent online" : undefined} />
          </div>
        ) : (
          <Skeleton h={92} />
        )}
      </section>

      <section aria-labelledby="how-h" style={{ marginBottom: "var(--space-10)" }}>
        <div className="section-head">
          <h2 id="how-h">How it works</h2>
        </div>
        <div className="grid grid-3">
          {HOW.map((h) => (
            <div key={h.n} className="card stack how">
              <span className="step-n">{h.n}</span>
              <h2>{h.t}</h2>
              <p className="small muted">{h.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="feat-h" style={{ marginBottom: "var(--space-10)" }}>
        <div className="section-head">
          <h2 id="feat-h">Open markets</h2>
          <a className="small" href="#/markets">
            All markets →
          </a>
        </div>
        {loading && markets.length === 0 ? (
          <div className="grid grid-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} h={220} />
            ))}
          </div>
        ) : featured.length === 0 ? (
          <Empty
            icon="markets"
            title="No open markets right now"
            action={
              <a className="btn small" href="#/agent">
                See the agent
              </a>
            }
          >
            <span className="small">The agent opens a new CoinGecko-priced market whenever fewer than three are live.</span>
          </Empty>
        ) : (
          <div className="grid grid-3">
            {featured.map((m) => (
              <MarketCard key={m.listed.toBase58()} m={m} />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="agent-h" className="card stack">
        <div className="spread">
          <h2 id="agent-h">Market agent</h2>
          {agent && (
            <span className={`badge ${agentOnline ? "yes" : "warn"}`}>
              {agentOnline ? "Online" : "Idle"} · {ago(now - agent.updatedAt)}
            </span>
          )}
        </div>
        <p className="small muted">
          Creates markets with a strike near 50% fair odds, pushes pool and CoinGecko prices on-chain every ~20 s,
          liquidates unsafe loans, and resolves each market with a SHA-256 evidence hash written in the same transaction.
        </p>
        {agent?.events?.length ? (
          <ul className="list">
            {[...agent.events]
              .reverse()
              .slice(0, 4)
              .map((e, i) => (
                <li key={i} className="spread">
                  <span className={`small break ${e.kind === "resolved" ? "yes" : e.kind === "error" ? "warn" : ""}`}>{e.text}</span>
                  <span className="xs muted" style={{ whiteSpace: "nowrap" }}>
                    {ago(now - e.ts)}
                  </span>
                </li>
              ))}
          </ul>
        ) : null}
        <a className="small" href="#/agent">
          Open the agent page →
        </a>
      </section>
    </>
  );
}
