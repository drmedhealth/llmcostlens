import { AlertTriangle, Info, ShieldAlert, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

type Tone = "info" | "warn" | "danger" | "ok";

const STYLES: Record<Tone, { box: string; icon: typeof Info }> = {
  info: { box: "border-cyan/40 bg-surface-2", icon: Info },
  warn: { box: "border-warn/30 bg-warn-soft", icon: AlertTriangle },
  danger: { box: "border-danger/35 bg-danger-soft", icon: ShieldAlert },
  ok: { box: "border-ok/30 bg-ok-soft", icon: ShieldCheck },
};

const ICON_COLOUR: Record<Tone, string> = {
  info: "text-cyan",
  warn: "text-warn",
  danger: "text-danger",
  ok: "text-ok",
};

/** Inline callout. The icon and title carry meaning as well as the colour. */
export function Notice({
  tone = "info",
  title,
  children,
  className,
  role,
}: {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
  role?: "note" | "alert" | "status";
}) {
  const { box, icon: Icon } = STYLES[tone];
  return (
    <div
      role={role ?? "note"}
      className={cn("flex gap-3 rounded-sm border p-4 text-sm text-ink", box, className)}
    >
      <Icon aria-hidden className={cn("mt-0.5 size-5 shrink-0", ICON_COLOUR[tone])} />
      <div className="min-w-0 space-y-1">
        {title && <p className="font-display font-bold">{title}</p>}
        {children && <div className="leading-relaxed text-ink/85">{children}</div>}
      </div>
    </div>
  );
}
