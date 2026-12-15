import type { CSSProperties, ReactNode } from "react";

/** Filigree corner drawn for this project. */
export function Corner({ className }: { className: string }) {
  return (
    <svg className={`corner ${className}`} viewBox="0 0 40 40" aria-hidden="true">
      <path
        d="M2 38V10Q2 2 10 2h28M6 34V12q0-6 6-6h22"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M12 12q6 2 6 9-7 0-9-6M2 2l7 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <circle cx="9" cy="9" r="2.3" fill="currentColor" />
    </svg>
  );
}

export function Frame({
  children,
  className = "",
  style,
  as: Tag = "section",
  padded = true,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  as?: "section" | "div" | "article" | "aside";
  padded?: boolean;
}) {
  return (
    <Tag
      className={`parchment gilded ${className}`}
      style={{ padding: padded ? "clamp(1.2rem, 3vw, 2.4rem)" : undefined, ...style }}
    >
      <span className="inner-rule" />
      <Corner className="tl" />
      <Corner className="tr" />
      <Corner className="bl" />
      <Corner className="br" />
      <div style={{ position: "relative" }}>{children}</div>
    </Tag>
  );
}

export function Divider({ glyph = "❖" }: { glyph?: string }) {
  return (
    <div className="divider" aria-hidden="true">
      <span>{glyph}</span>
    </div>
  );
}
