/**
 * The card to full screen transition. It plays on top of the gallery before the
 * route changes, so the gallery never disappears behind a bare dark screen.
 * It sits above the loading screen, which starts from exactly the picture this
 * leaves behind, and is removed once that screen has its picture on screen.
 */

export const POP_MS = 600;
const POP_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const OVERLAY_ID = "ns-pop-overlay";
export const MAX_BLUR = 28;
const LOAD_TIMEOUT_MS = 800;

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Where the image sits on screen. It keeps the full height, the same way the
 * camera keeps its vertical field of view, and is cropped when it is wider
 * than the screen.
 */
export function fit(aspect: number, w: number, h: number): Box {
  if (aspect >= w / h) return { left: 0, top: 0, width: w, height: h };
  const width = h * aspect;
  return { left: (w - width) / 2, top: 0, width, height: h };
}

export const px = (b: Box) => ({
  left: `${b.left}px`,
  top: `${b.top}px`,
  width: `${b.width}px`,
  height: `${b.height}px`,
});

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => resolve(null), LOAD_TIMEOUT_MS);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function layer(css: Partial<CSSStyleDeclaration>) {
  const el = document.createElement("div");
  Object.assign(el.style, { position: "absolute" }, css);
  return el;
}

/**
 * Grows the picture from the card to its place on screen. Resolves true when it
 * finished and the route can change, or false when it could not play, in which
 * case the caller just navigates.
 */
export async function playPop(
  src: string,
  rect: { x: number; y: number; w: number; h: number },
  radius: number,
): Promise<boolean> {
  clearPop();
  const loaded = await loadImage(src);
  if (!loaded || !loaded.naturalHeight) return false;

  const W = window.innerWidth;
  const H = window.innerHeight;
  const to = fit(loaded.naturalWidth / loaded.naturalHeight, W, H);
  const from: Box = {
    left: rect.x,
    top: rect.y,
    width: rect.w,
    height: rect.h,
  };

  const root = layer({
    inset: "0",
    zIndex: "110",
    pointerEvents: "none",
    overflow: "hidden",
  });
  root.id = OVERLAY_ID;

  const dark = layer({ inset: "0", background: "#030a0a", opacity: "0" });

  const backdrop = document.createElement("img");
  backdrop.src = src;
  backdrop.alt = "";
  Object.assign(backdrop.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    objectFit: "cover",
    filter: "blur(32px) brightness(0.55)",
    transform: "scale(1.12)",
    opacity: "0",
  });

  const stage = layer({ overflow: "hidden", ...px(to) });
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  Object.assign(img.style, {
    display: "block",
    width: "100%",
    height: "100%",
    objectFit: "cover",
    filter: `blur(${MAX_BLUR}px)`,
  });
  stage.appendChild(img);

  root.append(dark, backdrop, stage);
  document.body.appendChild(root);

  const timing = { duration: POP_MS, easing: POP_EASE, fill: "forwards" as const };
  const fade = [{ opacity: 0 }, { opacity: 1 }];
  const running = [
    stage.animate(
      [
        { ...px(from), borderRadius: `${radius}px` },
        { ...px(to), borderRadius: "0px" },
      ],
      timing,
    ),
    img.animate([{ filter: "blur(0px)" }, { filter: `blur(${MAX_BLUR}px)` }], timing),
    dark.animate(fade, timing),
    backdrop.animate(fade, timing),
    // The card shows the thumbnail, so the new picture is eased in over the first moments
    stage.animate(fade, { duration: 140, easing: "ease-out", fill: "backwards" }),
  ];
  try {
    await Promise.all(running.map((a) => a.finished));
  } catch {
    clearPop();
    return false;
  }
  return true;
}

/** Dissolves the overlay into the loading screen, which shows the same picture underneath */
export function clearPop() {
  const root = document.getElementById(OVERLAY_ID);
  if (!root) return;
  root.removeAttribute("id");
  root.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: 350,
    easing: "ease-out",
    fill: "forwards",
  }).finished.then(
    () => root.remove(),
    () => root.remove(),
  );
}
