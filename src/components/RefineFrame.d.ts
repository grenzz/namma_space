import type { FC, ReactNode } from "react";

export type RefineStatus =
  | "queued"
  | "generating"
  | "refining"
  | "complete"
  | "error";

export interface RefineFrameProps {
  status?: RefineStatus;
  children?: ReactNode;
  aspectRatio?: string;
  width?: number;
  radius?: number;
  background?: string;
  color?: string;
  stageDuration?: number;
  sweep?: boolean;
  showStatus?: boolean;
  hideAfter?: number;
  labels?: Partial<Record<RefineStatus, string>>;
  retryLabel?: string;
  onRetry?: () => void;
  className?: string;
}

declare const RefineFrame: FC<RefineFrameProps>;
export default RefineFrame;
