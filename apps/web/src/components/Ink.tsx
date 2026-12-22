import { curly } from "../state/quotes";
import { motion, useReducedMotion } from "motion/react";
import { pace, settingsStore } from "../state/stores";

/** Text that bleeds onto the page word by word, like fresh ink. */
export function InkReveal({
  text: raw,
  className,
  delay = 0,
  as = "p",
}: {
  text: string;
  className?: string;
  delay?: number;
  as?: "p" | "span" | "h1" | "h2";
}) {
  const text = curly(raw);
  const systemReduce = useReducedMotion();
  const { reducedMotion, gameSpeed } = settingsStore.use();
  const Tag = motion[as];
  if (systemReduce || reducedMotion || gameSpeed === "instant")
    return <Tag className={className}>{text}</Tag>;
  const words = text.split(/(\s+)/);
  return (
    <Tag className={className} aria-label={text}>
      {words.map((w, i) =>
        /^\s+$/.test(w) ? (
          w
        ) : (
          <motion.span
            key={i}
            aria-hidden="true"
            style={{ display: "inline-block" }}
            initial={{ opacity: 0, filter: "blur(4px)", y: 2 }}
            animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
            transition={{
              delay: delay + (i * 0.025) / pace(),
              duration: 0.6 / pace(),
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            {w}
          </motion.span>
        ),
      )}
    </Tag>
  );
}

export function useMotionOk(): boolean {
  const systemReduce = useReducedMotion();
  const { reducedMotion } = settingsStore.use();
  return !systemReduce && !reducedMotion;
}
