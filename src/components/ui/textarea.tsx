import * as React from "react";
import { cn } from "@/lib/utils";
import { useFieldControl } from "./field";

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, id, ...props }, ref) => {
    const field = useFieldControl(id); // รับ id/aria-describedby จาก <Field> ถ้ามี
    return (
      <textarea
        ref={ref}
        className={cn(
          "flex min-h-[72px] w-full rounded-xl border border-border bg-card/60 px-3 py-2 text-sm text-foreground shadow-sm backdrop-blur-sm transition-[color,box-shadow,border-color] placeholder:text-muted-foreground/70 focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15 focus:shadow-[0_0_20px_-6px_hsl(var(--primary)/0.55)] disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        {...props}
        {...field}
      />
    );
  }
);
Textarea.displayName = "Textarea";

export { Textarea };
