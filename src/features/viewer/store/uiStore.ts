import { create } from "zustand";

interface UiState {
  searchOpen: boolean;
  minimapVisible: boolean;
  /** Bumped each time the camera should fly to a POI, the nonce lets the same POI be requested twice */
  jumpRequest: { id: string; nonce: number } | null;
  /** Bumped when walking should resume, the scene reacts by recapturing the mouse */
  resumeNonce: number;
  /** Bumped when the player reaches a destination, the screen answers with a brief glow */
  arrivalNonce: number;
  /** A short message shown for a moment, the nonce lets the same text show twice */
  toast: { message: string; nonce: number } | null;
  openSearch: () => void;
  closeSearch: () => void;
  toggleMinimap: () => void;
  jumpTo: (id: string) => void;
  requestResume: () => void;
  showToast: (message: string) => void;
  markArrival: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  searchOpen: false,
  minimapVisible: true,
  jumpRequest: null,
  resumeNonce: 0,
  toast: null,
  arrivalNonce: 0,
  openSearch: () => set({ searchOpen: true }),
  closeSearch: () => set({ searchOpen: false }),
  toggleMinimap: () => set((s) => ({ minimapVisible: !s.minimapVisible })),
  jumpTo: (id) =>
    set((s) => ({
      jumpRequest: { id, nonce: (s.jumpRequest?.nonce ?? 0) + 1 },
    })),
  requestResume: () => set((s) => ({ resumeNonce: s.resumeNonce + 1 })),
  showToast: (message) =>
    set((s) => ({ toast: { message, nonce: (s.toast?.nonce ?? 0) + 1 } })),
  markArrival: () => set((s) => ({ arrivalNonce: s.arrivalNonce + 1 })),
}));
