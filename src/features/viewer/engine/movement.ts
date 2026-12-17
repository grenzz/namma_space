import * as THREE from "three";
import { PointerLockControls } from "three/examples/jsm/controls/PointerLockControls.js";
import type { Vec3 } from "@/features/venues/types";
import { resolveCollision, type CollisionMap } from "./collision";
import { hintKey } from "@/features/viewer/hints";
import { useUiStore } from "@/features/viewer/store/uiStore";
import { isTyping } from "./dom";

interface Options {
  start: Vec3;
  /** Look angles on arrival in degrees, see VenueConfig */
  yaw?: number;
  pitch?: number;
  floorHeight: number;
  /** Floor height at a point, so the eyes rise and fall on stairs. Without it the floor is flat */
  heightAt?: (x: number, z: number) => number;
  eyeHeight: number;
  collision?: CollisionMap;
}

export const WALK_SPEED = 2.5;
const SPRINT_SPEED = 5;
const SMOOTHING = 10;
// Sprinting opens the view by a few degrees, which gives a sense of speed
const SPRINT_FOV_KICK = 6;
const FOV_SMOOTHING = 6;
// How quickly the eyes follow the floor up and down a stair, higher is snappier
const HEIGHT_SMOOTHING = 14;
const MOVE_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD"]);

export function createMovement(
  camera: THREE.PerspectiveCamera,
  domElement: HTMLElement,
  options: Options,
) {
  const controls = new PointerLockControls(camera, domElement);
  const keys = new Set<string>();
  const velocity = new THREE.Vector2();
  const target = new THREE.Vector2();
  // The view the scene started with, the sprint widening is added on top of it and fades back off
  const baseFov = camera.fov;
  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  function easeFov(dt: number, wanted: number) {
    if (reduceMotion || Math.abs(camera.fov - wanted) < 0.01) return;
    camera.fov += (wanted - camera.fov) * (1 - Math.exp(-FOV_SMOOTHING * dt));
    camera.updateProjectionMatrix();
  }

  const eyeLevelAt = (x: number, z: number) =>
    (options.heightAt ? options.heightAt(x, z) : options.floorHeight) +
    options.eyeHeight;

  /** Eases the eyes toward the floor under the player, so a step is a glide and not a snap */
  function easeHeight(dt: number) {
    const wanted = eyeLevelAt(camera.position.x, camera.position.z);
    if (Math.abs(camera.position.y - wanted) < 1e-4) {
      camera.position.y = wanted;
      return;
    }
    camera.position.y +=
      (wanted - camera.position.y) * (1 - Math.exp(-HEIGHT_SMOOTHING * dt));
  }

  camera.position.set(
    options.start[0],
    eyeLevelAt(options.start[0], options.start[2]),
    options.start[2],
  );
  // YXZ keeps the horizon level, the same order the mouse look uses
  camera.rotation.order = "YXZ";
  camera.rotation.set(
    THREE.MathUtils.degToRad(options.pitch ?? 0),
    THREE.MathUtils.degToRad(options.yaw ?? 0),
    0,
  );

  const onKeyDown = (e: KeyboardEvent) => {
    if (isTyping(e.target)) return;
    keys.add(e.code);
    if (
      MOVE_KEYS.has(e.code) &&
      !e.ctrlKey &&
      !e.metaKey &&
      !controls.isLocked &&
      !useUiStore.getState().searchOpen
    ) {
      hintKey("move-paused", "Click the scene first, then move with W A S D");
    }
    if (e.code === "KeyP") {
      // Prints the current view as config lines, paste them into config.json
      const p = camera.position;
      const look = new THREE.Euler(0, 0, 0, "YXZ").setFromQuaternion(
        camera.quaternion,
      );
      const deg = (r: number) => THREE.MathUtils.radToDeg(r).toFixed(1);
      console.log(
        [
          `"startPosition": [${p.x.toFixed(2)}, 0, ${p.z.toFixed(2)}],`,
          `"startYaw": ${deg(look.y)},`,
          `"startPitch": ${deg(look.x)},`,
        ].join("\n"),
      );
    }
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
  const onBlur = () => keys.clear();
  const onClick = () => {
    if (!controls.isLocked) controls.lock();
  };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  domElement.addEventListener("click", onClick);

  function update(dt: number) {
    if (!controls.isLocked) {
      velocity.set(0, 0);
      easeFov(dt, baseFov);
      easeHeight(dt);
      return;
    }

    target.set(
      (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0),
      (keys.has("KeyW") ? 1 : 0) - (keys.has("KeyS") ? 1 : 0),
    );
    if (target.lengthSq() > 0) target.normalize();

    const sprint = keys.has("ShiftLeft") || keys.has("ShiftRight");
    target.multiplyScalar(sprint ? SPRINT_SPEED : WALK_SPEED);

    velocity.lerp(target, 1 - Math.exp(-SMOOTHING * dt));
    easeFov(
      dt,
      sprint && velocity.length() > WALK_SPEED * 1.3
        ? baseFov + SPRINT_FOV_KICK
        : baseFov,
    );

    const prevX = camera.position.x;
    const prevZ = camera.position.z;
    controls.moveRight(velocity.x * dt);
    controls.moveForward(velocity.y * dt);

    if (options.collision) {
      const [nx, nz] = resolveCollision(
        options.collision,
        camera.position.x,
        camera.position.z,
        prevX,
        prevZ,
      );
      camera.position.x = nx;
      camera.position.z = nz;
    }
    easeHeight(dt);
  }

  function dispose() {
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    domElement.removeEventListener("click", onClick);
    controls.dispose();
  }

  return { controls, update, dispose };
}
