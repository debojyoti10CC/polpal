import type { TransactionInstruction } from "@solana/web3.js";
import { useCallback, useState } from "react";
import { useToast } from "../components/ui";
import { explainError, send } from "./client";
import { useData } from "./data";
import { useWallet } from "./wallet";

/**
 * Run one on-chain action: build instructions, sign with the connected wallet,
 * send, toast the result, refresh chain data. `pending` holds the key of the
 * running action so only its button shows a spinner.
 */
export function useAction() {
  const { wallet } = useWallet();
  const { refresh } = useData();
  const toast = useToast();
  const [pending, setPending] = useState<string | null>(null);

  const run = useCallback(
    async (key: string, success: string, build: () => Promise<TransactionInstruction[]>, cu?: number) => {
      if (!wallet) {
        toast({ tone: "error", text: "Connect a wallet first." });
        return false;
      }
      setPending(key);
      try {
        const sig = await send(wallet, await build(), cu);
        toast({ tone: "success", text: success, sig });
        await refresh();
        return true;
      } catch (e) {
        console.error(e);
        toast({ tone: "error", text: explainError(e) });
        return false;
      } finally {
        setPending(null);
      }
    },
    [wallet, refresh, toast],
  );

  return { run, pending };
}
