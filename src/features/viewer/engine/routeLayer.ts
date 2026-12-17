import * as THREE from "three";
import type { Vec2, VenueConfig } from "@/features/venues/types";
import { useNavStore } from "@/features/viewer/store/navStore";
import { usePoiStore } from "@/features/viewer/store/poiStore";
import { useUiStore } from "@/features/viewer/store/uiStore";
import { hintKey } from "@/features/viewer/hints";
import { isTyping } from "./dom";
import { live } from "./liveState";
import { findRoute, type NavGrid } from "./navigation";
import type { FloorHeightAt } from "./floorHeight";

const REROUTE_MS = 250;
const REROUTE_MOVE = 0.15;
// Checked every frame, so even a sprint cannot skip past the destination between route updates
const ARRIVE_DIST = 0.8;
const LIFT = 0.03;
// The longest piece of route line drawn in one go, short enough to follow a flight of stairs
const LINE_STEP = 0.25;
const COLOR = 0x5eead4;

// The thin line under the arrows, it keeps the path readable around corners
const LINE_WIDTH = 0.05;
const LINE_OPACITY = 0.28;

// The arrows on the floor. A light runs along them toward the goal, the way a game points the way
const ARROW_SPACING = 0.6;
const ARROW_SCALE = 1;
const WAVE_SPEED = 2.4; // world units per second
const WAVE_PERIOD = 3.6; // a new light every six arrows
// Arrows this close to the player are faded out so none sit under the camera
const FADE_FROM = 0.45;
const FADE_TO = 1.3;

const BEAM_HEIGHT = 2.4;
// The direction to turn toward is read this far down the route
const LOOKAHEAD = 1.2;

/** One chevron as triangles in its own frame, x along the route and y to the side */
const CHEVRON: [number, number][][] = [
  [
    [-0.2, 0.24],
    [-0.04, 0.24],
    [0.22, 0],
  ],
  [
    [-0.2, 0.24],
    [0.22, 0],
    [0.06, 0],
  ],
  [
    [0.06, 0],
    [0.22, 0],
    [-0.04, -0.24],
  ],
  [
    [0.06, 0],
    [-0.04, -0.24],
    [-0.2, -0.24],
  ],
];

const ARROW_VERTEX = `
attribute float aGoal;
attribute float aStart;
uniform float uTime;
varying float vLight;
varying float vFade;
void main() {
  // How far this arrow is from the light that is travelling toward the goal
  float phase = mod(aGoal + uTime * ${WAVE_SPEED.toFixed(2)}, ${WAVE_PERIOD.toFixed(2)}) / ${WAVE_PERIOD.toFixed(2)};
  float lit = smoothstep(0.0, 0.08, phase) * pow(1.0 - phase, 2.5);
  vLight = 0.2 + 0.8 * clamp(lit * 1.6, 0.0, 1.0);
  vFade = smoothstep(${FADE_FROM.toFixed(2)}, ${FADE_TO.toFixed(2)}, aStart);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const ARROW_FRAGMENT = `
