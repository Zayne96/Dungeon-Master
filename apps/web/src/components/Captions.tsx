/** The sentence the narrator is reading, as a film-style caption. */
import { AnimatePresence, motion } from "motion/react";
import { settingsStore } from "../state/stores";
import { useCaption } from "../state/voice";

export function Captions({ className = "" }: { className?: string }) {
  const caption = useCaption();
  const { captions } = settingsStore.use();
  return (
    <div className={`captions ${className}`} aria-hidden="true">
      <AnimatePresence mode="wait">
        {captions && caption && (
          <motion.span
            key={caption}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            {caption}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}
