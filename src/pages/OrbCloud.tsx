import { useEffect, useRef } from "react";

type Pt = {
  nx: number;
  ny: number;
  nz: number;
  sx: number;
  sy: number;
  sz: number;
  d: number;
  d2: number;
};

const N = 1700;
const PERIOD = 14;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (k: number) => 1 - Math.pow(1 - k, 3);

// Points on a sphere that start scattered and are pulled in, top down, until the ball is complete
function build(): Pt[] {
  const g = Math.PI * (3 - Math.sqrt(5));
  return Array.from({ length: N }, (_, i) => {
    const y = 1 - (i / (N - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const nx = Math.cos(g * i) * r;
    const nz = Math.sin(g * i) * r;
    const f = rnd(1.25, 1.8);
    return {
      nx,
      ny: y,
      nz,
      sx: nx * f + rnd(-0.12, 0.12),
      sy: y * f + rnd(-0.12, 0.12),
      sz: nz * f + rnd(-0.12, 0.12),
      d: ((1 - y) / 2) * 1.1 + rnd(0, 0.7),
      d2: rnd(0, 1),
    };
  });
}

export default function OrbCloud() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext("2d")!;
    const pts = build();
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const t0 = performance.now();
    let S = 0;
    let dpr = 1;
    let raf = 0;

    const size = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      S = cv.clientWidth;
      cv.width = S * dpr;
      cv.height = S * dpr;
    };

    const draw = (now: number) => {
      const t = reduce ? 99 : (now - t0) / 1000;
      const tc = reduce ? 5 : t % PERIOD;
      const yaw = reduce ? 0.6 : t * 0.3;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const ct = Math.cos(0.38);
      const st = Math.sin(0.38);
      const c = S / 2;
      const R = S * 0.27;
      const band = ((t * 0.45) % 1) * 2.6 - 1.3;
      const mesh =
        ease(clamp((tc - 3.4) / 1.2, 0, 1)) *
        (1 - ease(clamp((tc - 10.2) / 0.8, 0, 1)));
      const glow =
        ease(clamp((tc - 1) / 2.5, 0, 1)) *
        (1 - ease(clamp((tc - 10.5) / 2, 0, 1)));

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, S, S);

      const gr = ctx.createRadialGradient(c, c, R * 0.2, c, c, R * 1.5);
      gr.addColorStop(0, "rgba(94,234,212,0.2)");
      gr.addColorStop(1, "rgba(94,234,212,0)");
      ctx.globalAlpha = glow;
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, S, S);
      ctx.globalAlpha = 1;

      // x, y, z are on the unit sphere. The view has y up and z toward the viewer.
      const view = (x: number, y: number, z: number) => {
        const x1 = x * cy - z * sy;
        const z1 = x * sy + z * cy;
        return { x: x1, y: y * ct - z1 * st, z: y * st + z1 * ct };
      };

      if (mesh > 0.01) {
        ctx.strokeStyle = `rgba(94,234,212,${(mesh * 0.2).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        const poly = (f: (u: number) => [number, number, number]) => {
          let pen = false;
          for (let i = 0; i <= 48; i++) {
            const v = view(...f(i / 48));
            if (v.z < 0) {
              pen = false;
              continue;
            }
            const px = c + v.x * R;
            const py = c - v.y * R;
            if (pen) ctx.lineTo(px, py);
            else ctx.moveTo(px, py);
            pen = true;
          }
        };
        for (const l of [-0.6, -0.3, 0, 0.3, 0.6]) {
          const r = Math.sqrt(1 - l * l);
          poly((u) => [Math.cos(u * 6.2832) * r, l, Math.sin(u * 6.2832) * r]);
        }
        for (let m = 0; m < 8; m++) {
          const a = (m / 8) * Math.PI;
          poly((u) => {
            const b = (u - 0.5) * 2 * Math.PI;
            return [
              Math.cos(a) * Math.sin(b),
              Math.cos(b),
              Math.sin(a) * Math.sin(b),
            ];
          });
        }
        ctx.stroke();
      }

      for (const p of pts) {
        const k =
          ease(clamp((tc - p.d) / 1.6, 0, 1)) *
          (1 - ease(clamp((tc - 10.5 - p.d2 * 1.2) / 1.2, 0, 1)));
        const v = view(
          p.sx + (p.nx - p.sx) * k,
          p.sy + (p.ny - p.sy) * k,
          p.sz + (p.nz - p.sz) * k,
        );
        const n = view(p.nx, p.ny, p.nz);
        const b = n.x * -0.45 + n.y * 0.6 + n.z * 0.65;
        const front = n.z > 0 ? 1 : 0.4;
        const scan = Math.max(0, 1 - Math.abs(p.ny - band) / 0.12) * k;
        const a = clamp(
          (0.14 + 0.5 * clamp((b + 0.2) / 1.2, 0, 1)) *
            front *
            (0.3 + 0.7 * k) +
            0.4 * scan,
          0,
          1,
        );
        const h = clamp((b - 0.55) / 0.45, 0, 1) * 0.8;
        ctx.fillStyle = `rgba(${Math.round(94 + 161 * h)},${Math.round(234 + 21 * h)},${Math.round(212 + 43 * h)},${a.toFixed(3)})`;
        const r = Math.max(1, S * 0.0026 * (1 + v.z * 0.4));
        ctx.fillRect(c + v.x * R - r / 2, c - v.y * R - r / 2, r, r);
      }
      if (!reduce) raf = requestAnimationFrame(draw);
    };

    size();
    draw(performance.now());
    const ro = new ResizeObserver(() => {
      size();
      if (reduce) draw(performance.now());
    });
    ro.observe(cv);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={ref} className="lp-orb" aria-hidden="true" />;
}
