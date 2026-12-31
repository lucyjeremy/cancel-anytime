/** Records one short answer and hands back 16 kHz mono WAV. Nothing is kept. */
const RATE = 16_000;
export const MAX_TALK_MS = 5_000;
let stream: MediaStream | null = null;

export const micReady = () => !!stream && stream.getAudioTracks().some((track) => track.readyState === "live");

/** Asks before the clock starts, so the permission box never costs time. */
export async function openMic(): Promise<boolean> {
  if (micReady()) return true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    return true;
  } catch {
    stream = null;
    return false;
  }
}
export function closeMic() {
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
}

export function record(): { stop: () => Promise<ArrayBuffer | null> } | null {
  if (!stream || typeof MediaRecorder === "undefined") return null;
  const parts: Blob[] = [];
  const recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (e) => void parts.push(e.data);
  const ended = new Promise<void>((done) => (recorder.onstop = () => done()));
  recorder.start();
  return {
    async stop() {
      if (recorder.state !== "inactive") recorder.stop();
      await ended;
      try {
        return await toWav(new Blob(parts, { type: recorder.mimeType }));
      } catch {
        return null;
      }
    },
  };
}

async function toWav(blob: Blob): Promise<ArrayBuffer | null> {
  const decoder = new OfflineAudioContext(1, 1, RATE);
  const sound = await decoder.decodeAudioData(await blob.arrayBuffer());
  const seconds = Math.min(sound.duration, MAX_TALK_MS / 1000);
  if (seconds < 0.25) return null;
  const mix = new OfflineAudioContext(1, Math.ceil(seconds * RATE), RATE);
  const source = mix.createBufferSource();
  source.buffer = sound;
  source.connect(mix.destination);
  source.start();
  return wav((await mix.startRendering()).getChannelData(0));
}

export function wav(samples: Float32Array): ArrayBuffer {
  const out = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, value: string) => [...value].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  out.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, RATE, true);
  out.setUint32(28, RATE * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  text(36, "data");
  out.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return out.buffer as ArrayBuffer;
}
