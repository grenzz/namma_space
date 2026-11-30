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
  /** Horizontal field of view in radians, drawn as a cone in front of the player */
  hfov: number;
  route: Vec2[] | null;
  selectedId: string | null;
  hoveredId: string | null;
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

function drawLabel(
  ctx: CanvasRenderingContext2D,
  view: MinimapView,
  poi: Poi,
  width: number,
  selected: boolean,
) {
  const [sx, sy] = toScreen(view, poi.position[0], poi.position[1]);
  ctx.save();
  ctx.font = '600 11px "Geist Variable", system-ui, sans-serif';
  const textWidth = ctx.measureText(poi.name).width;
  const boxW = textWidth + 14;
  const boxH = 20;
  const x = Math.max(2, Math.min(width - boxW - 2, sx - boxW / 2));
  // Above the dot, or below it when there is no room at the top
  const y = sy - 14 - boxH < 2 ? sy + 14 : sy - 14 - boxH;

  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, 10);
  ctx.fillStyle = selected ? "#5eead4" : "rgba(5,14,14,0.92)";
  ctx.fill();
  if (!selected) {
    ctx.strokeStyle = "rgba(94,234,212,0.35)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = selected ? "#05100f" : "#e6f4f1";
  ctx.textBaseline = "middle";
  ctx.fillText(poi.name, x + 7, y + boxH / 2 + 0.5);
  ctx.restore();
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

  // The room of the selected place, so it is clear what the name covers
  const selectedZone = (config.pois ?? []).find(
    (p) => p.id === state.selectedId,
  )?.zone;
  if (selectedZone && selectedZone.length >= 3) {
    trace(ctx, view, selectedZone);
    ctx.fillStyle = "rgba(94,234,212,0.16)";
    ctx.fill();
    ctx.strokeStyle = "rgba(94,234,212,0.7)";
    ctx.lineWidth = 1;
    ctx.stroke();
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

  // Plain places are small white dots, the hovered one grows, the selected one is a teal dot in a ring
  const pois = config.pois ?? [];
  for (const poi of pois) {
    if (poi.id === state.selectedId) continue;
    const [sx, sy] = toScreen(view, poi.position[0], poi.position[1]);
    ctx.beginPath();
    ctx.arc(sx, sy, poi.id === state.hoveredId ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle =
      poi.id === state.hoveredId ? "#ffffff" : "rgba(255,255,255,0.75)";
    ctx.fill();
  }
  const selectedPoi = pois.find((p) => p.id === state.selectedId);
  if (selectedPoi) {
    const [sx, sy] = toScreen(
      view,
      selectedPoi.position[0],
      selectedPoi.position[1],
    );
    ctx.beginPath();
    ctx.arc(sx, sy, 10, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(94,234,212,0.18)";
    ctx.fill();
    ctx.strokeStyle = "#5eead4";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = "#5eead4";
    ctx.fill();
  }

  // Names go on top of the dots, the selected place always has one
  const hoveredPoi = pois.find((p) => p.id === state.hoveredId);
  if (selectedPoi) drawLabel(ctx, view, selectedPoi, width, true);
  if (hoveredPoi && hoveredPoi.id !== state.selectedId) {
    drawLabel(ctx, view, hoveredPoi, width, false);
  }

  // Player arrow, pointing the way the camera faces
  const [px, py] = toScreen(view, state.x, state.z);
  const angle = Math.atan2(state.dirZ, state.dirX);

  // What the player can see, a soft cone that fades out with distance
  const reach = 40;
  const half = Math.min(state.hfov, Math.PI * 0.9) / 2;
  const cone = ctx.createRadialGradient(px, py, 0, px, py, reach);
  cone.addColorStop(0, "rgba(251,191,36,0.38)");
  cone.addColorStop(1, "rgba(251,191,36,0)");
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.arc(px, py, reach, angle - half, angle + half);
  ctx.closePath();
  ctx.fillStyle = cone;
  ctx.fill();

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
