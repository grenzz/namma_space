import { create } from "zustand";

interface NavProgress {
  /** Distance left on the current route in world units, null while unknown */
  remaining: number | null;
  /** True when no walkable route could be found from here */
  failed: boolean;
  /** True when the place is not on walkable floor and the route ends at the nearest spot */
  snapped: boolean;
  /** The longest the route has been since guidance started, so the progress only ever moves toward the goal */
  total: number | null;
}

interface NavState extends NavProgress {
  destinationId: string | null;
  start: (id: string) => void;
  stop: () => void;
  setProgress: (progress: NavProgress) => void;
}

const IDLE: NavProgress = {
  remaining: null,
  failed: false,
  snapped: false,
  total: null,
};

export const useNavStore = create<NavState>((set) => ({
  destinationId: null,
  ...IDLE,
  start: (destinationId) => set({ destinationId, ...IDLE }),
  stop: () => set({ destinationId: null, ...IDLE }),
  setProgress: (progress) => set(progress),
}));
