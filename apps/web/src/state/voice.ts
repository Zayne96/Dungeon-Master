/**
 * Voice in and out. The narrator interface lets a premium TTS provider slot in
 * later (see docs/DECISIONS.md); the default uses the browser's own voices,
 * which cost nothing and work offline on most devices.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

export interface SpeakOptions {
  mood?: string;
  /** Browser voice name to prefer. */
  voice?: string;
  /** Game server to ask for the storyteller voice; the browser voice is used if it has none. */
  server?: string | undefined;
  /** Kokoro voice id for the storyteller (server or this device). */
  storyVoice?: string;
  /** Run Kokoro on this device when no server voice is available. */
  deviceKokoro?: boolean;
}

export interface Narrator {
  speak(text: string, opts?: SpeakOptions): void;
  stop(): void;
}

const MOOD_PACE: Record<string, { rate: number; pitch: number }> = {
  calm: { rate: 0.95, pitch: 0.9 },
  tense: { rate: 1.02, pitch: 0.85 },
  eerie: { rate: 0.88, pitch: 0.8 },
  triumphant: { rate: 1.0, pitch: 1.0 },
  sombre: { rate: 0.86, pitch: 0.82 },
  playful: { rate: 1.05, pitch: 1.05 },
  combat: { rate: 1.08, pitch: 0.9 },
};

/** Prefer a natural-sounding English voice; British voices suit the tome. */
export function pickVoice(
  voices: SpeechSynthesisVoice[],
  wanted?: string,
): SpeechSynthesisVoice | undefined {
  if (wanted) {
    const v = voices.find((x) => x.name === wanted);
    if (v) return v;
  }
  const en = voices.filter((v) => v.lang.toLowerCase().startsWith("en"));
  const score = (v: SpeechSynthesisVoice) =>
    (/natural|neural|premium|enhanced/i.test(v.name) ? 4 : 0) +
    (/en-GB/i.test(v.lang) ? 2 : 0) +
    (/daniel|arthur|george|ryan|male/i.test(v.name) ? 1 : 0);
  return en.sort((a, b) => score(b) - score(a))[0];
}

