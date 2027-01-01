/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as bells from "../bells.js";
import type * as bill from "../bill.js";
import type * as crons from "../crons.js";
import type * as levels from "../levels.js";
import type * as lib_featured from "../lib/featured.js";
import type * as lib_gates from "../lib/gates.js";
import type * as lib_greg from "../lib/greg.js";
import type * as lib_monitor from "../lib/monitor.js";
import type * as lib_pick from "../lib/pick.js";
import type * as lib_policy from "../lib/policy.js";
import type * as lib_rng from "../lib/rng.js";
import type * as lib_samples from "../lib/samples.js";
import type * as limits from "../limits.js";
import type * as office from "../office.js";
import type * as races from "../races.js";
import type * as runs from "../runs.js";
import type * as voice from "../voice.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  bells: typeof bells;
  bill: typeof bill;
  crons: typeof crons;
  levels: typeof levels;
  "lib/featured": typeof lib_featured;
  "lib/gates": typeof lib_gates;
  "lib/greg": typeof lib_greg;
  "lib/monitor": typeof lib_monitor;
  "lib/pick": typeof lib_pick;
  "lib/policy": typeof lib_policy;
  "lib/rng": typeof lib_rng;
  "lib/samples": typeof lib_samples;
  limits: typeof limits;
  office: typeof office;
  races: typeof races;
  runs: typeof runs;
  voice: typeof voice;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  staticHosting: import("@convex-dev/static-hosting/_generated/component.js").ComponentApi<"staticHosting">;
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
