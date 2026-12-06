/**
 * Privy login (email / Google / X) with an embedded Solana wallet. The bridge
 * exposes the embedded wallet as an AppWallet so the rest of the app signs with
 * it exactly like a browser wallet. Transactions are still sent through our own
 * devnet RPC; Privy only signs.
 *
 * Disabled (no provider mounted) when VITE_PRIVY_APP_ID is not set.
 */
import { PrivyProvider, useLogin, usePrivy } from "@privy-io/react-auth";
import { toSolanaWalletConnectors, useSignTransaction, useWallets } from "@privy-io/react-auth/solana";
import { createSolanaRpc, createSolanaRpcSubscriptions, devnet } from "@solana/kit";
import { PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { config } from "./config";
import type { AppWallet } from "./wallet";

export interface PrivyBridge {
  enabled: boolean;
  ready: boolean;
  authenticated: boolean;
  error: string | null;
  /** The embedded Solana wallet, once the user is logged in and it exists. */
  wallet: AppWallet | null;
  login(): void;
  logout(): Promise<void>;
}

const OFF: PrivyBridge = {
  enabled: false,
  ready: true,
  authenticated: false,
  error: null,
  wallet: null,
  login: () => {},
  logout: async () => {},
};

const Ctx = createContext<PrivyBridge>(OFF);
export const usePrivyBridge = () => useContext(Ctx);

const APP_ID = import.meta.env.VITE_PRIVY_APP_ID as string | undefined;

type AnyTx = Transaction | VersionedTransaction;

function Bridge({ children }: { children: ReactNode }) {
  const { ready, authenticated, logout, user } = usePrivy();
  const [error, setError] = useState<string | null>(null);
  const { login } = useLogin({
    onComplete: () => setError(null),
    onError: (error) => setError(`Could not sign in with Privy: ${String(error)}`),
  });
  const { wallets } = useWallets();
  const { signTransaction } = useSignTransaction();
  // The wallet the user logged in with (external), else their embedded wallet.
  const isEmbedded = (w: (typeof wallets)[number]) => !!(w.standardWallet as { isPrivyWallet?: boolean }).isPrivyWallet;
  const pw =
    wallets.find((w) => w.address === user?.wallet?.address) ?? wallets.find(isEmbedded) ?? wallets[0];

  const wallet = useMemo<AppWallet | null>(() => {
    if (!authenticated || !pw) return null;
    const sign = async <T extends AnyTx>(tx: T): Promise<T> => {
      const bytes =
        tx instanceof VersionedTransaction ? tx.serialize() : tx.serialize({ requireAllSignatures: false, verifySignatures: false });
      const { signedTransaction } = await signTransaction({ transaction: bytes, wallet: pw, chain: "solana:devnet" });
      return (tx instanceof VersionedTransaction ? VersionedTransaction.deserialize(signedTransaction) : Transaction.from(signedTransaction)) as T;
    };
    return {
      publicKey: new PublicKey(pw.address),
      label: isEmbedded(pw) ? "Privy wallet" : pw.standardWallet.name,
      icon: isEmbedded(pw) ? undefined : pw.standardWallet.icon,
      kind: "privy",
      signTransaction: sign,
      signAllTransactions: async (txs) => {
        const out = [];
        for (const t of txs) out.push(await sign(t));
        return out;
      },
    };
  }, [authenticated, pw, signTransaction]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo<PrivyBridge>(
    () => ({
      enabled: true,
      ready,
      authenticated,
      error,
      wallet,
      login: () => { setError(null); login(); },
      logout,
    }),
    [ready, authenticated, error, wallet, login, logout],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function PrivyRoot({ children }: { children: ReactNode }) {
  if (!APP_ID) return <>{children}</>;
  const wss = config.rpcUrl.replace(/^http/, "ws");
  return (
    <PrivyProvider
      appId={APP_ID}
      config={{
        // Use the dashboard's enabled methods; requesting Google/X here does not enable OAuth.
        appearance: {
          theme: "dark",
          accentColor: "#7c83ff",
          logo: `${config.siteUrl}/assets/rugo-logo.png`,
          landingHeader: "Sign in to Rugo Markets",
          loginMessage: "Devnet only. Sign in, or connect a Solana wallet.",
          walletChainType: "solana-only",
          walletList: ["detected_solana_wallets", "phantom", "okx_wallet"],
        },
        externalWallets: {
          solana: { connectors: toSolanaWalletConnectors(), chain: "solana:devnet" },
        },
        embeddedWallets: {
          ethereum: { createOnLogin: "off" },
          solana: { createOnLogin: "users-without-wallets" },
        },
        solana: {
          rpcs: {
            "solana:devnet": {
              rpc: createSolanaRpc(devnet(config.rpcUrl)),
              rpcSubscriptions: createSolanaRpcSubscriptions(devnet(wss)),
              blockExplorerUrl: "https://explorer.solana.com/?cluster=devnet",
            },
          },
        },
      }}
    >
      <Bridge>{children}</Bridge>
    </PrivyProvider>
  );
}
