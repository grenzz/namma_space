import * as THREE from "three";
import type { Poi, Vec2 } from "@/features/venues/types";
import { usePoiStore } from "@/features/viewer/store/poiStore";
import { useUiStore } from "@/features/viewer/store/uiStore";
import { isFree, nearestFreePoint, type NavGrid } from "./navigation";
import type { FloorHeightAt } from "./floorHeight";

const STAND_DISTANCES = [1.5, 1.1, 0.7];
const ANGLE_OFFSETS = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI];

interface Flight {
  /** The place being flown to */
  id: string;
  from: Vec2;
  to: Vec2;
  /** Eye height at the start and at the end, so the flight climbs a stair along the way */
  fromY: number;
  toY: number;
  fromQuat: THREE.Quaternion;
  toQuat: THREE.Quaternion;
  start: number;
  duration: number;
}

export function createCameraTransition(
  camera: THREE.PerspectiveCamera,
  pois: Poi[],
  grid: NavGrid,
  floorAt: FloorHeightAt,
  eyeHeight: number,
) {
  let flight: Flight | null = null;
  const lookMatrix = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);

  /** A free spot a short way from the POI, on the side the player is coming from */
  function standPoint(poi: Poi): Vec2 {
    const [px, pz] = poi.position;
    const base = Math.atan2(camera.position.z - pz, camera.position.x - px);
    for (const distance of STAND_DISTANCES) {
      for (const offset of ANGLE_OFFSETS) {
        const x = px + Math.cos(base + offset) * distance;
        const z = pz + Math.sin(base + offset) * distance;
        if (isFree(grid, x, z)) return [x, z];
      }
    }
    return nearestFreePoint(grid, px, pz) ?? [px, pz];
  }

  function jumpTo(id: string) {
    const poi = pois.find((p) => p.id === id);
    if (!poi) return;

    const to = standPoint(poi);
    const from: Vec2 = [camera.position.x, camera.position.z];
    const toY = floorAt(to[0], to[1]) + eyeHeight;
    const eye = new THREE.Vector3(to[0], toY, to[1]);
    // Face the POI level with the eyes so the view does not tilt up or down
    const target = new THREE.Vector3(poi.position[0], toY, poi.position[1]);
    const toQuat = new THREE.Quaternion();
    if (eye.distanceToSquared(target) > 1e-6) {
      lookMatrix.lookAt(eye, target, up);
      toQuat.setFromRotationMatrix(lookMatrix);
    } else {
      toQuat.copy(camera.quaternion);
    }

    const distance = Math.hypot(to[0] - from[0], to[1] - from[1]);
    flight = {
      id: poi.id,
      from,
      to,
      fromY: camera.position.y,
      toY,
      fromQuat: camera.quaternion.clone(),
      toQuat,
      start: performance.now(),
      // People who ask for less motion get an instant move instead of a flight
      duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 1
        : Math.min(1600, Math.max(600, 500 + distance * 120)),
    };
  }

  /** Moves the camera along the flight, returns true while one is running */
  function update(): boolean {
    if (!flight) return false;
    const t = Math.min(1, (performance.now() - flight.start) / flight.duration);
    const eased = t * t * (3 - 2 * t);
    camera.position.x =
      flight.from[0] + (flight.to[0] - flight.from[0]) * eased;
    camera.position.z =
      flight.from[1] + (flight.to[1] - flight.from[1]) * eased;
    camera.position.y = flight.fromY + (flight.toY - flight.fromY) * eased;
    camera.quaternion.slerpQuaternions(flight.fromQuat, flight.toQuat, eased);
    if (t >= 1) {
      // Being there is the end of the selection, the same as arriving by guidance
      const { id } = flight;
      flight = null;
      const pois = usePoiStore.getState();
      if (pois.selectedId === id) pois.select(null);
    }
    return flight !== null;
  }

  const unsubscribe = useUiStore.subscribe((state, prev) => {
    if (state.jumpRequest && state.jumpRequest !== prev.jumpRequest)
      jumpTo(state.jumpRequest.id);
  });

  function dispose() {
    unsubscribe();
    flight = null;
  }

  return { update, dispose, jumpTo };
}
