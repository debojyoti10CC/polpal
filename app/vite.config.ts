import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  define: { "process.env": {}, global: "globalThis" },
  resolve: { alias: { buffer: "buffer/" } },
  optimizeDeps: { include: ["buffer"] },
  // Dev: forward the gas drip to a local keeper started with PORT=8787.
  server: { port: 5173, proxy: { "/gas": "http://localhost:8787", "/relay": "http://localhost:8787" } },
});
