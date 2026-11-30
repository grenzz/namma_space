import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import logo from "@/assets/z1-logo.png";
import OrbCloud from "./OrbCloud";
import TechText from "@/components/TechText";
import "./landing.css";

const MODELS = "/models";
const REPO = "https://github.com/grenzz/namma_space";
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const W = 1000;
const H = 400;
const WORD = "Zero0ne";
const REACH = 48; // how close the pointer must be to the line, in screen px

type Box = { left: number; right: number; top: number; bottom: number };

function textBox(el: HTMLElement): Box | null {
  const range = document.createRange();
  range.selectNodeContents(el);
  const rs = Array.from(range.getClientRects());
  if (rs.length === 0) return null;
  return {
    left: Math.min(...rs.map((r) => r.left)),
    right: Math.max(...rs.map((r) => r.right)),
    top: Math.min(...rs.map((r) => r.top)),
    bottom: Math.max(...rs.map((r) => r.bottom)),
  };
}

function Stage() {
  const stage = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLSpanElement>(null);
  const end = useRef<HTMLSpanElement>(null);
  const base = useRef<SVGPathElement>(null);
  const lit = useRef<SVGPathElement>(null);
  const dot = useRef<SVGGElement>(null);

  useEffect(() => {
    const root = stage.current!;
    const a = word.current!;
    const b = end.current!;
    const path = base.current!;
    const trail = lit.current!;
    const puck = dot.current!;

    let L = 0;
    let pts: { x: number; y: number }[] = [];
    let ready = false;
    let cur = 0;
    let target = 0;
    let frame = 0;
    let intro = 0;

    // One function moves the trail and the dot, so they can never disagree
    const apply = (p: number) => {
      if (!ready) return;
      trail.style.strokeDashoffset = `${L * (1 - p)}`;
      const q = path.getPointAtLength(L * p);
      puck.setAttribute("transform", `translate(${q.x} ${q.y})`);
      b.dataset.lit = String(p > 0.94);
    };

    const step = () => {
      frame = 0;
      cur += (target - cur) * 0.2;
      if (Math.abs(target - cur) < 0.0004) cur = target;
      apply(cur);
      if (cur !== target) frame = requestAnimationFrame(step);
    };
    const go = (p: number) => {
      target = p;
      if (!frame) frame = requestAnimationFrame(step);
    };

    // The path starts at the end of "Every space" and finishes beside "A new way to explore"
    const layout = () => {
      const s = root.getBoundingClientRect();
      const A = textBox(a);
      const B = textBox(b);
      if (
        !s.width ||
        !A ||
        !B ||
        getComputedStyle(path.ownerSVGElement!).display === "none"
      ) {
        ready = false;
        return;
      }
      const ux = (x: number) => ((x - s.left) / s.width) * W;
      const uy = (y: number) => ((y - s.top) / s.height) * H;
      const sx = ux(A.right) + 10;
      const sy = uy((A.top + A.bottom) / 2);
      const ex = ux(B.left) - 16;
      const ey = uy((B.top + B.bottom) / 2);
      const d = `M ${sx} ${sy} C ${sx + 320} ${sy}, ${ex - 320} ${ey}, ${ex} ${ey}`;
      path.setAttribute("d", d);
      trail.setAttribute("d", d);
      L = path.getTotalLength();
      trail.style.strokeDasharray = `${L}`;
      pts = Array.from({ length: 241 }, (_, i) =>
        path.getPointAtLength((L * i) / 240),
      );
      ready = true;
      apply(cur);
    };

    layout();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      cur = target = 1;
      apply(1);
    } else {
      const t0 = performance.now();
      const tick = (now: number) => {
        const k = Math.min((now - t0) / 2400, 1);
        go(1 - Math.pow(1 - k, 3));
        if (k < 1) intro = requestAnimationFrame(tick);
      };
      intro = requestAnimationFrame(tick);
    }
    document.fonts?.ready.then(layout);
    const ro = new ResizeObserver(layout);
    ro.observe(root);

    // The dot only reacts while the pointer is close to the line
    const onMove = (e: PointerEvent) => {
      if (!ready) return;
      const s = root.getBoundingClientRect();
      const k = W / s.width;
      const x = (e.clientX - s.left) * k;
      const y = (e.clientY - s.top) * k;
      let best = 0;
      let bd = Infinity;
      for (let i = 0; i < pts.length; i++) {
        const dx = pts[i].x - x;
        const dy = pts[i].y - y;
        const dd = dx * dx + dy * dy;
        if (dd < bd) {
          bd = dd;
          best = i;
        }
      }
      const near = Math.sqrt(bd) < REACH * k;
      root.dataset.near = String(near);
      if (near) {
        cancelAnimationFrame(intro);
        go(best / (pts.length - 1));
      }
    };
    window.addEventListener("pointermove", onMove);

    return () => {
      cancelAnimationFrame(intro);
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return (
    <div className="lp-stage" ref={stage} data-near="false">
      <h1>
        <span className="lp-a" ref={word}>
          Every space
        </span>{" "}
        <span className="lp-b" ref={end} data-lit="false">
          A new way to explore
        </span>
      </h1>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <path ref={base} className="lp-p0" />
        <path ref={lit} className="lp-p1" />
        <g ref={dot} className="lp-dot">
          <circle className="lp-ring" r="15" />
          <circle r="7" />
        </g>
      </svg>
    </div>
  );
}

// How far above the top of the screen the section is allowed to start, as a share of the screen height
const LEAD = 0.55;
// Where each part of the scroll ends, as a share of the section's scroll distance (about 1.2 screens, see .lp-story)
const TYPE_END = 0.66;
const FADE_START = 0.72;
const FADE_END = 0.95;

// Scrolling through this section types the team name, then reveals the logo and slogan
function Story() {
  const sec = useRef<HTMLElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [n, setN] = useState(0);
  const [size, setSize] = useState(0);
  const complete = n === WORD.length;

  useEffect(() => {
    const el = pane.current!;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setN(WORD.length);
      el.style.setProperty("--r", "1");
      return;
    }
    let raf = 0;
    let last = -1;
    let cur = -1;
    let target = 0;
    let prev = 0;

    const read = () => {
      const r = sec.current!.getBoundingClientRect();
      const lead = window.innerHeight * LEAD;
      return clamp(
        (lead - r.top) / Math.max(1, r.height - window.innerHeight + lead),
        0,
        1,
      );
    };

    // The scroll position is only a target, the page eases toward it so wheel steps never feel jumpy
    const frame = (now: number) => {
      raf = 0;
      const dt = Math.min((now - prev) / 1000, 0.05);
      prev = now;
      target = read();
      if (cur < 0) cur = target;
      cur += (target - cur) * (1 - Math.exp(-dt * 9));
      if (Math.abs(target - cur) < 0.0005) cur = target;

      const k = Math.round(clamp(cur / TYPE_END, 0, 1) * WORD.length);
      if (k !== last) {
        last = k;
        setN(k);
      }
      el.style.setProperty(
        "--r",
        String(clamp((cur - FADE_START) / (FADE_END - FADE_START), 0, 1)),
      );
      if (cur !== target) raf = requestAnimationFrame(frame);
    };
    const wake = () => {
      if (raf) return;
      prev = performance.now();
      raf = requestAnimationFrame(frame);
    };
    wake();
    window.addEventListener("scroll", wake, { passive: true });
    window.addEventListener("resize", wake);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", wake);
      window.removeEventListener("resize", wake);
    };
  }, []);

  // The effect draws on a canvas, so it needs the exact pixel size of the heading text
  useEffect(() => {
    const el = title.current!;
    const measure = () =>
      setSize(parseFloat(getComputedStyle(el).fontSize) || 0);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  return (
    <section ref={sec} className="lp-story">
      <div ref={pane} className="lp-pane">
        <p className="lp-by">Built by team</p>
        <h2 ref={title} aria-label={WORD} data-tech={complete && size > 0}>
          <span aria-hidden="true">{WORD.slice(0, n)}</span>
          <i className="lp-caret" aria-hidden="true" />
          {complete && size > 0 && (
            <div className="lp-tech" aria-hidden="true">
              <TechText
                text={WORD}
                fontSize={size}
                fontWeight={600}
                letterSpacing={-0.05}
                color="#e6f4f1"
                accentColor="#5eead4"
                intro="none"
              />
            </div>
          )}
        </h2>
        <br />
        <div className="lp-reveal">
          <img src={logo} alt="Zero0ne" className="lp-logo" />
          <p className="lp-slogan">Bits to Breakthroughs</p>
        </div>
      </div>
    </section>
  );
}

export default function LandingPage() {
  return (
    <div className="lp">
      <header className="lp-hero">
        <nav className="lp-nav">
          <a href={REPO} target="_blank" rel="noreferrer" className="lp-gh">
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M12 .5C5.73.5.5 5.73.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.05 0 0 .96-.31 3.15 1.18a10.9 10.9 0 0 1 5.74 0c2.19-1.49 3.15-1.18 3.15-1.18.62 1.59.23 2.76.11 3.05.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.73 18.27.5 12 .5Z" />
            </svg>
            View on GitHub
          </a>
          <Link to={MODELS} className="lp-cta">
            Explore models
          </Link>
        </nav>

        <Stage />

        <div className="lp-grid" aria-hidden="true" />
        <OrbCloud />
      </header>

      <Story />

      <footer className="lp-foot">
        <span>Namma Space @ IITB</span>
        <a href="https://techfest.org/competitions/nammaspace" target="_blank">
          https://techfest.org/competitions/nammaspace
        </a>
      </footer>
    </div>
  );
}
