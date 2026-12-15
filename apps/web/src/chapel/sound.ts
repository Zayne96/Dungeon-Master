// Short, user-triggered sounds. Audio never determines a roll or blocks a turn.
let context: AudioContext | undefined;
export function cue(kind: "bell" | "dice" | "paper") {
  if (!window.AudioContext) return;
  try {
    const audio = (context ??= new AudioContext());
    if (audio.state === "suspended") void audio.resume().catch(() => {});
    function tone(hz: number, delay: number, duration: number, volume: number) {
      const start = audio.currentTime + delay;
      const voice = audio.createOscillator(),
        amp = audio.createGain();
      voice.frequency.value = hz;
      amp.gain.setValueAtTime(0, start);
      amp.gain.linearRampToValueAtTime(volume, start + 0.004);
      amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      voice.connect(amp).connect(audio.destination);
      voice.start(start);
      voice.stop(start + duration);
    }
    if (kind === "bell") {
      [110, 220, 263, 329, 448, 618, 1295].forEach((hz, i) =>
        tone(hz, 0, 5 - i * 0.62, 0.076 / (1 + i * 0.25)),
      );
    } else if (kind === "dice") {
      [0, 0.12, 0.2, 0.265, 0.31, 0.34].forEach((t, i) => {
        tone(245 + i * 49, t, 0.07, 0.085 - i * 0.01);
        tone(1150 - i * 42, t, 0.042, 0.053 - i * 0.006);
      });
    } else {
      tone(330, 0, 0.16, 0.022);
      tone(494, 0.038, 0.15, 0.012);
    }
  } catch {
    /* Silent playback on unsupported devices. */
  }
}
