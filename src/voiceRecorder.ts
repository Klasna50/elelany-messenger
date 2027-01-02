// Records a voice message. iPhones, Android phones and computers have to be able to play what any of them recorded,
// so it is AAC wherever the device can write that, and otherwise plain WAV, which everybody can play.

const AAC = "audio/mp4;codecs=mp4a.40.2";
const WAV_RATE = 16_000;
/** So much WAV still fits into a message. */
const LONGEST_WAV_SECONDS = 9 * 60;
export const LONGEST_SECONDS = 15 * 60;
/** How many bars the picture of the sound has. */
const BARS = 44;
const LEVEL_MS = 60;

export type VoiceRecording = { file: File; seconds: number; /** One digit for each bar. */ wave: string };

export type VoiceRecorder = {
  seconds: () => number;
  /** From 0 to 1, the newest last. */
  levels: () => number[];
  pause: () => void;
  resume: () => void;
  cancel: () => void;
  /** Null if nothing was recorded. */
  finish: () => Promise<VoiceRecording | null>;
};

export const canRecord = () => typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

function chooseType(): { type: string; plays: boolean } {
  const can = (type: string) => MediaRecorder.isTypeSupported(type);
  if (can(AAC)) return { type: AAC, plays: true };
  // Apple's "audio/mp4" always holds AAC, that of others may not.
  if (navigator.vendor.startsWith("Apple") && can("audio/mp4")) return { type: "audio/mp4", plays: true };
  return { type: ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find(can) || "", plays: false };
}

/** The levels drawn together to a few bars, as digits. The loudest bar is always 9. */
export function waveOf(levels: number[]): string {
  if (!levels.length) return "1".repeat(BARS);
  const bars = Array.from({ length: BARS }, (_, i) => {
    const part = levels.slice(Math.floor((i * levels.length) / BARS), Math.max(Math.floor(((i + 1) * levels.length) / BARS), Math.floor((i * levels.length) / BARS) + 1));
    return Math.max(...part);
  });
  const loudest = Math.max(...bars, 0.02);
  return bars.map((bar) => Math.round((bar / loudest) * 9)).join("");
}

async function toWav(recorded: Blob, seconds: number): Promise<Blob> {
  const reader = new OfflineAudioContext(1, WAV_RATE, WAV_RATE);
  const sound = await reader.decodeAudioData(await recorded.arrayBuffer());
  const writer = new OfflineAudioContext(1, Math.max(1, Math.ceil(Math.min(sound.duration, seconds + 1) * WAV_RATE)), WAV_RATE);
  const source = writer.createBufferSource();
  source.buffer = sound;
  source.connect(writer.destination);
  source.start();
  const samples = (await writer.startRendering()).getChannelData(0);

  const data = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const word = (at: number, text: string) => [...text].forEach((letter, i) => data.setUint8(at + i, letter.charCodeAt(0)));
  word(0, "RIFF");
  data.setUint32(4, 36 + samples.length * 2, true);
  word(8, "WAVEfmt ");
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, 1, true);
  data.setUint32(24, WAV_RATE, true);
  data.setUint32(28, WAV_RATE * 2, true);
  data.setUint16(32, 2, true);
  data.setUint16(34, 16, true);
  word(36, "data");
  data.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) => data.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample)) * 0x7fff, true));
  return new Blob([data], { type: "audio/wav" });
}

/** Asks for the microphone if that has not been allowed yet, and starts. Throws if it is refused. */
export async function startRecording(): Promise<VoiceRecorder> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const { type, plays } = chooseType();
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 48_000 });
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    throw error;
  }
  const parts: Blob[] = [];
  recorder.ondataavailable = (event) => event.data.size && parts.push(event.data);

  const levels: number[] = [];
  const sound = new AudioContext();
  void sound.resume();
  const meter = sound.createAnalyser();
  meter.fftSize = 1024;
  sound.createMediaStreamSource(stream).connect(meter);
  const samples = new Uint8Array(meter.fftSize);
  const listening = window.setInterval(() => {
    if (recorder.state !== "recording") return;
    meter.getByteTimeDomainData(samples);
    let sum = 0;
    for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
    // Ears do not hear loudness in a straight line either.
    levels.push(Math.min(1, Math.sqrt(sum / samples.length) ** 0.7 * 1.9));
  }, LEVEL_MS);

  let before = 0;
  let since = performance.now();
  const seconds = () => (before + (since ? performance.now() - since : 0)) / 1000;
  const rest = () => {
    if (since) before += performance.now() - since;
    since = 0;
  };
  const tidy = () => {
    window.clearInterval(listening);
    stream.getTracks().forEach((track) => track.stop());
    void sound.close().catch(() => undefined);
  };
  recorder.start(1000);

  return {
    seconds,
    levels: () => levels,
    pause: () => {
      if (recorder.state !== "recording") return;
      recorder.pause();
      rest();
    },
    resume: () => {
      if (recorder.state !== "paused") return;
      recorder.resume();
      since = performance.now();
    },
    cancel: () => {
      if (recorder.state !== "inactive") recorder.stop();
      rest();
      tidy();
    },
    finish: async () => {
      rest();
      if (recorder.state !== "inactive") {
        const stopped = new Promise((done) => recorder.addEventListener("stop", done, { once: true }));
        recorder.stop();
        await stopped;
      }
      tidy();
      const length = seconds();
      const recorded = new Blob(parts, { type: (recorder.mimeType || type).split(";")[0] });
      if (!recorded.size) return null;
      let blob = recorded;
      if (!plays && length <= LONGEST_WAV_SECONDS) {
        try {
          blob = await toWav(recorded, length);
        } catch (error) {
          console.warn("The recording is sent as it is", error);
        }
      }
      const ending = blob.type === "audio/wav" ? "wav" : blob.type === "audio/mp4" ? "m4a" : blob.type.split("/")[1] || "webm";
      return { file: new File([blob], `Voice message.${ending}`, { type: blob.type }), seconds: length, wave: waveOf(levels) };
    },
  };
}
