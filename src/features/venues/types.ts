export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

export interface VenueSummary {
  id: string;
  name: string;
  thumbnail: string;
  /** The frame the viewer opens on, it is what grows out of the card when the venue is opened */
  loadingImage?: string;
}

export interface Poi {
  id: string;
  name: string;
  category: string;
  tags?: string[];
  /** Floor position [x, z] in world space, the same frame as walkable and obstacles */
  position: Vec2;
  /** Optional outline [x, z] of the room or zone this POI names */
  zone?: Vec2[];
  /** Height of the pin above the floor, defaults to 1.2 */
  pinHeight?: number;
}

export interface VenueConfig {
  id: string;
  name: string;
  modelUrl: string;
  rotation: Vec3;
  scale: number;
  position: Vec3;
  floorHeight: number;
  startPosition: Vec3;
  /** Where the player looks on arrival, in degrees. 0 faces -Z and a positive value turns left */
  startYaw: number;
  /** Up and down look angle on arrival, in degrees. Positive looks up */
  startPitch: number;
  /** Vertical field of view in degrees for the whole visit, defaults to 70 */
  startFov?: number;
  /** Image shown while the model loads, ideally the frame seen from the start view */
  loadingImage?: string;
  playerRadius: number;
  walkable: Vec2[];
  obstacles: Vec2[][];
  pois: Poi[];
  /** Real world meters per model unit, set once the model is calibrated against a known length */
  metersPerUnit?: number;
}
