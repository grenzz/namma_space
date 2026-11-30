import { create } from "zustand";

/** What the viewer reports about loading, read by the loading screen in the page above it */
interface LoaderState {
  /** Download progress from 0 to 1 */
  progress: number;
  error: string | null;
  /** The model is in the scene */
  ready: boolean;
  /** The loading screen has drawn its first frame, the scene is only built after that so it cannot hold it up */
  started: boolean;
  /** The loading screen has played its last sharpening step, so the scene can be revealed */
  settled: boolean;
  /** The loading screen has finished fading and can be removed */
  gone: boolean;
  retry: (() => void) | null;
  report: (patch: Partial<Omit<LoaderState, "report" | "reset">>) => void;
  reset: () => void;
}

const initial = {
  progress: 0,
  error: null,
  ready: false,
  started: false,
  settled: false,
  gone: false,
  retry: null,
};

export const useLoaderStore = create<LoaderState>((set) => ({
  ...initial,
  report: (patch) => set(patch),
  reset: () => set(initial),
}));
