import { useEffect, useRef, useState } from "react";
import { cachedImage } from "../popTransition";

/**
 * The loading picture drawn as a point cloud on the graphics card. Every point
 * keeps the real colour of the photo at its place, and the points are round
 * and soft at the edges. Loading progress decides how many points exist and
 * how far they have settled, and at the end the sharp photo takes over.
 *
 *   sparse points  ->  dense points  ->  splat
 */

export const CLOUD_STAGES = ["Sparse points", "Dense points", "Splat"];

// Where each stage begins, as a share of the displayed progress
const DENSE_AT = 0.35;
const SPLAT_AT = 0.85;
// The cloud never moves faster than this, so a quick download still shows all three stages
const MAX_RATE = 0.9;
const MIN_RATE = 0.08;
// The scene is revealed as the cloud finishes, so the loader fades over its last moments
const SETTLED_AT = 0.97;
// Progress the cloud may reach before the model is in the scene
const DOWNLOAD_CAP = 0.95;
// The cloud starts moving at once, even before a single byte has arrived: it eases up to this much
// on its own, and real progress takes over as soon as it is ahead
const WARMUP_TO = 0.22;
const WARMUP_SECONDS = 2.2;
// Points that exist on the first frame, as a share of all of them
const BASE_DENSITY = 0.1;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => v * v * (3 - 2 * v);
const reduced = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const VERTEX = `
attribute vec2 aHome;
attribute vec2 aJit;
attribute float aPhase;
attribute float aRank;
attribute vec3 aColor;
uniform vec2 uRes;
uniform float uDensity;
uniform float uScatter;
uniform float uSway;
uniform float uTime;
uniform float uSize;
varying vec3 vColor;
void main() {
  if (aRank > uDensity) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vColor = vec3(0.0);
    return;
  }
  vec2 p = aHome + aJit * uScatter
    + vec2(sin(uTime * 1.3 + aPhase), cos(uTime * 1.1 + aPhase)) * uSway;
  vec2 ndc = p / uRes * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
  gl_PointSize = uSize;
  vColor = aColor;
}`;

const FRAGMENT = `
precision mediump float;
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
  float a = 1.0 - smoothstep(0.7, 1.0, d);
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor * a, a);
}`;

const STRIDE = 9; // home xy, jitter xy, phase, rank, colour rgb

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
  /** The first frame is on screen */
  onStarted: () => void;
  /** The cloud has nearly finished, the scene can be revealed */
  onSettled: () => void;
}

interface Cloud {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  buffer: WebGLBuffer;
  n: number;
  cell: number;
  uniforms: Record<string, WebGLUniformLocation | null>;
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

/** One point per block of the photo, each with the average colour of its block */
function buildCloud(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  width: number,
  height: number,
): Cloud | null {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    premultipliedAlpha: true,
  });
  if (!gl) return null;

  const cell = Math.min(5, Math.max(3, height / 200));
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
  const pixels = sctx.getImageData(0, 0, cols, rows).data;

  // A shuffled order decides which points appear first
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = order[i];
    order[i] = order[j];
    order[j] = t;
  }

  const data = new Float32Array(n * STRIDE);
  for (let k = 0; k < n; k++) {
    const i = order[k];
    const o = k * STRIDE;
    // Points start scattered around their place, as if still being found
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random());
    data[o] = ((i % cols) + 0.5) * cell;
    data[o + 1] = (Math.floor(i / cols) + 0.5) * cell;
    data[o + 2] = Math.cos(a) * r;
    data[o + 3] = Math.sin(a) * r;
    data[o + 4] = Math.random() * Math.PI * 2;
    data[o + 5] = k / n;
    data[o + 6] = pixels[i * 4] / 255;
    data[o + 7] = pixels[i * 4 + 1] / 255;
    data[o + 8] = pixels[i * 4 + 2] / 255;
  }

  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;

  const buffer = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);

  const uniforms: Cloud["uniforms"] = {};
  for (const name of [
    "uRes",
    "uDensity",
    "uScatter",
    "uSway",
    "uTime",
    "uSize",
  ])
    uniforms[name] = gl.getUniformLocation(program, name);

  return { gl, program, buffer, n, cell, uniforms };
}

