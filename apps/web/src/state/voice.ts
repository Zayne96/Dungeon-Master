/**
 * Voice in and out. The storyteller is Kokoro, spoken by the game server or
 * by this device. The browser's own robotic voices are only used when someone
 * asks for them: silence, with the words on every screen, beats a bad reading.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { GameEvent } from "@dnd/rules-engine";
import { kokoroSpeak, kokoroStatus, loadKokoro } from "./kokoro";
import { settingsStore } from "./stores";

export interface SpeakOptions {
  mood?: string;
  /** Browser voice name to prefer. */
  voice?: string;
  /** Game server to ask for the storyteller voice; the browser voice is used if it has none. */
  server?: string | undefined;
  /** Kokoro voice id for the storyteller (server or this device). */
  storyVoice?: string;
  /** Run Kokoro on this device when no server voice is available. */
  natural?: boolean;
  /** Fall back to the browser's own voice when nothing better can speak. */
  builtIn?: boolean;
}

export interface Narrator {
  speak(text: string, opts?: SpeakOptions): void;
  stop(): void;
}

const MOOD_PACE: Record<string, { rate: number; pitch: number }> = {
  calm: { rate: 1.08, pitch: 0.95 },
  tense: { rate: 1.12, pitch: 0.9 },
  eerie: { rate: 1.0, pitch: 0.85 },
  triumphant: { rate: 1.12, pitch: 1.0 },
  sombre: { rate: 1.0, pitch: 0.88 },
  playful: { rate: 1.14, pitch: 1.05 },
  combat: { rate: 1.18, pitch: 0.95 },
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

/**
 * What is worth saying aloud: the opening of a passage. Everyone can read the
 * rest faster than any voice can say it.
 */
export function spokenPart(text: string, most = 260): string {
  const out: string[] = [];
  let n = 0;
  for (const part of sentences(text)) {
    if (out.length && (n + part.length > most || out.length >= 3)) break;
    out.push(part);
    n += part.length;
  }
  return out.join(" ");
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
    if (!done && item.opts.natural && gen === this.generation)
      done = await this.playDevice(item.text, item.opts, gen);
    if (!done && item.opts.builtIn && gen === this.generation)
      await this.playBrowser(item.text, item.opts, gen);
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
      // Still loading: stay quiet rather than read this out minutes late.
      if (kokoroStatus.get().state !== "ready") {
        void loadKokoro().catch(() => {});
        return false;
      }
      const speed = MOOD_PACE[opts.mood ?? "calm"]?.rate ?? 1.08;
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

const onPhone = () => /iPhone|iPad|Android/i.test(navigator.userAgent);

/** How this device should speak, from its settings. */
export function speakingOptions(server?: string): SpeakOptions {
  const x = settingsStore.get();
  return {
    voice: x.voice,
    storyVoice: x.storyVoice,
    server: x.serverVoice ? server : undefined,
    // The model is too heavy for a phone, and phones are for reading
    natural: x.naturalVoice && !onPhone(),
    builtIn: x.builtInVoice,
  };
}

/** Gets the storyteller ready before the first line, on the device that speaks for the table. */
export function useStoryteller(on: boolean, server?: string) {
  const { narrate, naturalVoice, serverVoice } = settingsStore.use();
  const wanted = on && narrate && naturalVoice && !(server && serverVoice) && !onPhone();
  useEffect(() => {
    if (wanted) void loadKokoro().catch(() => {});
  }, [wanted]);
}

/**
 * Speaks what matters in a batch of new events: the latest passage, cut
 * short. Someone acting cuts the narrator off, as at a real table.
 */
export function narrateEvents(fresh: GameEvent[], server?: string) {
  if (!settingsStore.get().narrate) return;
  let line: Extract<GameEvent, { type: "narration" }> | null = null;
  let acted = false;
  for (const e of fresh) {
    if (e.type === "narration" && !e.aside) line = e;
    else if (e.type === "player.said" || e.type === "action.used") {
      acted = true;
      line = null;
    }
  }
  if (line || acted) narrator.stop();
  if (line)
    narrator.speak(spokenPart(line.text), {
      ...speakingOptions(server),
      ...(line.mood ? { mood: line.mood } : {}),
    });
}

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
