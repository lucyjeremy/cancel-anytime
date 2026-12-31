import { convexTest } from "convex-test";
import rateLimiter from "@convex-dev/rate-limiter/test";
import schema from "../convex/schema";

export const modules = import.meta.glob(["../convex/**/*.{ts,js}", "!../convex/**/*.d.ts", "!../convex/convex.config.ts"]);
export function backend() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return t;
}
