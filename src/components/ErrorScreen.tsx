import { useEffect, useRef } from "react";
import { Home } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import logo from "@/assets/z1-logo.png";
import "./error-screen.css";

export type ErrorAction = { label: string; to?: string; onClick?: () => void };

type Props = {
  /** Short status such as "404", shown in front of the title */
  code?: string;
  title: string;
  /** What went wrong and what to do about it */
  message: string;
  /** Raw error text, shown small under the message */
  detail?: string; // kept for callers, not shown
  /** The address the visitor was trying to reach, defaults to the current one */
  where?: string;
  /** Name of the space the detour ends at */
  detour?: string;
  primary?: ErrorAction; // kept for callers, not shown
  secondary?: ErrorAction;
};

// The scene is drawn in these units and scales with the screen
const W = 1000;
const H = 300;

// A cut-down floor plan of the sample venue, drawn the way the viewer's minimap draws it
const PANEL = { x: 460, y: 85, width: 190, height: 130 };
const PAD = 12;
const WALKABLE: [number, number][] = [
  [-6.8, 5.16],
  [-4.15, 5.04],
  [-3.53, 3.89],
  [-1.36, 3.17],
  [1.05, 3.37],
  [2.75, 3.58],
  [3.45, 3.63],
  [3.9, 4.74],
  [6.65, 4.93],
  [7.14, -3.16],
  [1.44, -3.87],
  [1.21, -5.18],
  [-2.2, -5.15],
  [-2.67, -3.69],
  [-7.63, -3.47],
  [-7.48, 0.29],
  [-6.63, 0.37],
  [-6.49, 4.08],
];
const OBSTACLES: [number, number][][] = [
  [
    [2.16, -1.82],
    [2.5, -1.65],
    [3.08, -1.84],
    [2.83, -2.46],
    [2.4, -2.24],
  ],
  [
    [-2.8, -1.82],
    [-2.94, -2.43],
    [-3.37, -2.46],
    [-3.6, -2.21],
    [-3.79, -1.56],
    [-3.15, -1.37],
  ],
  [
    [-0.22, 1.37],
    [0.02, 1.6],
    [-0.18, 1.84],
    [-0.58, 1.72],
  ],
];
const SPOTS: [number, number][] = [
  [-5, 2],
  [4.5, 0],
  [0, -4],
];
const PLACE: [number, number] = [-0.33, 1.09];

const xs = WALKABLE.map((p) => p[0]);
const zs = WALKABLE.map((p) => p[1]);
const MIN_X = Math.min(...xs);
const MIN_Z = Math.min(...zs);
const FIT = Math.min(
  (PANEL.width - PAD * 2) / (Math.max(...xs) - MIN_X),
  (PANEL.height - PAD * 2) / (Math.max(...zs) - MIN_Z),
);
const OFF_X = PANEL.x + (PANEL.width - (Math.max(...xs) - MIN_X) * FIT) / 2;
const OFF_Z = PANEL.y + (PANEL.height - (Math.max(...zs) - MIN_Z) * FIT) / 2;
const at = ([x, z]: [number, number]): [number, number] => [
  OFF_X + (x - MIN_X) * FIT,
  OFF_Z + (z - MIN_Z) * FIT,
];
const poly = (pts: [number, number][]) =>
  pts.map((p) => at(p).join(",")).join(" ");

// The lit route runs from the home icon to the place, the dotted zigzag carries on to where you end up lost
const ROUTE = "M 96 64 C 230 64, 270 150, 380 150 S 440 150, 460 150";
const LOST =
  "M 460 150 L 650 150 L 710 96 L 765 204 L 820 96 L 875 204 L 920 150";

const GO = 1500;
const HOLD = 700;
const WANDER = 2200;
const LEAD = 350;

const ease = (k: number) =>
  k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
const clamp = (v: number) => Math.min(1, Math.max(0, v));

function Action({ a, primary }: { a: ErrorAction; primary?: boolean }) {
  const cls = `es-btn ${primary ? "es-btn-main" : "es-btn-alt"}`;
  if (a.to)
    return (
      <Link to={a.to} className={cls}>
        {a.label}
      </Link>
    );
  return (
    <button type="button" className={cls} onClick={a.onClick}>
      {a.label}
    </button>
  );
}

