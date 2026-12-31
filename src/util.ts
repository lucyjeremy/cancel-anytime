import { useEffect, useState, useSyncExternalStore } from "react";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import * as Sentry from "@sentry/react";
import { api } from "../convex/_generated/api";
import type { GateKind } from "../convex/lib/gates";

const listeners = new Set<() => void>();
export function go(path: string, replace = false) {
  history[replace ? "replaceState" : "pushState"](null, "", path);
  scrollTo(0, 0);
  listeners.forEach((l) => l());
}
export function usePath() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      addEventListener("popstate", l);
      return () => { listeners.delete(l); removeEventListener("popstate", l); };
    },
    () => location.pathname,
  );
}

let knownOffset: number | null = null;

/**
 * Milliseconds to add to this computer's clock to get the server's. Measured
 * once per visit; pages before a run call it too, so it's ready in time.
 */
export function useOffset() {
  const clock = useMutation(api.runs.clock);
  const [offset, setOffset] = useState(knownOffset);
  useEffect(() => {
    if (knownOffset !== null) return;
    let on = true;
    const sent = Date.now();
    clock({}).then(
      (server) => {
        knownOffset = server - (sent + Date.now()) / 2;
        if (on) setOffset(knownOffset);
      },
      () => on && setOffset(0),
    );
    return () => { on = false; };
  }, [clock]);
  return offset;
}

export function useNow(offset: number | null, running: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [running]);
  return now + (offset ?? 0);
}

/** One seat per tab, so opening the link in a second tab is a second racer. */
export function playerKey() {
  try {
    const saved = sessionStorage.getItem("racer");
    if (saved) return saved;
    const key = crypto.randomUUID();
    sessionStorage.setItem("racer", key);
    return key;
  } catch {
    return (memoryKey ??= crypto.randomUUID());
  }
}
let memoryKey: string | undefined;

export function message(error: unknown) {
  if (error instanceof ConvexError) {
    if (typeof error.data === "string") return error.data;
  }
  Sentry.captureException(error);
  return "That didn't go through. Try again.";
}

export const seconds = (ms: number) => (ms / 1000).toFixed(1) + "s";
export const dollars = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

const GATE_NAMES: Record<GateKind, string> = {
  maze: "Hidden link", hold: "Phone queue", letter: "Written letter", window: "Notice period",
  reason: "Exit survey", offer: "Retention offer", negative: "Double negative", shame: "Guilt trip",
  call: "Greg", confirm: "Final confirmation", exit: "Last button",
};

/** Stored runs keep their step as text, so an old or unknown one still gets a name. */
export const gateName = (kind: string) => GATE_NAMES[kind as GateKind] ?? "Paperwork";

export const clock = (at: number) => new Date(at).toLocaleTimeString("en-GB");
