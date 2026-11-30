import { useUiStore } from "@/features/viewer/store/uiStore";

// A little longer than the toast stays up, so tapping a key again does not stack messages
const COOLDOWN_MS = 3000;
const lastShown = new Map<string, number>();

/** Explains in a toast why a key did nothing, at most once per cooldown for the same hint */
export function hintKey(id: string, message: string) {
  const now = performance.now();
  const last = lastShown.get(id);
  if (last !== undefined && now - last < COOLDOWN_MS) return;
  lastShown.set(id, now);
  useUiStore.getState().showToast(message);
}
