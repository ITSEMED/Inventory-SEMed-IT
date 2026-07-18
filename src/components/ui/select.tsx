import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFieldControl } from "./field";

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {}

/** Styled native <select>. Pass <option> children. */
const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, children, id, ...props }, ref) => {
    const field = useFieldControl(id); // รับ id/aria-describedby จาก <Field> ถ้ามี
    return (
      <div className="relative">
        <select
          ref={ref}
          className={cn(
            "flex h-9 w-full appearance-none rounded-xl border border-border bg-card px-3 pr-8 py-2 text-sm text-foreground shadow-sm transition-[color,box-shadow,border-color] focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15 focus:shadow-[0_0_20px_-6px_hsl(var(--primary)/0.55)] disabled:cursor-not-allowed disabled:opacity-50 [&>option]:bg-card [&>option]:text-foreground",
            className
          )}
          {...props}
          {...field}
        >
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
      </div>
    );
  }
);
Select.displayName = "Select";

export { Select };
