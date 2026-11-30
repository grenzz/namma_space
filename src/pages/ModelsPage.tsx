import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { animate, motion, useAnimationControls } from "framer-motion";
import { ArrowLeft, Box } from "lucide-react";
import FolderFloat from "@/components/FolderFloat";
import HoloCard from "@/components/HoloCard";
import { useVenueList } from "@/features/venues/hooks/useVenueList";
import type { VenueSummary } from "@/features/venues/types";
import { useTransitionStore } from "@/features/viewer/store/transitionStore";
import { playPop, preloadImage } from "@/features/viewer/popTransition";

// The viewer code and the loading frame are fetched while the card is still growing, or earlier on hover
const prefetchViewer = () =>
  Promise.all([
    import("@/pages/ViewerPage"),
    import("@/features/viewer/components/ViewerCanvas"),
  ]);
import { assetUrl } from "@/lib/assetUrl";
import "./models.css";

const FOLDER_W = 160;
const FOLDER_H = 108;
const FOLDER_BOTTOM = 40;
const INTRO_SCALE = 2.1;
const CARD_W = 270;
const reduced = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** True while the element is inside the viewport grown by the given margin */
function useInView(ref: React.RefObject<HTMLElement | null>, margin: string) {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => setSeen(entry.isIntersecting),
      { rootMargin: margin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, margin]);
  return seen;
}

function ModelCard({
  venue,
  index,
  docked,
  folderRef,
}: {
  venue: VenueSummary;
  index: number;
  docked: boolean;
  folderRef: React.RefObject<HTMLDivElement | null>;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const [released, setReleased] = useState(false);
  const navigate = useNavigate();
  const opening = useRef(false);
  const controls = useAnimationControls();
  // A card leaves the folder once it scrolls into the part of the screen above the folder
  const slotRef = useRef<HTMLLIElement>(null);
  const reach = useInView(slotRef, "0px 0px -30% 0px");
  // The WebGL card only exists while it is near the screen, browsers allow few contexts at once
  const near = useInView(slotRef, "60% 0px 60% 0px");

  useEffect(() => {
    if (released || !docked || !reach) return;
    const delay = reduced() ? 0 : (index < 6 ? index : index % 3) * 90;
    const timer = window.setTimeout(() => setReleased(true), delay);
    return () => window.clearTimeout(timer);
  }, [released, docked, reach, index]);

  useEffect(() => {
    if (!released) return;
    const slot = slotRef.current;
    const folder = folderRef.current;
    if (!slot || !folder || reduced()) {
      controls.set({ x: 0, y: 0, scale: 1, opacity: 1, rotate: 0 });
      return;
    }
    const s = slot.getBoundingClientRect();
    const f = folder.getBoundingClientRect();
    const dx = f.left + f.width / 2 - (s.left + s.width / 2);
    const dy = f.top + f.height * 0.35 - (s.top + s.height / 2);
    controls.set({ x: dx, y: dy, scale: 0.18, opacity: 0, rotate: -9 });
    controls.start({
      x: 0,
      y: 0,
      scale: 1,
      rotate: 0,
      opacity: 1,
      // x settles a little slower than y so each card leaves the folder in a short arc
      transition: {
        x: { type: "spring", stiffness: 120, damping: 17 },
        y: { type: "spring", stiffness: 160, damping: 16 },
        scale: { type: "spring", stiffness: 190, damping: 15 },
        rotate: { type: "spring", stiffness: 150, damping: 15 },
        opacity: { duration: 0.16 },
      },
    });
  }, [released, controls, slotRef, folderRef]);

  const hasImage = Boolean(venue.thumbnail) && !imageFailed;

  // The card grows to full screen on this page first, then the viewer opens already looking the same
  const prefetch = () => {
    void prefetchViewer();
    void preloadImage(assetUrl(venue.loadingImage ?? venue.thumbnail));
  };

  const open = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
      return;
    const art = e.currentTarget.firstElementChild;
    if (!art) return;
    e.preventDefault();
    if (opening.current) return;
    opening.current = true;
    void prefetchViewer();

    const r = art.getBoundingClientRect();
    const src = assetUrl(venue.loadingImage ?? venue.thumbnail);
    useTransitionStore.getState().set({
      venueId: venue.id,
      name: venue.name,
      src,
      rect: { x: r.left, y: r.top, w: r.width, h: r.height },
      radius: 14,
    });

    // The route changes while the card is still growing, so the loading screen is already running under it
    let went = false;
    const go = () => {
      if (went) return;
      went = true;
      navigate(`/${venue.id}`);
    };
    if (reduced()) {
      go();
      return;
    }
    playPop(src, { x: r.left, y: r.top, w: r.width, h: r.height }, 14, go)
      .catch(() => false)
      .then(go);
  };

  return (
    <li ref={slotRef} className="mp-slot">
      <motion.div
        className="mp-fly"
        initial={{ opacity: 0 }}
        animate={controls}
      >
        <Link
          to={`/${venue.id}`}
          className="mp-card"
          aria-label={venue.name}
          onClick={open}
          onPointerEnter={prefetch}
          onFocus={prefetch}
        >
          {hasImage && near ? (
            <HoloCard
              image={assetUrl(venue.thumbnail)}
              alt=""
              width={CARD_W}
              preset="rainbow"
              intensity={0.3}
              glare={0.1}
              edgeSparkle={0.2}
              tiltMax={9}
              hoverScale={1.03}
            />
          ) : (
            <div className="mp-fallback" style={{ width: CARD_W }}>
              <Box size={28} aria-hidden="true" />
            </div>
          )}
          {hasImage && (
            <img
              className="mp-probe"
              src={assetUrl(venue.thumbnail)}
              alt=""
              onError={() => setImageFailed(true)}
            />
          )}
          <span className="mp-name">{venue.name}</span>
        </Link>
      </motion.div>
    </li>
  );
}

