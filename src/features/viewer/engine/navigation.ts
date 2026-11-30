import type { Vec2 } from "@/features/venues/types";
import { closestOnPolygon, pointInPolygon } from "./collision";

export interface NavConfig {
  walkable: Vec2[];
  obstacles: Vec2[][];
  radius: number;
}

export interface NavGrid {
  cell: number;
  minX: number;
  minZ: number;
  cols: number;
  rows: number;
  /** 1 where the player centre may stand, 0 otherwise */
  free: Uint8Array;
  /** Search buffers reused by every route so a large venue does not allocate on each update */
  g: Float32Array;
  parent: Int32Array;
  seen: Uint32Array;
  closed: Uint32Array;
  stamp: number;
}

export interface Route {
  /** Smoothed waypoints from the start to the goal, as [x, z] */
  points: Vec2[];
  /** Total length in world units */
  length: number;
  /** True when the requested goal was not walkable and the nearest walkable spot was used */
  snapped: boolean;
}

const DEFAULT_CELL = 0.1;
// Bigger venues get coarser cells so the grid stays small enough to build and search quickly
const MAX_CELLS = 250_000;
const MAX_SNAP_CELLS = 80;

function emptyBuffers(size: number) {
  return {
    g: new Float32Array(size),
    parent: new Int32Array(size),
    seen: new Uint32Array(size),
    closed: new Uint32Array(size),
    stamp: 0,
  };
}

/** Safe to stand on, with the player radius plus a margin for the grid resolution */
function isFreeExact(
  config: NavConfig,
  clearance: number,
  x: number,
  z: number,
) {
  const { walkable, obstacles } = config;
  if (!pointInPolygon(x, z, walkable)) return false;
  if (closestOnPolygon(x, z, walkable).dist < clearance) return false;
  for (const obstacle of obstacles) {
    if (obstacle.length < 3) continue;
    if (pointInPolygon(x, z, obstacle)) return false;
    if (closestOnPolygon(x, z, obstacle).dist < clearance) return false;
  }
  return true;
}

export function createNavGrid(config: NavConfig, cell?: number): NavGrid {
  const { walkable } = config;
  if (walkable.length < 3) {
    return {
      cell: cell ?? DEFAULT_CELL,
      minX: 0,
      minZ: 0,
      cols: 0,
      rows: 0,
      free: new Uint8Array(0),
      ...emptyBuffers(0),
    };
  }

  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of walkable) {
    minX = Math.min(minX, x);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxZ = Math.max(maxZ, z);
  }

  let size = cell ?? DEFAULT_CELL;
  if (cell === undefined) {
    const cells = ((maxX - minX) / size) * ((maxZ - minZ) / size);
    if (cells > MAX_CELLS) size *= Math.sqrt(cells / MAX_CELLS);
  }

  const cols = Math.max(1, Math.ceil((maxX - minX) / size));
  const rows = Math.max(1, Math.ceil((maxZ - minZ) / size));
  const free = new Uint8Array(cols * rows);
  const clearance = config.radius + size * 0.7;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = minX + (col + 0.5) * size;
      const z = minZ + (row + 0.5) * size;
      free[col + row * cols] = isFreeExact(config, clearance, x, z) ? 1 : 0;
    }
  }
  return {
    cell: size,
    minX,
    minZ,
    cols,
    rows,
    free,
    ...emptyBuffers(cols * rows),
  };
}

function cellIndex(grid: NavGrid, x: number, z: number) {
  const col = Math.floor((x - grid.minX) / grid.cell);
  const row = Math.floor((z - grid.minZ) / grid.cell);
  if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return -1;
  return col + row * grid.cols;
}

function cellCenter(grid: NavGrid, index: number): Vec2 {
  const col = index % grid.cols;
  const row = Math.floor(index / grid.cols);
  return [
    grid.minX + (col + 0.5) * grid.cell,
    grid.minZ + (row + 0.5) * grid.cell,
  ];
}

export function isFree(grid: NavGrid, x: number, z: number) {
  const i = cellIndex(grid, x, z);
  return i >= 0 && grid.free[i] === 1;
}

/** The closest free cell to a point, or -1 when nothing walkable is nearby */
function nearestFreeCell(grid: NavGrid, x: number, z: number): number {
  if (grid.cols === 0) return -1;
  const clampCol = Math.min(
    grid.cols - 1,
    Math.max(0, Math.floor((x - grid.minX) / grid.cell)),
  );
  const clampRow = Math.min(
    grid.rows - 1,
    Math.max(0, Math.floor((z - grid.minZ) / grid.cell)),
  );

  let best = -1;
  let bestDist = Infinity;
  let foundRing = -1;

  const check = (col: number, row: number, ring: number) => {
    if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return;
    const index = col + row * grid.cols;
    if (grid.free[index] !== 1) return;
    const [cx, cz] = cellCenter(grid, index);
    const d = Math.hypot(cx - x, cz - z);
    if (d < bestDist) {
      bestDist = d;
      best = index;
      if (foundRing < 0) foundRing = ring;
    }
  };

  for (let ring = 0; ring <= MAX_SNAP_CELLS; ring++) {
    if (foundRing >= 0 && ring > Math.ceil(foundRing * 1.42) + 1) break;
    if (ring === 0) {
      check(clampCol, clampRow, 0);
      continue;
    }
    // Only the cells on the edge of this ring, the inside was covered by smaller rings
    for (let d = -ring; d <= ring; d++) {
      check(clampCol + d, clampRow - ring, ring);
      check(clampCol + d, clampRow + ring, ring);
    }
    for (let d = -ring + 1; d <= ring - 1; d++) {
      check(clampCol - ring, clampRow + d, ring);
      check(clampCol + ring, clampRow + d, ring);
    }
  }
  return best;
}

