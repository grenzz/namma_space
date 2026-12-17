import * as THREE from "three";
import type { Poi, Vec2 } from "@/features/venues/types";
import { pointInPolygon } from "./collision";
import { floorAt, type Floor } from "./floorHeight";
import { polygonArea, type SpatialIndex } from "./spatialIndex";

const DEFAULT_PIN_HEIGHT = 1.2;
// How close to the crosshair a pin must be, in NDC units where the screen height is 2
const PIN_PICK_RADIUS = 0.12;

const raycaster = new THREE.Raycaster();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hit = new THREE.Vector3();
const ndcPoint = new THREE.Vector2();
const pinPoint = new THREE.Vector3();

export function pinWorldPosition(
  poi: Poi,
  floor: Floor,
  out = new THREE.Vector3(),
) {
  return out.set(
    poi.position[0],
    floorAt(floor, poi.position[0], poi.position[1]) +
      (poi.pinHeight ?? DEFAULT_PIN_HEIGHT),
    poi.position[1],
  );
}

/**
 * Where a screen point hits the floor, as [x, z], or null if it points at the sky.
 * On a venue with stairs the floor plane is moved to the height found under the first
 * guess and tried again, which settles on the right step within a few passes.
 */
export function floorPointFromScreen(
  camera: THREE.Camera,
  ndcX: number,
  ndcY: number,
  floor: Floor,
): Vec2 | null {
  raycaster.setFromCamera(ndcPoint.set(ndcX, ndcY), camera);
  let y = floorAt(floor, camera.position.x, camera.position.z);
  const passes = typeof floor === "number" ? 1 : 3;
  let found: Vec2 | null = null;
  for (let i = 0; i < passes; i++) {
    floorPlane.constant = -y;
    if (!raycaster.ray.intersectPlane(floorPlane, hit)) return null;
    found = [hit.x, hit.z];
    y = floorAt(floor, hit.x, hit.z);
  }
  return found;
}

/** The POI whose zone contains the point, preferring the smallest zone when zones overlap */
export function poiAtFloorPoint(pois: Poi[], point: Vec2): Poi | null {
  let best: Poi | null = null;
  let bestArea = Infinity;
  for (const poi of pois) {
    if (!poi.zone || poi.zone.length < 3) continue;
    if (!pointInPolygon(point[0], point[1], poi.zone)) continue;
    const area = polygonArea(poi.zone);
    if (area < bestArea) {
      best = poi;
      bestArea = area;
    }
  }
  return best;
}

/** The pin closest to a screen point, if it is in front of the camera and within the pick radius */
export function poiNearScreenPoint(
  pois: Poi[],
  camera: THREE.Camera,
  ndcX: number,
  ndcY: number,
  floor: Floor,
): Poi | null {
  let best: Poi | null = null;
  let bestDist = PIN_PICK_RADIUS;
  for (const poi of pois) {
    pinWorldPosition(poi, floor, pinPoint).project(camera);
    if (pinPoint.z < -1 || pinPoint.z > 1) continue;
    const d = Math.hypot(pinPoint.x - ndcX, pinPoint.y - ndcY);
    if (d < bestDist) {
      best = poi;
      bestDist = d;
    }
  }
  return best;
}

/** Pin first, then the zone under the same point on the floor, using the index when one is given */
export function resolvePick(
  pois: Poi[],
  camera: THREE.Camera,
  ndcX: number,
  ndcY: number,
  floor: Floor,
  index?: SpatialIndex,
): Poi | null {
  const pin = poiNearScreenPoint(pois, camera, ndcX, ndcY, floor);
  if (pin) return pin;
  const point = floorPointFromScreen(camera, ndcX, ndcY, floor);
  if (!point) return null;
  return index
    ? (index.zonesAt(point[0], point[1])[0] ?? null)
    : poiAtFloorPoint(pois, point);
}
