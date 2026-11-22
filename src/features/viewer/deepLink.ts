export interface DeepLink {
  poi: string | null;
  guide: boolean;
}

/** Reads ?poi=<id>&guide=1 from the query part of a venue link */
export function parseDeepLink(search: string): DeepLink {
  const params = new URLSearchParams(search);
  const poi = params.get("poi")?.trim() || null;
  const guide = params.get("guide");
  return { poi, guide: guide === "1" || guide === "true" };
}

/** A shareable link that opens the venue with a POI selected, and optionally guidance on */
export function buildDeepLink(
  origin: string,
  pathname: string,
  venueId: string,
  poiId: string,
  guide = false,
) {
  const query = new URLSearchParams({ poi: poiId });
  if (guide) query.set("guide", "1");
  return `${origin}${pathname}#/${encodeURIComponent(venueId)}?${query.toString()}`;
}
