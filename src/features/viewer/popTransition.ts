/**
 * The card to full screen transition. It plays on top of the gallery before the
 * route changes, so the gallery never disappears behind a bare dark screen.
 * It sits above the loading screen, which starts from exactly the picture this
 * leaves behind, and is removed once that screen has its picture on screen.
 */

export const POP_MS = 600;
const POP_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const OVERLAY_ID = "ns-pop-overlay";
const LOAD_TIMEOUT_MS = 800;
// The route changes while the card is still growing, so the loading screen is already running underneath
// when the card reaches full screen. This is how far into the growth that happens
export const NAVIGATE_AT = 0.55;

// The overlay is never dissolved while the card is still growing, a request to dissolve it waits for the end
let playing = false;
let clearWanted = false;
// Rows of colour blocks the picture is reduced to before the loading screen takes over
const MOSAIC_ROWS = 40;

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

// Pictures that finished loading. The loading screen reads them straight from here, so its first frame
// never waits for a second download or decode of the same picture
const loaded = new Map<string, HTMLImageElement>();

/** The picture if it has already finished loading, otherwise null */
export function cachedImage(src: string): HTMLImageElement | null {
  const img = loaded.get(src);
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

/** Starts loading a picture ahead of time, resolves with it or null when it could not be loaded in time */
export function preloadImage(src: string): Promise<HTMLImageElement | null> {
  const hit = cachedImage(src);
  if (hit) return Promise.resolve(hit);
  return new Promise((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => resolve(null), LOAD_TIMEOUT_MS);
    img.onload = () => {
      // Keep it even when the wait ran out, a later screen can still use it
      loaded.set(src, img);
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
  /** Called part way through the growth, which is the moment to start changing the route */
  onMidway?: () => void,
): Promise<boolean> {
  playing = false;
  clearPop();
  const picture = await preloadImage(src);
  if (!picture || !picture.naturalHeight) return false;

  const W = window.innerWidth;
  const H = window.innerHeight;
  const to = fit(picture.naturalWidth / picture.naturalHeight, W, H);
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
    position: "relative",
  });

  // The picture is already blocks of colour by the time it fills the screen, so a clear photo is never
  // left standing while the loading screen starts. The sharp photo only lasts for the start of the growth.
  const mosaic = document.createElement("canvas");
  const rows = MOSAIC_ROWS;
  const cols = Math.max(
    1,
    Math.round((rows * picture.naturalWidth) / picture.naturalHeight),
  );
  mosaic.width = cols;
  mosaic.height = rows;
  const mctx = mosaic.getContext("2d");
  if (mctx) {
    mctx.imageSmoothingQuality = "high";
    mctx.drawImage(picture, 0, 0, cols, rows);
  }
  Object.assign(mosaic.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    objectFit: "cover",
    imageRendering: "pixelated",
    filter: "brightness(0.55)",
  });
  stage.append(mosaic, img);

  root.append(dark, backdrop, stage);
  document.body.appendChild(root);
  playing = true;
  clearWanted = false;
  if (onMidway) window.setTimeout(onMidway, POP_MS * NAVIGATE_AT);

  const timing = {
    duration: POP_MS,
    easing: POP_EASE,
    fill: "forwards" as const,
  };
  const fade = [{ opacity: 0 }, { opacity: 1 }];
  const running = [
    stage.animate(
      [
        { ...px(from), borderRadius: `${radius}px` },
        { ...px(to), borderRadius: "0px" },
      ],
      timing,
    ),
    mosaic.animate(
      [{ filter: "brightness(1)" }, { filter: "brightness(0.55)" }],
      timing,
    ),
    // The sharp photo gives way to the blocks while the card is still growing
    img.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: POP_MS * 0.6,
      easing: "ease-in",
      fill: "forwards",
    }),
    dark.animate(fade, timing),
    backdrop.animate(fade, timing),
    // The card shows the thumbnail, so the new picture is eased in over the first moments
    stage.animate(fade, {
      duration: 140,
      easing: "ease-out",
      fill: "backwards",
    }),
  ];
  try {
    await Promise.all(running.map((a) => a.finished));
  } catch {
    playing = false;
    clearPop();
    return false;
  }
  playing = false;
  // The loading screen asked for the overlay to go while it was still growing, so it goes now
  if (clearWanted) clearPop();
  return true;
}

/** Dissolves the overlay after the next two frames, so the picture underneath has been painted first */
export function clearPopSoon() {
  requestAnimationFrame(() => requestAnimationFrame(clearPop));
}

/** Dissolves the overlay away once the loading screen has drawn its first points underneath */
export function clearPop() {
  if (playing) {
    clearWanted = true;
    return;
  }
  const root = document.getElementById(OVERLAY_ID);
  if (!root) return;
  root.removeAttribute("id");
  root
    .animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 350,
      easing: "ease-out",
      fill: "forwards",
    })
    .finished.then(
      () => root.remove(),
      () => root.remove(),
    );
}
