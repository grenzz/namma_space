import { useEffect, useState } from "react";
import { usePoiStore } from "@/features/viewer/store/poiStore";
import type { Poi } from "@/features/venues/types";

export default function Crosshair({ pois }: { pois: Poi[] }) {
  const [locked, setLocked] = useState(false);
  const hoveredId = usePoiStore((s) => s.hoveredId);

  useEffect(() => {
    const onChange = () => setLocked(document.pointerLockElement !== null);
    document.addEventListener("pointerlockchange", onChange);
    return () => document.removeEventListener("pointerlockchange", onChange);
  }, []);

  if (!locked) return null;
  const hovered = pois.find((p) => p.id === hoveredId);
  return (
    <>
      <div
        className="nm-crosshair"
        data-active={Boolean(hovered)}
        aria-hidden="true"
      />
      {hovered && (
        <div className="nm-crosshair-prompt" aria-hidden="true">
          <kbd className="nm-kbd">E</kbd> {hovered.name}
        </div>
      )}
    </>
  );
}
