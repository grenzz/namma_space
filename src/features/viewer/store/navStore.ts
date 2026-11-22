import { create } from "zustand";

interface NavProgress {
  /** Distance left on the current route in world units, null while unknown */
  remaining: number | null;
  /** True when no walkable route could be found from here */
  failed: boolean;
  /** True when the place is not on walkable floor and the route ends at the nearest spot */
  snapped: boolean;
}

interface NavState extends NavProgress {
  destinationId: string | null;
  start: (id: string) => void;
  stop: () => void;
  setProgress: (progress: NavProgress) => void;
}

const IDLE: NavProgress = { remaining: null, failed: false, snapped: false };

export const useNavStore = create<NavState>((set) => ({
  destinationId: null,
  ...IDLE,
  start: (destinationId) => set({ destinationId, ...IDLE }),
  stop: () => set({ destinationId: null, ...IDLE }),
  setProgress: (progress) => set(progress),
}));
