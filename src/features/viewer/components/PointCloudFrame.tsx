import { useEffect, useRef, useState } from "react";

/**
 * The loading picture drawn as a point cloud. Every point keeps the real colour
 * of the photo at its place. Loading progress decides how many points exist and
 * how far they have settled, and at the end the sharp photo takes over.
 *
 *   sparse points  ->  dense points  ->  splat
 */

export const CLOUD_STAGES = ["Sparse points", "Dense points", "Splat"];

// Where each stage begins, as a share of the displayed progress
const DENSE_AT = 0.35;
const SPLAT_AT = 0.9;
// The cloud never moves faster than this, so a quick download still shows all three stages
const MAX_RATE = 0.45;
const MIN_RATE = 0.05;
// Progress the cloud may reach before the model is in the scene
const DOWNLOAD_CAP = 0.95;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => v * v * (3 - 2 * v);
const reduced = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Props {
  src: string;
  /** Size of the frame in CSS pixels */
  width: number;
  height: number;
  /** Real download progress from 0 to 1 */
  progress: number;
  /** The model is in the scene, the cloud may finish */
  ready: boolean;
  error: boolean;
  onAspect: (aspect: number) => void;
  onFail: () => void;
  onStage: (stage: number) => void;
  /** The last step has played, the scene can be revealed */
  onSettled: () => void;
}

interface Grid {
  cols: number;
  rows: number;
  cell: number;
  n: number;
  hx: Float32Array;
  hy: Float32Array;
  jx: Float32Array;
  jy: Float32Array;
  phase: Float32Array;
  order: Uint32Array;
  colors: string[];
  small: HTMLCanvasElement;
}

function buildGrid(image: HTMLImageElement, width: number, height: number): Grid {
  const cell = Math.min(9, Math.max(5, height / 110));
  const cols = Math.max(1, Math.ceil(width / cell));
  const rows = Math.max(1, Math.ceil(height / cell));
  const n = cols * rows;

  // One pixel per point, cropped like the photo is when it fills the frame
  const small = document.createElement("canvas");
  small.width = cols;
  small.height = rows;
  const sctx = small.getContext("2d", { willReadFrequently: true })!;
  sctx.imageSmoothingQuality = "high";
  const cover = Math.max(cols / image.naturalWidth, rows / image.naturalHeight);
  const sw = cols / cover;
  const sh = rows / cover;
  sctx.drawImage(
    image,
    (image.naturalWidth - sw) / 2,
    (image.naturalHeight - sh) / 2,
    sw,
    sh,
    0,
    0,
    cols,
    rows,
  );
  const data = sctx.getImageData(0, 0, cols, rows).data;

  const hx = new Float32Array(n);
  const hy = new Float32Array(n);
  const jx = new Float32Array(n);
  const jy = new Float32Array(n);
  const phase = new Float32Array(n);
  const colors: string[] = new Array(n);
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    hx[i] = (col + 0.5) * cell;
    hy[i] = (row + 0.5) * cell;
    // Points start scattered around their place, as if still being found
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random());
    jx[i] = Math.cos(a) * r;
    jy[i] = Math.sin(a) * r;
    phase[i] = Math.random() * Math.PI * 2;
    colors[i] = `rgb(${data[i * 4]},${data[i * 4 + 1]},${data[i * 4 + 2]})`;
    order[i] = i;
  }
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = order[i];
    order[i] = order[j];
    order[j] = t;
  }
  return { cols, rows, cell, n, hx, hy, jx, jy, phase, order, colors, small };
}

export default function PointCloudFrame(props: Props) {
  const { src, width, height } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const photoRef = useRef<HTMLImageElement>(null);
  const live = useRef(props);
  live.current = props;
  const gridRef = useRef<Grid | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      setImage(img);
      live.current.onAspect(img.naturalWidth / img.naturalHeight);
    };
    img.onerror = () => live.current.onFail();
    img.src = src;
    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, [src]);

  // The point grid depends on the photo and on the size of the frame
  useEffect(() => {
    if (!image || width < 2 || height < 2) {
      gridRef.current = null;
      return;
    }
    gridRef.current = buildGrid(image, width, height);
    const canvas = canvasRef.current;
    if (canvas) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
  }, [image, width, height]);

  useEffect(() => {
    let raf = 0;
    let last = 0;
    let shown = 0; // the displayed progress, it follows the real one
    let stage = -1;
    let settled = false;
    let settleTimer = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - (last || now)) / 1000, 0.05);
      last = now;
      const grid = gridRef.current;
      const canvas = canvasRef.current;
      const photo = photoRef.current;
      const L = live.current;
      if (!grid || !canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const target = L.error
        ? shown
        : L.ready
          ? 1
          : clamp01(L.progress / DOWNLOAD_CAP) * SPLAT_AT;
      const diff = target - shown;
      if (reduced() || Math.abs(diff) < 0.002) shown = target;
      else {
        const speed = Math.min(MAX_RATE, Math.max(Math.abs(diff) * 5, MIN_RATE));
        shown += Math.sign(diff) * Math.min(Math.abs(diff), speed * dt);
      }

      const next = shown < DENSE_AT ? 0 : shown < SPLAT_AT ? 1 : 2;
      if (next !== stage) {
        stage = next;
        L.onStage(stage);
      }
      if (L.ready && shown >= 1 && !settled) {
        settled = true;
        settleTimer = window.setTimeout(() => live.current.onSettled(), 350);
      }

      // How many points exist, how far they have settled, and how much of the sharp photo shows
      const density = 0.012 + 0.988 * smooth(clamp01(shown / 0.7));
      const settle = smooth(clamp01((shown - 0.3) / 0.6));
      const reveal = smooth(clamp01((shown - SPLAT_AT) / (1 - SPLAT_AT)));
      if (photo) photo.style.opacity = String(reveal);

      const dpr = canvas.width / Math.max(width, 1);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      if (density >= 0.999 && settle >= 0.999) {
        // Every point is home, so the cloud is the photo in blocks
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(grid.small, 0, 0, grid.cols * grid.cell, grid.rows * grid.cell);
        return;
      }

      const count = Math.floor(density * grid.n);
      const scatter = (1 - settle) * height * 0.16;
      const sway = (1 - settle) * 2.5;
      const size = grid.cell * (0.45 + 0.6 * density * density) + 0.4;
      const t = now / 1000;
      for (let k = 0; k < count; k++) {
        const i = grid.order[k];
        const x = grid.hx[i] + grid.jx[i] * scatter + Math.sin(t * 1.3 + grid.phase[i]) * sway;
        const y = grid.hy[i] + grid.jy[i] * scatter + Math.cos(t * 1.1 + grid.phase[i]) * sway;
        ctx.fillStyle = grid.colors[i];
        ctx.fillRect(x - size / 2, y - size / 2, size, size);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(settleTimer);
    };
  }, [width, height]);

  return (
    <div
      ref={wrapRef}
      style={{
        position: "absolute",
        inset: 0,
        background: "#030a0a",
        opacity: props.error ? 0.35 : 1,
        transition: "opacity 300ms ease",
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
      />
      {image && (
        <img
          ref={photoRef}
          src={src}
          alt=""
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: 0,
          }}
        />
      )}
    </div>
  );
}
