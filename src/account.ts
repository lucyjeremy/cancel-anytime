import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";

/**
 * The browser remembers which runs were yours. Whether they were charged is
 * the server's business, and it says so when you come back.
 */
type Memory = { runs: string[]; left: Record<string, number>; seen: string[] };
const KEY = "account";
const EMPTY: Memory = { runs: [], left: {}, seen: [] };
let memory: Memory | null = null;
const listeners = new Set<() => void>();

function load(): Memory {
  if (memory) return memory;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (Array.isArray(saved?.runs) && Array.isArray(saved?.seen) && saved?.left) return (memory = saved);
  } catch {
    // Unreadable or blocked: start a new account.
  }
  return (memory = EMPTY);
}
function save(next: Memory) {
  memory = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Kept for this tab only.
  }
  listeners.forEach((l) => l());
}

export function remember(run: string) {
  const { runs, left, seen } = load();
  if (runs.includes(run)) return;
  const kept = [run, ...runs].slice(0, 20);
  const only = (ids: string[]) => ids.filter((id) => kept.includes(id));
  save({ runs: kept, seen: only(seen), left: Object.fromEntries(only(Object.keys(left)).map((id) => [id, left[id]])) });
}
/** Notes when the player walked out, on the server's clock. */
export const walkedOut = (run: string, at: number) => save({ ...load(), left: { ...load().left, [run]: at } });
export const cameBack = (run: string) => {
  const { [run]: _gone, ...left } = load().left;
  save({ ...load(), left });
};
export const settle = (run: string) => load().seen.includes(run) || save({ ...load(), seen: [...load().seen, run] });
export const lastRun = () => load().runs[0];
export const leftAt = (run: string): number | null => load().left[run] ?? null;

const subscribe = (l: () => void) => {
  const other = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    memory = null;
    l();
  };
  listeners.add(l);
  addEventListener("storage", other);
  return () => {
    listeners.delete(l);
    removeEventListener("storage", other);
  };
};

export function useAccount() {
  const mine = useSyncExternalStore(subscribe, load);
  const bill = useQuery(api.runs.account, mine.runs.length ? { runs: mine.runs } : "skip");
  return useMemo(() => {
    if (!bill) return null;
    const unseen = bill.runs.filter((r) => !mine.seen.includes(r.run));
    return {
      ...bill,
      left: mine.left,
      /** Charged behind your back. */
      surprise: unseen.find((r) => r.status === "charged") ?? null,
      /** Still counting down somewhere. */
      open: bill.runs.find((r) => r.status === "running") ?? null,
    };
  }, [bill, mine]);
}

/** Watches for the player closing the tab, hiding it, or wandering off mid-run. */
export function useWalkout(run: string, running: boolean, offset: number | null) {
  useEffect(() => {
    if (!running || offset === null) return;
    const gone = () => walkedOut(run, Date.now() + offset);
    const back = () => (document.visibilityState === "hidden" ? gone() : cameBack(run));
    cameBack(run);
    addEventListener("pagehide", gone);
    document.addEventListener("visibilitychange", back);
    return () => {
      removeEventListener("pagehide", gone);
      document.removeEventListener("visibilitychange", back);
      gone();
    };
  }, [run, running, offset]);
}
