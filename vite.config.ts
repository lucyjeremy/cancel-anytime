import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// `--mode e2e` swaps the Convex client for a local one that talks to
// tests/e2e/server.ts, so the browser test needs no account or network.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  resolve: mode === "e2e"
    ? { alias: { "convex/react": fileURLToPath(new URL("./tests/e2e/client.tsx", import.meta.url)) } }
    : {},
}));