precision mediump float;
uniform vec3 uColor;
varying float vLight;
varying float vFade;
void main() {
  vec3 color = mix(uColor, vec3(1.0), smoothstep(0.7, 1.0, vLight) * 0.55);
  gl_FragColor = vec4(color, vLight * vFade * 0.95);
}`;

const BEAM_VERTEX = `
varying float vHeight;
void main() {
  vHeight = uv.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const BEAM_FRAGMENT = `
precision mediump float;
uniform vec3 uColor;
uniform float uTime;
varying float vHeight;
void main() {
  float pulse = 0.75 + 0.25 * sin(uTime * 3.0);
  float alpha = pow(1.0 - vHeight, 1.6) * 0.55 * pulse;
  gl_FragColor = vec4(uColor, alpha);
}`;

/** Arrows along the route, anchored to the goal so they hold still while the player walks */
function buildArrows(points: Vec2[], floorAt: FloorHeightAt) {
  const pos: number[] = [];
  const fromGoal: number[] = [];
  const fromStart: number[] = [];

  const cumulative = [0];
  for (let i = 1; i < points.length; i++) {
    cumulative.push(
      cumulative[i - 1] +
        Math.hypot(
          points[i][0] - points[i - 1][0],
          points[i][1] - points[i - 1][1],
        ),
    );
  }
  const total = cumulative[cumulative.length - 1] ?? 0;

  for (let d = ARROW_SPACING * 0.75; d < total - 0.2; d += ARROW_SPACING) {
    const s = total - d;
    let seg = 1;
    while (seg < cumulative.length - 1 && cumulative[seg] < s) seg++;
    const [ax, az] = points[seg - 1];
    const [bx, bz] = points[seg];
    const len = cumulative[seg] - cumulative[seg - 1];
    if (len < 1e-6) continue;
    const t = (s - cumulative[seg - 1]) / len;
    const cx = ax + (bx - ax) * t;
    const cz = az + (bz - az) * t;
    const dx = (bx - ax) / len;
    const dz = (bz - az) / len;
    const sx = -dz;
    const sz = dx;
    const y = floorAt(cx, cz) + LIFT;

    for (const triangle of CHEVRON) {
      for (const [lx, ly] of triangle) {
        pos.push(
          cx + (dx * lx + sx * ly) * ARROW_SCALE,
          y,
          cz + (dz * lx + sz * ly) * ARROW_SCALE,
        );
        fromGoal.push(d);
        fromStart.push(s);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("aGoal", new THREE.Float32BufferAttribute(fromGoal, 1));
  geometry.setAttribute(
    "aStart",
    new THREE.Float32BufferAttribute(fromStart, 1),
  );
  return geometry;
}

/** Splits long segments, so a line that crosses a stair follows the rise instead of cutting through it */
function densify(points: Vec2[], step: number): Vec2[] {
  const out: Vec2[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const pieces = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 1; k <= pieces; k++) {
      const t = k / pieces;
      out.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
  }
  return out;
}

/** The thin line with round joints under the arrows */
function buildLine(route: Vec2[], floorAt: FloorHeightAt) {
  const points = densify(route, LINE_STEP);
  const pos: number[] = [];
  const half = LINE_WIDTH / 2;
  const tri = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    cx: number,
    cz: number,
  ) => {
    pos.push(
      ax,
      floorAt(ax, az) + LIFT,
      az,
      bx,
      floorAt(bx, bz) + LIFT,
      bz,
      cx,
      floorAt(cx, cz) + LIFT,
      cz,
    );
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

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  return geometry;
}

/** A flat ring and a dot around the origin, moved to the goal each time the route changes */
function buildGoalMarker() {
  const pos: number[] = [];
  const disc = (r: number, inner = 0) => {
    const n = 28;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      const [x0, z0] = [Math.cos(a0) * r, Math.sin(a0) * r];
      const [x1, z1] = [Math.cos(a1) * r, Math.sin(a1) * r];
      if (inner === 0) {
        pos.push(0, 0, 0, x0, 0, z0, x1, 0, z1);
      } else {
        const [ix0, iz0] = [Math.cos(a0) * inner, Math.sin(a0) * inner];
        const [ix1, iz1] = [Math.cos(a1) * inner, Math.sin(a1) * inner];
        pos.push(ix0, 0, iz0, x0, 0, z0, x1, 0, z1);
        pos.push(ix0, 0, iz0, x1, 0, z1, ix1, 0, iz1);
      }
    }
  };
  disc(0.34, 0.26);
  disc(0.1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  return geometry;
}

/** The point a given distance down the route, or its end when the route is shorter than that */
function pointAhead(points: Vec2[], x: number, z: number, distance: number) {
  for (let i = 1; i < points.length; i++) {
    if (Math.hypot(points[i][0] - x, points[i][1] - z) > distance)
      return points[i];
  }
  return points[points.length - 1];
}

export function createRouteLayer(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  config: VenueConfig,
  grid: NavGrid,
  floorAt: FloorHeightAt,
) {
  const pois = config.pois ?? [];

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

  // The splat has no depth to sort against, so everything is drawn last and on top
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);

  const lineMaterial = new THREE.MeshBasicMaterial({
    color: COLOR,
    transparent: true,
    opacity: LINE_OPACITY,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const line = new THREE.Mesh(new THREE.BufferGeometry(), lineMaterial);
  line.renderOrder = 998;
  line.frustumCulled = false;

  const arrowMaterial = new THREE.ShaderMaterial({
    vertexShader: ARROW_VERTEX,
    fragmentShader: ARROW_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(COLOR) },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const arrows = new THREE.Mesh(new THREE.BufferGeometry(), arrowMaterial);
  arrows.renderOrder = 999;
  arrows.frustumCulled = false;

  const goalMaterial = new THREE.MeshBasicMaterial({
    color: COLOR,
    transparent: true,
    opacity: 0.85,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const goal = new THREE.Mesh(buildGoalMarker(), goalMaterial);
  goal.renderOrder = 999;
  goal.frustumCulled = false;

  // A soft column of light over the destination, so it can be seen from across the room
  const beamGeometry = new THREE.CylinderGeometry(
    0.16,
    0.16,
    BEAM_HEIGHT,
    28,
    1,
    true,
  );
  beamGeometry.translate(0, BEAM_HEIGHT / 2, 0);
  const beamMaterial = new THREE.ShaderMaterial({
    vertexShader: BEAM_VERTEX,
    fragmentShader: BEAM_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(COLOR) },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const beam = new THREE.Mesh(beamGeometry, beamMaterial);
  beam.renderOrder = 997;
  beam.frustumCulled = false;

  root.add(line, arrows, goal, beam);

  const clock = performance.now();
  let lastDest: string | null = null;
  let lastTime = 0;
  let lastX = 0;
  let lastZ = 0;
  let lastPoints: Vec2[] | null = null;

  const hide = () => {
    root.visible = false;
    lastPoints = null;
    live.route = null;
    live.guideAngle = null;
  };

  /** Guidance ends by itself once the player is there */
  function arrive(name: string) {
    useUiStore.getState().showToast(`You have arrived at ${name}`);
    useUiStore.getState().markArrival();
    useNavStore.getState().stop();
    usePoiStore.getState().select(null);
    lastDest = null;
    hide();
  }

  /** The way to turn, read every frame so the on screen arrow follows the mouse smoothly */
  function updateGuide(x: number, z: number) {
    if (!lastPoints || lastPoints.length < 2) {
      live.guideAngle = null;
      return;
    }
    const [tx, tz] = pointAhead(lastPoints, x, z, LOOKAHEAD);
    const dx = tx - x;
    const dz = tz - z;
    if (Math.hypot(dx, dz) < 1e-4) return;
    const cross = live.dirX * dz - live.dirZ * dx;
    const dot = live.dirX * dx + live.dirZ * dz;
    live.guideAngle = Math.atan2(cross, dot);
  }

  function update() {
    const nav = useNavStore.getState();
    if (!nav.destinationId) {
      lastDest = null;
      hide();
      return;
    }

    const poi = pois.find((p) => p.id === nav.destinationId);
    if (!poi) {
      nav.stop();
      return;
    }

    const x = camera.position.x;
    const z = camera.position.z;
    if (Math.hypot(x - poi.position[0], z - poi.position[1]) <= ARRIVE_DIST) {
      arrive(poi.name);
      return;
    }

    const now = performance.now();
    if (root.visible) {
      const seconds = (now - clock) / 1000;
      arrowMaterial.uniforms.uTime.value = seconds;
      beamMaterial.uniforms.uTime.value = seconds;
      goal.scale.setScalar(1 + 0.12 * Math.sin(seconds * 4));
      goalMaterial.opacity = 0.7 + 0.2 * Math.sin(seconds * 4);
      updateGuide(x, z);
    }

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

    const route = findRoute(grid, [x, z], poi.position);
    if (!route) {
      hide();
      if (!nav.failed)
        nav.setProgress({
          remaining: null,
          failed: true,
          snapped: false,
          total: nav.total,
        });
      return;
    }

    // A place that is not on walkable floor is reached at the end of its route instead
    if (route.length <= ARRIVE_DIST) {
      arrive(poi.name);
      return;
    }

    const end = route.points[route.points.length - 1];
    const endFloor = floorAt(end[0], end[1]);
    line.geometry.dispose();
    line.geometry = buildLine(route.points, floorAt);
    arrows.geometry.dispose();
    arrows.geometry = buildArrows(route.points, floorAt);
    goal.position.set(end[0], endFloor + LIFT, end[1]);
    beam.position.set(end[0], endFloor, end[1]);
    root.visible = true;
    live.route = route.points;
    lastPoints = route.points;
    updateGuide(x, z);

    const remaining = Math.round(route.length * 10) / 10;
    const total = Math.max(nav.total ?? 0, remaining);
    if (
      nav.remaining !== remaining ||
      nav.failed ||
      nav.snapped !== route.snapped ||
      nav.total !== total
    ) {
      nav.setProgress({
        remaining,
        failed: false,
        snapped: route.snapped,
        total,
      });
    }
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
    else
      hintKey(
        "guide-none",
        "Pick a place first. Press E on it or F to search, then press G",
      );
  };
  window.addEventListener("keydown", onKeyDown);

  function dispose() {
    window.removeEventListener("keydown", onKeyDown);
    scene.remove(root);
    line.geometry.dispose();
    arrows.geometry.dispose();
    goal.geometry.dispose();
    beamGeometry.dispose();
    lineMaterial.dispose();
    arrowMaterial.dispose();
    goalMaterial.dispose();
    beamMaterial.dispose();
    live.route = null;
    live.guideAngle = null;
    useNavStore.getState().stop();
  }

  return { update, dispose };
}
