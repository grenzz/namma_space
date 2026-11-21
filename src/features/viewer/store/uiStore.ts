import { create } from "zustand";

interface UiState {
  searchOpen: boolean;
  /** Bumped each time the camera should fly to a POI, the nonce lets the same POI be requested twice */
  jumpRequest: { id: string; nonce: number } | null;
  /** Bumped when walking should resume, the scene reacts by recapturing the mouse */
  resumeNonce: number;
  openSearch: () => void;
  closeSearch: () => void;
  jumpTo: (id: string) => void;
  requestResume: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  searchOpen: false,
  jumpRequest: null,
  resumeNonce: 0,
  openSearch: () => set({ searchOpen: true }),
  closeSearch: () => set({ searchOpen: false }),
  jumpTo: (id) =>
    set((s) => ({
      jumpRequest: { id, nonce: (s.jumpRequest?.nonce ?? 0) + 1 },
    })),
  requestResume: () => set((s) => ({ resumeNonce: s.resumeNonce + 1 })),
}));
