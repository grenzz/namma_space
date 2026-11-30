import { create } from "zustand";

interface PoiState {
  selectedId: string | null;
  /** The POI under the crosshair while walking, null when nothing is there */
  hoveredId: string | null;
  select: (id: string | null) => void;
  setHovered: (id: string | null) => void;
}

export const usePoiStore = create<PoiState>((set) => ({
  selectedId: null,
  hoveredId: null,
  select: (selectedId) => set({ selectedId }),
  setHovered: (hoveredId) => set({ hoveredId }),
}));
