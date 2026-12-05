import { ConnectActions } from "../components/WalletButton";
import { GuardianCard } from "../components/agent";
import { Empty, Skeleton, Stat } from "../components/ui";
import { useData } from "../lib/data";
import { healthText, healthTone, usdc } from "../lib/format";
import { useWallet } from "../lib/wallet";
import { LoanSummary } from "./Market";

export function PortfolioPage() {
  const { user, markets, loading, agent } = useData();
  const alertFor = new Map((agent?.guardian ?? []).map((a) => [a.loan, a]));
  const { wallet } = useWallet();

  if (!wallet) {
    return (
      <Empty icon="wallet" title="Connect a wallet to see your portfolio" action={<ConnectActions />}>
        <span className="small">Your loans, outcome tokens and lending position show up here. Browser wallets must be on devnet.</span>
      </Empty>
    );
  }
  if (!user) return loading ? <Skeleton h={200} /> : null;

  const debt = user.loans.reduce((a, l) => a + l.health.debt, 0n);
  const value = user.loans.reduce((a, l) => a + l.health.value, 0n);
  const worst = user.loans.filter((l) => l.health.debt > 0n).reduce((a, l) => Math.min(a, l.health.health), Infinity);

  const holdings = markets
    .map((m) => ({
      m,
      yes: user.tokens.get(m.pm.yesMint.toBase58()) ?? 0n,
      no: user.tokens.get(m.pm.noMint.toBase58()) ?? 0n,
    }))
    .filter((h) => h.yes > 0n || h.no > 0n);

  return (
    <>
      <div className="page-head">
        <h1>Portfolio</h1>
      </div>
      <section className="card" style={{ marginBottom: "var(--space-7)" }} aria-label="Summary">
        <div className="grid grid-4">
          <Stat label="Wallet" value={`$${usdc(user.usdc)}`} sub={`${user.sol.toFixed(3)} SOL`} />
          <Stat label="Supplied" value={`$${usdc(user.lenderAssets)}`} sub={<a href="#/lend">Manage</a>} />
          <Stat label="Collateral value" value={`$${usdc(value)}`} />
          <Stat
            label="Total debt"
            value={`$${usdc(debt)}`}
            sub={worst === Infinity ? "no open debt" : `lowest health ${healthText(worst)}`}
            tone={worst === Infinity ? undefined : healthTone(worst)}
          />
        </div>
      </section>

      <div className="grid grid-2">
        <section className="stack" aria-labelledby="loans-h">
          <h2 id="loans-h">Loans</h2>
          {user.loans.length === 0 ? (
            <Empty
              icon="loan"
              title="No loans yet"
              action={
                <a className="btn small primary" href="#/markets">
                  Pick a market
                </a>
              }
            >
              <span className="small">Each market's Borrow tab walks you through buying, locking and borrowing in three steps.</span>
            </Empty>
          ) : (
            user.loans.map((l) => (
              <div key={l.address.toBase58()} className="stack" style={{ gap: "var(--space-2)" }}>
                <a href={`#/market/${l.market.pmMarket.toBase58()}`} className="small break">
                  {l.market.name}
                </a>
                <LoanSummary l={l} />
                {alertFor.get(l.address.toBase58()) && <GuardianCard a={alertFor.get(l.address.toBase58())!} showOwner={false} />}
              </div>
            ))
          )}
        </section>
        <section className="stack" aria-labelledby="hold-h">
          <h2 id="hold-h">Outcome tokens in wallet</h2>
          {holdings.length === 0 ? (
            <Empty
              icon="markets"
              title="No outcome tokens"
              action={
                <a className="btn small" href="#/markets">
                  Browse markets
                </a>
              }
            >
              <span className="small">Buy YES or NO on a market to use it as collateral.</span>
            </Empty>
          ) : (
            <ul className="list card">
              {holdings.map(({ m, yes, no }) => (
                <li key={m.listed.toBase58()} className="stack" style={{ gap: 4 }}>
                  <a href={`#/market/${m.pmMarket.toBase58()}`} className="small break">
                    {m.name}
                  </a>
                  <span className="small num">
                    {yes > 0n && <span className="yes">{usdc(yes)} YES </span>}
                    {no > 0n && <span className="no">{usdc(no)} NO</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
