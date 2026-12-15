import { motion } from "motion/react";
import { useMotionOk } from "./Ink";

const SHAPES: Record<number, string> = {
  4: "50,6 94,88 6,88",
  6: "12,12 88,12 88,88 12,88",
  8: "50,4 94,50 50,96 6,50",
  10: "50,4 92,40 76,92 24,92 8,40",
  12: "50,4 90,30 90,72 50,96 10,72 10,30",
  20: "50,3 92,27 92,73 50,97 8,73 8,27",
};

/**
 * A die face that tumbles in and lands on its value. Physically simulated
 * 3D dice arrive in M3; this keeps every roll visible until then.
 */
export function Die({
  sides,
  value,
  size = 56,
  dropped = false,
  tone = "ivory",
  rollKey,
  delay = 0,
}: {
  sides: number;
  value: number;
  size?: number;
  dropped?: boolean;
  tone?: "ivory" | "crit" | "fumble" | "blood";
  rollKey?: string | number;
  delay?: number;
}) {
  const motionOk = useMotionOk();
  const pts = SHAPES[sides] ?? SHAPES[20]!;
  const fill = { ivory: "#f4e7c8", crit: "#f0cf7a", fumble: "#4a1a14", blood: "#8c1c13" }[tone];
  const ink = tone === "fumble" || tone === "blood" ? "#f8eed6" : "#2b1a10";
  return (
    <motion.svg
      key={rollKey}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label={`d${sides} showing ${value}${dropped ? ", dropped" : ""}`}
      initial={motionOk ? { rotate: -540, scale: 0.2, x: -60, y: -30, opacity: 0 } : false}
      animate={{ rotate: 0, scale: 1, x: 0, y: 0, opacity: dropped ? 0.35 : 1 }}
      transition={
        motionOk
          ? { type: "spring", stiffness: 140, damping: 13, mass: 0.9, delay }
          : { duration: 0 }
      }
      style={{ overflow: "visible", filter: dropped ? "grayscale(1)" : undefined }}
    >
      <polygon points={pts} fill="rgba(0,0,0,0.35)" transform="translate(3 5)" />
      <polygon points={pts} fill={fill} stroke="#6b4a14" strokeWidth="3" strokeLinejoin="round" />
      {sides === 20 && (
        <polygon
          points="50,22 78,70 22,70"
          fill="none"
          stroke="#6b4a14"
          strokeOpacity="0.45"
          strokeWidth="2"
        />
      )}
      <text
        x="50"
        y={sides === 4 ? 70 : 60}
        textAnchor="middle"
        fontFamily="Cormorant SC, serif"
        fontWeight="700"
        fontSize={value >= 100 ? 24 : 30}
        fill={ink}
      >
        {value}
      </text>
      {dropped && <line x1="20" y1="80" x2="80" y2="20" stroke="#8c1c13" strokeWidth="4" />}
    </motion.svg>
  );
}
