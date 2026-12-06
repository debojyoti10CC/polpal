import { PublicKey } from "@solana/web3.js";
import idl from "./idl/rugo.json";

/** Public, client-side configuration. Never put API keys here: everything in VITE_* ships to the browser. */
export const config = {
  rpcUrl: import.meta.env.VITE_RPC_URL || "https://api.devnet.solana.com",
  cluster: "devnet" as const,
  rugoProgramId: new PublicKey(idl.address),
  pmAmmProgramId: new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y"),
  usdcMint: new PublicKey(import.meta.env.VITE_USDC_MINT || "8P4LWZ2Yrj58u4nLxkfS1uFyJBLVn27sbHoKTMsnzFxj"),
  pmAmmAppUrl: "https://pm-amm-devnet.vercel.app",
  /** Written by the keeper each tick (CoinGecko spot, fair value, evidence). Optional. */
  agentFeedUrl: import.meta.env.VITE_AGENT_FEED_URL || "/agent-feed.json",
  /** Keeper's devnet SOL drip (devnet's RPC airdrop is closed). Defaults to the keeper next to the feed. */
  gasUrl:
    import.meta.env.VITE_GAS_URL ||
    (/^https?:/.test(import.meta.env.VITE_AGENT_FEED_URL ?? "")
      ? import.meta.env.VITE_AGENT_FEED_URL.replace(/agent-feed\.json$/, "gas")
      : "/gas"),
  /** Keeper's rUSDC faucet, next to the gas drip. */
  get faucetUrl() {
    return this.gasUrl.replace(/gas$/, "faucet");
  },
  /** Landing site with docs and the whitepaper. */
  siteUrl: import.meta.env.VITE_SITE_URL || "https://rugo.djyo.tech",
  pollMs: 10_000,
};

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAddr = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;
