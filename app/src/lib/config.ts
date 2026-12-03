import { PublicKey } from "@solana/web3.js";
import idl from "./idl/polylend.json";

/** Public, client-side configuration. Never put API keys here: everything in VITE_* ships to the browser. */
export const config = {
  rpcUrl: import.meta.env.VITE_RPC_URL || "https://api.devnet.solana.com",
  cluster: "devnet" as const,
  polylendProgramId: new PublicKey(idl.address),
  pmAmmProgramId: new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y"),
  usdcMint: new PublicKey(import.meta.env.VITE_USDC_MINT || "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"),
  faucetUrl: "https://pm-amm-devnet.vercel.app/api/faucet",
  pmAmmAppUrl: "https://pm-amm-devnet.vercel.app",
  /** Written by the keeper each tick (CoinGecko spot, fair value, evidence). Optional. */
  agentFeedUrl: import.meta.env.VITE_AGENT_FEED_URL || "/agent-feed.json",
  pollMs: 10_000,
};

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAddr = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;
