import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useUiStore } from "@/features/viewer/store/uiStore";

const rows: { keys: string[]; label: string }[] = [
  { keys: ["W", "A", "S", "D"], label: "Move" },
  { keys: ["Mouse"], label: "Look around" },
  { keys: ["Shift"], label: "Sprint" },
  { keys: ["E"], label: "Inspect what you look at" },
  { keys: ["F"], label: "Search places" },
  { keys: ["G"], label: "Guide to selected place" },
  { keys: ["M"], label: "Minimap" },
  { keys: ["Esc"], label: "Release cursor" },
];

// The keys people forget once they are walking
const tips: { key: string; label: string }[] = [
  { key: "F", label: "Search" },
  { key: "G", label: "Guide" },
  { key: "M", label: "Minimap" },
];

// How long the reminder stays after the first click to start
const TIPS_MS = 6000;
const EASE = [0.22, 1, 0.36, 1] as const;

type Mode = "card" | "tips" | null;

/**
 * The start card in the middle of the screen. When you click to start it
 * shrinks and drops into a short reminder of the keys, which then fades away.
 */
export default function ControlsHint() {
  const [locked, setLocked] = useState(false);
  const [started, setStarted] = useState(false);
  const [tipsDone, setTipsDone] = useState(false);
  const searchOpen = useUiStore((s) => s.searchOpen);
  const reduce = useReducedMotion();

  useEffect(() => {
    const onChange = () => {
      const isLocked = document.pointerLockElement !== null;
      setLocked(isLocked);
      if (isLocked) setStarted(true);
    };
    document.addEventListener("pointerlockchange", onChange);
    return () => document.removeEventListener("pointerlockchange", onChange);
  }, []);

  // The reminder only runs once, from the first time walking starts
  useEffect(() => {
    if (!started) return;
    const timer = window.setTimeout(() => setTipsDone(true), TIPS_MS);
    return () => window.clearTimeout(timer);
  }, [started]);

  let mode: Mode = null;
  if (!locked) mode = searchOpen ? null : "card";
  else if (!tipsDone) mode = "tips";

  // While the panel fades out it keeps the position of the mode it had, so it does not slide away
  const [stage, setStage] = useState<Exclude<Mode, null>>("card");
  useEffect(() => {
    if (mode) setStage(mode);
  }, [mode]);

  return (
    <div className="nm-hint" data-mode={mode ?? stage}>
      <AnimatePresence>
        {mode === "card" && (
          <motion.div
            key="veil"
            className="nm-hint-veil"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {mode && (
          <motion.div
            key="panel"
            layout={!reduce}
            className="nm-glass nm-hint-panel"
            style={{ borderRadius: 14 }}
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: mode === "tips" ? 0.85 : 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{
              duration: 0.45,
              ease: EASE,
              layout: { duration: 0.55, ease: EASE },
            }}
          >
            <AnimatePresence mode="popLayout" initial={false}>
              {mode === "card" ? (
                <motion.div
                  key="card"
                  className="nm-hint-card"
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                >
                  <p className="nm-label" style={{ color: "var(--nm-accent)" }}>
                    {started ? "Paused" : "Ready"}
                  </p>
                  <h2 className="mt-2 text-[22px] font-semibold tracking-tight">
                    {started ? "Click to resume" : "Click to start exploring"}
                  </h2>

                  <div className="my-5 h-px bg-gradient-to-r from-transparent via-[var(--nm-border)] to-transparent" />

                  <ul className="space-y-3 text-left">
                    {rows.map((r) => (
                      <li
                        key={r.label}
                        className="flex items-center justify-between"
                      >
                        <span className="flex gap-1">
                          {r.keys.map((k) => (
                            <kbd key={k} className="nm-kbd">
                              {k}
                            </kbd>
                          ))}
                        </span>
                        <span
                          className="text-[12px]"
                          style={{ color: "var(--nm-muted)" }}
                        >
                          {r.label}
                        </span>
                      </li>
                    ))}
                  </ul>
                </motion.div>
              ) : (
                <motion.div
                  key="tips"
                  className="nm-hint-tips"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.3, delay: 0.3 }}
                >
                  {tips.map((t) => (
                    <span key={t.key} className="nm-hint-tip">
                      <kbd className="nm-kbd">{t.key}</kbd>
                      {t.label}
                    </span>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
