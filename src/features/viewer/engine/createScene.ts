import * as THREE from "three";
import { SparkRenderer } from "@sparkjsdev/spark";
import { createMovement } from "./movement";
import { createRecorder } from "./recorder";
import { createPolygonLine } from "./debugDraw";
import { createPoiLayer } from "./poiLayer";
import { createRouteLayer } from "./routeLayer";
import { createCameraTransition } from "./cameraTransition";
import { createNavGrid, isFree, nearestFreePoint } from "./navigation";
import { createSpatialIndex } from "./spatialIndex";
import { createFloorHeight } from "./floorHeight";
import { live, resetLive } from "./liveState";
import type { VenueConfig } from "@/features/venues/types";
import Stats from "three/examples/jsm/libs/stats.module.js";
import { useOverlayStore } from "@/features/viewer/store/overlayStore";
import { useUiStore } from "@/features/viewer/store/uiStore";

export interface SceneContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  dispose: () => void;
}

export interface SceneHooks {
  /** Called when the browser takes the graphics context away, for example after a GPU reset */
  onContextLost?: () => void;
}

const EYE_HEIGHT = 0.8;

export function createScene(
  container: HTMLElement,
  config: VenueConfig,
  hooks: SceneHooks = {},
): SceneContext {
  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    // A hint for laptops with two graphics chips, it asks for the stronger one
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  container.appendChild(renderer.domElement);

  const onContextLost = (event: Event) => {
    event.preventDefault();
    hooks.onContextLost?.();
  };
  renderer.domElement.addEventListener("webglcontextlost", onContextLost);

  const scene = new THREE.Scene();
  const spark = new SparkRenderer({ renderer });
  scene.add(spark);

  const camera = new THREE.PerspectiveCamera(
    70,
    container.clientWidth / Math.max(container.clientHeight, 1),
    0.01,
    1000,
  );

  if (config.startFov) {
    camera.fov = config.startFov;
    camera.updateProjectionMatrix();
  }

  const nav = createNavGrid({
    walkable: config.walkable,
    obstacles: config.obstacles,
    radius: config.playerRadius,
  });
  const index = createSpatialIndex(config.pois ?? []);
  const floorAt = createFloorHeight(config.floorHeight, config.heightZones);

  // A start point inside a wall or outside the floor would leave the player stuck, so move it onto the floor
  let [startX, startY, startZ] = config.startPosition;
  if (nav.cols > 0 && !isFree(nav, startX, startZ)) {
    const spot = nearestFreePoint(nav, startX, startZ);
    if (spot) [startX, startZ] = spot;
  }

  const movement = createMovement(camera, renderer.domElement, {
    start: [startX, startY, startZ],
    yaw: config.startYaw,
    pitch: config.startPitch,
    floorHeight: config.floorHeight,
    heightAt: floorAt,
    eyeHeight: EYE_HEIGHT,
    collision: {
      walkable: config.walkable,
      obstacles: config.obstacles,
      radius: config.playerRadius,
    },
  });

  const poiLayer = createPoiLayer(container, camera, config, index, floorAt);
  const routeLayer = createRouteLayer(scene, camera, config, nav, floorAt);
  const transition = createCameraTransition(
    camera,
    config.pois ?? [],
    nav,
    floorAt,
    EYE_HEIGHT,
  );

  // Recapture the mouse once search is done, the key press that chose a result counts as the click
  const unsubscribeUi = useUiStore.subscribe((state, prev) => {
    if (state.resumeNonce === prev.resumeNonce) return;
    try {
      movement.controls.lock();
    } catch {
      // The browser refused, the player can click to resume instead
    }
  });

  // ---- Debug overlays, only built during development ----
  let stats: Stats | undefined;
  let unsubscribeOverlays: (() => void) | undefined;
  if (import.meta.env.DEV) {
    const grid = new THREE.GridHelper(20, 20);
    scene.add(grid);

    stats = new Stats();
    container.appendChild(stats.dom);
    const statsDom = stats.dom;

    const zones = new THREE.Group();
    if (config.walkable.length >= 3) {
      zones.add(
        createPolygonLine(config.walkable, config.floorHeight, 0x00ff00),
      );
    }
    for (const obstacle of config.obstacles) {
      if (obstacle.length >= 3) {
        zones.add(createPolygonLine(obstacle, config.floorHeight, 0xff0000));
      }
    }
    // Stairs and raised floor in blue, drawn at the height they give the floor
    for (const zone of config.heightZones) {
      const y = zone.ramp
        ? (zone.ramp.fromHeight + zone.ramp.toHeight) / 2
        : (zone.height ?? config.floorHeight);
      zones.add(createPolygonLine(zone.polygon, y, 0x3399ff));
    }
    scene.add(zones);

    const applyOverlays = (s: {
      showGrid: boolean;
      showFps: boolean;
      showZones: boolean;
    }) => {
      grid.visible = s.showGrid;
      zones.visible = s.showZones;
      statsDom.style.display = s.showFps ? "block" : "none";
    };
    applyOverlays(useOverlayStore.getState());
    unsubscribeOverlays = useOverlayStore.subscribe(applyOverlays);
  }

  // Path recorder stays dev-only.
  const stopRecorder = import.meta.env.DEV ? createRecorder(camera) : undefined;

  const onResize = () => {
    if (!container.clientWidth || !container.clientHeight) return;
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  };
  window.addEventListener("resize", onResize);

  const facing = new THREE.Vector3();
  let last = 0;
  renderer.setAnimationLoop((time) => {
    const dt = Math.min((time - last) / 1000, 0.05);
    last = time;
    if (!transition.update()) movement.update(dt);
    poiLayer.update();
    routeLayer.update();

    live.x = camera.position.x;
    live.z = camera.position.z;
    camera.getWorldDirection(facing);
    const flat = Math.hypot(facing.x, facing.z);
    if (flat > 1e-6) {
      live.dirX = facing.x / flat;
      live.dirZ = facing.z / flat;
    }

    live.hfov =
      2 *
      Math.atan(
        Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect,
      );

    stats?.update();
    renderer.render(scene, camera);
  });

  const dispose = () => {
    renderer.setAnimationLoop(null);
    window.removeEventListener("resize", onResize);
    renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
    unsubscribeOverlays?.();
    stopRecorder?.();
    unsubscribeUi();
    transition.dispose();
    routeLayer.dispose();
    useUiStore.getState().closeSearch();
    poiLayer.dispose();
    movement.dispose();
    resetLive();
    renderer.dispose();
    renderer.domElement.remove();
    stats?.dom.remove();
  };

  return { scene, camera, renderer, dispose };
}
