import { create } from "zustand";

/** Where a gallery card was on screen when it was opened, so the viewer can grow out of it */
export interface PopFrom {
  venueId: string;
  name: string;
  /** The thumbnail the card showed, null when the card had no image */
  src: string | null;
  rect: { x: number; y: number; w: number; h: number };
  radius: number;
}

interface TransitionState {
  from: PopFrom | null;
  set: (from: PopFrom) => void;
  clear: () => void;
}

export const useTransitionStore = create<TransitionState>((set) => ({
  from: null,
  set: (from) => set({ from }),
  clear: () => set({ from: null }),
}));
