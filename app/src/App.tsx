import { useEffect, useState } from "react";
import { ToastProvider } from "./components/ui";
import { WalletButton } from "./components/WalletButton";
import { config, explorerAddr } from "./lib/config";
import { DataProvider, useData } from "./lib/data";
import { WalletProvider } from "./lib/wallet";
import { ActivityPage } from "./pages/Activity";
import { AgentPage } from "./pages/Agent";
import { LendPage } from "./pages/Lend";
import { MarketPage } from "./pages/Market";
import { MarketsPage } from "./pages/Markets";
import { PortfolioPage } from "./pages/Portfolio";

/** Tiny hash router: #/, #/market/<pmMarket>, #/lend, #/portfolio, #/activity, #/agent. */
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
  { href: "#/", label: "Markets", match: (r: string) => r === "/" || r.startsWith("/market/") },
  { href: "#/lend", label: "Lend", match: (r: string) => r === "/lend" },
  { href: "#/portfolio", label: "Portfolio", match: (r: string) => r === "/portfolio" },
  { href: "#/activity", label: "Activity", match: (r: string) => r === "/activity" },
  { href: "#/agent", label: "Agent", match: (r: string) => r === "/agent" },
];

function Shell() {
  const route = useRoute();
  const { error, lastUpdated } = useData();
  const titled = NAV.find((n) => n.match(route))?.label ?? "Markets";
  useEffect(() => {
    document.title = `${titled} · PolyLend`;
  }, [titled]);

  let page = <MarketsPage />;
  if (route.startsWith("/market/")) page = <MarketPage id={route.slice("/market/".length)} />;
  else if (route === "/lend") page = <LendPage />;
  else if (route === "/portfolio") page = <PortfolioPage />;
  else if (route === "/activity") page = <ActivityPage />;
  else if (route === "/agent") page = <AgentPage />;

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="shell">
        <header className="topbar">
          <a className="brand" href="#/" aria-label="PolyLend home">
            PolyLend <small>devnet</small>
          </a>
          <nav className="nav" aria-label="Main">
            {NAV.map((n) => (
              <a key={n.href} href={n.href} aria-current={n.match(route) ? "page" : undefined}>
                {n.label}
              </a>
            ))}
          </nav>
          <WalletButton />
        </header>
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
            <a className="mono break" href={explorerAddr(config.polylendProgramId.toBase58())} target="_blank" rel="noreferrer">
              {config.polylendProgramId.toBase58()}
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

export function App() {
  return (
    <ToastProvider>
      <WalletProvider>
        <DataProvider>
          <Shell />
        </DataProvider>
      </WalletProvider>
    </ToastProvider>
  );
}
