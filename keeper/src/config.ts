import "dotenv/config";
import fs from "fs";
import path from "path";
import { Keypair, PublicKey } from "@solana/web3.js";
import idl from "./idl/polylend.json";

export const cfg = {
  rpcUrl: process.env.RPC_URL || "https://api.devnet.solana.com",
  keeperKeypairPath: process.env.KEEPER_KEYPAIR || "./keeper-wallet.json",
  adminKeypairPath: process.env.ADMIN_KEYPAIR || process.env.KEEPER_KEYPAIR || "./keeper-wallet.json",
  usdcMint: new PublicKey(process.env.USDC_MINT || "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"),
  pmAmmProgramId: new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y"),
  polylendProgramId: new PublicKey(idl.address),
  coingeckoApiKey: process.env.COINGECKO_API_KEY || "",
  coingeckoPlan: (process.env.COINGECKO_PLAN || "pro") as "pro" | "demo",
  intervalSecs: Number(process.env.KEEPER_INTERVAL_SECS || 20),
  dryRun: process.env.DRY_RUN === "1",
  /** Registry of markets we created: pm-AMM market -> question metadata. */
  marketsFile: path.resolve(__dirname, "..", "markets.json"),
  faucetUrl: "https://pm-amm-devnet.vercel.app/api/faucet",
  /** Resolution evidence JSON files (hash of each is in the resolve memo). */
  evidenceDir: path.resolve(__dirname, "..", "evidence"),
  /** Agent scout: candidate assets "coingeckoId:SYMBOL,...", markets kept open, cadence, sizing. */
  agentCoins: process.env.AGENT_COINS || "solana:SOL,bitcoin:BTC,ethereum:ETH,jupiter-exchange-solana:JUP,bonk:BONK",
  agentTargetLive: Number(process.env.AGENT_TARGET_LIVE ?? 3),
  agentScoutSecs: Number(process.env.AGENT_SCOUT_SECS || 600),
  agentHours: Number(process.env.AGENT_HOURS || 24),
  agentLiquidity: Number(process.env.AGENT_LIQUIDITY || 200),
  agentCeiling: Number(process.env.AGENT_CEILING || 300),
  /** Public JSON feed for the web app ("" disables). */
  agentFeedFile:
    process.env.AGENT_FEED_FILE === undefined
      ? path.resolve(__dirname, "..", "..", "app", "public", "agent-feed.json")
      : process.env.AGENT_FEED_FILE,
};

/** Load a keypair file, creating a fresh devnet keypair if it does not exist. */
export function loadKeypair(file: string): Keypair {
  const p = path.resolve(file);
  if (fs.existsSync(p)) {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
  }
  const kp = Keypair.generate();
  fs.writeFileSync(p, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  console.log(`created ${p} (devnet only, never reuse on mainnet): ${kp.publicKey.toBase58()}`);
  return kp;
}

/** What the agent knows about a market it created ("Will COIN be above STRIKE at END?"). */
export interface MarketMeta {
  pmMarket: string;
  marketId: number;
  coingeckoId: string;
  strike: number;
  endTs: number;
  question: string;
  createdAt: number;
  openingFairPrice: number;
  sigma: number;
  /** Set by the agent when it settles the market (or sees it settled elsewhere). */
  resolution?: {
    side: "yes" | "no";
    priceUsd?: number;
    pointTs?: number;
    /** SHA-256 of the evidence JSON (keeper/evidence/<market>.json), also in the memo. */
    hash?: string;
    sig?: string;
    external?: boolean;
  };
}

export function loadRegistry(): Record<string, MarketMeta> {
  if (!fs.existsSync(cfg.marketsFile)) return {};
  return JSON.parse(fs.readFileSync(cfg.marketsFile, "utf8"));
}

export function saveMarketMeta(meta: MarketMeta) {
  const reg = loadRegistry();
  reg[meta.pmMarket] = meta;
  fs.writeFileSync(cfg.marketsFile, JSON.stringify(reg, null, 2));
}
