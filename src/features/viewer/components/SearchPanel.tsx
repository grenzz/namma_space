import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Search } from "lucide-react";
import type { Poi } from "@/features/venues/types";
import { isTyping } from "@/features/viewer/engine/dom";
import { live } from "@/features/viewer/engine/liveState";
import type { SpatialIndex } from "@/features/viewer/engine/spatialIndex";
import { searchPois } from "@/features/viewer/search";
import { formatDistance } from "./PoiCard";
import { useNavStore } from "@/features/viewer/store/navStore";
import { usePoiStore } from "@/features/viewer/store/poiStore";
import { useUiStore } from "@/features/viewer/store/uiStore";

export default function SearchPanel({
  pois,
  index,
  metersPerUnit,
}: {
  pois: Poi[];
  index: SpatialIndex;
  metersPerUnit?: number;
}) {
  const open = useUiStore((s) => s.searchOpen);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // Distances are taken from where the player stood when search opened
  const distances = useMemo(() => {
    const map = new Map<string, number>();
    if (!open) return map;
    for (const n of index.nearest(live.x, live.z, pois.length))
      map.set(n.poi.id, n.distance);
    return map;
  }, [open, index, pois]);

  const results = useMemo(() => {
    const found = searchPois(pois, query);
    if (query.trim()) return found;
    // With nothing typed, show the closest places first
    return [...found].sort(
      (a, b) =>
        (distances.get(a.id) ?? Infinity) - (distances.get(b.id) ?? Infinity),
    );
  }, [pois, query, distances]);

  const openSearch = () => {
    // Free the cursor first so the panel can be used with the mouse as well
    if (document.pointerLockElement) document.exitPointerLock();
    setQuery("");
    setActive(0);
    useUiStore.getState().openSearch();
  };

  const close = () => {
    (document.activeElement as HTMLElement | null)?.blur();
    useUiStore.getState().closeSearch();
  };

  // F, slash or Ctrl K opens search from anywhere, and Escape closes it
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const isOpen = useUiStore.getState().searchOpen;
      if (e.code === "Escape" && isOpen) {
        close();
        return;
      }
      if (isTyping(e.target) || e.repeat || e.altKey) return;
      const plain = !e.ctrlKey && !e.metaKey;
      const wantsOpen =
        (plain && (e.code === "KeyF" || e.code === "Slash")) ||
        (!plain && e.code === "KeyK");
      if (wantsOpen && !isOpen) {
        e.preventDefault();
        openSearch();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Walking starts again as soon as the mouse is recaptured
  useEffect(() => {
    const onLockChange = () => {
      if (document.pointerLockElement) useUiStore.getState().closeSearch();
    };
    document.addEventListener("pointerlockchange", onLockChange);
    return () =>
      document.removeEventListener("pointerlockchange", onLockChange);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (poi: Poi, jump: boolean) => {
    const ui = useUiStore.getState();
    usePoiStore.getState().select(poi.id);
    if (jump) ui.jumpTo(poi.id);
    else useNavStore.getState().start(poi.id);
    close();
    ui.requestResume();
  };

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, Math.max(results.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const poi = results[active];
      if (poi) choose(poi, e.shiftKey);
    }
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          className="nm-glass nm-search-button"
          onClick={openSearch}
        >
          <Search size={13} />
          <span>Search places</span>
          <kbd className="nm-kbd">F</kbd>
        </button>
      )}

      <AnimatePresence>
        {open && (
          <motion.div
            className="nm-glass nm-search"
            role="dialog"
            aria-label="Search places"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="nm-search-field">
              <Search size={14} color="var(--nm-muted)" />
              <input
                ref={inputRef}
                className="nm-search-input"
                placeholder="Search rooms, spots and things"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
                onKeyDown={onInputKeyDown}
                role="combobox"
                aria-expanded="true"
                aria-controls="nm-search-results"
                aria-activedescendant={
                  results[active]
                    ? `nm-result-${results[active].id}`
                    : undefined
                }
                autoComplete="off"
                spellCheck={false}
              />
            </div>

            <ul
              id="nm-search-results"
              ref={listRef}
              role="listbox"
              className="nm-search-list"
            >
              {results.length === 0 && (
                <li className="nm-search-empty">No places match</li>
              )}
              {results.map((poi, i) => (
                <li
                  key={poi.id}
                  id={`nm-result-${poi.id}`}
                  role="option"
                  aria-selected={i === active}
                  data-active={i === active}
                  className="nm-search-row"
                  onMouseMove={() => setActive(i)}
                >
                  <button
                    type="button"
                    className="nm-search-main"
                    onClick={() => choose(poi, false)}
                  >
                    <span className="nm-search-name">{poi.name}</span>
                    <span className="nm-search-category">
                      {poi.category}
                      {distances.has(poi.id) &&
                        ` · ${formatDistance(distances.get(poi.id)!, metersPerUnit)}`}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="nm-search-jump"
                    onClick={() => choose(poi, true)}
                  >
                    Jump
                  </button>
                </li>
              ))}
            </ul>

            <div className="nm-search-foot">
              <span>Enter to guide</span>
              <span>Shift Enter to jump</span>
              <span>Esc to close</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
