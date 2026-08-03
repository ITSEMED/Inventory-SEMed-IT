import * as React from "react";
import { cn } from "@/lib/utils";
import { useFieldControl } from "./field";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, id, ...props }, ref) => {
    const field = useFieldControl(id); // รับ id/aria-describedby จาก <Field> ถ้ามี (ไม่มี = no-op)
    return (
      <input
        type={type}
        ref={ref}
        className={cn(
          // text-base (16px) บนมือถือกัน iOS auto-zoom ตอนโฟกัส input, sm:text-sm บนจอใหญ่
          // 44px บนมือถือตามเกณฑ์เป้ากด แล้วหดที่ sm: (จอที่ใช้เมาส์เล็งได้แม่นกว่า)
          "flex h-11 sm:h-9 w-full rounded-xl border border-border bg-card/60 px-3 py-2 text-base sm:text-sm text-foreground shadow-sm backdrop-blur-sm transition-[color,box-shadow,border-color] placeholder:text-muted-foreground/70 focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15 focus:shadow-[0_0_20px_-6px_hsl(var(--primary)/0.55)] disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        {...props}
        {...field}
      />
    );
  }
);
Input.displayName = "Input";

export { Input };
