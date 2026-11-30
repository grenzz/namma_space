import { useState } from "react";
import { useUiStore } from "@/features/viewer/store/uiStore";

/** The edges of the screen glow once when the player reaches a destination */
export default function ArrivalPulse() {
  const nonce = useUiStore((s) => s.arrivalNonce);
  // The store outlives the viewer, so an arrival from an earlier visit must not replay on open
  const [initial] = useState(() => useUiStore.getState().arrivalNonce);
  if (nonce === initial) return null;
  return <div key={nonce} className="nm-arrival" aria-hidden="true" />;
}
