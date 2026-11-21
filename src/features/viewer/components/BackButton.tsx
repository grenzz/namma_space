import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useUiStore } from "@/features/viewer/store/uiStore";

/** Back to the model gallery, shown while the cursor is free (before starting and while paused) */
export default function BackButton({ paused }: { paused: boolean }) {
  const searchOpen = useUiStore((s) => s.searchOpen);
  if (!paused || searchOpen) return null;

  return (
    <Link to="/models" className="nm-glass nm-back-button">
      <ArrowLeft size={13} aria-hidden="true" />
      <span>Back</span>
    </Link>
  );
}
