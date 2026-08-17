import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  // shrink-0 + whitespace-nowrap: ป้ายสถานะเป็น flex item อยู่หลายที่ พอที่ไม่พอมันถูกบีบ
  // จนข้อความขึ้นสองบรรทัดในวงรีแคบ ๆ (เจอที่แถบปุ่มหน้ารายละเอียดอุปกรณ์บนมือถือ)
  "inline-flex shrink-0 items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-semibold tracking-tight transition-colors",
  {
    variants: {
      variant: {
        default:     "border-border bg-secondary text-secondary-foreground",
        secondary:   "border-border bg-muted text-muted-foreground",
        destructive: "border-red-500/25 bg-gradient-to-b from-red-500/15 to-red-500/5 text-red-600 dark:text-red-400 dark:shadow-[0_0_10px_-3px_rgba(239,68,68,0.6)]",
        outline:     "border-border text-foreground",
        active:      "border-emerald-500/30 bg-gradient-to-b from-emerald-500/18 to-emerald-500/5 text-emerald-600 dark:text-emerald-400 dark:shadow-[0_0_10px_-3px_rgba(16,185,129,0.6)]",
        spare:       "border-sky-500/30 bg-gradient-to-b from-sky-500/18 to-sky-500/5 text-sky-600 dark:text-sky-400 dark:shadow-[0_0_10px_-3px_rgba(56,189,248,0.6)]",
        repair:      "border-amber-500/30 bg-gradient-to-b from-amber-500/18 to-amber-500/5 text-amber-600 dark:text-amber-400 dark:shadow-[0_0_10px_-3px_rgba(245,158,11,0.55)]",
        retired:     "border-zinc-500/30 bg-gradient-to-b from-zinc-500/15 to-zinc-500/5 text-zinc-600 dark:text-zinc-400",
        lost:        "border-red-500/30 bg-gradient-to-b from-red-500/18 to-red-500/5 text-red-600 dark:text-red-400 dark:shadow-[0_0_10px_-3px_rgba(239,68,68,0.6)]",
        nearExpiry:     "border-amber-500/30 bg-gradient-to-b from-amber-500/18 to-amber-500/5 text-amber-600 dark:text-amber-400 dark:shadow-[0_0_10px_-3px_rgba(245,158,11,0.55)]",
        pendingRenewal: "border-sky-500/30 bg-gradient-to-b from-sky-500/18 to-sky-500/5 text-sky-600 dark:text-sky-400 dark:shadow-[0_0_10px_-3px_rgba(56,189,248,0.6)]",
        expired:        "border-red-500/30 bg-gradient-to-b from-red-500/18 to-red-500/5 text-red-600 dark:text-red-400 dark:shadow-[0_0_10px_-3px_rgba(239,68,68,0.6)]",
        cancelled:      "border-zinc-500/30 bg-gradient-to-b from-zinc-500/15 to-zinc-500/5 text-zinc-600 dark:text-zinc-400",
      },
    },
    defaultVariants: { variant: "default" },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
