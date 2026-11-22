import { useEffect, useMemo, useRef } from "react";
import type { VenueConfig } from "@/features/venues/types";
import { isTyping } from "@/features/viewer/engine/dom";
import { live } from "@/features/viewer/engine/liveState";
import {
  computeView,
  drawMinimap,
  poiAtCanvasPoint,
} from "@/features/viewer/minimapDraw";
import { usePoiStore } from "@/features/viewer/store/poiStore";
import { useUiStore } from "@/features/viewer/store/uiStore";

const SIZE = 168;

export default function Minimap({ config }: { config: VenueConfig }) {
  const visible = useUiStore((s) => s.minimapVisible);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const view = useMemo(
    () => computeView(config.walkable, SIZE, SIZE),
    [config.walkable],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "KeyM" || e.repeat || isTyping(e.target)) return;
      useUiStore.getState().toggleMinimap();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!visible || !canvas || !view) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = SIZE * dpr;
    canvas.height = SIZE * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    let frame = 0;
    const tick = () => {
      ctx.save();
      drawMinimap(
        ctx,
        config,
        view,
        {
          x: live.x,
          z: live.z,
          dirX: live.dirX,
          dirZ: live.dirZ,
          route: live.route,
          selectedId: usePoiStore.getState().selectedId,
        },
        SIZE,
        SIZE,
      );
      ctx.restore();
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [visible, view, config]);

  if (!visible || !view) return null;

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const poi = poiAtCanvasPoint(
      config.pois ?? [],
      view,
      e.clientX - rect.left,
      e.clientY - rect.top,
    );
    if (poi) usePoiStore.getState().select(poi.id);
  };

  return (
    <div className="nm-glass nm-minimap" aria-label="Minimap">
      <canvas
        ref={canvasRef}
        style={{ width: SIZE, height: SIZE }}
        onClick={onClick}
      />
    </div>
  );
}
