/** Stand-in for `convex/react`: same hooks, polling tests/e2e/server.ts. */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { convexToJson, ConvexError, jsonToConvex } from "convex/values";
import { getFunctionName } from "convex/server";

async function call(type: string, ref: any, args: any) {
  const res = await fetch("http://127.0.0.1:4310", { method: "POST", body: JSON.stringify({ type, name: getFunctionName(ref), args: convexToJson(args) }) });
  const body = await res.json();
  if (body.error !== undefined) throw body.convex ? new ConvexError(body.error) : new Error(body.error);
  return jsonToConvex(body.value);
}
export class ConvexReactClient { constructor(_url: string) {} }
export const ConvexProvider = ({ children }: { children: ReactNode; client: unknown }) => <>{children}</>;
export function useQuery(ref: any, args: any) {
  const key = args === "skip" ? "skip" : getFunctionName(ref) + JSON.stringify(args);
  const [state, setState] = useState<{ key: string; json: string }>();
  useEffect(() => {
    if (key === "skip") return;
    let on = true;
    const tick = async () => {
      const value = await call("query", ref, args).catch(() => undefined);
      const json = JSON.stringify(value);
      if (on && json) setState((s) => (s?.key === key && s.json === json ? s : { key, json }));
      if (on) setTimeout(tick, 60);
    };
    void tick();
    return () => { on = false; };
  }, [key]);
  return state?.key === key ? JSON.parse(state.json) : undefined;
}
export const useConvexConnectionState = () => ({ timeOfOldestInflightRequest: null });
const useCall = (type: string) => (ref: any) => {
  const name = getFunctionName(ref);
  return useCallback((args: any) => call(type, ref, args ?? {}), [name]);
};
export const useMutation = useCall("mutation");
export const useAction = useCall("action");
