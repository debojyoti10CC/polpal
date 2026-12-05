import "dotenv/config";
import fs from "fs";
import path from "path";
import { Keypair, PublicKey } from "@solana/web3.js";
import idl from "./idl/polylend.json";

/**
 * Where the agent keeps state (market registry, evidence, public feed).
 * Hosted: set DATA_DIR to a persistent volume. Local default: this folder.
 */
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.resolve(__dirname, "..");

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
  dataDir,
  marketsFile: path.join(dataDir, "markets.json"),
  faucetUrl: "https://pm-amm-devnet.vercel.app/api/faucet",
  /** Resolution evidence JSON files (hash of each is in the resolve memo). */
  evidenceDir: path.join(dataDir, "evidence"),
  /** Agent scout: candidate assets "coingeckoId:SYMBOL,...", markets kept open, cadence, sizing. */
  agentCoins: process.env.AGENT_COINS || "solana:SOL,bitcoin:BTC,ethereum:ETH",
  agentTargetLive: Number(process.env.AGENT_TARGET_LIVE ?? 4),
  agentScoutSecs: Number(process.env.AGENT_SCOUT_SECS || 600),
  agentHours: Number(process.env.AGENT_HOURS || 24),
  agentLiquidity: Number(process.env.AGENT_LIQUIDITY || 200),
  agentCeiling: Number(process.env.AGENT_CEILING || 300),
  /** Public JSON feed for the web app ("" disables). */
  agentFeedFile:
    process.env.AGENT_FEED_FILE ??
    (process.env.DATA_DIR
      ? path.join(dataDir, "agent-feed.json")
      : path.resolve(__dirname, "..", "..", "app", "public", "agent-feed.json")),
  /** CoinGecko category screened for long-tail markets ("" disables). */
  agentCategory: process.env.AGENT_CATEGORY ?? "solana-ecosystem",
  /** Above this market cap a token is not long tail. */
  agentMaxMcap: Number(process.env.AGENT_MAX_MCAP || 3_000_000_000),
  /** Live long-tail markets to keep before falling back to core assets. */
  agentLongTailSlots: Number(process.env.AGENT_LONG_TAIL_SLOTS ?? 2),
  agentMinVolume: Number(process.env.AGENT_MIN_VOLUME || 5_000_000),
  agentMinMcap: Number(process.env.AGENT_MIN_MCAP || 25_000_000),
  /** Serve the feed + evidence over HTTP on this port (hosted mode). */
  port: Number(process.env.PORT || 0),
  /** POST /gas sends this much devnet SOL to a new wallet (0 disables). Devnet's RPC faucet is closed. */
  gasDripSol: Number(process.env.GAS_DRIP_SOL ?? 0.05),
  /** Total drips per UTC day across all wallets. */
  gasDailyCap: Number(process.env.GAS_DAILY_CAP || 100),
  /** Never drip below this keeper balance (SOL): keeps funds for oracle pushes. */
  gasReserveSol: Number(process.env.GAS_RESERVE_SOL || 2),
};

/**
 * Load a keypair. Hosted: KEEPER_SECRET_KEY holds the JSON byte array (a
 * platform secret, never a file in the image). Local: read the file, creating
 * a fresh devnet keypair if it does not exist.
 */
export function loadKeypair(file: string): Keypair {
  const secret = process.env.KEEPER_SECRET_KEY;
  if (secret && (file === cfg.keeperKeypairPath || file === cfg.adminKeypairPath)) {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret)));
  }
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
  /** Listing risk tier chosen by the agent ("A" safest). */
  tier?: { tier: string; maxLtvBps: number; liqThresholdBps: number; ceiling: number; reason: string };
  /** "core" or "long-tail" (from the scout's screen). */
  group?: string;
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
  if (!fs.existsSync(cfg.marketsFile)) {
    // First boot on a fresh volume: seed from SEED_REGISTRY (public market metadata, not secret).
    if (process.env.SEED_REGISTRY) {
      fs.mkdirSync(path.dirname(cfg.marketsFile), { recursive: true });
      fs.writeFileSync(cfg.marketsFile, process.env.SEED_REGISTRY);
    } else return {};
  }
  return JSON.parse(fs.readFileSync(cfg.marketsFile, "utf8"));
}

export function saveMarketMeta(meta: MarketMeta) {
  const reg = loadRegistry();
  reg[meta.pmMarket] = meta;
  fs.writeFileSync(cfg.marketsFile, JSON.stringify(reg, null, 2));
}
