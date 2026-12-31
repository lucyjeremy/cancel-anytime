/**
 * Every sound is made on the spot with Web Audio, so there is nothing to
 * download and nothing to license. Browsers allow it only after a click, and
 * a run always starts with one.
 */
let audio: AudioContext | null = null;
let muted = read();
const listeners = new Set<() => void>();

function read() {
  try {
    return localStorage.getItem("muted") === "1";
  } catch {
    return false;
  }
}

export const isMuted = () => muted;
export function onMuteChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export function setMuted(next: boolean) {
  muted = next;
  try {
    localStorage.setItem("muted", next ? "1" : "0");
  } catch {
    // Private windows can refuse. The choice then lasts until the tab closes.
  }
  if (next) hush();
  listeners.forEach((l) => l());
}

/** Call from a click so later sounds are allowed. */
export function wake() {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
  } catch {
    audio = null;
  }
}

function ready(): AudioContext | null {
  return !muted && audio?.state === "running" ? audio : null;
}

function note(ctx: AudioContext, out: AudioNode, type: OscillatorType, hz: number, at: number, length: number, volume: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = hz;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

function noise(ctx: AudioContext, at: number, length: number, volume: number, cutoff: number) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = cutoff;
  const gain = ctx.createGain();
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start(at);
}

export function tick(urgent: boolean) {
  const ctx = ready();
  if (ctx) note(ctx, ctx.destination, "square", urgent ? 1250 : 900, ctx.currentTime, 0.035, 0.05);
}
export function paper() {
  const ctx = ready();
  if (ctx) noise(ctx, ctx.currentTime, 0.16, 0.12, 5200);
}
export function stamp() {
  const ctx = ready();
  if (!ctx) return;
  const at = ctx.currentTime;
  noise(ctx, at, 0.09, 0.7, 900);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.setValueAtTime(140, at);
  osc.frequency.exponentialRampToValueAtTime(45, at + 0.13);
  gain.gain.setValueAtTime(0.5, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + 0.2);
}
/** A till drawer. */
export function charge() {
  const ctx = ready();
  if (!ctx) return;
  stamp();
  const at = ctx.currentTime + 0.22;
  for (const [i, hz] of [1568, 2093, 2637].entries()) note(ctx, ctx.destination, "triangle", hz, at + i * 0.07, 0.7, 0.13);
}
export function free() {
  const ctx = ready();
  if (!ctx) return;
  stamp();
  const at = ctx.currentTime + 0.25;
  for (const [i, hz] of [523, 659, 784, 1047].entries()) note(ctx, ctx.destination, "triangle", hz, at + i * 0.09, 0.45, 0.14);
}

/** You joined. One bright chord, gone before you can enjoy it. */
export function welcome() {
  const ctx = ready();
  if (!ctx) return;
  stamp();
  const at = ctx.currentTime + 0.2;
  for (const [i, hz] of [523, 659, 784].entries()) note(ctx, ctx.destination, "triangle", hz, at + i * 0.05, 0.8, 0.12);
}

let quiet: (() => void) | null = null;
/** Stops whoever is talking, so the microphone doesn't hear them. */
export function hush() {
  quiet?.();
  stopHold();
}

/** Plays a recorded line, or mumbles one blip a syllable down the phone line. */
export function speak(line: string, url: string | null, done: () => void): () => void {
  const ctx = ready();
  const syllables = Math.max(3, (line.match(/[aeiouy]+/gi) ?? []).length);
  let over = false;
  const finish = () => {
    if (over) return;
    over = true;
    quiet = null;
    done();
  };
  if (!ctx) {
    const timer = setTimeout(finish, syllables * 130);
    return () => { clearTimeout(timer); finish(); };
  }
  if (url) {
    const player = new Audio(url);
    player.onended = finish;
    player.onerror = finish;
    void player.play().catch(finish);
    quiet = () => { player.pause(); finish(); };
    return quiet;
  }
  const out = ctx.createBiquadFilter();
  out.type = "bandpass";
  out.frequency.value = 900;
  out.Q.value = 0.8;
  const volume = ctx.createGain();
  volume.gain.value = 1;
  out.connect(volume).connect(ctx.destination);
  for (let i = 0; i < syllables; i++) {
    const code = line.charCodeAt((i * 7) % line.length);
    const lift = line.endsWith("?") && i > syllables - 3 ? 45 : 0;
    note(ctx, out, "sawtooth", 105 + (code % 9) * 6 + lift, ctx.currentTime + 0.05 + i * 0.125, 0.12, 0.35);
  }
  const timer = setTimeout(finish, syllables * 125 + 100);
  quiet = () => { clearTimeout(timer); volume.gain.value = 0; finish(); };
  return quiet;
}

/** Hold music: four bars of something nobody asked for, down a bad phone line. */
const TUNE = [
  [392, 494, 587, 494, 659, 587, 494, 587], [349, 440, 523, 440, 587, 523, 440, 523],
  [330, 392, 494, 392, 587, 494, 392, 494], [294, 370, 440, 523, 587, 523, 440, 370],
];
const BASS = [98, 87, 82, 73];
let hold: { line: GainNode; timer: ReturnType<typeof setInterval> } | null = null;

export function startHold() {
  const ctx = ready();
  if (!ctx || hold) return;
  const line = ctx.createGain();
  line.gain.value = 0.8;
  const high = ctx.createBiquadFilter();
  high.type = "highpass";
  high.frequency.value = 320;
  const low = ctx.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.value = 2600;
  line.connect(high).connect(low).connect(ctx.destination);
  const beat = 0.21;
  let bar = 0;
  let next = ctx.currentTime + 0.05;
  const play = () => {
    while (next < ctx.currentTime + 0.6) {
      TUNE[bar % 4].forEach((hz, i) => note(ctx, line, "triangle", hz, next + i * beat, beat * 1.5, 0.16));
      for (const i of [0, 3, 6]) note(ctx, line, "sawtooth", BASS[bar % 4] * 4, next + i * beat, beat * 1.2, 0.05);
      next += beat * 8;
      bar++;
    }
  };
  play();
  hold = { line, timer: setInterval(play, 200) };
}
export function stopHold() {
  if (!hold) return;
  clearInterval(hold.timer);
  const { line } = hold;
  if (audio) line.gain.setTargetAtTime(0, audio.currentTime, 0.03);
  setTimeout(() => line.disconnect(), 300);
  hold = null;
}
