import { AnimatePresence, motion } from "framer-motion";
import { Link2, Navigation, X } from "lucide-react";
import type { Poi } from "@/features/venues/types";
import { buildDeepLink } from "@/features/viewer/deepLink";
import { useNavStore } from "@/features/viewer/store/navStore";
import { usePoiStore } from "@/features/viewer/store/poiStore";
import { useUiStore } from "@/features/viewer/store/uiStore";

interface Props {
  venueId: string;
  pois: Poi[];
  metersPerUnit?: number;
}

export function formatDistance(units: number, metersPerUnit?: number) {
  if (metersPerUnit) return `${(units * metersPerUnit).toFixed(1)} m`;
  return `${units.toFixed(1)} units`;
}

export default function PoiCard({ venueId, pois, metersPerUnit }: Props) {
  const selectedId = usePoiStore((s) => s.selectedId);
  const select = usePoiStore((s) => s.select);
  const { destinationId, remaining, failed, snapped, start, stop } =
    useNavStore();
  const poi = pois.find((p) => p.id === selectedId);
  const guiding = poi !== undefined && destinationId === poi.id;

  let status = "";
  let note = "";
  if (guiding) {
    if (failed) status = "No walkable route from here";
    else if (remaining === null) status = "Finding a route";
    else status = `${formatDistance(remaining, metersPerUnit)} to go`;
    if (snapped && !failed) note = "Route ends at the nearest reachable spot";
  }

  const copyLink = async () => {
    const link = buildDeepLink(
      window.location.origin,
      window.location.pathname,
      venueId,
      poi?.id ?? "",
    );
    try {
      await navigator.clipboard.writeText(link);
      useUiStore.getState().showToast("Link copied");
    } catch {
      useUiStore.getState().showToast("Could not copy the link");
    }
  };

  return (
    <AnimatePresence>
      {poi && (
        <motion.div
          key={poi.id}
          className="nm-glass absolute bottom-6 left-6 z-30 w-72 px-5 py-4"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="nm-label" style={{ color: "var(--nm-accent)" }}>
                {poi.category}
              </p>
              <h2 className="mt-1 text-[18px] font-semibold tracking-tight">
                {poi.name}
              </h2>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={copyLink}
                aria-label="Copy link to this place"
              >
                <Link2 size={14} color="var(--nm-muted)" />
              </button>
              <button
                type="button"
                onClick={() => select(null)}
                aria-label="Close"
              >
                <X size={14} color="var(--nm-muted)" />
              </button>
            </div>
          </div>

          {poi.tags && poi.tags.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {poi.tags.map((tag) => (
                <span key={tag} className="nm-tag">
                  {tag}
                </span>
              ))}
            </div>
          )}

          <div className="mt-4 flex items-center justify-between gap-3">
            <span
              className="nm-value"
              data-failed={failed && guiding}
              role="status"
            >
              {status}
            </span>
            <button
              type="button"
              className="nm-action"
              onClick={() => (guiding ? stop() : start(poi.id))}
            >
              <Navigation size={12} />
              {guiding ? "Stop" : "Guide me"}
            </button>
          </div>
          {note && <p className="nm-note mt-2">{note}</p>}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
