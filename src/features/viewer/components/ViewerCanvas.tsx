import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { SplatMesh } from "@sparkjsdev/spark";
import { createScene } from "../engine/createScene";
import { loadSplat } from "../engine/loadSplat";
import { createSpatialIndex } from "../engine/spatialIndex";
import { parseDeepLink } from "../deepLink";
import { useNavStore } from "../store/navStore";
import { usePoiStore } from "../store/poiStore";
import { useUiStore } from "../store/uiStore";
import DebugPanel from "./DebugPanel";
import LoadingScreen from "./LoadingScreen";
import BackButton from "./BackButton";
import ControlsHint from "./ControlsHint";
import Crosshair from "./Crosshair";
import Minimap from "./Minimap";
import PoiCard from "./PoiCard";
import SearchPanel from "./SearchPanel";
import Toast from "./Toast";
import type { VenueConfig } from "@/features/venues/types";

export default function ViewerCanvas({
  venueId,
  config,
}: {
  venueId: string;
  config: VenueConfig;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loadedSplat, setLoadedSplat] = useState<SplatMesh | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loaderGone, setLoaderGone] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [searchParams] = useSearchParams();
  const deepLinkApplied = useRef(false);
  const [paused, setPaused] = useState(true);

  // The cursor is free before the first click and after Esc, which is when the back button shows
  useEffect(() => {
    const onChange = () => setPaused(document.pointerLockElement === null);
    document.addEventListener("pointerlockchange", onChange);
    return () => document.removeEventListener("pointerlockchange", onChange);
  }, []);

  const pois = useMemo(() => config.pois ?? [], [config.pois]);
  const index = useMemo(() => createSpatialIndex(pois), [pois]);

  useEffect(() => {
    if (!loadedSplat) {
      setLoaderGone(false);
      return;
    }

    const timer = window.setTimeout(() => setLoaderGone(true), 700);
    return () => window.clearTimeout(timer);
  }, [loadedSplat]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let splat: SplatMesh | null = null;
    const controller = new AbortController();

    let ctx: ReturnType<typeof createScene>;
    try {
      ctx = createScene(container, config, {
        onContextLost: () => {
          if (cancelled) return;
          setLoadedSplat(null);
          setError("The graphics context was lost");
        },
      });
    } catch {
      setError("Your browser could not start 3D graphics");
      return;
    }

    loadSplat(ctx.scene, config, setProgress, controller.signal)
      .then((s) => {
        if (cancelled) {
          s.dispose();
          return;
        }
        splat = s;
        setLoadedSplat(s);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load this model");
      });

    return () => {
      cancelled = true;
      controller.abort();
      splat?.dispose();
      setLoadedSplat(null);
      setProgress(0);
      setError(null);
      ctx.dispose();
    };
  }, [config, attempt]);

  // A shared link opens with its place selected, and guidance on when asked for
  useEffect(() => {
    if (!loaderGone || deepLinkApplied.current) return;
    deepLinkApplied.current = true;
    const link = parseDeepLink(searchParams.toString());
    if (!link.poi) return;
    const poi = pois.find((p) => p.id === link.poi);
    if (!poi) {
      useUiStore.getState().showToast("That place was not found");
      return;
    }
    usePoiStore.getState().select(poi.id);
    if (link.guide) useNavStore.getState().start(poi.id);
  }, [loaderGone, searchParams, pois]);

  const retry = () => {
    deepLinkApplied.current = false;
    setError(null);
    setProgress(0);
    setAttempt((n) => n + 1);
  };

  return (
    <div
      className="relative h-screen w-screen overflow-hidden bg-black"
      data-paused={paused}
    >
      <div ref={containerRef} className="h-full w-full" />

      {(!loaderGone || error) && (
        <LoadingScreen
          progress={typeof progress === "number" ? progress * 100 : undefined}
          status={
            typeof progress === "number"
              ? progress >= 0.95
                ? "PREPARING SCENE"
                : "DOWNLOADING MODEL"
              : undefined
          }
          name={config.name}
          error={error}
          done={Boolean(loadedSplat) && !error}
          onRetry={retry}
        />
      )}

      {loadedSplat && loaderGone && !error && (
        <>
          <BackButton paused={paused} />
          <ControlsHint />
          <Crosshair pois={pois} />
          <Toast />
          <Minimap config={config} />
          <SearchPanel
            pois={pois}
            index={index}
            metersPerUnit={config.metersPerUnit}
          />
          <PoiCard
            venueId={venueId}
            pois={pois}
            metersPerUnit={config.metersPerUnit}
          />
        </>
      )}

      {import.meta.env.DEV && loadedSplat && (
        <DebugPanel
          splat={loadedSplat}
          initialRotation={config.rotation}
          initialScale={config.scale}
          initialPosition={config.position}
        />
      )}
    </div>
  );
}
