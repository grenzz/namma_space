import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useUiStore } from "@/features/viewer/store/uiStore";

const SHOW_MS = 2800;

export default function Toast() {
  const toast = useUiStore((s) => s.toast);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!toast) return;
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), SHOW_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  return (
    <AnimatePresence>
      {toast && visible && (
        <motion.div
          key={toast.nonce}
          className="nm-glass nm-toast"
          style={{ x: "-50%" }}
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          {toast.message}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
