import { Identicon } from "./Identicon";
import { useEffect, useRef, useState } from "react";
import { airdropSol, claimFaucet, explainError } from "../lib/client";
import { explorerAddr } from "../lib/config";
import { useData } from "../lib/data";
import { short, usdc } from "../lib/format";
import { INJECTED, useWallet } from "../lib/wallet";
import { Button, useToast } from "./ui";

/** Deterministic gradient avatar from an address. */
function Avatar({ seed }: { seed: string }) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const a = h % 360;
  const b = (a + 80 + (h >> 9) % 120) % 360;
  return <span className="wallet-avatar" style={{ background: `linear-gradient(135deg, hsl(${a} 80% 62%), hsl(${b} 75% 45%))` }} aria-hidden="true" />;
}

export function WalletButton() {
  const { wallet, connecting, error, connectBurner, connectInjected, disconnect, burnerSecret } = useWallet();
  const { user, refresh } = useData();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  // Close on outside click and Escape; return focus to the trigger.
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    ref.current?.querySelector<HTMLButtonElement>(".menu button:not(:disabled)")?.focus();
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Close the menu when the route changes.
  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener("hashchange", close);
    return () => window.removeEventListener("hashchange", close);
  }, []);

  useEffect(() => {
    if (error) toast({ tone: "error", text: error });
  }, [error, toast]);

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

  const label = wallet ? `${short(wallet.publicKey)}` : connecting ? "Connecting…" : "Connect wallet";

  return (
    <div className="wallet" ref={ref}>
      <Button
        ref={trigger}
        variant={wallet ? "secondary" : "primary"}
        loading={connecting}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {wallet && <Identicon seed={wallet.publicKey.toBase58()} size={20} />}
        {wallet && user && <span className="num small">{usdc(user.usdc)}</span>}
        <span className={wallet ? "muted small mono" : undefined}>{label}</span>
      </Button>
      {open && (
        <div className="menu" role="menu" aria-label="Wallet">
          {!wallet ? (
            <>
              {INJECTED.map((x) => {
                const installed = !!x.get();
                return installed ? (
                  <button key={x.name} role="menuitem" onClick={() => (setOpen(false), connectInjected(x.name))}>
                    {x.name}
                  </button>
                ) : (
                  <a key={x.name} role="menuitem" className="menu-item muted" href={x.url} target="_blank" rel="noreferrer">
                    {x.name} (not installed)
                  </a>
                );
              })}
              <hr />
              <button role="menuitem" onClick={() => (setOpen(false), connectBurner())}>
                Use a devnet burner wallet
              </button>
              <p className="xs muted" style={{ padding: "0 var(--space-4) var(--space-2)" }}>
                Browser wallets must be set to Solana devnet.
              </p>
            </>
          ) : (
            <>
              <div className="menu-item xs">
                <div className="muted">{wallet.label}</div>
                <a className="mono break" href={explorerAddr(wallet.publicKey.toBase58())} target="_blank" rel="noreferrer">
                  {wallet.publicKey.toBase58()}
                </a>
                {user && (
                  <div className="num" style={{ marginTop: 4 }}>
                    {user.sol.toFixed(3)} SOL · {usdc(user.usdc)} mUSDC
                  </div>
                )}
              </div>
              <hr />
              <button
                role="menuitem"
                disabled={busy !== null}
                onClick={() =>
                  act("faucet", async () => {
                    const r = await claimFaucet(wallet.publicKey);
                    return `Received ${r.amount ?? 1000} mUSDC${r.sol ? ` and ${r.sol} SOL` : ""} from the faucet.`;
                  })
                }
              >
                {busy === "faucet" ? "Claiming mUSDC…" : "Get 1,000 test mUSDC"}
              </button>
              <button
                role="menuitem"
                disabled={busy !== null}
                onClick={() =>
                  act("sol", async () => {
                    const [, sol] = await airdropSol(wallet.publicKey);
                    return `Received ${sol} devnet SOL for fees.`;
                  })
                }
              >
                {busy === "sol" ? "Requesting SOL…" : "Get devnet SOL for fees"}
              </button>
              <a className="menu-item" role="menuitem" href="https://faucet.solana.com" target="_blank" rel="noreferrer">
                Devnet SOL faucet (if airdrop is rate-limited)
              </a>
              <button
                role="menuitem"
                onClick={() => {
                  navigator.clipboard.writeText(wallet.publicKey.toBase58());
                  toast({ tone: "info", text: "Address copied." });
                }}
              >
                Copy address
              </button>
              {wallet.kind === "burner" && (
                <button
                  role="menuitem"
                  onClick={() => {
                    navigator.clipboard.writeText(burnerSecret() ?? "");
                    toast({ tone: "info", text: "Burner secret key copied. Devnet only: never send real funds to it." });
                  }}
                >
                  Export burner key
                </button>
              )}
              <hr />
              <button role="menuitem" onClick={() => (setOpen(false), disconnect())}>
                Disconnect
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Inline connect buttons for empty states: the first installed wallet, plus a burner. */
export function ConnectActions() {
  const { connectBurner, connectInjected } = useWallet();
  const injected = INJECTED.find((x) => x.get());
  return (
    <div className="row" style={{ justifyContent: "center" }}>
      {injected && (
        <Button size="small" variant="primary" onClick={() => connectInjected(injected.name)}>
          Connect {injected.name}
        </Button>
      )}
      <Button size="small" variant={injected ? "secondary" : "primary"} onClick={connectBurner}>
        Use a burner wallet
      </Button>
    </div>
  );
}
