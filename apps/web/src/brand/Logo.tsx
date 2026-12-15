import { useId, type CSSProperties } from "react";
import { WORDMARK as W, CREST_AMPERSAND } from "./wordmark-paths";

/** Shared gilt and enamel definitions. Ids are scoped per instance. */
function Defs({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={`${id}gold`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fff4c9" />
        <stop offset=".22" stopColor="#f3d27a" />
        <stop offset=".48" stopColor="#b9862c" />
        <stop offset=".52" stopColor="#8a5c17" />
        <stop offset=".7" stopColor="#d9a945" />
        <stop offset="1" stopColor="#fbe7a6" />
      </linearGradient>
      <linearGradient id={`${id}edge`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#5a3a0c" />
        <stop offset="1" stopColor="#2a1705" />
      </linearGradient>
      <linearGradient id={`${id}enamel`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#d0392a" />
        <stop offset=".55" stopColor="#7d140c" />
        <stop offset="1" stopColor="#4a0905" />
      </linearGradient>
      <radialGradient id={`${id}leather`} cx="45%" cy="38%" r="65%">
        <stop offset="0" stopColor="#3f2618" />
        <stop offset="1" stopColor="#140b06" />
      </radialGradient>
      <filter id={`${id}bevel`} x="-10%" y="-10%" width="120%" height="130%">
        <feGaussianBlur in="SourceAlpha" stdDeviation="1.6" result="b" />
        <feSpecularLighting
          in="b"
          surfaceScale="3.5"
          specularConstant=".9"
          specularExponent="22"
          lightingColor="#fff6d8"
          result="s"
        >
          <feDistantLight azimuth="235" elevation="48" />
        </feSpecularLighting>
        <feComposite in="s" in2="SourceAlpha" operator="in" result="sp" />
        <feComposite in="SourceGraphic" in2="sp" operator="arithmetic" k2="1" k3=".75" />
      </filter>
      <filter id={`${id}soft`} x="-10%" y="-10%" width="120%" height="130%">
        <feGaussianBlur in="SourceAlpha" stdDeviation="1.4" result="b" />
        <feSpecularLighting
          in="b"
          surfaceScale="3"
          specularConstant=".7"
          specularExponent="30"
          lightingColor="#ffd9c8"
          result="s"
        >
          <feDistantLight azimuth="235" elevation="55" />
        </feSpecularLighting>
        <feComposite in="s" in2="SourceAlpha" operator="in" result="sp" />
        <feComposite in="SourceGraphic" in2="sp" operator="arithmetic" k2="1" k3=".35" />
      </filter>
      <filter id={`${id}drop`} x="-10%" y="-10%" width="120%" height="140%">
        <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#000" floodOpacity=".7" />
        <feDropShadow dx="0" dy="0" stdDeviation="14" floodColor="#f0b850" floodOpacity=".18" />
      </filter>
    </defs>
  );
}

/** The full gilded wordmark: D&D with an enamelled ampersand over DIGITAL. */
export function Wordmark({
  width = 560,
  style,
  title = "D&D Digital",
}: {
  width?: number | string;
  style?: CSSProperties;
  title?: string;
}) {
  const id = useId().replace(/:/g, "");
  const [x1, x2] = W.ruleX;
  const y = W.ruleY;
  return (
    <svg
      viewBox={`0 0 ${W.width} ${W.height}`}
      width={width}
      role="img"
      aria-label={title}
      style={{ maxWidth: "100%", height: "auto", overflow: "visible", ...style }}
    >
      <Defs id={id} />
      <g filter={`url(#${id}drop)`}>
        <path
          d={W.letters}
          fill={`url(#${id}gold)`}
          stroke={`url(#${id}edge)`}
          strokeWidth="1.2"
          filter={`url(#${id}bevel)`}
        />
        <path
          d={W.ampersand}
          fill={`url(#${id}enamel)`}
          stroke="#f0cf7a"
          strokeWidth="1.8"
          filter={`url(#${id}soft)`}
        />
        <path d={W.digital} fill={`url(#${id}gold)`} filter={`url(#${id}bevel)`} />
        <g stroke="#c99a3b" strokeWidth="1.4" fill="#e3b85a">
          <line x1={x1 - 130} y1={y} x2={x1 - 22} y2={y} />
          <line x1={x2 + 22} y1={y} x2={x2 + 130} y2={y} />
          <path d={`M${x1 - 14} ${y}l-6 -6l-6 6l6 6z`} />
          <path d={`M${x2 + 14} ${y}l6 -6l6 6l-6 6z`} />
          <path d={`M${x1 - 136} ${y}l-5 -4l-5 4l5 4z`} />
          <path d={`M${x2 + 136} ${y}l5 -4l5 4l-5 4z`} />
        </g>
      </g>
    </svg>
  );
}

/** Round seal used as the app mark and favicon: gilt ring, leather field, enamel ampersand. */
export function Crest({ size = 40, title = "D&D Digital" }: { size?: number; title?: string }) {
  const id = useId().replace(/:/g, "");
  const ticks = Array.from({ length: 40 }, (_, i) => i * 9);
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={title}>
      <Defs id={id} />
      <circle cx="50" cy="52" r="47" fill="#000" opacity=".45" />
      <circle cx="50" cy="50" r="47" fill={`url(#${id}gold)`} filter={`url(#${id}bevel)`} />
      <circle
        cx="50"
        cy="50"
        r="40.5"
        fill={`url(#${id}leather)`}
        stroke="#5a3a0c"
        strokeWidth="1.2"
      />
      <g stroke="#5a3a0c" strokeWidth="1.1">
        {ticks.map((a) => (
          <line key={a} x1="50" y1="4.5" x2="50" y2="8" transform={`rotate(${a} 50 50)`} />
        ))}
      </g>
      <polygon
        points="50,15 80,32.5 80,67.5 50,85 20,67.5 20,32.5"
        fill="none"
        stroke="#c99a3b"
        strokeOpacity=".35"
        strokeWidth="1"
      />
      <path
        d="M50 15L80 67.5H20Z"
        fill="none"
        stroke="#c99a3b"
        strokeOpacity=".25"
        strokeWidth="0.8"
      />
      <path
        d={CREST_AMPERSAND}
        fill={`url(#${id}enamel)`}
        stroke="#f0cf7a"
        strokeWidth="1.3"
        filter={`url(#${id}soft)`}
      />
    </svg>
  );
}