// A route runs from home to the place, which is on the map but not in the app. Only that part lights up, the rest is dotted.
function Scene() {
  const stage = useRef<HTMLDivElement>(null);
  const roadA = useRef<SVGPathElement>(null);
  const roadB = useRef<SVGPathElement>(null);
  const litA = useRef<SVGPathElement>(null);
  const dot = useRef<SVGGElement>(null);

  useEffect(() => {
    const root = stage.current!;
    const A = roadA.current!;
    const B = roadB.current!;
    const la = litA.current!;
    const puck = dot.current!;
    const LA = A.getTotalLength();
    const LB = B.getTotalLength();
    la.style.strokeDasharray = `${LA}`;

    const draw = (pa: number, pb: number) => {
      la.style.strokeDashoffset = `${LA * (1 - pa)}`;
      const q =
        pb > 0 ? B.getPointAtLength(LB * pb) : A.getPointAtLength(LA * pa);
      puck.setAttribute("transform", `translate(${q.x} ${q.y})`);
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      draw(1, 1);
      root.dataset.phase = "done";
      return;
    }

    draw(0, 0);
    root.dataset.phase = "idle";
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = now - t0 - LEAD;
      draw(ease(clamp(t / GO)), ease(clamp((t - GO - HOLD) / WANDER)));
      root.dataset.phase =
        t < 0
          ? "idle"
          : t < GO
            ? "go"
            : t < GO + HOLD
              ? "arrived"
              : t < GO + HOLD + WANDER
                ? "lost"
                : "done";
      if (t < GO + HOLD + WANDER) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const [px, py] = at(PLACE);
  return (
    <div className="es-stage" ref={stage} data-phase="done">
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <path ref={roadA} className="es-road" d={ROUTE} />
        <path ref={roadB} className="es-road" d={LOST} />
        <path className="es-lit" ref={litA} d={ROUTE} />

        <g className="es-panel">
          <rect {...PANEL} rx="14" />
          <polygon className="es-floor" points={poly(WALKABLE)} />
          {OBSTACLES.map((o, i) => (
            <polygon key={i} className="es-obstacle" points={poly(o)} />
          ))}
          {SPOTS.map((p, i) => (
            <circle
              key={i}
              className="es-spot"
              cx={at(p)[0]}
              cy={at(p)[1]}
              r="3.5"
            />
          ))}
          <g className="es-place">
            <circle className="es-place-ring" cx={px} cy={py} r="10" />
            <circle cx={px} cy={py} r="4.5" />
          </g>
        </g>

        <circle className="es-end" cx="920" cy="150" r="15" />
        <g ref={dot} className="es-dot">
          <circle className="es-halo" r="15" />
          <circle r="7" />
        </g>
      </svg>
    </div>
  );
}

export default function ErrorScreen({
  code,
  title,
  message,
  where,
  detour = "You are lost",
  secondary,
}: Props) {
  const { pathname } = useLocation();
  const attempt = where ?? pathname;
  const site = window.location.hostname || "namma space";

  useEffect(() => {
    const before = document.title;
    document.title = `${title} | Namma Space`;
    return () => {
      document.title = before;
    };
  }, [title]);

  return (
    <div className="es">
      <main className="es-frame">
        <nav className="es-nav">
          <Link to="/" className="es-brand" aria-label="Namma Space home">
            <img src={logo} alt="" />
            <span>Namma Space</span>
          </Link>
        </nav>

        <div className="es-body">
          <div className="es-map">
            <Scene />
            <Link to="/" className="es-home" aria-label={`Home, ${site}`}>
              <span className="es-home-icon">
                <Home size={20} aria-hidden="true" />
              </span>
              <span className="es-site">{site}</span>
            </Link>
            <span className="es-tag es-tag-stop" title={attempt}>
              <b>{attempt}</b>
              <i>Not found</i>
            </span>
            <span className="es-tag es-tag-goal">
              <b>{detour}</b>
              <i>Open space</i>
            </span>
          </div>

          <h1>
            {code && <span className="es-code">{code}</span>} {title}
          </h1>
          <p className="es-msg">{message}</p>
          <div className="es-actions">
            {secondary && <Action a={secondary} />}
          </div>
        </div>

        <div className="es-grid" aria-hidden="true" />
      </main>
    </div>
  );
}
