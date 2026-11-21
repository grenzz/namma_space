import * as THREE from "three";
import type { Vec2, VenueConfig } from "@/features/venues/types";
import { useNavStore } from "@/features/viewer/store/navStore";
import { usePoiStore } from "@/features/viewer/store/poiStore";
import { isTyping } from "./dom";
import { createNavGrid, findRoute } from "./navigation";

const REROUTE_MS = 250;
const REROUTE_MOVE = 0.15;
const ARRIVE_DIST = 0.6;
const LEAVE_DIST = 1.2;
const RIBBON_WIDTH = 0.12;
const LIFT = 0.03;
const COLOR = 0x5eead4;

/** Flat triangles for the route ribbon, joint discs and the goal ring, all on one geometry */
function buildRouteGeometry(points: Vec2[], goal: Vec2, y: number) {
  const pos: number[] = [];
  const half = RIBBON_WIDTH / 2;

  const tri = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    cx: number,
    cz: number,
  ) => {
    pos.push(ax, y, az, bx, y, bz, cx, y, cz);
  };
  const disc = (cx: number, cz: number, r: number, inner = 0) => {
    const n = 20;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      const [x0, z0] = [cx + Math.cos(a0) * r, cz + Math.sin(a0) * r];
      const [x1, z1] = [cx + Math.cos(a1) * r, cz + Math.sin(a1) * r];
      if (inner === 0) {
        tri(cx, cz, x0, z0, x1, z1);
      } else {
        const [ix0, iz0] = [
          cx + Math.cos(a0) * inner,
          cz + Math.sin(a0) * inner,
        ];
        const [ix1, iz1] = [
          cx + Math.cos(a1) * inner,
          cz + Math.sin(a1) * inner,
        ];
        tri(ix0, iz0, x0, z0, x1, z1);
        tri(ix0, iz0, x1, z1, ix1, iz1);
      }
    }
  };

  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-6) continue;
    const nx = (-(bz - az) / len) * half;
    const nz = ((bx - ax) / len) * half;
    tri(ax + nx, az + nz, ax - nx, az - nz, bx + nx, bz + nz);
    tri(ax - nx, az - nz, bx - nx, bz - nz, bx + nx, bz + nz);
  }
  for (const [x, z] of points) disc(x, z, half);
  disc(goal[0], goal[1], 0.34, 0.26);
  disc(goal[0], goal[1], 0.1);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  return geometry;
}

export function createRouteLayer(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  config: VenueConfig,
) {
  const pois = config.pois ?? [];
  const grid = createNavGrid({
    walkable: config.walkable,
    obstacles: config.obstacles,
    radius: config.playerRadius,
  });

  // A hand placed POI can end up sealed off by obstacles, so say so early while authoring
  if (import.meta.env.DEV) {
    const from: Vec2 = [config.startPosition[0], config.startPosition[2]];
    for (const poi of pois) {
      const route = findRoute(grid, from, poi.position);
      if (!route)
        console.warn(
          `POI "${poi.name}" cannot be reached from the start position`,
        );
      else if (route.snapped)
        console.warn(
          `POI "${poi.name}" is not on walkable floor, routes end at the nearest spot`,
        );
    }
  }

  // The splat has no depth to sort against, so draw the route last and on top
  const material = new THREE.MeshBasicMaterial({
    color: COLOR,
    transparent: true,
    opacity: 0.85,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.renderOrder = 999;
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);

  let lastDest: string | null = null;
  let lastTime = 0;
  let lastX = 0;
  let lastZ = 0;
  let arrived = false;

  const hide = () => {
    mesh.visible = false;
  };

  function update() {
    const nav = useNavStore.getState();
    if (!nav.destinationId) {
      lastDest = null;
      arrived = false;
      hide();
      return;
    }

    const poi = pois.find((p) => p.id === nav.destinationId);
    if (!poi) {
      nav.stop();
      return;
    }

    const now = performance.now();
    const x = camera.position.x;
    const z = camera.position.z;
    if (
      nav.destinationId === lastDest &&
      (now - lastTime < REROUTE_MS ||
        Math.hypot(x - lastX, z - lastZ) < REROUTE_MOVE)
    ) {
      return;
    }
    lastDest = nav.destinationId;
    lastTime = now;
    lastX = x;
    lastZ = z;

    const straight = Math.hypot(x - poi.position[0], z - poi.position[1]);
    if (straight <= ARRIVE_DIST) arrived = true;
    else if (straight >= LEAVE_DIST) arrived = false;
    if (arrived) {
      hide();
      if (!nav.arrived) nav.setProgress(0, true);
      return;
    }

    const route = findRoute(grid, [x, z], poi.position);
    if (!route) {
      hide();
      nav.setProgress(null, false);
      return;
    }

    mesh.geometry.dispose();
    mesh.geometry = buildRouteGeometry(
      route.points,
      route.points[route.points.length - 1],
      config.floorHeight + LIFT,
    );
    mesh.visible = true;

    const remaining = Math.round(route.length * 10) / 10;
    if (nav.remaining !== remaining || nav.arrived)
      nav.setProgress(remaining, false);
  }

  // G starts or stops guidance to the selected POI
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code !== "KeyG" || e.repeat || isTyping(e.target)) return;
    const selected = usePoiStore.getState().selectedId;
    const nav = useNavStore.getState();
    if (
      nav.destinationId &&
      (selected === null || selected === nav.destinationId)
    )
      nav.stop();
    else if (selected) nav.start(selected);
  };
  window.addEventListener("keydown", onKeyDown);

  function dispose() {
    window.removeEventListener("keydown", onKeyDown);
    scene.remove(mesh);
    mesh.geometry.dispose();
    material.dispose();
    useNavStore.getState().stop();
  }

  return { update, dispose, grid };
}
