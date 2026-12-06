import { useEffect, useState } from "react";
import { ToastProvider } from "./components/ui";
import { WalletButton } from "./components/WalletButton";
import { ConnectModal } from "./components/ConnectModal";
import { config, explorerAddr } from "./lib/config";
import { DataProvider, useData } from "./lib/data";
import { WalletProvider } from "./lib/wallet";
import { ActivityPage } from "./pages/Activity";
import { AgentPage } from "./pages/Agent";
import { HomePage } from "./pages/Home";
import { LendPage } from "./pages/Lend";
import { MarketPage } from "./pages/Market";
import { MarketsPage } from "./pages/Markets";
import { PortfolioPage } from "./pages/Portfolio";

/** Tiny hash router: #/, #/markets, #/market/<pmMarket>, #/lend, #/portfolio, #/activity, #/agent. */
function useRoute() {
  const get = () => window.location.hash.replace(/^#/, "") || "/";
  const [route, setRoute] = useState(get);
  useEffect(() => {
    const on = () => {
      setRoute(get());
      window.scrollTo(0, 0);
      document.getElementById("main")?.focus();
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

const NAV = [
  { href: "#/markets", label: "Markets", match: (r: string) => r === "/markets" || r.startsWith("/market/") },
  { href: "#/lend", label: "Lend", match: (r: string) => r === "/lend" },
  { href: "#/portfolio", label: "Portfolio", match: (r: string) => r === "/portfolio" },
  { href: "#/activity", label: "Activity", match: (r: string) => r === "/activity" },
  { href: "#/agent", label: "Agent", match: (r: string) => r === "/agent" },
];

function Shell() {
  const route = useRoute();
  const { error, lastUpdated } = useData();
  const titled = NAV.find((n) => n.match(route))?.label ?? "Borrow against your predictions";
  useEffect(() => {
    document.title = `${titled} · Rugo Markets`;
  }, [titled]);

  let page = <HomePage />;
  if (route === "/markets") page = <MarketsPage />;
  else if (route.startsWith("/market/")) page = <MarketPage id={route.slice("/market/".length)} />;
  else if (route === "/lend") page = <LendPage />;
  else if (route === "/portfolio") page = <PortfolioPage />;
  else if (route === "/activity") page = <ActivityPage />;
  else if (route === "/agent") page = <AgentPage />;

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="topbar-wrap">
        <header className="topbar">
          <a className="brand" href="#/" aria-label="Rugo Markets home">
            <BrandMark />
            <span className="brand-name">Rugo Markets</span> <small>devnet</small>
          </a>
          <nav className="nav" aria-label="Main">
            {NAV.map((n) => (
              <a key={n.href} href={n.href} aria-current={n.match(route) ? "page" : undefined}>
                {n.label}
              </a>
            ))}
            <a href={`${config.siteUrl}/docs/`} target="_blank" rel="noreferrer">
              Docs
            </a>
          </nav>
          <WalletButton />
        </header>
      </div>
      <div className="shell">
        {error && (
          <div className="notice error" role="alert" style={{ marginBottom: "var(--space-5)" }}>
            {error}
          </div>
        )}
        <main id="main" tabIndex={-1} style={{ outline: "none" }}>
          {page}
        </main>
        <footer className="foot">
          <span>
            Program{" "}
            <a className="mono break" href={explorerAddr(config.rugoProgramId.toBase58())} target="_blank" rel="noreferrer">
              {config.rugoProgramId.toBase58()}
            </a>
          </span>
          <span>
            <a href={config.siteUrl} target="_blank" rel="noreferrer">
              About
            </a>{" "}
            ·{" "}
            <a href={`${config.siteUrl}/docs/`} target="_blank" rel="noreferrer">
              Docs
            </a>{" "}
            ·{" "}
            <a href={`${config.siteUrl}/whitepaper.pdf`} target="_blank" rel="noreferrer">
              Whitepaper
            </a>
          </span>
          <span>
            Markets on <a href={config.pmAmmAppUrl} target="_blank" rel="noreferrer">pm-AMM</a> · Price data by{" "}
            <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
              CoinGecko
            </a>
            {lastUpdated && <> · updated {new Date(lastUpdated).toLocaleTimeString()}</>}
          </span>
        </footer>
      </div>
    </>
  );
}

export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="bm" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a5b1ff" />
          <stop offset="1" stopColor="#5b6cff" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#bm)" />
      <path d="M11 23V9h6a4.5 4.5 0 0 1 0 9h-6m5 0 5 5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      
    </svg>
  );
}

export function App() {
  return (
    <ToastProvider>
      <WalletProvider>
        <DataProvider>
          <Shell />
          <ConnectModal />
        </DataProvider>
      </WalletProvider>
    </ToastProvider>
  );
}