export default function ModelsPage() {
  const list = useVenueList();
  const folderRef = useRef<HTMLDivElement>(null);
  const [docked, setDocked] = useState(false);
  const count = list.status === "ready" ? list.venues.length : 0;

  // The folder pops up in the middle of the screen, opens, then settles at the bottom
  useEffect(() => {
    if (list.status !== "ready") return;
    const folder = folderRef.current;
    if (!folder) return;
    if (reduced()) {
      folder.style.opacity = "1";
      folder.style.transform = "translate(-50%, 0)";
      setDocked(true);
      return;
    }

    const startY = -(
      window.innerHeight / 2 -
      FOLDER_BOTTOM -
      (FOLDER_H * INTRO_SCALE) / 2
    );
    const place = (y: number, scale: number) => {
      folder.style.transform = `translate(-50%, ${y}px) scale(${scale})`;
    };
    place(startY, INTRO_SCALE * 0.72);

    const timers: number[] = [];
    const running: { stop: () => void }[] = [];
    // The tiny overshoot in the curve makes the folder pop into place
    running.push(
      animate(0, 1, {
        duration: 0.42,
        ease: [0.34, 1.4, 0.64, 1],
        onUpdate: (t) => {
          folder.style.opacity = String(Math.min(1, t * 2.5));
          place(startY, INTRO_SCALE * (0.72 + 0.28 * t));
        },
      }),
    );
    timers.push(
      window.setTimeout(() => {
        folder
          .querySelector<HTMLButtonElement>("button[aria-expanded]")
          ?.click();
      }, 300),
    );
    timers.push(
      window.setTimeout(() => {
        running.push(
          animate(0, 1, {
            duration: 0.85,
            ease: [0.65, 0, 0.2, 1],
            onUpdate: (t) => {
              place(startY * (1 - t), INTRO_SCALE + (1 - INTRO_SCALE) * t);
            },
            onComplete: () => setDocked(true),
          }),
        );
      }, 880),
    );
    return () => {
      timers.forEach(window.clearTimeout);
      running.forEach((r) => r.stop());
    };
  }, [list.status]);

  return (
    <div className="mp">
      <Link to="/" className="mp-home">
        <ArrowLeft size={14} aria-hidden="true" />
        Home
      </Link>

      <header className="mp-head">
        <h1>Choose a space to explore</h1>
        <p>Open a model to walk through it in 3D.</p>
      </header>

      {list.status === "loading" && (
        <p className="mp-state" role="status">
          Loading models
        </p>
      )}
      {list.status === "error" && (
        <p className="mp-state" role="alert">
          {list.message}
        </p>
      )}
      {list.status === "ready" && count === 0 && (
        <p className="mp-state">No models yet</p>
      )}
      {list.status === "ready" && count > 0 && (
        <ul className="mp-grid">
          {list.venues.map((venue, i) => (
            <ModelCard
              key={venue.id}
              venue={venue}
              index={i}
              docked={docked}
              folderRef={folderRef}
            />
          ))}
        </ul>
      )}

      {list.status === "ready" && count > 0 && (
        <div
          className="mp-folder"
          ref={folderRef}
          style={{ width: FOLDER_W, bottom: FOLDER_BOTTOM }}
        >
          <FolderFloat
            items={[]}
            label="Models"
            sublabel="Namma Space"
            physics={false}
            width={FOLDER_W}
            height={FOLDER_H}
            radius={10}
            openDuration={440}
            folderColor="#0b3a3a"
            frontColor="#0f5656"
            paperColor="#e6f4f1"
            labelColor="#e6f4f1"
          />
        </div>
      )}

      <div className="mp-floor" aria-hidden="true" />
    </div>
  );
}
