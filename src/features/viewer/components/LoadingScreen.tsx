import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { PopFrom } from "../store/transitionStore";
import { useLoaderStore } from "../store/loaderStore";
import { clearPop, fit, px } from "../popTransition";
import PointCloudFrame, { CLOUD_STAGES } from "./PointCloudFrame";
import "./LoadingScreen.css";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

const KEYS: { keys: string[]; label: string }[] = [
  { keys: ["W", "A", "S", "D"], label: "Move" },
  { keys: ["Mouse"], label: "Look" },
  { keys: ["F"], label: "Search" },
];

interface LoadingScreenProps {
  name?: string;
  /** Real download progress from 0 to 1 */
  progress: number;
  /** What is happening right now, from the loader */
  status: string;
  /** The frame the viewer opens on, the same picture grows out of the gallery card */
  image?: string | null;
  /** Set when the screen was opened from a gallery card, the card's own transition already ran */
  from?: PopFrom | null;
  error: string | null;
  /** The model is in the scene, the picture can go to its last step */
  ready?: boolean;
  /** The last step has played, the screen fades out */
  done?: boolean;
  onRetry?: () => void;
}

export default function LoadingScreen({
  name,
  progress,
  status,
  image = null,
  from = null,
  error,
  ready = false,
  done = false,
  onRetry,
}: LoadingScreenProps) {
  const [failed, setFailed] = useState(false);
  const [aspect, setAspect] = useState<number | null>(null);
  const [view, setView] = useState(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
  }));
  const src = image && !failed ? image : null;
  const arrived = Boolean(from);

  useEffect(() => {
    const onResize = () =>
      setView({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // The card transition overlay can go once this screen shows the same picture beneath it
  useEffect(() => {
    if (aspect === null) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(clearPop);
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [aspect]);

  const box = aspect !== null ? fit(aspect, view.w, view.h) : null;
  const pct = Math.round(clamp01(progress) * 100);
  const [cloudStage, setCloudStage] = useState(0);

  // Without a picture there is nothing to play, so the scene can be revealed as soon as it is ready
  useEffect(() => {
    if (!src) useLoaderStore.getState().report({ settled: true });
  }, [src]);

  return (
    <div
      className={`ns-loading-screen${done ? " is-done" : ""}${arrived ? " is-pop" : ""}`}
      aria-hidden={done || undefined}
      aria-busy={!done && !error}
    >
      {src && (
        <img className="ns-backdrop" src={src} alt="" aria-hidden="true" />
      )}

      {src && (
        <div
          className="ns-stage"
          style={{ ...(box ? px(box) : null), opacity: box ? 1 : 0 }}
        >
          <PointCloudFrame
            src={src}
            width={box?.width ?? 0}
            height={box?.height ?? 0}
            progress={progress}
            ready={ready}
            error={Boolean(error)}
            onAspect={setAspect}
            onFail={() => setFailed(true)}
            onStage={setCloudStage}
            onSettled={() => useLoaderStore.getState().report({ settled: true })}
          />
        </div>
      )}

      <div className="ns-scrim" aria-hidden="true" />

      {error ? (
        <section className="ns-error" role="alert">
          <h1>We couldn't prepare your space.</h1>
          <p>{error}</p>
          <div className="ns-actions">
            {onRetry && (
              <button className="ns-retry" type="button" onClick={onRetry}>
                Try again
              </button>
            )}
            <Link to="/models" className="ns-ghost">
              Back to models
            </Link>
          </div>
        </section>
      ) : (
        <div className="ns-bottom">
          <main className="ns-copy">
            <h1>{name ?? "Opening your space"}</h1>
            <div className="ns-meter">
              <div className="ns-labels">
                <span aria-live="polite" aria-atomic="true">
                  {status}
                </span>
                <span className="ns-pct">{pct}%</span>
              </div>
              <ol className="ns-steps" aria-label="Stages">
                {CLOUD_STAGES.map((label, i) => (
                  <li
                    key={label}
                    data-state={
                      i < cloudStage ? "done" : i === cloudStage ? "active" : "next"
                    }
                  >
                    {label}
                  </li>
                ))}
              </ol>
              <div
                className="ns-track"
                role="progressbar"
                aria-label="Loading progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
              >
                <div className="ns-fill" style={{ width: `${pct}%` }} />
              </div>
            </div>
          </main>

          <ul className="ns-keys" aria-label="Controls">
            {KEYS.map((row) => (
              <li key={row.label}>
                <span className="ns-kbds">
                  {row.keys.map((k) => (
                    <kbd key={k} className="nm-kbd">
                      {k}
                    </kbd>
                  ))}
                </span>
                {row.label}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
