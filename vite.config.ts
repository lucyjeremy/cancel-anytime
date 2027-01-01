import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** Which version a problem report is about. */
function release() {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "";
  }
}

// `--mode e2e` swaps the Convex client for a local one that talks to
// tests/e2e/server.ts, so the browser test needs no account or network.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: { "import.meta.env.VITE_RELEASE": JSON.stringify(release()) },
  resolve: mode === "e2e"
    ? { alias: { "convex/react": fileURLToPath(new URL("./tests/e2e/client.tsx", import.meta.url)) } }
    : {},
}));
