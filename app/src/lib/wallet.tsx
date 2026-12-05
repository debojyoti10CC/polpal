/**
 * Minimal wallet layer: an injected browser wallet (Phantom, Solflare, Backpack)
 * or a devnet burner keypair kept in localStorage. Both expose the same signer
 * interface, which is all Anchor and our transaction sender need.
 */
import { Keypair, PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

type AnyTx = Transaction | VersionedTransaction;

export interface AppWallet {
  publicKey: PublicKey;
  label: string;
  kind: "burner" | "injected";
  signTransaction<T extends AnyTx>(tx: T): Promise<T>;
  signAllTransactions<T extends AnyTx>(txs: T[]): Promise<T[]>;
}

interface InjectedProvider {
  publicKey?: { toBase58(): string } | null;
  connect(): Promise<unknown>;
  disconnect?(): Promise<void>;
  signTransaction<T extends AnyTx>(tx: T): Promise<T>;
  signAllTransactions<T extends AnyTx>(txs: T[]): Promise<T[]>;
}

const w = () => window as unknown as Record<string, any>;

export const INJECTED: { name: string; get: () => InjectedProvider | null; url: string }[] = [
  {
    name: "Phantom",
    get: () => w().phantom?.solana ?? (w().solana?.isPhantom ? w().solana : null),
    url: "https://phantom.app",
  },
  { name: "Solflare", get: () => (w().solflare?.isSolflare ? w().solflare : null), url: "https://solflare.com" },
  { name: "Backpack", get: () => w().backpack?.solana ?? w().backpack ?? null, url: "https://backpack.app" },
  {
    // Trust Wallet extension injects window.trustwallet.solana (newer) or window.trustWallet.solana.
    name: "Trust Wallet",
    get: () =>
      w().trustwallet?.solana ?? w().trustWallet?.solana ?? (w().solana?.isTrust || w().solana?.isTrustWallet ? w().solana : null),
    url: "https://trustwallet.com/browser-extension",
  },
];

const BURNER_KEY = "polylend.burner.v1";
const LAST_KEY = "polylend.wallet.last";

function loadBurner(create: boolean): Keypair | null {
  const raw = localStorage.getItem(BURNER_KEY);
  if (raw) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
  if (!create) return null;
  const kp = Keypair.generate();
  localStorage.setItem(BURNER_KEY, JSON.stringify(Array.from(kp.secretKey)));
  return kp;
}

function burnerWallet(kp: Keypair): AppWallet {
  const sign = <T extends AnyTx>(tx: T): T => {
    if (tx instanceof VersionedTransaction) tx.sign([kp]);
    else tx.partialSign(kp);
    return tx;
  };
  return {
    publicKey: kp.publicKey,
    label: "Burner (devnet)",
    kind: "burner",
    signTransaction: async (tx) => sign(tx),
    signAllTransactions: async (txs) => txs.map(sign),
  };
}

function injectedWallet(name: string, p: InjectedProvider): AppWallet {
  return {
    publicKey: new PublicKey(p.publicKey!.toBase58()),
    label: name,
    kind: "injected",
    signTransaction: (tx) => p.signTransaction(tx),
    signAllTransactions: (txs) => p.signAllTransactions(txs),
  };
}

interface WalletCtx {
  wallet: AppWallet | null;
  connecting: boolean;
  error: string | null;
  connectBurner(): void;
  connectInjected(name: string): Promise<void>;
  disconnect(): void;
  /** Export the burner secret key (so users can import it elsewhere). */
  burnerSecret(): string | null;
}

const Ctx = createContext<WalletCtx | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [wallet, setWallet] = useState<AppWallet | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connectBurner = useCallback(() => {
    setWallet(burnerWallet(loadBurner(true)!));
    localStorage.setItem(LAST_KEY, "burner");
    setError(null);
  }, []);

  const connectInjected = useCallback(async (name: string) => {
    const entry = INJECTED.find((x) => x.name === name);
    const p = entry?.get();
    if (!p) {
      setError(`${name} is not installed in this browser.`);
      return;
    }
    setConnecting(true);
    setError(null);
    try {
      await p.connect();
      if (!p.publicKey) throw new Error("wallet returned no public key");
      setWallet(injectedWallet(name, p));
      localStorage.setItem(LAST_KEY, name);
    } catch (e) {
      setError(`Could not connect ${name}: ${(e as Error).message}`);
    } finally {
      setConnecting(false);
    }
  }, []);

  const disconnect = useCallback(() => {
    const last = localStorage.getItem(LAST_KEY);
    INJECTED.find((x) => x.name === last)
      ?.get()
      ?.disconnect?.()
      .catch(() => {});
    localStorage.removeItem(LAST_KEY);
    setWallet(null);
  }, []);

  // Restore the last session: burner silently; injected only if already trusted.
  useEffect(() => {
    const last = localStorage.getItem(LAST_KEY);
    if (last === "burner") {
      const kp = loadBurner(false);
      if (kp) setWallet(burnerWallet(kp));
    } else if (last) {
      const p = INJECTED.find((x) => x.name === last)?.get() as any;
      p?.connect?.({ onlyIfTrusted: true })
        .then(() => p.publicKey && setWallet(injectedWallet(last, p)))
        .catch(() => {});
    }
  }, []);

  const burnerSecret = useCallback(() => localStorage.getItem(BURNER_KEY), []);

  const value = useMemo(
    () => ({ wallet, connecting, error, connectBurner, connectInjected, disconnect, burnerSecret }),
    [wallet, connecting, error, connectBurner, connectInjected, disconnect, burnerSecret],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWallet() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useWallet outside WalletProvider");
  return c;
}
