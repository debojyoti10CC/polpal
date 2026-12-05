/**
 * Wallet Standard discovery without a dependency.
 *
 * Every modern Solana wallet (Phantom, Solflare, Backpack, Trust, OKX, Coinbase,
 * Jupiter, Glow, Nightly, ...) registers itself through two window events:
 *  - the app dispatches "wallet-standard:app-ready" with a { register } API;
 *  - each wallet dispatches "wallet-standard:register-wallet" with a callback
 *    that we call with the same API.
 * This file implements that handshake and adapts a registered wallet to the
 * app's signer interface (AppWallet).
 */
import { PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";

type AnyTx = Transaction | VersionedTransaction;

export interface StdAccount {
  address: string;
  publicKey: Uint8Array;
  chains: readonly string[];
  features: readonly string[];
}

export interface StdWallet {
  name: string;
  icon: string;
  version: string;
  chains: readonly string[];
  accounts: readonly StdAccount[];
  features: Record<string, any>;
}

const CONNECT = "standard:connect";
const DISCONNECT = "standard:disconnect";
const EVENTS = "standard:events";
const SIGN_TX = "solana:signTransaction";
export const DEVNET = "solana:devnet";

const registered = new Set<StdWallet>();
const listeners = new Set<() => void>();
let started = false;

const emit = () => listeners.forEach((l) => l());

/** A wallet we can use: it connects and signs Solana transactions. */
export const isSolanaWallet = (w: StdWallet) =>
  CONNECT in w.features && SIGN_TX in w.features && w.chains.some((c) => c.startsWith("solana:"));

function register(...wallets: StdWallet[]) {
  const added = wallets.filter((w) => !registered.has(w));
  added.forEach((w) => registered.add(w));
  if (added.length) emit();
  return () => {
    added.forEach((w) => registered.delete(w));
    emit();
  };
}

/** Start listening for wallets (idempotent). */
export function startDiscovery() {
  if (started || typeof window === "undefined") return;
  started = true;
  const api = Object.freeze({ register });
  window.addEventListener("wallet-standard:register-wallet", ((e: CustomEvent) => {
    try {
      e.detail(api);
    } catch (err) {
      console.warn("wallet registration failed", err);
    }
  }) as EventListener);
  try {
    window.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: api }));
  } catch (err) {
    console.warn("wallet-standard app-ready failed", err);
  }
}

export function getWallets(): StdWallet[] {
  return [...registered].filter(isSolanaWallet);
}

export function onWalletsChange(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Connect and return the first account. `silent` restores an already-approved session. */
export async function connectStd(w: StdWallet, silent = false): Promise<StdAccount> {
  const res = await w.features[CONNECT].connect(silent ? { silent: true } : undefined);
  const acct: StdAccount | undefined = res?.accounts?.[0] ?? w.accounts[0];
  if (!acct) throw new Error("wallet returned no account");
  return acct;
}

export async function disconnectStd(w: StdWallet) {
  await w.features[DISCONNECT]?.disconnect?.();
}

/** Subscribe to account changes (switching accounts inside the wallet). */
export function onStdChange(w: StdWallet, fn: (accounts: readonly StdAccount[]) => void): () => void {
  const ev = w.features[EVENTS];
  if (!ev?.on) return () => {};
  return ev.on("change", (p: { accounts?: readonly StdAccount[] }) => p.accounts && fn(p.accounts));
}

const serialize = (tx: AnyTx) =>
  tx instanceof VersionedTransaction ? tx.serialize() : tx.serialize({ requireAllSignatures: false, verifySignatures: false });

const deserializeLike = <T extends AnyTx>(orig: T, bytes: Uint8Array): T =>
  (orig instanceof VersionedTransaction ? VersionedTransaction.deserialize(bytes) : Transaction.from(bytes)) as T;

export function stdSigner(w: StdWallet, acct: StdAccount) {
  const chain = acct.chains.includes(DEVNET) || w.chains.includes(DEVNET) ? DEVNET : undefined;
  const signAll = async <T extends AnyTx>(txs: T[]): Promise<T[]> => {
    const out = await w.features[SIGN_TX].signTransaction(
      ...txs.map((tx) => ({ account: acct, transaction: serialize(tx), ...(chain ? { chain } : {}) })),
    );
    return out.map((o: { signedTransaction: Uint8Array }, i: number) => deserializeLike(txs[i], o.signedTransaction));
  };
  return {
    publicKey: new PublicKey(acct.address),
    signTransaction: async <T extends AnyTx>(tx: T) => (await signAll([tx]))[0],
    signAllTransactions: signAll,
  };
}

/** Popular wallets to suggest when they are not installed. */
export const SUGGESTED: { name: string; url: string }[] = [
  { name: "Phantom", url: "https://phantom.com/download" },
  { name: "Solflare", url: "https://solflare.com/download" },
  { name: "Backpack", url: "https://backpack.app/download" },
  { name: "Trust Wallet", url: "https://trustwallet.com/browser-extension" },
  { name: "OKX Wallet", url: "https://www.okx.com/web3" },
  { name: "Coinbase Wallet", url: "https://www.coinbase.com/wallet/downloads" },
  { name: "Jupiter", url: "https://jup.ag/mobile" },
];
