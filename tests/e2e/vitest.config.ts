import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["tests/e2e/server.test.ts"], server: { deps: { inline: ["convex-test"] } } } });
