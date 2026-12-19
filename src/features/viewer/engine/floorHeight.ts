import type { HeightZone, Vec2 } from "@/features/venues/types";
import { pointInPolygon } from "./collision";

export type FloorHeightAt = (x: number, z: number) => number;

/** A fixed floor height, or a function of the position for a venue with stairs */
export type Floor = number | FloorHeightAt;

export function floorAt(floor: Floor, x: number, z: number): number {
  return typeof floor === "number" ? floor : floor(x, z);
}

interface Prepared {
  zone: HeightZone;
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

function prepare(zone: HeightZone): Prepared {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of zone.polygon as Vec2[]) {
    minX = Math.min(minX, x);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxZ = Math.max(maxZ, z);
  }
  return { zone, minX, minZ, maxX, maxZ };
}

function heightIn(zone: HeightZone, base: number, x: number, z: number) {
  const { ramp } = zone;
  if (ramp) {
    const dx = ramp.to[0] - ramp.from[0];
    const dz = ramp.to[1] - ramp.from[1];
    const t =
      ((x - ramp.from[0]) * dx + (z - ramp.from[1]) * dz) / (dx * dx + dz * dz);
    const clamped = Math.min(1, Math.max(0, t));
    return ramp.fromHeight + (ramp.toHeight - ramp.fromHeight) * clamped;
  }
  return zone.height ?? base;
}

/**
 * The height of the floor at a point. Outside every zone it is the base floor height,
 * inside a zone it is the zone's flat height or a point along its ramp, and when zones
 * overlap the one listed last wins.
 */
export function createFloorHeight(
  base: number,
  zones: HeightZone[],
): FloorHeightAt {
  if (zones.length === 0) return () => base;
  const prepared = zones.map(prepare);

  return (x, z) => {
    for (let i = prepared.length - 1; i >= 0; i--) {
      const p = prepared[i];
      if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
      if (pointInPolygon(x, z, p.zone.polygon))
        return heightIn(p.zone, base, x, z);
    }
    return base;
  };
}
