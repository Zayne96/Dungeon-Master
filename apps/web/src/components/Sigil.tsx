import type { TokenStyle } from "@dnd/rules-engine";

/** Original heraldic glyphs, one per class, plus a few extras for custom tokens. */
export const SIGILS: Record<string, { label: string; path: string }> = {
  axe: {
    label: "Axe",
    path: "M30 8v48M30 12c14 0 20 8 20 16s-6 14-20 14c4-8 4-22 0-30zM30 12c-10 2-14 8-14 14s4 12 14 16",
  },
  lyre: {
    label: "Lyre",
    path: "M20 54h24M22 54c-8-10-10-30-2-42 4 4 4 10 2 14M42 54c8-10 10-30 2-42-4 4-4 10-2 14M26 22v32M32 20v34M38 22v32M20 20h24",
  },
  sun: {
    label: "Sun",
    path: "M32 20a12 12 0 1 1 0 24 12 12 0 0 1 0-24zM32 4v10M32 50v10M4 32h10M50 32h10M12 12l7 7M45 45l7 7M52 12l-7 7M19 45l-7 7",
  },
  leaf: {
    label: "Leaf",
    path: "M14 50C14 26 30 12 52 10c-2 22-16 38-38 40zM14 50L40 24M24 40h10M30 34v-8",
  },
  sword: { label: "Sword", path: "M32 4l5 8v30h-10V12zM20 42h24M32 42v10M28 56h8" },
  fist: {
    label: "Fist",
    path: "M20 26h24v16c0 8-6 14-12 14s-12-6-12-14zM20 26v-8a4 4 0 0 1 8 0v8M28 18v-4a4 4 0 0 1 8 0v12M36 16a4 4 0 0 1 8 0v10M14 36h6",
  },
  radiance: {
    label: "Radiant Shield",
    path: "M32 6l20 8v14c0 14-8 24-20 30-12-6-20-16-20-30V14zM32 18v24M22 28h20",
  },
  bow: {
    label: "Bow",
    path: "M18 6c20 8 20 44 0 52M18 6v52M10 32h40M50 32l-7-5M50 32l-7 5M14 32l-4-4M14 32l-4 4",
  },
  dagger: { label: "Dagger", path: "M32 6l4 6v24h-8V12zM22 36h20M32 36v14M28 54a4 4 0 0 0 8 0" },
  flame: {
    label: "Flame",
    path: "M32 58c-12 0-18-8-18-18 0-12 10-16 10-28 6 4 8 10 8 14 2-4 2-8 0-14 12 6 18 16 18 28 0 10-6 18-18 18zM32 58c-5 0-8-4-8-9 0-6 6-8 8-14 2 6 8 8 8 14 0 5-3 9-8 9z",
  },
  eye: {
    label: "Eye",
    path: "M6 32c8-12 16-18 26-18s18 6 26 18c-8 12-16 18-26 18S14 44 6 32zM32 24a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM32 4v6M32 54v6",
  },
  star: { label: "Star", path: "M32 6l6 18h18l-14 11 5 18-15-11-15 11 5-18L8 24h18z" },
  moon: { label: "Moon", path: "M40 8a24 24 0 1 0 14 34A20 20 0 0 1 40 8z" },
  skull: {
    label: "Skull",
    path: "M32 8c12 0 20 8 20 18 0 6-3 10-6 12v8H18v-8c-3-2-6-6-6-12 0-10 8-18 20-18zM24 26a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM40 26a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM26 46v8M32 46v8M38 46v8",
  },
  tree: {
    label: "Tree",
    path: "M32 58V30M32 30c-14 0-20-8-16-16 2-6 10-8 16-6 6-2 14 0 16 6 4 8-2 16-16 16zM32 40l-8-6M32 44l8-6M24 58h16",
  },
  crown: { label: "Crown", path: "M10 46l4-26 10 12 8-18 8 18 10-12 4 26zM10 52h44" },
};

export const CLASS_SIGIL: Record<string, string> = {
  barbarian: "axe",
  bard: "lyre",
  cleric: "sun",
  druid: "leaf",
  fighter: "sword",
  monk: "fist",
  paladin: "radiance",
  ranger: "bow",
  rogue: "dagger",
  sorcerer: "flame",
  warlock: "eye",
  wizard: "star",
};

export const TOKEN_COLORS = [
  "#8c1c13",
  "#3a6ea5",
  "#3f7d4e",
  "#6b3fa0",
  "#b8741a",
  "#2f4f4f",
  "#7a1f4f",
  "#1f1f1f",
];

const FRAMES: Record<TokenStyle["frame"], [string, string, string]> = {
  gilded: ["#fff1c2", "#c99a3b", "#6b4a14"],
  iron: ["#e6e6ea", "#7d828c", "#33363c"],
  bone: ["#fffaf0", "#d8ccb0", "#8a7d64"],
  verdant: ["#e0f5c8", "#6f9a4a", "#2a4a1e"],
};

export function SigilGlyph({
  sigil,
  size = 24,
  color = "currentColor",
}: {
  sigil: string;
  size?: number;
  color?: string;
}) {
  const s = SIGILS[sigil] ?? SIGILS.star!;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-label={s.label} role="img">
      <path
        d={s.path}
        fill="none"
        stroke={color}
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A miniature-style token: coloured field, sigil, metal rim. Stands in for 3D minis until M3. */
export function Token({
  style,
  size = 96,
  initials,
}: {
  style: TokenStyle;
  size?: number;
  initials?: string;
}) {
  const [hi, mid, lo] = FRAMES[style.frame];
  const id = `t-${style.sigil}-${style.color.slice(1)}-${style.frame}`;
  const sigil = SIGILS[style.sigil] ?? SIGILS.star!;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label={`${sigil.label} token`}
    >
      <defs>
        <radialGradient id={`${id}-f`} cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor={style.color} stopOpacity="0.85" />
          <stop offset="0.7" stopColor={style.color} />
          <stop offset="1" stopColor="#000" stopOpacity="0.8" />
        </radialGradient>
        <linearGradient id={`${id}-r`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={hi} />
          <stop offset="0.45" stopColor={mid} />
          <stop offset="0.55" stopColor={lo} />
          <stop offset="1" stopColor={mid} />
        </linearGradient>
      </defs>
      <ellipse cx="50" cy="56" rx="44" ry="42" fill="rgba(0,0,0,0.45)" />
      <circle cx="50" cy="50" r="46" fill={`url(#${id}-r)`} />
      <circle cx="50" cy="50" r="39" fill={`url(#${id}-f)`} stroke={lo} strokeWidth="1.5" />
      <circle
        cx="50"
        cy="50"
        r="35"
        fill="none"
        stroke={hi}
        strokeOpacity="0.35"
        strokeDasharray="2 3"
      />
      <g transform="translate(22 22) scale(0.875)">
        <path
          d={sigil.path}
          fill="none"
          stroke={hi}
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      {initials && (
        <text
          x="50"
          y="93"
          textAnchor="middle"
          fontSize="9"
          fontFamily="Cormorant SC, serif"
          fill={lo}
          fontWeight="700"
        >
          {initials}
        </text>
      )}
      <ellipse
        cx="38"
        cy="30"
        rx="18"
        ry="8"
        fill="#fff"
        opacity="0.12"
        transform="rotate(-25 38 30)"
      />
    </svg>
  );
}
