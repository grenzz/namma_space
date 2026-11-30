import type { Poi } from "@/features/venues/types";

function scoreToken(poi: Poi, token: string): number {
  const name = poi.name.toLowerCase();
  const words = name.split(/[\s\-_/]+/);
  const category = poi.category.toLowerCase();
  const tags = (poi.tags ?? []).map((t) => t.toLowerCase());

  if (name.startsWith(token)) return 4;
  if (words.some((w) => w.startsWith(token))) return 3;
  if (name.includes(token)) return 2;
  if (tags.some((t) => t.startsWith(token))) return 1.6;
  if (category.startsWith(token)) return 1.4;
  if (tags.some((t) => t.includes(token)) || category.includes(token)) return 1;
  return 0;
}

/**
 * Every word typed must match the name, a tag or the category.
 * Better matches come first, and an empty query lists everything alphabetically.
 */
export function searchPois(pois: Poi[], query: string): Poi[] {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return [...pois].sort((a, b) => a.name.localeCompare(b.name));
  }

  const scored: { poi: Poi; score: number }[] = [];
  for (const poi of pois) {
    let total = 0;
    let matchesAll = true;
    for (const token of tokens) {
      const s = scoreToken(poi, token);
      if (s === 0) {
        matchesAll = false;
        break;
      }
      total += s;
    }
    if (matchesAll) scored.push({ poi, score: total });
  }

  scored.sort(
    (a, b) => b.score - a.score || a.poi.name.localeCompare(b.poi.name),
  );
  return scored.map((s) => s.poi);
}
