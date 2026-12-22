/**
 * A small set of line icons drawn for this app (no emoji, no icon font), so
 * buttons look the same on every phone.
 */
const PATHS: Record<string, string> = {
  sword: "M20 4v4L9.5 18.5l-4-4L16 4ZM4 14l6 6M7 17l-3 3M3 21l1-1",
  boot: "M7 3h5v9l7 3v4H5v-6l2-2ZM5 19h14",
  shield: "M12 3 19 6v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6Z",
  wind: "M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3M3 12h8",
  heart: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z",
  flask: "M9 3h6M10 3v6L5 19a1.5 1.5 0 0 0 1.4 2h11.2A1.5 1.5 0 0 0 19 19l-5-10V3M7.5 14h9",
  hand: "M8 12V5a1.5 1.5 0 0 1 3 0v6V4a1.5 1.5 0 0 1 3 0v7V6a1.5 1.5 0 0 1 3 0v8c0 4-2.5 7-6.5 7S5 18 4 15l-1-3a1.5 1.5 0 0 1 2.6-1.4L8 13",
  help: "M7 11 3 15l4 4M17 11l4 4-4 4M3 15h18M9 7l3-4 3 4",
  skip: "M5 5l8 7-8 7ZM15 5v14M19 5v14",
  chat: "M4 5h16v11H9l-5 4Z",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  compass: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM15.5 8.5l-2 5-5 2 2-5Z",
  spark: "M12 2v6M12 16v6M2 12h6M16 12h6M5 5l4 4M15 15l4 4M19 5l-4 4M9 15l-4 4",
  hide: "M3 3l18 18M10.5 6.2A9 9 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3 3.6M6.5 7.5C3.7 9.2 2 12 2 12s3.5 7 10 7a9 9 0 0 0 4-.9",
  map: "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15M15 6v15",
  scroll:
    "M6 4h11a2 2 0 0 1 2 2v12a3 3 0 0 1-3 3H7M6 4a2 2 0 0 0-2 2v1h4V6a2 2 0 0 0-2-2ZM7 21a3 3 0 0 1-3-3v-1h9v1a3 3 0 0 0 3 3M10 9h6M10 13h6",
  bag: "M8 8V6a4 4 0 0 1 8 0v2M5 8h14l-1 13H6ZM9 12h6",
  book: "M4 4h6a3 3 0 0 1 2 1 3 3 0 0 1 2-1h6v15h-6a2 2 0 0 0-2 2 2 2 0 0 0-2-2H4ZM12 5v16",
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3M9 21h6",
  send: "M3 11 21 3l-8 18-2-8Z",
  dots: "M5 12h.01M12 12h.01M19 12h.01",
  d20: "M12 2 21 7v10l-9 5-9-5V7ZM12 2 7.5 15h9ZM3 7l4.5 8M21 7l-4.5 8M3 17l4.5-2M21 17l-4.5-2M12 22v-7",
  quill: "M20 3C11 4 6 10 5 19l-2 2M5 19c6 0 10-3 12-8M9 14c3-1 6-3 8-6",
  back: "M14 5l-7 7 7 7M7 12h13",
  bow: "M6 3c9 1 14 6 15 15M6 3l15 15M3 21l9-9M3 17v4h4",
  door: "M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M3 21h18M14 12h.01",
};

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 22,
  className,
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  const d = PATHS[name] ?? PATHS.spark!;
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}
