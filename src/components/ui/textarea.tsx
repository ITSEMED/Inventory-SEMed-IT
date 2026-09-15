import * as React from "react";
import { cn } from "@/lib/utils";
import { useFieldControl } from "./field";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, id, onKeyDown, ...props }, ref) => {
    const field = useFieldControl(id); // รับ id/aria-describedby จาก <Field> ถ้ามี
    return (
      <textarea
        ref={ref}
        className={cn(
          // text-base (16px) บนมือถือกัน iOS auto-zoom ตอนโฟกัส input, sm:text-sm บนจอใหญ่
          // 2569-09-03 — minimal modern pass (ฝั่งสว่างเท่านั้น) เหมือน input.tsx: เรืองแสงโฟกัส
          // ตัดออกในโหมดสว่าง (เหลือแค่ dark:) border+ring บอกโฟกัสชัดเจนพออยู่แล้ว
          // hsl(var(--svc)) เหมือน input.tsx — ดูคอมเมนต์เต็มที่นั่น (2569-09-15)
          "flex min-h-[72px] w-full rounded-xl border border-input bg-card/60 px-3 py-2 text-base sm:text-sm text-foreground shadow-sm backdrop-blur-sm transition-[color,box-shadow,border-color] placeholder:text-muted-foreground focus:border-[hsl(var(--svc)/0.4)] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--svc)/0.15)] dark:focus:shadow-[0_0_20px_-6px_hsl(var(--svc)/0.55)] disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        onKeyDown={(e) => {
          // ⌘/Ctrl+Enter ส่งฟอร์ม — Enter เฉยๆ ยังขึ้นบรรทัดใหม่ตามปกติ
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
          onKeyDown?.(e);
        }}
        {...props}
        {...field}
      />
    );
  }
);
Textarea.displayName = "Textarea";

export { Textarea };
