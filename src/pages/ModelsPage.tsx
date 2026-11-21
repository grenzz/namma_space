import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Box } from "lucide-react";
import { useVenueList } from "@/features/venues/hooks/useVenueList";
import type { VenueSummary } from "@/features/venues/types";
import { assetUrl } from "@/lib/assetUrl";
import "./models.css";

function ModelCard({ venue }: { venue: VenueSummary }) {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <li>
      <Link to={`/${venue.id}`} className="mp-card">
        <div className="mp-thumb">
          {venue.thumbnail && !imageFailed ? (
            <img
              src={assetUrl(venue.thumbnail)}
              alt=""
              loading="lazy"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <Box size={28} aria-hidden="true" />
          )}
        </div>
        <div className="mp-meta">
          <h2>{venue.name}</h2>
          <span className="mp-open">
            Explore <ArrowRight size={14} aria-hidden="true" />
          </span>
        </div>
      </Link>
    </li>
  );
}

export default function ModelsPage() {
  const list = useVenueList();

  return (
    <div className="mp">
      <Link to="/" className="mp-back">
        <ArrowLeft size={14} aria-hidden="true" />
        Home
      </Link>

      <header className="mp-head">
        <h1>Choose a space to explore</h1>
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
      {list.status === "ready" && list.venues.length === 0 && (
        <p className="mp-state">No models yet</p>
      )}
      {list.status === "ready" && list.venues.length > 0 && (
        <ul className="mp-grid">
          {list.venues.map((venue) => (
            <ModelCard key={venue.id} venue={venue} />
          ))}
        </ul>
      )}
    </div>
  );
}
