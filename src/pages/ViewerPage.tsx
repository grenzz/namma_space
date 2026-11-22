import { Link, useParams } from "react-router-dom";
import { useVenue } from "../features/venues/hooks/useVenues";
import ViewerCanvas from "@/features/viewer/components/ViewerCanvas";

function Status({ text, back }: { text: string; back?: boolean }) {
  return (
    <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-black text-sm text-white/80">
      <p role="status">{text}</p>
      {back && (
        <Link to="/models" className="nm-action">
          Back to models
        </Link>
      )}
    </div>
  );
}

export default function ViewerPage() {
  const { venueId } = useParams();
  const venue = useVenue(venueId);

  if (!venueId) return <Status text="No venue selected" back />;
  if (venue.status === "loading") return <Status text="Loading venue" />;
  if (venue.status === "error") return <Status text={venue.message} back />;

  return <ViewerCanvas venueId={venueId} config={venue.config} />;
}
