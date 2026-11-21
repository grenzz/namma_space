import * as THREE from "three";
import { SparkRenderer } from "@sparkjsdev/spark";
import { createMovement } from "./movement";
import { createRecorder } from "./recorder";
import { createPolygonLine } from "./debugDraw";
import { createPoiLayer } from "./poiLayer";
import { createRouteLayer } from "./routeLayer";
import { createCameraTransition } from "./cameraTransition";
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

const EYE_HEIGHT = 0.8;

export function createScene(
  container: HTMLElement,
  config: VenueConfig,
): SceneContext {
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const spark = new SparkRenderer({ renderer });
  scene.add(spark);

  const camera = new THREE.PerspectiveCamera(
    70,
    container.clientWidth / container.clientHeight,
    0.01,
    1000,
  );

  const movement = createMovement(camera, renderer.domElement, {
    start: config.startPosition,
    floorHeight: config.floorHeight,
    eyeHeight: EYE_HEIGHT,
    collision: {
      walkable: config.walkable,
      obstacles: config.obstacles,
      radius: config.playerRadius,
    },
  });

  const poiLayer = createPoiLayer(container, camera, config);
  const routeLayer = createRouteLayer(scene, camera, config);
  const transition = createCameraTransition(
    camera,
    config.pois ?? [],
    routeLayer.grid,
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

  // ---- Debug overlays: always created, hidden by default, toggled from the panel ----
  const grid = new THREE.GridHelper(20, 20);
  scene.add(grid);

  const stats = new Stats();
  container.appendChild(stats.dom);

  const zones = new THREE.Group();
  if (config.walkable.length >= 3) {
    zones.add(createPolygonLine(config.walkable, config.floorHeight, 0x00ff00));
  }
  for (const obstacle of config.obstacles) {
    if (obstacle.length >= 3) {
      zones.add(createPolygonLine(obstacle, config.floorHeight, 0xff0000));
    }
  }
  scene.add(zones);

  const applyOverlays = (s: {
    showGrid: boolean;
    showFps: boolean;
    showZones: boolean;
  }) => {
    grid.visible = s.showGrid;
    zones.visible = s.showZones;
    stats.dom.style.display = s.showFps ? "block" : "none";
  };
  applyOverlays(useOverlayStore.getState());
  const unsubscribeOverlays = useOverlayStore.subscribe(applyOverlays);

  // Path recorder stays dev-only.
  const stopRecorder = import.meta.env.DEV ? createRecorder(camera) : undefined;

  const onResize = () => {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  };
  window.addEventListener("resize", onResize);

  let last = 0;
  renderer.setAnimationLoop((time) => {
    const dt = Math.min((time - last) / 1000, 0.05);
    last = time;
    if (!transition.update()) movement.update(dt);
    poiLayer.update();
    routeLayer.update();
    stats.update();
    renderer.render(scene, camera);
  });

  const dispose = () => {
    renderer.setAnimationLoop(null);
    window.removeEventListener("resize", onResize);
    unsubscribeOverlays();
    stopRecorder?.();
    unsubscribeUi();
    transition.dispose();
    routeLayer.dispose();
    useUiStore.getState().closeSearch();
    poiLayer.dispose();
    movement.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    stats.dom.remove();
  };

  return { scene, camera, renderer, dispose };
}
