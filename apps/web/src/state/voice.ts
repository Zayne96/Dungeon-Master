/**
 * Voice in and out. The narrator interface lets a premium TTS provider slot in
 * later (see docs/DECISIONS.md); the default uses the browser's own voices,
 * which cost nothing and work offline on most devices.
 */
import { useCallback, useEffect, useRef, useState } from "react";

export interface Narrator {
  speak(text: string, opts?: { mood?: string; voice?: string }): void;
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

export const browserNarrator: Narrator = {
  speak(text, opts) {
    if (!("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    const pace = MOOD_PACE[opts?.mood ?? "calm"] ?? MOOD_PACE.calm!;
    u.rate = pace.rate;
    u.pitch = pace.pitch;
    const v = pickVoice(speechSynthesis.getVoices(), opts?.voice);
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  },
  stop() {
    if ("speechSynthesis" in window) speechSynthesis.cancel();
  },
};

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
