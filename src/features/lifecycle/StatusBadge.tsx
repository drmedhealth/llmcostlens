import {
  Archive,
  ArrowDownToLine,
  CircleQuestionMark,
  Hourglass,
  Minus,
  Sparkles,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";

import { STATUS_LABELS, type LifecycleStatus, type ModelStatus } from "@/lib/analytics/lifecycle";
import { cn } from "@/lib/utils/cn";

const ICONS: Record<LifecycleStatus, LucideIcon> = {
  new: Sparkles,
  rising: TrendingUp,
  sunsetting: Hourglass,
  retired: Archive,
  "below-top-50": ArrowDownToLine,
  unknown: CircleQuestionMark,
  stable: Minus,
};

const TONE: Record<LifecycleStatus, string> = {
  new: "border-cyan/60 text-ink",
  rising: "border-ok/70 text-ink",
  sunsetting: "border-warn/70 text-ink",
  retired: "border-line text-muted",
  // Data-visibility statuses: deliberately quiet, they are not lifecycle events.
  "below-top-50": "border-dashed border-line/60 text-muted",
  unknown: "border-dashed border-line/60 text-muted",
  stable: "border-line/50 text-muted",
};

/**
 * Lifecycle status: icon + text (never colour alone). Sunsetting shows its retirement date.
 * `quiet` hides Stable so tables only call out models with a signal.
 */
export function StatusBadge({
  status,
  quiet = false,
  className,
}: {
  status: ModelStatus | undefined;
  quiet?: boolean;
  className?: string;
}) {
  if (!status || (quiet && status.status === "stable")) return null;
  const Icon = ICONS[status.status];
  const text =
    status.status === "sunsetting" && status.retireDate
      ? `Retires ${status.retireDate}`
      : STATUS_LABELS[status.status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-xs border px-1.5 py-px font-mono text-[10.5px] font-medium whitespace-nowrap uppercase",
        TONE[status.status],
        className,
      )}
      title={`${STATUS_LABELS[status.status]}: ${status.reason}`}
      data-testid="status-badge"
      data-status={status.status}
    >
      <Icon aria-hidden className="size-3" />
      {text}
    </span>
  );
}
