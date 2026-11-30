import type { Vec2 } from "@/features/venues/types";

/**
 * Player data that changes every frame. It lives outside React and zustand so
 * the minimap can read it in its own loop without causing re-renders.
 */
export const live = {
  x: 0,
  z: 0,
  /** Unit vector the player is facing on the floor plane */
  dirX: 0,
  dirZ: -1,
  /** Horizontal field of view of the camera in radians */
  hfov: 1.2,
  /** Waypoints of the route being drawn, or null when guidance is off */
  route: null as Vec2[] | null,
  /**
   * How far the player has to turn to face the way to go, in radians. Zero is straight ahead and a positive
   * value is to the right. Null when guidance is off.
   */
  guideAngle: null as number | null,
};

export function resetLive() {
  live.x = 0;
  live.z = 0;
  live.dirX = 0;
  live.dirZ = -1;
  live.hfov = 1.2;
  live.route = null;
  live.guideAngle = null;
}
