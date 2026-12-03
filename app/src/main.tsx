import { Buffer } from "buffer";
(globalThis as any).Buffer ??= Buffer;

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/app.css";

// Load the app after the Buffer polyfill is in place (web3.js / Anchor need it at import time).
import("./App").then(({ App }) => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
