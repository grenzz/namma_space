import * as THREE from "three";
import type { VenueConfig } from "@/features/venues/types";
import { usePoiStore } from "@/features/viewer/store/poiStore";
import { hintKey } from "@/features/viewer/hints";
import { useUiStore } from "@/features/viewer/store/uiStore";
import { isTyping } from "./dom";
import { pinWorldPosition, resolvePick } from "./picking";
import type { SpatialIndex } from "./spatialIndex";
import type { FloorHeightAt } from "./floorHeight";

// Pins farther than this from the camera are hidden, since the splat has no depth to hide them behind walls
const MAX_PIN_DISTANCE = 12;
// Pins start to fade here, and past the label distance only the dot is left, so a busy floor stays readable
const FADE_FROM = 4;
const LABEL_DISTANCE = 7;
const FAR_OPACITY = 0.35;

export function createPoiLayer(
  container: HTMLElement,
  camera: THREE.PerspectiveCamera,
  config: VenueConfig,
  index: SpatialIndex,
  floorAt: FloorHeightAt,
) {
  const pois = config.pois ?? [];
  const { select } = usePoiStore.getState();

  const root = document.createElement("div");
  root.className = "nm-poi-layer";
  container.appendChild(root);

  const pins = pois.map((poi) => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "nm-poi";
    el.setAttribute("aria-label", poi.name);

    const dot = document.createElement("span");
    dot.className = "nm-poi-dot";
    const label = document.createElement("span");
    label.className = "nm-poi-label";
    label.textContent = poi.name;
    el.append(dot, label);

    el.addEventListener("click", (e) => {
      e.stopPropagation();
      select(poi.id);
    });
    root.appendChild(el);
    return { poi, el };
  });

  const world = new THREE.Vector3();
  const screen = new THREE.Vector3();

  const syncSelection = (state: {
    selectedId: string | null;
    hoveredId: string | null;
  }) => {
    for (const { poi, el } of pins) {
      el.dataset.selected = String(poi.id === state.selectedId);
      el.dataset.hovered = String(poi.id === state.hoveredId);
    }
  };
  syncSelection(usePoiStore.getState());
  const unsubscribe = usePoiStore.subscribe(syncSelection);

  // While the cursor is captured, E inspects whatever sits under the crosshair
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code !== "KeyE" || e.repeat || isTyping(e.target)) return;
    if (document.pointerLockElement === null) {
      hintKey(
        "inspect-paused",
        "Click the scene first, then press E while looking at a place",
      );
      return;
    }
    const found = resolvePick(pois, camera, 0, 0, floorAt, index);
    select(found ? found.id : null);
    if (found) {
      // The card only shows while paused, so say what was picked and what to do with it
      useUiStore
        .getState()
        .showToast(`${found.name} selected. Press G to guide, or Esc for more`);
    } else {
      hintKey(
        "inspect-empty",
        "Nothing to inspect here. Aim the dot at a pin or room, then press E",
      );
    }
  };
  window.addEventListener("keydown", onKeyDown);

  function updateHover() {
    const { hoveredId, setHovered } = usePoiStore.getState();
    const found =
      document.pointerLockElement !== null
        ? resolvePick(pois, camera, 0, 0, floorAt, index)
        : null;
    const next = found ? found.id : null;
    if (next !== hoveredId) setHovered(next);
  }

  function update() {
    const width = container.clientWidth;
    const height = container.clientHeight;
    const { selectedId, hoveredId } = usePoiStore.getState();

    for (const { poi, el } of pins) {
      pinWorldPosition(poi, floorAt, world);
      const distance = camera.position.distanceTo(world);
      screen.copy(world).project(camera);

      const inFront = screen.z > -1 && screen.z < 1;
      const near = distance <= MAX_PIN_DISTANCE || poi.id === selectedId;
      if (!inFront || !near) {
        el.style.display = "none";
        continue;
      }

      el.style.display = "";
      const emphasised = poi.id === selectedId || poi.id === hoveredId;
      const fade = Math.min(
        1,
        Math.max(0, (distance - FADE_FROM) / (MAX_PIN_DISTANCE - FADE_FROM)),
      );
      el.dataset.far = String(!emphasised && distance > LABEL_DISTANCE);
      el.style.opacity = emphasised
        ? "1"
        : (1 - (1 - FAR_OPACITY) * fade).toFixed(2);
      const x = (screen.x * 0.5 + 0.5) * width;
      const y = (-screen.y * 0.5 + 0.5) * height;
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    }
    updateHover();
  }

  function dispose() {
    window.removeEventListener("keydown", onKeyDown);
    unsubscribe();
    root.remove();
    select(null);
    usePoiStore.getState().setHovered(null);
  }

  return { update, dispose };
}
