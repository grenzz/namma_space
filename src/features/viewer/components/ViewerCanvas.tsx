import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSearchParams } from "react-router-dom";
import type { SplatMesh } from "@sparkjsdev/spark";
import { createScene } from "../engine/createScene";
import { checkGraphics } from "../engine/gpuCheck";
import { loadSplat } from "../engine/loadSplat";
import { createSpatialIndex } from "../engine/spatialIndex";
import { parseDeepLink } from "../deepLink";
import { useNavStore } from "../store/navStore";
import { usePoiStore } from "../store/poiStore";
import { useUiStore } from "../store/uiStore";
import { useLoaderStore } from "../store/loaderStore";
import ArrivalPulse from "./ArrivalPulse";
import BackButton from "./BackButton";
import ControlsHint from "./ControlsHint";
import Crosshair from "./Crosshair";
import GuideArrow from "./GuideArrow";
import Minimap from "./Minimap";
import PoiCard from "./PoiCard";
import SearchPanel from "./SearchPanel";
import Toast from "./Toast";
import type { VenueConfig } from "@/features/venues/types";

// Only exists in development, so none of it ships in the production build
const DebugPanel = import.meta.env.DEV
  ? lazy(() => import("./DebugPanel"))
  : null;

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
  const settled = useLoaderStore((s) => s.settled);
  const started = useLoaderStore((s) => s.started);
  // Building the scene blocks the page for a moment, so it waits for the loading screen to draw first
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), 700);
    return () => window.clearTimeout(timer);
  }, []);
  // One flag instead of two: it only ever turns on, so the scene is built once and the download never restarts
  const go = started || waited;
  const [attempt, setAttempt] = useState(0);
  const [searchParams] = useSearchParams();
  const deepLinkApplied = useRef(false);
  const [paused, setPaused] = useState(true);
  // Set when the browser is drawing on the CPU, shown once as a toast after the loading screen
  const softwareRenderer = useRef(false);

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
    // The loading screen fades out once its last sharpening step is done, wait for that fade to finish
    if (!settled) return;
    const timer = window.setTimeout(() => setLoaderGone(true), 500);
    return () => window.clearTimeout(timer);
  }, [loadedSplat, settled]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !go) return;

    // Checked before the model download so an unsupported browser fails at once with a useful message
    const graphics = checkGraphics();
    if (!graphics.ok) {
      setError(graphics.message);
      return;
    }
    softwareRenderer.current = graphics.software;
    console.info(
      `[graphics] ${graphics.renderer}${graphics.software ? " (software)" : ""}`,
    );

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

    // Progress only moves forward within one attempt, the reset to 0 happens when the attempt is cleaned up
    const onProgress = (value: number) =>
      setProgress((prev) => Math.max(prev, value));

    loadSplat(ctx.scene, config, onProgress, controller.signal)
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
  }, [config, attempt, go]);

  useEffect(() => {
    if (!loaderGone || !softwareRenderer.current) return;
    softwareRenderer.current = false;
    useUiStore
      .getState()
      .showToast(
        "Your browser is not using the graphics card, so the view may be slow. Turn on hardware acceleration for a smoother walk.",
      );
  }, [loaderGone]);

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

  const retry = useCallback(() => {
    deepLinkApplied.current = false;
    setError(null);
    setProgress(0);
    setAttempt((n) => n + 1);
  }, []);

  // The loading screen lives in the page above, so it is told how loading is going
  useEffect(() => {
    useLoaderStore.getState().report({
      progress,
      error,
      ready: Boolean(loadedSplat),
      gone: loaderGone,
      retry,
    });
  }, [progress, error, loadedSplat, loaderGone, retry]);

  return (
    <div
      className="relative h-screen w-screen overflow-hidden bg-black"
      data-paused={paused}
    >
      <div ref={containerRef} className="h-full w-full" />

      {loadedSplat && loaderGone && !error && (
        <>
          <BackButton paused={paused} />
          <ControlsHint />
          <Crosshair pois={pois} />
          <GuideArrow pois={pois} metersPerUnit={config.metersPerUnit} />
          <ArrivalPulse />
          <Toast />
          <Minimap config={config} />
          <SearchPanel
            pois={pois}
            index={index}
            metersPerUnit={config.metersPerUnit}
          />
          <PoiCard
            paused={paused}
            venueId={venueId}
            pois={pois}
            metersPerUnit={config.metersPerUnit}
          />
        </>
      )}

      {DebugPanel && loadedSplat && (
        <Suspense fallback={null}>
          <DebugPanel
            splat={loadedSplat}
            initialRotation={config.rotation}
            initialScale={config.scale}
            initialPosition={config.position}
          />
        </Suspense>
      )}
    </div>
  );
}