/** Splits narration into sentences for captions, keeping closing quotes with their sentence. */
export function sentences(text: string): string[] {
  return (text.match(/[^.!?…]+(?:[.!?…]+["”’')]*|$)\s*/g) ?? [text])
    .map((x) => x.trim())
    .filter(Boolean);
}

/** The sentence being spoken right now, for captions. */
let caption: string | null = null;
const captionListeners = new Set<() => void>();
function setCaption(c: string | null) {
  caption = c;
  captionListeners.forEach((l) => l());
}
export function useCaption(): string | null {
  return useSyncExternalStore(
    (fn) => {
      captionListeners.add(fn);
      return () => captionListeners.delete(fn);
    },
    () => caption,
    () => null,
  );
}

/** Servers found to have no premium voice, so they are not asked again. */
const voiceless = new Set<string>();

/**
 * Speaks narration one line after another. Uses the game server's premium
 * voice when it has one, and the browser's own voices otherwise (or if the
 * server fails mid-game), showing each sentence as a caption while it plays.
 */
class QueueNarrator implements Narrator {
  private queue: { text: string; opts: SpeakOptions }[] = [];
  private busy = false;
  private generation = 0;
  private audio: HTMLAudioElement | null = null;

  speak(text: string, opts: SpeakOptions = {}) {
    this.queue.push({ text, opts });
    if (!this.busy) void this.next();
  }
  stop() {
    this.generation++;
    this.queue = [];
    this.busy = false;
    this.audio?.pause();
    this.audio = null;
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    setCaption(null);
  }
  private async next() {
    const item = this.queue.shift();
    if (!item) {
      this.busy = false;
      setCaption(null);
      return;
    }
    this.busy = true;
    const gen = this.generation;
    const { server } = item.opts;
    let done = false;
    if (server && !voiceless.has(server)) done = await this.playServer(item.text, item.opts, gen);
    if (!done && item.opts.deviceKokoro && gen === this.generation)
      done = await this.playDevice(item.text, item.opts, gen);
    if (!done && gen === this.generation) await this.playBrowser(item.text, item.opts, gen);
    if (gen === this.generation) void this.next();
  }
  private async playServer(text: string, opts: SpeakOptions, gen: number): Promise<boolean> {
    try {
      const res = await fetch(`${opts.server}/api/tts`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          text,
          ...(opts.mood ? { mood: opts.mood } : {}),
          ...(opts.storyVoice ? { voice: opts.storyVoice } : {}),
        }),
      });
      if (res.status === 404) {
        voiceless.add(opts.server!);
        return false;
      }
      if (!res.ok) return false;
      const url = URL.createObjectURL(await res.blob());
      if (gen === this.generation) await this.playUrl(url, text);
      URL.revokeObjectURL(url);
      return true;
    } catch {
      return false;
    }
  }
  private async playDevice(text: string, opts: SpeakOptions, gen: number): Promise<boolean> {
    try {
      const { kokoroSpeak } = await import("./kokoro");
      const speed = MOOD_PACE[opts.mood ?? "calm"]?.rate ?? 0.95;
      // Sentence by sentence, so the first words come quickly on slower devices.
      const parts = sentences(text);
      let next = kokoroSpeak(parts[0]!, opts.storyVoice ?? "bm_george", speed);
      for (let i = 0; i < parts.length; i++) {
        const url = await next;
        if (i + 1 < parts.length)
          next = kokoroSpeak(parts[i + 1]!, opts.storyVoice ?? "bm_george", speed);
        if (gen === this.generation) await this.playUrl(url, parts[i]!);
        URL.revokeObjectURL(url);
        if (gen !== this.generation) return true;
      }
      return true;
    } catch {
      return false;
    }
  }
  /** Plays audio for a passage, with captions following it sentence by sentence. */
  private async playUrl(url: string, text: string) {
    const audio = new Audio(url);
    this.audio = audio;
    const parts = sentences(text);
    const total = parts.reduce((n, p) => n + p.length, 0);
    audio.ontimeupdate = () => {
      if (!audio.duration) return;
      let at = (audio.currentTime / audio.duration) * total;
      for (const p of parts) {
        if (at <= p.length) return setCaption(p);
        at -= p.length;
      }
    };
    await new Promise<void>((resolve) => {
      audio.onended = () => resolve();
      audio.onerror = () => resolve();
      audio.onpause = () => resolve();
      audio.play().catch(() => resolve());
    });
  }
  private async playBrowser(text: string, opts: SpeakOptions, gen: number) {
    if (!("speechSynthesis" in window)) return;
    const pace = MOOD_PACE[opts.mood ?? "calm"] ?? MOOD_PACE.calm!;
    const v = pickVoice(speechSynthesis.getVoices(), opts.voice);
    for (const part of sentences(text)) {
      if (gen !== this.generation) return;
      await new Promise<void>((resolve) => {
        const u = new SpeechSynthesisUtterance(part);
        u.rate = pace.rate;
        u.pitch = pace.pitch;
        if (v) u.voice = v;
        u.onstart = () => setCaption(part);
        u.onend = () => resolve();
        u.onerror = () => resolve();
        speechSynthesis.speak(u);
        // Some browsers never fire onend for a cancelled or blocked utterance.
        setTimeout(resolve, 2000 + part.length * 120);
      });
    }
  }
}

export const narrator: Narrator = new QueueNarrator();
/** Kept for older call sites. */
export const browserNarrator = narrator;

export function useVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const load = () =>
      setVoices(speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en")));
    load();
    speechSynthesis.addEventListener("voiceschanged", load);
    return () => speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);
  return voices;
}

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: (e: {
    results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
  }) => void;
  onend: () => void;
  onerror: (e: { error: string }) => void;
  start(): void;
  stop(): void;
}

function recognitionCtor(): (new () => Recognition) | null {
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as
    (new () => Recognition) | null;
}

/** Push-to-talk speech input. `supported` is false where the browser has no recogniser. */
export function useSpeechInput(onFinal: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const supported = recognitionCtor() !== null;

  const start = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor || listening) return;
    browserNarrator.stop();
    const r = new Ctor();
    r.lang = navigator.language || "en-GB";
    r.interimResults = true;
    r.continuous = false;
    let finalText = "";
    r.onresult = (e) => {
      let live = "";
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i]!;
        if (res.isFinal) finalText += res[0]!.transcript;
        else live += res[0]!.transcript;
      }
      setInterim(finalText + live);
    };
    r.onerror = (e) =>
      setError(e.error === "not-allowed" ? "Microphone permission was refused." : null);
    r.onend = () => {
      setListening(false);
      setInterim("");
      if (finalText.trim()) onFinal(finalText.trim());
    };
    rec.current = r;
    setError(null);
    setListening(true);
    r.start();
  }, [listening, onFinal]);

  const stop = useCallback(() => rec.current?.stop(), []);
  return { supported, listening, interim, error, start, stop };
}
