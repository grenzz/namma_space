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
  /** Waypoints of the route being drawn, or null when guidance is off */
  route: null as Vec2[] | null,
};

export function resetLive() {
  live.x = 0;
  live.z = 0;
  live.dirX = 0;
  live.dirZ = -1;
  live.route = null;
}
