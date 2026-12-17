import type { HeightZone, Poi, Vec2, Vec3, VenueConfig } from "./types";
import { pointInPolygon } from "@/features/viewer/engine/collision";

export interface VenueIssue {
  level: "error" | "warning";
  message: string;
}

export interface NormalizedVenue {
  /** Null when the config is unusable, see the error issues */
  config: VenueConfig | null;
  issues: VenueIssue[];
}

const DEFAULT_RADIUS = 0.3;
const MAX_PITCH = 89;
const MIN_FOV = 20;
const MAX_FOV = 120;

const isNum = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const isVec = (v: unknown, n: number): v is number[] =>
  Array.isArray(v) && v.length === n && v.every(isNum);
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function readPolygon(raw: unknown): Vec2[] | null {
  if (!Array.isArray(raw)) return null;
  const points = raw.filter((p): p is Vec2 => isVec(p, 2));
  return points.length >= 3 ? points : null;
}

/**
 * Turns whatever was loaded from config.json into a safe VenueConfig.
 * Bad optional pieces are repaired or dropped with a warning, and only a
 * missing model makes the whole venue unusable.
 */
export function normalizeVenue(raw: unknown): NormalizedVenue {
  const issues: VenueIssue[] = [];
  const warn = (message: string) => issues.push({ level: "warning", message });

  if (!isRecord(raw)) {
    issues.push({
      level: "error",
      message: "The venue config is not a JSON object",
    });
    return { config: null, issues };
  }

  if (typeof raw.modelUrl !== "string" || raw.modelUrl.trim() === "") {
    issues.push({
      level: "error",
      message: "The venue config has no modelUrl",
    });
    return { config: null, issues };
  }

  const vec3 = (value: unknown, name: string, fallback: Vec3): Vec3 => {
    if (value === undefined) return fallback;
    if (isVec(value, 3)) return value as Vec3;
    warn(`${name} must be three numbers, using ${JSON.stringify(fallback)}`);
    return fallback;
  };

  const id = typeof raw.id === "string" ? raw.id : "";
  const name =
    typeof raw.name === "string" && raw.name.trim() ? raw.name : id || "Venue";

  let scale = 1;
  if (raw.scale !== undefined) {
    if (isNum(raw.scale) && raw.scale > 0) scale = raw.scale;
    else warn("scale must be a positive number, using 1");
  }

  let playerRadius = DEFAULT_RADIUS;
  if (raw.playerRadius !== undefined) {
    if (isNum(raw.playerRadius) && raw.playerRadius > 0)
      playerRadius = raw.playerRadius;
    else
      warn(`playerRadius must be a positive number, using ${DEFAULT_RADIUS}`);
  }

  let walkable: Vec2[] = [];
  if (raw.walkable !== undefined) {
    const polygon = readPolygon(raw.walkable);
    if (polygon) walkable = polygon;
    else
      warn(
        "walkable needs at least 3 valid points, so walking is unrestricted and routes are off",
      );
  } else {
    warn(
      "There is no walkable area, so walking is unrestricted and routes are off",
    );
  }

  const obstacles: Vec2[][] = [];
  if (Array.isArray(raw.obstacles)) {
    raw.obstacles.forEach((entry, i) => {
      const polygon = readPolygon(entry);
      if (polygon) obstacles.push(polygon);
      else
        warn(
          `Obstacle ${i + 1} was ignored since it has fewer than 3 valid points`,
        );
    });
  }

  const heightZones: HeightZone[] = [];
  if (Array.isArray(raw.heightZones)) {
    raw.heightZones.forEach((entry, i) => {
      const label = `Height zone ${i + 1}`;
      if (!isRecord(entry))
        return warn(`${label} was ignored since it is not an object`);
      const polygon = readPolygon(entry.polygon);
      if (!polygon)
        return warn(
          `${label} was ignored since its polygon has fewer than 3 valid points`,
        );

      const ramp = entry.ramp;
      if (ramp !== undefined) {
        if (
          !isRecord(ramp) ||
          !isVec(ramp.from, 2) ||
          !isVec(ramp.to, 2) ||
          !isNum(ramp.fromHeight) ||
          !isNum(ramp.toHeight)
        ) {
          return warn(
            `${label} was ignored since its ramp needs from, to, fromHeight and toHeight`,
          );
        }
        const from = ramp.from as Vec2;
        const to = ramp.to as Vec2;
        if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 1e-6) {
          return warn(
            `${label} was ignored since its ramp starts and ends at the same point`,
          );
        }
        heightZones.push({
          polygon,
          ramp: {
            from,
            to,
            fromHeight: ramp.fromHeight,
            toHeight: ramp.toHeight,
          },
        });
        return;
      }

      if (!isNum(entry.height)) {
        return warn(`${label} was ignored since it has no height or ramp`);
      }
      heightZones.push({ polygon, height: entry.height });
    });
  }

  const angle = (value: unknown, name: string, limit: number): number => {
    if (value === undefined) return 0;
    if (!isNum(value)) {
      warn(`${name} must be a number of degrees, using 0`);
      return 0;
    }
    return Math.min(limit, Math.max(-limit, value));
  };

  let startFov: number | undefined;
  if (raw.startFov !== undefined) {
    if (
      isNum(raw.startFov) &&
      raw.startFov >= MIN_FOV &&
      raw.startFov <= MAX_FOV
    ) {
      startFov = raw.startFov;
    } else {
      warn(
        `startFov must be between ${MIN_FOV} and ${MAX_FOV} degrees, using the default`,
      );
    }
  }

  let loadingImage: string | undefined;
  if (raw.loadingImage !== undefined) {
    if (
      typeof raw.loadingImage === "string" &&
      raw.loadingImage.trim() !== ""
    ) {
      loadingImage = raw.loadingImage;
    } else {
      warn("loadingImage must be a path to an image, so it was ignored");
    }
  }

  const config: VenueConfig = {
    id,
    name,
    modelUrl: raw.modelUrl,
    rotation: vec3(raw.rotation, "rotation", [0, 0, 0]),
    scale,
    position: vec3(raw.position, "position", [0, 0, 0]),
    floorHeight: isNum(raw.floorHeight) ? raw.floorHeight : 0,
    startPosition: vec3(raw.startPosition, "startPosition", [0, 0, 0]),
    startYaw: angle(raw.startYaw, "startYaw", 360),
    startPitch: angle(raw.startPitch, "startPitch", MAX_PITCH),
    startFov,
    loadingImage,
    playerRadius,
    walkable,
    obstacles,
    heightZones,
    pois: [],
    metersPerUnit:
      isNum(raw.metersPerUnit) && raw.metersPerUnit > 0
        ? raw.metersPerUnit
        : undefined,
  };

  if (walkable.length >= 3) {
    const [sx, , sz] = config.startPosition;
    if (!pointInPolygon(sx, sz, walkable)) {
      warn(
        "The start position is outside the walkable area, the player will be moved to the nearest spot",
      );
    }
  }

  const seen = new Set<string>();
  const inObstacle = (x: number, z: number) =>
    obstacles.some((o) => pointInPolygon(x, z, o));
  if (Array.isArray(raw.pois)) {
    raw.pois.forEach((entry, i) => {
      const label = `POI ${i + 1}`;
      if (!isRecord(entry))
        return warn(`${label} was ignored since it is not an object`);
      if (typeof entry.id !== "string" || entry.id.trim() === "") {
        return warn(`${label} was ignored since it has no id`);
      }
      if (typeof entry.name !== "string" || entry.name.trim() === "") {
        return warn(`POI "${entry.id}" was ignored since it has no name`);
      }
      if (!isVec(entry.position, 2)) {
        return warn(
          `POI "${entry.name}" was ignored since its position is not [x, z]`,
        );
      }
      if (seen.has(entry.id))
        return warn(
          `POI "${entry.name}" was ignored since the id "${entry.id}" is used twice`,
        );
      seen.add(entry.id);

      const poi: Poi = {
        id: entry.id,
        name: entry.name.trim(),
        category:
          typeof entry.category === "string" && entry.category.trim()
            ? entry.category
            : "place",
        position: entry.position as Vec2,
      };
      if (Array.isArray(entry.tags)) {
        const tags = entry.tags.filter(
          (t): t is string => typeof t === "string" && t.trim() !== "",
        );
        if (tags.length > 0) poi.tags = tags;
      }
      if (entry.zone !== undefined) {
        const zone = readPolygon(entry.zone);
        if (zone) poi.zone = zone;
        else
          warn(
            `The zone of "${poi.name}" was ignored since it has fewer than 3 valid points`,
          );
      }
      if (isNum(entry.pinHeight)) poi.pinHeight = entry.pinHeight;

      if (
        walkable.length >= 3 &&
        !pointInPolygon(poi.position[0], poi.position[1], walkable)
      ) {
        warn(
          `POI "${poi.name}" is outside the walkable area, routes will end at the nearest reachable spot`,
        );
      } else if (inObstacle(poi.position[0], poi.position[1])) {
        warn(
          `POI "${poi.name}" is inside an obstacle, routes will end at the nearest reachable spot`,
        );
      }
      config.pois.push(poi);
    });
  }

  return { config, issues };
}
