import { useEffect, useState } from "react";
import type { VenueConfig } from "../types";
import { normalizeVenue } from "../normalize";
import { assetUrl } from "@/lib/assetUrl";

type VenueState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; config: VenueConfig };

export function useVenue(venueId?: string): VenueState {
  const [state, setState] = useState<VenueState>({ status: "loading" });

  useEffect(() => {
    if (!venueId) return;
    const controller = new AbortController();
    setState({ status: "loading" });

    fetch(assetUrl(`/venues/${venueId}/config.json`), {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error("Venue not found");
        return res.json() as Promise<unknown>;
      })
      .then((raw) => {
        const { config, issues } = normalizeVenue(raw);
        for (const issue of issues) {
          if (issue.level === "warning")
            console.warn(`[venue] ${issue.message}`);
        }
        if (!config) {
          const reason = issues.find((i) => i.level === "error")?.message;
          setState({
            status: "error",
            message: reason ?? "This venue could not be read",
          });
          return;
        }
        setState({ status: "ready", config });
      })
      .catch((err: Error) => {
        if (err.name === "AbortError") return;
        setState({
          status: "error",
          message:
            err instanceof SyntaxError
              ? "This venue could not be read"
              : "Venue not found",
        });
      });

    return () => controller.abort();
  }, [venueId]);

  return state;
}
