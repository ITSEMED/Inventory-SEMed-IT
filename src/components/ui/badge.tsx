import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold tracking-tight transition-colors focus:outline-none",
  {
    variants: {
      variant: {
        default:     "border-border bg-secondary text-secondary-foreground",
        secondary:   "border-border bg-muted text-muted-foreground",
        destructive: "border-red-500/20 bg-red-500/10 text-red-600 dark:text-red-400",
        outline:     "border-border text-foreground",
        active:      "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
        spare:       "border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-400",
        repair:      "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400",
        retired:     "border-zinc-500/25 bg-zinc-500/10 text-zinc-600 dark:text-zinc-400",
        lost:        "border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-400",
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
