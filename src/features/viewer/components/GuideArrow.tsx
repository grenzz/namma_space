import { useEffect, useRef } from "react";
import { MapPin } from "lucide-react";
import type { Poi } from "@/features/venues/types";
import { live } from "@/features/viewer/engine/liveState";
import { useNavStore } from "@/features/viewer/store/navStore";
import { formatDistance } from "./PoiCard";

// Within this many degrees of the right way, the player is considered to be facing it
const AHEAD_DEG = 18;
// Past this the player has their back to the destination
const BEHIND_DEG = 125;
// Where the glow at the screen edge starts and where it is at full strength
const EDGE_FROM_DEG = 22;
const EDGE_FULL_DEG = 75;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function Chevron({ y, delay }: { y: number; delay: number }) {
  return (
    <path
      className="nm-guide-chevron"
      d={`M9 ${y + 11} L24 ${y} L39 ${y + 11}`}
      style={{ animationDelay: `${delay}ms` }}
    />
  );
}

/**
 * The game style pointer that says which way to turn. It reads the turn from the live state in its own
 * loop, so following the mouse never re-renders React.
 */
export default function GuideArrow({
  pois,
  metersPerUnit,
}: {
  pois: Poi[];
  metersPerUnit?: number;
}) {
  const destinationId = useNavStore((s) => s.destinationId);
  const remaining = useNavStore((s) => s.remaining);
  const failed = useNavStore((s) => s.failed);
  const total = useNavStore((s) => s.total);
  const rootRef = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!destinationId) return;
    let raf = 0;
    let shown = 0;
    let text = "";

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const root = rootRef.current;
      const arrow = arrowRef.current;
      if (!root || !arrow) return;

      const target = live.guideAngle;
      // Shown while walking, the start card and search cover the screen otherwise
      const on = target !== null && document.pointerLockElement !== null;
      root.dataset.on = String(on);
      if (target === null) return;

      // Takes the short way round so the arrow never spins the long way when the angle wraps
      const diff = Math.atan2(
        Math.sin(target - shown),
        Math.cos(target - shown),
      );
      shown += diff * 0.25;
      const deg = (shown * 180) / Math.PI;
      const abs = Math.abs(deg);
      arrow.style.transform = `rotate(${deg.toFixed(1)}deg)`;

      let state = "ahead";
      let label = "Straight ahead";
      if (abs > BEHIND_DEG) {
        state = "behind";
        label = "Turn around";
      } else if (abs > AHEAD_DEG) {
        state = "turn";
        label = deg > 0 ? "Turn right" : "Turn left";
      }
      root.dataset.state = state;
      if (label !== text && labelRef.current) {
        text = label;
        labelRef.current.textContent = label;
      }

      const strength = clamp01(
        (abs - EDGE_FROM_DEG) / (EDGE_FULL_DEG - EDGE_FROM_DEG),
      );
      const behind = abs > BEHIND_DEG;
      if (leftRef.current)
        leftRef.current.style.opacity = String(
          behind ? 1 : deg < 0 ? strength : 0,
        );
      if (rightRef.current)
        rightRef.current.style.opacity = String(
          behind ? 1 : deg > 0 ? strength : 0,
        );
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [destinationId]);

  const poi = pois.find((p) => p.id === destinationId);
  if (!poi) return null;

  let distance = "Finding a route";
  if (failed) distance = "No walkable route";
  else if (remaining !== null)
    distance = `${formatDistance(remaining, metersPerUnit)} ahead`;

  const progress =
    remaining !== null && total ? clamp01(1 - remaining / total) : 0;

  return (
    <div
      ref={rootRef}
      className="nm-guide"
      data-on="false"
      data-state="ahead"
      aria-hidden="true"
    >
      <div ref={leftRef} className="nm-guide-edge nm-guide-edge-left" />
      <div ref={rightRef} className="nm-guide-edge nm-guide-edge-right" />

      <div className="nm-guide-hud">
        <div ref={arrowRef} className="nm-guide-arrow">
          <svg viewBox="0 0 48 48">
            <Chevron y={4} delay={400} />
            <Chevron y={16} delay={200} />
            <Chevron y={28} delay={0} />
          </svg>
        </div>
        <span ref={labelRef} className="nm-guide-label">
          Straight ahead
        </span>
        <div
          className="nm-guide-chip"
          style={{ ["--p" as string]: progress.toFixed(3) }}
        >
          <MapPin size={12} />
          <span className="nm-guide-name">{poi.name}</span>
          <b>{distance}</b>
        </div>
      </div>
    </div>
  );
}
