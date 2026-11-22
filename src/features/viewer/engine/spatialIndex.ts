import type { Poi, Vec2 } from "@/features/venues/types";
import { pointInPolygon } from "./collision";

export interface NearbyPoi {
  poi: Poi;
  distance: number;
}

export interface SpatialIndex {
  /** The k closest POIs to a floor point, nearest first, optionally within a maximum distance */
  nearest: (
    x: number,
    z: number,
    k: number,
    maxDistance?: number,
  ) => NearbyPoi[];
  /** Every POI whose zone contains the point, smallest zone first */
  zonesAt: (x: number, z: number) => Poi[];
}

export function polygonArea(poly: Vec2[]) {
  let sum = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    sum += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  }
  return Math.abs(sum) / 2;
}

/**
 * A uniform grid hash over the floor plane. POI positions go into one cell and
 * zones into every cell their bounding box touches, so lookups only look at a
 * handful of candidates instead of scanning every POI.
 */
export function createSpatialIndex(pois: Poi[], cellSize = 2): SpatialIndex {
  const cellOf = (v: number) => Math.floor(v / cellSize);
  const key = (cx: number, cz: number) => `${cx},${cz}`;

  const pointCells = new Map<string, Poi[]>();
  const zoneCells = new Map<string, Poi[]>();
  const zoneArea = new Map<string, number>();

  let minCx = Infinity;
  let maxCx = -Infinity;
  let minCz = Infinity;
  let maxCz = -Infinity;

  const add = (map: Map<string, Poi[]>, k: string, poi: Poi) => {
    const list = map.get(k);
    if (list) list.push(poi);
    else map.set(k, [poi]);
  };

  for (const poi of pois) {
    const cx = cellOf(poi.position[0]);
    const cz = cellOf(poi.position[1]);
    add(pointCells, key(cx, cz), poi);
    minCx = Math.min(minCx, cx);
    maxCx = Math.max(maxCx, cx);
    minCz = Math.min(minCz, cz);
    maxCz = Math.max(maxCz, cz);

    if (poi.zone && poi.zone.length >= 3) {
      zoneArea.set(poi.id, polygonArea(poi.zone));
      let x0 = Infinity;
      let x1 = -Infinity;
      let z0 = Infinity;
      let z1 = -Infinity;
      for (const [x, z] of poi.zone) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      for (let zx = cellOf(x0); zx <= cellOf(x1); zx++) {
        for (let zz = cellOf(z0); zz <= cellOf(z1); zz++) {
          add(zoneCells, key(zx, zz), poi);
        }
      }
    }
  }

  function nearest(
    x: number,
    z: number,
    k: number,
    maxDistance = Infinity,
  ): NearbyPoi[] {
    if (pois.length === 0 || k <= 0) return [];
    const qx = cellOf(x);
    const qz = cellOf(z);
    const lastRing = Math.max(
      Math.abs(qx - minCx),
      Math.abs(qx - maxCx),
      Math.abs(qz - minCz),
      Math.abs(qz - maxCz),
    );

    const found: NearbyPoi[] = [];
    const visit = (cx: number, cz: number) => {
      const list = pointCells.get(key(cx, cz));
      if (!list) return;
      for (const poi of list) {
        const distance = Math.hypot(poi.position[0] - x, poi.position[1] - z);
        if (distance <= maxDistance) found.push({ poi, distance });
      }
    };

    for (let ring = 0; ring <= lastRing; ring++) {
      if (ring === 0) {
        visit(qx, qz);
      } else {
        for (let d = -ring; d <= ring; d++) {
          visit(qx + d, qz - ring);
          visit(qx + d, qz + ring);
        }
        for (let d = -ring + 1; d <= ring - 1; d++) {
          visit(qx - ring, qz + d);
          visit(qx + ring, qz + d);
        }
      }
      // Anything in the next ring is at least this far away, so stop once k are closer than that
      if (found.length >= k) {
        found.sort((a, b) => a.distance - b.distance);
        if (found[k - 1].distance <= ring * cellSize) break;
      }
      if (ring * cellSize > maxDistance) break;
    }

    found.sort(
      (a, b) => a.distance - b.distance || a.poi.name.localeCompare(b.poi.name),
    );
    return found.slice(0, k);
  }

  function zonesAt(x: number, z: number): Poi[] {
    const candidates = zoneCells.get(key(cellOf(x), cellOf(z)));
    if (!candidates) return [];
    return candidates
      .filter((poi) => poi.zone && pointInPolygon(x, z, poi.zone))
      .sort((a, b) => (zoneArea.get(a.id) ?? 0) - (zoneArea.get(b.id) ?? 0));
  }

  return { nearest, zonesAt };
}
