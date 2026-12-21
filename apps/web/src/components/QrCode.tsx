/** A QR code drawn as one SVG path, so a phone can scan its way to the table. */
import { useMemo } from "react";
import qrcode from "qrcode-generator";

export function QrCode({
  text,
  size = 160,
  label,
}: {
  text: string;
  size?: number;
  label?: string;
}) {
  const { d, n } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = "";
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 2} ${r + 2}h1v1h-1z`;
    return { d, n: n + 4 };
  }, [text]);
  return (
    <svg
      className="qr"
      role="img"
      aria-label={label ?? `QR code for ${text}`}
      viewBox={`0 0 ${n} ${n}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
    >
      <rect width={n} height={n} fill="#f6ecd4" />
      <path d={d} fill="#1d140c" />
    </svg>
  );
}
