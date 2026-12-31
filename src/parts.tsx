import { useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { isMuted, onMuteChange, setMuted } from "./sound";
import { go } from "./util";

/** A sheet of the triplicate form. `copies` shows the yellow and pink underneath. */
export function Sheet({ children, tone = "white", copies = false, className = "" }: {
  children: ReactNode; tone?: "white" | "canary" | "pink"; copies?: boolean; className?: string;
}) {
  return <div className={`sheet ${tone} ${copies ? "copies" : ""} ${className}`}>{children}</div>;
}

export function Link({ to, children, className }: { to: string; children: ReactNode; className?: string }) {
  const click = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    go(to);
  };
  return <a href={to} onClick={click} className={className}>{children}</a>;
}

export function Copy({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState(label);
  return (
    <button
      className="btn"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => { setState("Copied"); setTimeout(() => setState(label), 1500); },
          () => prompt("Copy this:", text),
        )
      }
    >
      {state}
    </button>
  );
}

export function Mute() {
  const muted = useSyncExternalStore(onMuteChange, isMuted);
  return (
    <button className="textlink mute" aria-pressed={muted} onClick={() => setMuted(!muted)}>
      {muted ? "Sound off" : "Sound on"}
    </button>
  );
}

export const Failure = ({ children }: { children: ReactNode }) =>
  children ? <p className="failure" role="alert">{children}</p> : null;
