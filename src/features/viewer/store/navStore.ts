import { create } from "zustand";

interface NavState {
  destinationId: string | null;
  /** Distance left on the current route in world units, null while unknown */
  remaining: number | null;
  arrived: boolean;
  start: (id: string) => void;
  stop: () => void;
  setProgress: (remaining: number | null, arrived: boolean) => void;
}

export const useNavStore = create<NavState>((set) => ({
  destinationId: null,
  remaining: null,
  arrived: false,
  start: (destinationId) =>
    set({ destinationId, remaining: null, arrived: false }),
  stop: () => set({ destinationId: null, remaining: null, arrived: false }),
  setProgress: (remaining, arrived) => set({ remaining, arrived }),
}));
