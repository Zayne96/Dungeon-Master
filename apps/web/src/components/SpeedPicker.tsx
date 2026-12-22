import { settingsStore, SPEEDS, type GameSpeed } from "../state/stores";

/** How fast pieces, dice and words play out on this device. */
export function SpeedPicker({ label = "Animation speed" }: { label?: string }) {
  const { gameSpeed } = settingsStore.use();
  return (
    <div className="speed-picker" role="radiogroup" aria-label={label}>
      <span className="small-caps">{label}</span>
      <div>
        {(Object.keys(SPEEDS) as GameSpeed[]).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={gameSpeed === k}
            className={gameSpeed === k ? "on" : ""}
            onClick={() => settingsStore.set((x) => ({ ...x, gameSpeed: k }))}
          >
            {SPEEDS[k].label}
          </button>
        ))}
      </div>
    </div>
  );
}
