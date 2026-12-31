import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { SMALL_PRINT } from "../convex/lib/greg";
import { MAX_TALK_MS, micReady, openMic, record } from "./mic";
import * as sound from "./sound";
import { message } from "./util";

export type Mood = "hopeful" | "thrilled" | "hurt";

/** Greg, in the same blue ink as the form. */
export function Badge({ mood, talking }: { mood: Mood; talking: boolean }) {
  const brow = { hopeful: ["M38 47q7-6 14-2", "M68 45q7-4 14 2"], thrilled: ["M37 42q8-8 16-1", "M67 41q8-7 16 1"], hurt: ["M38 45q8 0 14 5", "M68 50q6-5 14-5"] }[mood];
  const mouth = { hopeful: "M47 78q13 9 26 0", thrilled: "M44 75q16 20 32 0z", hurt: "M48 83q12-9 24 0" }[mood];
  return (
    <svg className={`badge ${talking ? "talking" : ""}`} viewBox="0 0 120 150" role="img" aria-label={`Greg from Retention, looking ${mood}`}>
      <path d="M50 2h20v12H50z" fill="none" stroke="currentColor" strokeWidth="3" />
      <rect x="6" y="14" width="108" height="132" fill="var(--white)" stroke="currentColor" strokeWidth="3.5" />
      <path d="M31 62c-3-30 10-40 30-40s31 11 28 41c-1 20-12 35-28 35S33 82 31 62z" fill="none" stroke="currentColor" strokeWidth="3" />
      <path d="M31 52c5-9 7-15 8-20 10 9 32 8 44 3 1 7 3 11 6 16 2-22-8-33-28-33S28 30 31 52z" fill="currentColor" />
      {brow.map((d) => <path key={d} d={d} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />)}
      <circle cx="46" cy="58" r="3.2" fill="currentColor" /><circle cx="75" cy="58" r="3.2" fill="currentColor" />
      <path d="M60 60l-4 11h6" fill="none" stroke="currentColor" strokeWidth="2.5" />
      <path className="mouth" d={mouth} fill={mood === "thrilled" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <ellipse className="speech" cx="60" cy="80" rx="8" ry="6" fill="currentColor" />
      <path d="M29 57v14M91 57v14" stroke="currentColor" strokeWidth="8" strokeLinecap="round" />
      <path d="M29 72c1 14 12 21 24 20" fill="none" stroke="currentColor" strokeWidth="2.5" />
      <path d="M26 108h68" stroke="currentColor" strokeWidth="2" />
      <text x="60" y="126" textAnchor="middle" fontSize="19" fontWeight="800" fill="currentColor">GREG</text>
      <text x="60" y="140" textAnchor="middle" fontSize="10.5" fill="currentColor">Retention</text>
    </svg>
  );
}

/** Says a line in Greg's recorded voice, or mumbles it if there's no recording. */
export function useGregSays(line: string, take = 0) {
  const clips = useQuery(api.voice.clips, {});
  const [talking, setTalking] = useState(false);
  const url = clips?.find((clip) => clip.text === line)?.url;
  const ready = clips !== undefined;
  useEffect(() => {
    if (!ready || !line) return;
    setTalking(true);
    const stop = sound.speak(line, url ?? null, () => setTalking(false));
    return () => {
      stop();
      setTalking(false);
    };
  }, [line, url, ready, take]);
  return talking;
}

export function Call({ run, step, question, heard, back }: {
  run: Id<"runs">; step: number; question: string;
  heard: { verdict: string; word: string; reply: string } | null;
  back: () => void;
}) {
  const say = useMutation(api.runs.say);
  const listen = useAction(api.voice.listen);
  const [text, setText] = useState("");
  const [said, setSaid] = useState("");
  const [state, setState] = useState<"idle" | "recording" | "sending">("idle");
  const [error, setError] = useState("");
  const [typing, setTyping] = useState(() => !micReady());
  const hears = useQuery(api.voice.available, {});
  const tape = useRef<ReturnType<typeof record>>(null);
  const limit = useRef<ReturnType<typeof setTimeout>>(undefined);
  // On a new question the last thing he heard belongs to an earlier call.
  const line = said && heard ? heard.reply : question;
  const talking = useGregSays(line);

  async function talk() {
    setError("");
    if (await openMic()) setTyping(false);
    else setError("Your browser didn't let us use the microphone. Typing works just as well.");
  }

  async function send(work: () => Promise<{ outcome: string; text?: string }>) {
    setState("sending");
    setError("");
    try {
      const result = await work();
      if (result.text !== undefined) setSaid(result.text || "…");
      if (result.outcome === "back") {
        sound.stamp();
        back();
      } else if (result.outcome !== "ignored") sound.paper();
    } catch (e) {
      setError(message(e));
      setTyping(true);
    }
    setState("idle");
  }
  function type(e: FormEvent) {
    e.preventDefault();
    const words = text.trim();
    if (!words || state !== "idle") return;
    setSaid(words);
    setText("");
    void send(() => say({ run, step, text: words }));
  }
  function press() {
    if (state !== "idle") return;
    sound.hush();
    tape.current = record();
    if (!tape.current) return setTyping(true);
    setState("recording");
    limit.current = setTimeout(() => void letGo(), MAX_TALK_MS);
  }
  async function letGo() {
    clearTimeout(limit.current);
    const current = tape.current;
    if (!current) return;
    tape.current = null;
    setState("sending");
    const audio = await current.stop();
    if (!audio) {
      setState("idle");
      return setError("Too short. Hold the button while you talk.");
    }
    await send(() => listen({ run, step, audio }));
  }
  useEffect(() => () => {
    clearTimeout(limit.current);
    void tape.current?.stop();
  }, []);

  return (
    <div className="call">
      <div className="caller">
        <Badge mood={heard?.verdict === "out" ? "hurt" : "hopeful"} talking={talking} />
        <div className="bubbles" role="log" aria-live="polite">
          {said && <p className="you">“{said}”</p>}
          <p className="says">{line}</p>
        </div>
      </div>
      {!typing && (
        <button
          className={`talk ${state}`}
          disabled={state === "sending"}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); press(); }}
          onPointerUp={() => void letGo()}
          onPointerCancel={() => void letGo()}
          onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); if (state === "recording") void letGo(); else press(); } }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {state === "recording" ? "Listening. Let go to send" : state === "sending" ? "Greg is thinking…" : "Hold to talk"}
        </button>
      )}
      {typing && (
        <form onSubmit={type} className="reply">
          <label className="field">Your answer
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={120} autoComplete="off" autoCapitalize="sentences" enterKeyHint="send" />
          </label>
          <button className="btn solid" disabled={state !== "idle" || !text.trim()}>Say it</button>
        </form>
      )}
      {!typing && <button className="textlink" onClick={() => setTyping(true)}>Type it instead</button>}
      {typing && hears && <button className="btn" onClick={() => void talk()}>Say it out loud (uses the microphone)</button>}
      {error && <p className="failure" role="alert">{error}</p>}
      <p className="smallprint">{SMALL_PRINT}{!typing && " Your voice goes to AssemblyAI to be written down. We don't keep it."}</p>
    </div>
  );
}
