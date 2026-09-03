import * as React from "react";
import { cn } from "@/lib/utils";
import { useFieldControl } from "./field";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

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
          // ขอบใช้ border-input (4.28:1) ไม่ใช่ border-border (2.07:1) — พื้น card/60 ต่างจากพื้นหน้าแค่
          // 1.02:1 เส้นขอบจึงเป็นสิ่งเดียวที่บอกว่าตรงนี้พิมพ์ได้ ต้องผ่าน WCAG 1.4.11 (3:1)
          // 2569-09-03 — minimal modern pass (ฝั่งสว่างเท่านั้น): border+ring ตอนโฟกัสก็บ่งบอกโฟกัส
          // ชัดเจนพอแล้ว เรืองแสง 20px ตัดออกในโหมดสว่าง (เหลือแค่ dark:) กันช่องกรอกทั้งเว็บดูจัดเกินไป
          "flex h-11 sm:h-9 w-full rounded-xl border border-input bg-card/60 px-3 py-2 text-base sm:text-sm text-foreground shadow-sm backdrop-blur-sm transition-[color,box-shadow,border-color] placeholder:text-muted-foreground focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15 dark:focus:shadow-[0_0_20px_-6px_hsl(var(--primary)/0.55)] disabled:cursor-not-allowed disabled:opacity-50",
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
