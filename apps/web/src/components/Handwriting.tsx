import { motion } from "motion/react";
import { useMotionOk } from "./Ink";

/**
 * A player's typed words, written onto the page in a hand script letter by
 * letter, as if by a quill. Spoken words use the same hand, so the record of
 * the table reads like one journal.
 */
export function Handwriting({ text, animate = true }: { text: string; animate?: boolean }) {
  const motionOk = useMotionOk();
  if (!animate || !motionOk) return <span className="hand">{text}</span>;
  const chars = [...text];
  const per = Math.min(0.045, 2.2 / Math.max(chars.length, 1));
  // Letters animate one by one, but words stay whole so lines wrap between them.
  let index = 0;
  const words = text.split(/(\s+)/);
  return (
    <span className="hand" aria-label={text}>
      {words.map((word, w) => {
        const start = index;
        index += [...word].length;
        if (/^\s+$/.test(word)) return <span key={w}> </span>;
        return (
          <span key={w} aria-hidden="true" style={{ whiteSpace: "nowrap" }}>
            {[...word].map((ch, i) => (
              <motion.span
                key={i}
                initial={{ opacity: 0, filter: "blur(1.5px)", y: -1 }}
                animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
                transition={{ delay: (start + i) * per, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                style={{ display: "inline-block" }}
              >
                {ch}
              </motion.span>
            ))}
          </span>
        );
      })}
    </span>
  );
}