/** The closest standable point to a world point, or null when nothing walkable is nearby */
export function nearestFreePoint(
  grid: NavGrid,
  x: number,
  z: number,
): Vec2 | null {
  const index = nearestFreeCell(grid, x, z);
  return index < 0 ? null : cellCenter(grid, index);
}

/** True when a straight line between two points stays on free cells */
function visible(grid: NavGrid, a: Vec2, b: Vec2) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const steps = Math.max(1, Math.ceil(length / (grid.cell * 0.5)));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    if (!isFree(grid, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
      return false;
  }
  return true;
}

function smooth(grid: NavGrid, points: Vec2[]): Vec2[] {
  if (points.length <= 2) return points;
  const out: Vec2[] = [points[0]];
  let anchor = 0;
  while (anchor < points.length - 1) {
    let far = anchor + 1;
    for (let k = points.length - 1; k > anchor + 1; k--) {
      if (visible(grid, points[anchor], points[k])) {
        far = k;
        break;
      }
    }
    out.push(points[far]);
    anchor = far;
  }
  return out;
}

function createHeap() {
  const keys: number[] = [];
  const values: number[] = [];

  function push(key: number, value: number) {
    let i = keys.length;
    keys.push(key);
    values.push(value);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (keys[parent] <= keys[i]) break;
      [keys[parent], keys[i]] = [keys[i], keys[parent]];
      [values[parent], values[i]] = [values[i], values[parent]];
      i = parent;
    }
  }

  function pop(): number {
    const top = values[0];
    const lastKey = keys.pop()!;
    const lastValue = values.pop()!;
    if (keys.length > 0) {
      keys[0] = lastKey;
      values[0] = lastValue;
      let i = 0;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < keys.length && keys[l] < keys[m]) m = l;
        if (r < keys.length && keys[r] < keys[m]) m = r;
        if (m === i) break;
        [keys[m], keys[i]] = [keys[i], keys[m]];
        [values[m], values[i]] = [values[i], values[m]];
        i = m;
      }
    }
    return top;
  }

  return { push, pop, size: () => keys.length };
}

const NEIGHBORS: [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

/** Shortest walkable route between two world points, or null when none exists */
export function findRoute(grid: NavGrid, from: Vec2, to: Vec2): Route | null {
  if (
    !Number.isFinite(from[0]) ||
    !Number.isFinite(from[1]) ||
    !Number.isFinite(to[0]) ||
    !Number.isFinite(to[1])
  ) {
    return null;
  }
  const start = nearestFreeCell(grid, from[0], from[1]);
  const goal = nearestFreeCell(grid, to[0], to[1]);
  if (start < 0 || goal < 0) return null;

  const { cols } = grid;
  // A new stamp marks every buffer entry from earlier routes as unused, so nothing needs clearing
  const stamp = ++grid.stamp;
  const { g, parent, seen, closed } = grid;
  const score = (i: number) => (seen[i] === stamp ? g[i] : Infinity);

  const goalCol = goal % cols;
  const goalRow = Math.floor(goal / cols);
  const heuristic = (index: number) => {
    const dx = Math.abs((index % cols) - goalCol);
    const dz = Math.abs(Math.floor(index / cols) - goalRow);
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
  };

  const heap = createHeap();
  seen[start] = stamp;
  g[start] = 0;
  parent[start] = -1;
  heap.push(heuristic(start), start);

  let reached = false;
  while (heap.size() > 0) {
    const current = heap.pop();
    if (closed[current] === stamp) continue;
    closed[current] = stamp;
    if (current === goal) {
      reached = true;
      break;
    }

    const col = current % cols;
    const row = Math.floor(current / cols);
    for (const [dc, dr, cost] of NEIGHBORS) {
      const nc = col + dc;
      const nr = row + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= grid.rows) continue;
      const next = nc + nr * cols;
      if (grid.free[next] !== 1 || closed[next] === stamp) continue;
      // No cutting corners through the gap between two blocked cells
      if (dc !== 0 && dr !== 0) {
        if (
          grid.free[col + dc + row * cols] !== 1 ||
          grid.free[col + (row + dr) * cols] !== 1
        )
          continue;
      }
      const candidate = g[current] + cost;
      if (candidate < score(next)) {
        seen[next] = stamp;
        g[next] = candidate;
        parent[next] = current;
        heap.push(candidate + heuristic(next), next);
      }
    }
  }
  if (!reached) return null;

  const cells: number[] = [];
  for (let i = goal; i !== -1; i = parent[i]) cells.push(i);
  cells.reverse();

  const points = smooth(
    grid,
    cells.map((i) => cellCenter(grid, i)),
  );

  // Use the exact endpoints when they sit on free cells, otherwise keep the cell centres
  if (isFree(grid, from[0], from[1])) points[0] = from;
  const goalIsFree = isFree(grid, to[0], to[1]);
  if (goalIsFree) points[points.length - 1] = to;

  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(
      points[i][0] - points[i - 1][0],
      points[i][1] - points[i - 1][1],
    );
  }
  return { points, length, snapped: !goalIsFree };
}
