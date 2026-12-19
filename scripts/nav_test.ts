// Pathfinding test: builds the navigation grid of each venue, routes between every POI, the
// start point and 40 random walkable points, and checks that each route is found, stays inside
// the walkable area and never crosses an obstacle. Run from the repo root with: bun scripts/nav_test.ts
declare const require: (m: string) => any;
declare const process: { argv: string[]; cwd(): string };
import {
  createNavGrid,
  findRoute,
  isFree,
} from "../src/features/viewer/engine/navigation";
import { pointInPolygon } from "../src/features/viewer/engine/collision";
const fs = require("fs");
const root = process.argv[2] ?? process.cwd();
for (const v of ["rnd_iiitd", "auditorium"]) {
  const c = JSON.parse(
    fs.readFileSync(`${root}/public/venues/${v}/config.json`, "utf8"),
  );
  const cfg = {
    walkable: c.walkable,
    obstacles: c.obstacles || [],
    radius: c.playerRadius ?? 0.3,
  };
  const t0 = performance.now();
  const grid = createNavGrid(cfg);
  const build = performance.now() - t0;
  const pts: [number, number][] = [
    c.startPosition ? [c.startPosition[0], c.startPosition[2]] : [0, 0],
    ...c.pois.map((p: any) => p.position),
  ];
  // random free points
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const free: [number, number][] = [];
  const xs = c.walkable.map((p: any) => p[0]),
    zs = c.walkable.map((p: any) => p[1]);
  while (free.length < 40) {
    const x = Math.min(...xs) + rnd() * (Math.max(...xs) - Math.min(...xs));
    const z = Math.min(...zs) + rnd() * (Math.max(...zs) - Math.min(...zs));
    if (isFree(grid, x, z)) free.push([x, z]);
  }
  let pairs = 0,
    reached = 0,
    cross = 0,
    maxMs = 0,
    sumMs = 0;
  const all = [...pts, ...free];
  for (let i = 0; i < all.length; i++)
    for (let j = 0; j < all.length; j++) {
      if (i === j) continue;
      pairs++;
      const s = performance.now();
      const r = findRoute(grid, all[i], all[j]);
      const ms = performance.now() - s;
      maxMs = Math.max(maxMs, ms);
      sumMs += ms;
      if (!r) continue;
      reached++;
      let bad = false;
      for (let k = 0; k + 1 < r.points.length && !bad; k++) {
        const [ax, az] = r.points[k],
          [bx, bz] = r.points[k + 1];
        const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.02));
        for (let q = 0; q <= n; q++) {
          const x = ax + ((bx - ax) * q) / n,
            z = az + ((bz - az) * q) / n;
          if (
            !pointInPolygon(x, z, c.walkable) ||
            cfg.obstacles.some((o: any) => pointInPolygon(x, z, o))
          ) {
            bad = true;
            break;
          }
        }
      }
      if (bad) cross++;
    }
  console.log(
    JSON.stringify({
      v,
      grid: `${grid.cols}x${grid.rows} cell ${grid.cell.toFixed(3)}`,
      buildMs: +build.toFixed(1),
      pairs,
      reached,
      wallCrossings: cross,
      meanMs: +(sumMs / pairs).toFixed(2),
      maxMs: +maxMs.toFixed(2),
    }),
  );
}
