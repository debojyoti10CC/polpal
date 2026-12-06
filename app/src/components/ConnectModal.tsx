import { useEffect, useRef } from "react";
import { SUGGESTED } from "../lib/wallet-standard";
import { useWallet } from "../lib/wallet";
import { Identicon } from "./Identicon";

const norm = (n: string) => n.toLowerCase().replace(/\s+wallet$/, "");

/**
 * Wallet picker. Lists every installed Solana wallet (found through the
 * Wallet Standard), suggests popular ones that are not installed, and offers
 * a devnet burner for people without a wallet.
 */
export function ConnectModal() {
  const { modalOpen, closeModal, options, connectInjected, connectBurner, connectPrivy, connecting } = useWallet();
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    if (!modalOpen) return;
    opener.current = document.activeElement;
    panel.current?.querySelector<HTMLElement>("button, a")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeModal();
      if (e.key === "Tab" && panel.current) {
        // Keep focus inside the dialog.
        const f = [...panel.current.querySelectorAll<HTMLElement>("button:not(:disabled), a[href]")];
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus());
        else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      (opener.current as HTMLElement | null)?.focus?.();
    };
  }, [modalOpen, closeModal]);

  if (!modalOpen) return null;
  const installed = new Set(options.map((o) => norm(o.name)));
  const missing = SUGGESTED.filter((s) => !installed.has(norm(s.name)));

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && closeModal()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="connect-h" ref={panel}>
        <div className="spread">
          <h2 id="connect-h">Connect a wallet</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={closeModal}>
            ×
          </button>
        </div>

        {connectPrivy && (
          <button type="button" className="wallet-opt privy-opt" onClick={connectPrivy}>
            <span className="privy-mark" aria-hidden="true">@</span>
            <span className="wallet-opt-name">
              Continue with email or social
              <span className="xs muted" style={{ display: "block" }}>
                Sign in with an available method. Privy creates a Solana wallet for you.
              </span>
            </span>
            <span className="badge info">Easiest</span>
          </button>
        )}

        {options.length > 0 ? (
          <section className="stack" style={{ gap: "var(--space-3)" }} aria-label="Installed wallets">
            <span className="eyebrow">Installed</span>
            {options.map((o) => (
              <button
                key={o.name}
                type="button"
                className="wallet-opt"
                disabled={connecting}
                onClick={() => connectInjected(o.name)}
              >
                {o.icon ? <img src={o.icon} alt="" width={28} height={28} /> : <Identicon seed={o.name} size={28} />}
                <span className="wallet-opt-name">{o.name}</span>
                <span className="badge yes">Detected</span>
              </button>
            ))}
          </section>
        ) : (
          <p className="small muted">
            No Solana wallet found in this browser. Install one below, or use a burner wallet to try the app now.
          </p>
        )}

        {missing.length > 0 && (
          <section className="stack" style={{ gap: "var(--space-3)" }} aria-label="Other wallets">
            <span className="eyebrow">{options.length ? "More wallets" : "Get a wallet"}</span>
            <div className="wallet-grid">
              {missing.map((s) => (
                <a key={s.name} className="wallet-opt small" href={s.url} target="_blank" rel="noreferrer">
                  <Identicon seed={s.name} size={20} />
                  <span className="wallet-opt-name">{s.name}</span>
                  <span className="xs muted">Install ↗</span>
                </a>
              ))}
            </div>
          </section>
        )}

        <section className="stack" style={{ gap: "var(--space-3)" }} aria-label="Burner wallet">
          <span className="eyebrow">No wallet?</span>
          <button type="button" className="wallet-opt" onClick={connectBurner}>
            <Identicon seed="burner" size={28} />
            <span className="wallet-opt-name">
              Devnet burner wallet
              <span className="xs muted" style={{ display: "block" }}>
                A throwaway key kept in this browser. Test funds only.
              </span>
            </span>
          </button>
        </section>

        <p className="xs muted">Rugo Markets runs on Solana devnet. Switch your wallet to devnet before signing.</p>
      </div>
    </div>
  );
}
