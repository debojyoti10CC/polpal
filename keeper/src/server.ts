/**
 * Tiny read-only HTTP server for hosted mode: the public agent feed, resolution
 * evidence and a health check. CORS is open because the data is public.
 */
import fs from "fs";
import http from "http";
import path from "path";
import { cfg } from "./config";

export function startServer(lastTick: () => number) {
  if (!cfg.port) return;
  http
    .createServer((req, res) => {
      const url = (req.url ?? "/").split("?")[0];
      const send = (code: number, body: string, type = "application/json") => {
        res.writeHead(code, { "content-type": type, "access-control-allow-origin": "*", "cache-control": "no-store" });
        res.end(body);
      };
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
