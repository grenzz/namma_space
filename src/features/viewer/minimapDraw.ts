import type { Poi, Vec2, VenueConfig } from "@/features/venues/types";

export interface MinimapView {
  scale: number;
  offX: number;
  offZ: number;
}

export interface MinimapState {
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  route: Vec2[] | null;
  selectedId: string | null;
}

const PAD = 10;

/** Maps world XZ onto the canvas so the whole walkable area fits with padding */
export function computeView(
  walkable: Vec2[],
  width: number,
  height: number,
): MinimapView | null {
  if (walkable.length < 3 || width <= 0 || height <= 0) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of walkable) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const w = Math.max(maxX - minX, 1e-6);
  const h = Math.max(maxZ - minZ, 1e-6);
  const scale = Math.min((width - PAD * 2) / w, (height - PAD * 2) / h);
  return {
    scale,
    offX: (width - w * scale) / 2 - minX * scale,
    offZ: (height - h * scale) / 2 - minZ * scale,
  };
}

export const toScreen = (view: MinimapView, x: number, z: number): Vec2 => [
  x * view.scale + view.offX,
  z * view.scale + view.offZ,
];

/** The POI whose dot is within a few pixels of a canvas point */
export function poiAtCanvasPoint(
  pois: Poi[],
  view: MinimapView,
  px: number,
  py: number,
  radius = 9,
): Poi | null {
  let best: Poi | null = null;
  let bestDist = radius;
  for (const poi of pois) {
    const [sx, sy] = toScreen(view, poi.position[0], poi.position[1]);
    const d = Math.hypot(sx - px, sy - py);
    if (d <= bestDist) {
      best = poi;
      bestDist = d;
    }
  }
  return best;
}

function trace(ctx: CanvasRenderingContext2D, view: MinimapView, pts: Vec2[]) {
  ctx.beginPath();
  pts.forEach(([x, z], i) => {
    const [sx, sy] = toScreen(view, x, z);
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  });
  ctx.closePath();
}

export function drawMinimap(
  ctx: CanvasRenderingContext2D,
  config: VenueConfig,
  view: MinimapView,
  state: MinimapState,
  width: number,
  height: number,
) {
  ctx.clearRect(0, 0, width, height);

  trace(ctx, view, config.walkable);
  ctx.fillStyle = "rgba(255,255,255,0.10)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1;
  ctx.stroke();

  for (const obstacle of config.obstacles) {
    if (obstacle.length < 3) continue;
    trace(ctx, view, obstacle);
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fill();
  }

  if (state.route && state.route.length > 1) {
    ctx.beginPath();
    state.route.forEach(([x, z], i) => {
      const [sx, sy] = toScreen(view, x, z);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.strokeStyle = "#5eead4";
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.stroke();
  }

  for (const poi of config.pois ?? []) {
    const [sx, sy] = toScreen(view, poi.position[0], poi.position[1]);
    const selected = poi.id === state.selectedId;
    ctx.beginPath();
    ctx.arc(sx, sy, selected ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle = selected ? "#5eead4" : "rgba(255,255,255,0.85)";
    ctx.fill();
    if (selected) {
      ctx.strokeStyle = "rgba(94,234,212,0.5)";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  // Player arrow, pointing the way the camera faces
  const [px, py] = toScreen(view, state.x, state.z);
  const angle = Math.atan2(state.dirZ, state.dirX);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(7, 0);
  ctx.lineTo(-5, 4.5);
  ctx.lineTo(-2.5, 0);
  ctx.lineTo(-5, -4.5);
  ctx.closePath();
  ctx.fillStyle = "#fbbf24";
  ctx.fill();
  ctx.restore();
}
