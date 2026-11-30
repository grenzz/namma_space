import { lazy, Suspense } from "react";
import { useParams } from "react-router-dom";
import ErrorScreen from "@/components/ErrorScreen";
import { useVenue } from "../features/venues/hooks/useVenues";
import LoaderHost from "@/features/viewer/components/LoaderHost";

// The 3D code is the heavy part of the app. It loads after the loading screen is already up, so the screen
// never waits for it
const ViewerCanvas = lazy(
  () => import("@/features/viewer/components/ViewerCanvas"),
);

export default function ViewerPage() {
  const { venueId } = useParams();
  const venue = useVenue(venueId);

  if (!venueId)
    return (
      <ErrorScreen
        code="404"
        title="No space selected"
        message="Open a model from the gallery to walk through it."
        primary={{ label: "Explore models", to: "/models" }}
        secondary={{ label: "Go home", to: "/" }}
      />
    );
  if (venue.status === "error") {
    const missing = venue.message === "Venue not found";
    return missing ? (
      <ErrorScreen
        code="404"
        title="We can't find that space"
        message={`No model is published as "${venueId}". Check the link, or choose one from the gallery.`}
        primary={{ label: "Explore models", to: "/models" }}
        secondary={{ label: "Go home", to: "/" }}
      />
    ) : (
      <ErrorScreen
        title="This space couldn't be loaded"
        message="The model's settings are missing or damaged. Reload to try again, or open another space."
        detail={venue.message}
        primary={{ label: "Reload", onClick: () => window.location.reload() }}
        secondary={{ label: "Explore models", to: "/models" }}
      />
    );
  }

  // The loading screen covers the wait for the config as well as the model
  const config = venue.status === "ready" ? venue.config : null;
  return (
    <>
      {config && (
        <Suspense fallback={null}>
          <ViewerCanvas venueId={venueId} config={config} />
        </Suspense>
      )}
      <LoaderHost venueId={venueId} config={config} />
    </>
  );
}
