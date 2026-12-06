/**
 * Tiny HTTP server for hosted mode: the public agent feed, resolution evidence,
 * a health check, and a devnet SOL gas drip for new users (devnet's RPC
 * airdrop is closed). CORS is open because the data is public.
 */
import fs from "fs";
import http from "http";
import path from "path";
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { cfg } from "./config";
import { relay } from "./relayer";
import { sendIxs, type Ctx } from "./rugo";

// --------------------------------------------------------------- gas drip

const day = () => new Date().toISOString().slice(0, 10);
let dripDay = day();
let dripCount = 0;
const byWallet = new Map<string, number>(); // wallet -> last drip (ms)
const byIp = new Map<string, number>(); // ip -> drips today

async function drip(ctx: Ctx, wallet: string, ip: string): Promise<[number, object]> {
  if (cfg.gasDripSol <= 0) return [404, { error: "gas drip disabled" }];
  if (day() !== dripDay) (dripDay = day(), (dripCount = 0), byIp.clear());
  let to: PublicKey;
  try {
    to = new PublicKey(wallet);
  } catch {
    return [400, { error: "invalid wallet address" }];
  }
  const now = Date.now();
  if (now - (byWallet.get(wallet) ?? 0) < 86_400_000) return [429, { error: "this wallet already received SOL today" }];
  if ((byIp.get(ip) ?? 0) >= 3) return [429, { error: "daily limit reached for this network" }];
  if (dripCount >= cfg.gasDailyCap) return [429, { error: "daily gas budget used up; try faucet.solana.com" }];
  const [mine, theirs] = await Promise.all([ctx.connection.getBalance(ctx.payer.publicKey), ctx.connection.getBalance(to)]);
  if (theirs >= 0.01 * LAMPORTS_PER_SOL) return [400, { error: "wallet already has SOL for fees" }];
  if (mine < cfg.gasReserveSol * LAMPORTS_PER_SOL) return [503, { error: "gas drip is out of funds; try faucet.solana.com" }];
  byWallet.set(wallet, now);
  byIp.set(ip, (byIp.get(ip) ?? 0) + 1);
  dripCount++;
  const lamports = Math.round(cfg.gasDripSol * LAMPORTS_PER_SOL);
  try {
    const signature = await sendIxs(ctx, [SystemProgram.transfer({ fromPubkey: ctx.payer.publicKey, toPubkey: to, lamports })], 50_000);
    return [200, { signature, sol: cfg.gasDripSol }];
  } catch (e) {
    byWallet.delete(wallet);
    dripCount--;
    return [500, { error: (e as Error).message }];
  }
}

// ------------------------------------------------------------ rUSDC faucet

const FAUCET_AMOUNT = 1_000;
const faucetByWallet = new Map<string, number>(); // wallet -> last claim (ms)
const faucetByIp = new Map<string, number>(); // ip -> claims today
let faucetDay = day();

/** Mint test rUSDC (the keeper is the mint authority). Once per hour per wallet. */
async function faucet(ctx: Ctx, wallet: string, ip: string): Promise<[number, object]> {
  if (day() !== faucetDay) (faucetDay = day(), faucetByIp.clear());
  let to: PublicKey;
  try {
    to = new PublicKey(wallet);
  } catch {
    return [400, { error: "invalid wallet address" }];
  }
  const now = Date.now();
  if (now - (faucetByWallet.get(wallet) ?? 0) < 3_600_000) return [429, { error: "this wallet claimed rUSDC in the last hour" }];
  if ((faucetByIp.get(ip) ?? 0) >= 10) return [429, { error: "daily faucet limit reached for this network" }];
  faucetByWallet.set(wallet, now);
  faucetByIp.set(ip, (faucetByIp.get(ip) ?? 0) + 1);
  const mint = cfg.usdcMint;
  const ata = getAssociatedTokenAddressSync(mint, to, true);
  try {
    const signature = await sendIxs(
      ctx,
      [
        createAssociatedTokenAccountIdempotentInstruction(ctx.payer.publicKey, ata, to, mint),
        createMintToInstruction(mint, ata, ctx.payer.publicKey, BigInt(FAUCET_AMOUNT) * 1_000_000n),
      ],
      100_000,
    );
    return [200, { signature, amount: FAUCET_AMOUNT }];
  } catch (e) {
    faucetByWallet.delete(wallet);
    return [500, { error: (e as Error).message }];
  }
}

export function startServer(lastTick: () => number, ctx?: Ctx) {
  if (!cfg.port) return;
  http
    .createServer(async (req, res) => {
      const url = (req.url ?? "/").split("?")[0];
      const send = (code: number, body: string, type = "application/json") => {
        res.writeHead(code, {
          "content-type": type,
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "content-type",
          "cache-control": "no-store",
        });
        res.end(body);
      };
      if (req.method === "OPTIONS") return send(204, "");
      if (url.startsWith("/relay/") && req.method === "POST" && ctx) {
        try {
          let raw = "";
          for await (const chunk of req) {
            raw += chunk;
            if (raw.length > 12_000) return send(413, JSON.stringify({ error: "body too large" }));
          }
          const result = await relay(ctx, url.slice(7), JSON.parse(raw));
          return send(200, JSON.stringify(result));
        } catch (e) { return send(400, JSON.stringify({ error: (e as Error).message })); }
      }
      if ((url === "/gas" || url === "/faucet") && req.method === "POST" && ctx) {
        let raw = "";
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 1024) return send(413, JSON.stringify({ error: "body too large" }));
        }
        const ip = String(req.headers["fly-client-ip"] ?? req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "").split(",")[0].trim();
        let wallet = "";
        try {
          wallet = String(JSON.parse(raw).wallet ?? "");
        } catch {
          /* falls through to invalid address */
        }
        const [code, body] = await (url === "/faucet" ? faucet : drip)(ctx, wallet, ip).catch((e) => [500, { error: (e as Error).message }] as [number, object]);
        return send(code, JSON.stringify(body));
      }
      if (url === "/health") {
        const age = Math.floor(Date.now() / 1000) - lastTick();
        return send(age < 300 ? 200 : 503, JSON.stringify({ ok: age < 300, lastTickSecsAgo: age }));
      }
      if (url === "/agent-feed.json" && cfg.agentFeedFile && fs.existsSync(cfg.agentFeedFile)) {
        return send(200, fs.readFileSync(cfg.agentFeedFile, "utf8"));
      }
      const m = url.match(/^\/evidence\/([1-9A-HJ-NP-Za-km-z]{32,44})\.json$/);
      if (m) {
        const f = path.join(cfg.evidenceDir, `${m[1]}.json`);
        if (fs.existsSync(f)) return send(200, fs.readFileSync(f, "utf8"));
      }
      send(404, JSON.stringify({ error: "not found" }));
    })
    .listen(cfg.port, () => console.log(`feed server on :${cfg.port}`));
}
