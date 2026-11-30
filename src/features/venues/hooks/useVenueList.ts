import { useEffect, useState } from "react";
import type { VenueSummary } from "../types";
import { assetUrl } from "@/lib/assetUrl";

type VenueListState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; venues: VenueSummary[] };

/** Every venue listed in public/venues/index.json */
export function useVenueList(): VenueListState {
  const [state, setState] = useState<VenueListState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();

    fetch(assetUrl("/venues/index.json"), { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error("Could not load the model list");
        return res.json() as Promise<VenueSummary[]>;
      })
      .then((venues) => setState({ status: "ready", venues }))
      .catch((err: Error) => {
        if (err.name !== "AbortError") {
          setState({
            status: "error",
            message: "Could not load the model list",
          });
        }
      });

    return () => controller.abort();
  }, []);

  return state;
}
