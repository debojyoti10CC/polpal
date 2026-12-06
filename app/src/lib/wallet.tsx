/**
 * Wallet layer: any Wallet Standard wallet (discovered automatically), a legacy
 * injected provider (window.phantom etc.), or a devnet burner keypair kept in
 * localStorage. Both expose the same signer
 * interface, which is all Anchor and our transaction sender need.
 */
import { Keypair, PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  connectStd,
  disconnectStd,
  getWallets,
  onStdChange,
  onWalletsChange,
  startDiscovery,
  stdSigner,
  type StdWallet,
} from "./wallet-standard";
import { usePrivyBridge } from "./privy";

type AnyTx = Transaction | VersionedTransaction;

export interface AppWallet {
  publicKey: PublicKey;
  label: string;
  kind: "burner" | "injected" | "privy";
  icon?: string;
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

/** A wallet the user can pick in the connect dialog. */
export interface WalletOption {
  name: string;
  icon?: string;
  source: "standard" | "injected";
}

interface WalletCtx {
  wallet: AppWallet | null;
  /** Installed wallets, Wallet Standard first, legacy injected providers after (deduplicated by name). */
  options: WalletOption[];
  modalOpen: boolean;
  openModal(): void;
  closeModal(): void;
  connecting: boolean;
  error: string | null;
  connectBurner(): void;
  /** Privy email / social login with an embedded wallet (null when not configured). */
  connectPrivy: (() => void) | null;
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
  const [modalOpen, setModalOpen] = useState(false);
  const [std, setStd] = useState<StdWallet[]>([]);
  const unsub = useRef<(() => void) | null>(null);
  const privy = usePrivyBridge();
  const [privyMode, setPrivyMode] = useState(() => localStorage.getItem(LAST_KEY) === "privy");

  // Discover Wallet Standard wallets; they can register at any time after load.
  useEffect(() => {
    startDiscovery();
    const sync = () => setStd(getWallets());
    sync();
    const off = onWalletsChange(sync);
    const t = setTimeout(sync, 800);
    return () => {
      off();
      clearTimeout(t);
    };
  }, []);

  const options = useMemo<WalletOption[]>(() => {
    const out: WalletOption[] = std.map((w) => ({ name: w.name, icon: w.icon, source: "standard" }));
    const norm = (n: string) => n.toLowerCase().replace(/\s+wallet$/, "");
    for (const x of INJECTED) {
      if (x.get() && !out.some((o) => norm(o.name) === norm(x.name))) out.push({ name: x.name, source: "injected" });
    }
    return out;
  }, [std]);

  const useStd = useCallback(async (w: StdWallet, silent: boolean) => {
    const acct = await connectStd(w, silent);
    const signer = stdSigner(w, acct);
    setWallet({ ...signer, label: w.name, kind: "injected", icon: w.icon });
    unsub.current?.();
    unsub.current = onStdChange(w, (accounts) => {
      if (!accounts.length) setWallet(null);
      else setWallet({ ...stdSigner(w, accounts[0]), label: w.name, kind: "injected", icon: w.icon });
    });
  }, []);

  const connectBurner = useCallback(() => {
    setPrivyMode(false);
    setWallet(burnerWallet(loadBurner(true)!));
    localStorage.setItem(LAST_KEY, "burner");
    setError(null);
    setModalOpen(false);
  }, []);

  const connectInjected = useCallback(async (name: string) => {
    const sw = getWallets().find((w) => w.name === name);
    const p = sw ? null : INJECTED.find((x) => x.name === name)?.get();
    if (!sw && !p) {
      setError(`${name} is not installed in this browser.`);
      return;
    }
    setConnecting(true);
    setError(null);
    setPrivyMode(false);
    try {
      if (sw) await useStd(sw, false);
      else {
        await p!.connect();
        if (!p!.publicKey) throw new Error("wallet returned no public key");
        setWallet(injectedWallet(name, p!));
      }
      localStorage.setItem(LAST_KEY, name);
      setModalOpen(false);
    } catch (e) {
      setError(`Could not connect ${name}: ${(e as Error).message}`);
    } finally {
      setConnecting(false);
    }
  }, [useStd]);

  const connectPrivy = useCallback(() => {
    if (!privy.ready) {
      setError("Sign-in is still loading. Please try again in a moment.");
      return;
    }
    setModalOpen(false);
    setError(null);
    setWallet(null);
    setPrivyMode(true);
    localStorage.setItem(LAST_KEY, "privy");
    if (!privy.authenticated) privy.login();
  }, [privy]);

  const disconnect = useCallback(() => {
    const last = localStorage.getItem(LAST_KEY);
    if (last === "privy") {
      setPrivyMode(false);
      localStorage.removeItem(LAST_KEY);
      privy.logout().catch(() => {});
      return;
    }
    unsub.current?.();
    unsub.current = null;
    const sw = getWallets().find((w) => w.name === last);
    if (sw) disconnectStd(sw).catch(() => {});
    else
      INJECTED.find((x) => x.name === last)
        ?.get()
        ?.disconnect?.()
        .catch(() => {});
    localStorage.removeItem(LAST_KEY);
    setWallet(null);
  }, [privy]);

  // Restore the last session: burner silently; injected only if already trusted.
  useEffect(() => {
    const last = localStorage.getItem(LAST_KEY);
    if (last === "burner") {
      const kp = loadBurner(false);
      if (kp) setWallet(burnerWallet(kp));
    } else if (last) {
      const sw = getWallets().find((w) => w.name === last);
      if (sw) {
        useStd(sw, true).catch(() => {});
        return;
      }
      const p = INJECTED.find((x) => x.name === last)?.get() as any;
      p?.connect?.({ onlyIfTrusted: true })
        .then(() => p.publicKey && setWallet(injectedWallet(last, p)))
        .catch(() => {});
    }
    // Re-run once Wallet Standard wallets have registered.
  }, [std.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const burnerSecret = useCallback(() => localStorage.getItem(BURNER_KEY), []);

  // Privy session: the embedded wallet is the active wallet.
  const active = privyMode ? privy.wallet : wallet;

  const value = useMemo(
    () => ({
      wallet: active,
      options,
      modalOpen,
      // Keep direct wallet connections available even if Privy is unavailable or misconfigured.
      openModal: () => setModalOpen(true),
      closeModal: () => setModalOpen(false),
      connecting,
      error: error ?? (privyMode ? privy.error : null),
      connectBurner,
      connectPrivy: privy.enabled ? connectPrivy : null,
      connectInjected,
      disconnect,
      burnerSecret,
    }),
    [active, options, modalOpen, connecting, error, connectBurner, privy.enabled, privy.error, privyMode, connectPrivy, connectInjected, disconnect, burnerSecret],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWallet() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useWallet outside WalletProvider");
  return c;
}