export default function PointCloudFrame(props: Props) {
  const { src, width, height } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const photoRef = useRef<HTMLImageElement>(null);
  const live = useRef(props);
  live.current = props;
  const cloudRef = useRef<Cloud | null>(null);
  // Usually the gallery already loaded this picture, so the first frame does not wait for it
  const [image, setImage] = useState<HTMLImageElement | null>(() =>
    cachedImage(src),
  );
  // Kept outside the draw loop so a resize, which restarts the loop, never sends the cloud back to the start
  const shownRef = useRef(0);
  const settledRef = useRef(false);
  const warmupRef = useRef<number | null>(null);

  useEffect(() => {
    const hit = cachedImage(src);
    if (hit) {
      setImage(hit);
      live.current.onAspect(hit.naturalWidth / hit.naturalHeight);
      return;
    }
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

  // The points depend on the photo and on the size of the frame
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image || width < 2 || height < 2) {
      cloudRef.current = null;
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    cloudRef.current = buildCloud(canvas, image, width, height);
    return () => {
      const cloud = cloudRef.current;
      if (cloud) {
        cloud.gl.deleteBuffer(cloud.buffer);
        cloud.gl.deleteProgram(cloud.program);
      }
      cloudRef.current = null;
    };
  }, [image, width, height]);

  useEffect(() => {
    let raf = 0;
    let last = 0;
    let stage = -1;
    let started = false;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - (last || now)) / 1000, 0.05);
      last = now;
      const L = live.current;
      const cloud = cloudRef.current;
      const canvas = canvasRef.current;
      const photo = photoRef.current;
      if (!canvas || !image) return;

      if (warmupRef.current === null) warmupRef.current = now;
      const warm = smooth(
        clamp01((now - warmupRef.current) / 1000 / WARMUP_SECONDS),
      );

      let shown = shownRef.current;
      // The cloud only ever moves forward, a dip in the reported progress never pulls it back
      const target = L.error
        ? shown
        : L.ready
          ? 1
          : Math.max(
              shown,
              clamp01(L.progress / DOWNLOAD_CAP) * SPLAT_AT,
              warm * WARMUP_TO,
            );
      const diff = target - shown;
      if (reduced() || Math.abs(diff) < 0.002) shown = target;
      else {
        const speed = Math.min(
          MAX_RATE,
          Math.max(Math.abs(diff) * 5, MIN_RATE),
        );
        shown += Math.sign(diff) * Math.min(Math.abs(diff), speed * dt);
      }
      shownRef.current = shown;

      const next = shown < DENSE_AT ? 0 : shown < SPLAT_AT ? 1 : 2;
      if (next !== stage) {
        stage = next;
        L.onStage(stage);
      }
      if (L.ready && shown >= SETTLED_AT && !settledRef.current) {
        settledRef.current = true;
        L.onSettled();
      }

      // How many points exist, how far they have settled, and how much of the sharp photo shows
      const density =
        BASE_DENSITY + (1 - BASE_DENSITY) * smooth(clamp01(shown / 0.65));
      const settle = smooth(clamp01((shown - 0.25) / 0.6));
      const reveal = smooth(clamp01((shown - SPLAT_AT) / (1 - SPLAT_AT)));
      // Without graphics acceleration the photo simply sharpens in
      if (photo) photo.style.opacity = String(cloud ? reveal : shown);
      // The frame has a size now, so the points drawn below are the first thing on screen
      if (!started && width >= 2 && height >= 2) {
        started = true;
        L.onStarted();
      }
      if (!cloud) return;

      const { gl, program, buffer, n, cell, uniforms } = cloud;
      const dpr = canvas.width / Math.max(width, 1);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(program);

      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      const attributes: [string, number, number][] = [
        ["aHome", 2, 0],
        ["aJit", 2, 2],
        ["aPhase", 1, 4],
        ["aRank", 1, 5],
        ["aColor", 3, 6],
      ];
      for (const [name, size, offset] of attributes) {
        const at = gl.getAttribLocation(program, name);
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(
          at,
          size,
          gl.FLOAT,
          false,
          STRIDE * 4,
          offset * 4,
        );
      }

      // Dots are small while sparse and grow until they overlap into a smooth picture
      const size = cell * (0.8 + 0.9 * density * density) * dpr;
      gl.uniform2f(uniforms.uRes, width, height);
      gl.uniform1f(uniforms.uDensity, density);
      gl.uniform1f(uniforms.uScatter, (1 - settle) * height * 0.16);
      gl.uniform1f(uniforms.uSway, (1 - settle) * 2.5);
      gl.uniform1f(uniforms.uTime, now / 1000);
      gl.uniform1f(uniforms.uSize, size);
      gl.drawArrays(gl.POINTS, 0, n);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [image, width, height]);

  return (
    <div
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
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
        }}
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
