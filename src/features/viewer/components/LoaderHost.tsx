import { useEffect, useState } from "react";
import { useLoaderStore } from "../store/loaderStore";
import { useTransitionStore } from "../store/transitionStore";
import type { VenueConfig } from "@/features/venues/types";
import { assetUrl } from "@/lib/assetUrl";
import LoadingScreen from "./LoadingScreen";

/**
 * Lives in the page, above the viewer, so one loading screen covers both the
 * wait for the venue config and the wait for the model.
 */
export default function LoaderHost({
  venueId,
  config,
}: {
  venueId: string;
  config: VenueConfig | null;
}) {
  const progress = useLoaderStore((s) => s.progress);
  const error = useLoaderStore((s) => s.error);
  const ready = useLoaderStore((s) => s.ready);
  const settled = useLoaderStore((s) => s.settled);
  const gone = useLoaderStore((s) => s.gone);
  const retry = useLoaderStore((s) => s.retry);

  // The card this venue was opened from, read once so the screen keeps it while loading
  const [from] = useState(() => {
    const f = useTransitionStore.getState().from;
    return f && f.venueId === venueId ? f : null;
  });
  useEffect(() => () => useTransitionStore.getState().clear(), []);

  // The loader state belongs to the page, so it is cleared when the page goes, not when the viewer remounts
  useEffect(() => () => useLoaderStore.getState().reset(), []);

  if (gone && !error) return null;

  const status = !config
    ? "Opening"
    : ready
      ? "Ready"
      : progress >= 0.95
        ? "Building the scene"
        : "Downloading model";

  return (
    <LoadingScreen
      name={config?.name ?? from?.name}
      progress={ready ? 1 : progress}
      status={status}
      image={
        config?.loadingImage
          ? assetUrl(config.loadingImage)
          : (from?.src ?? null)
      }
      from={from}
      imagePending={!config && !from}
      error={error}
      ready={ready}
      done={ready && settled && !error}
      onRetry={retry ?? undefined}
    />
  );
}
