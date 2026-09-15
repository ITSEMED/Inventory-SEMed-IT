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
          // โฟกัสใช้ hsl(var(--svc)) ไม่ใช่ --primary ตรงๆ — --svc ประกาศไว้ที่ :root เป็น var(--primary)
          // เสมอ (globals.css) หน้าไหนไม่ได้ตั้งสีบริการ (ทุกหน้าในระบบหลังบ้าน) จึงยังได้เขียวเดิมทุก
          // พิกเซล มีแค่หน้าสาธารณะที่ตั้ง --svc ผ่าน serviceCssVars เท่านั้นที่โฟกัสจะเปลี่ยนสีตาม
          // บริการ (2569-09-15 — ผู้ใช้เจอว่าช่องกรอกบน /service ทุกฟอร์มโฟกัสแล้วเขียวเหมือนกันหมด
          // ทั้งที่แต่ละบริการมีสีประจำตัว) ⚠️ ห้ามเขียน hsl(var(--svc,var(--primary))) ที่มี comma ใน
          // arbitrary value — Tailwind v3 ของโปรเจกต์นี้ไม่ generate คลาสแบบนั้นเลย (ดูคอมเมนต์เต็มที่
          // globals.css บรรทัด --svc) ไม่ต้องใส่ fallback เองเพราะ --svc มีค่าเสมอจาก :root อยู่แล้ว
          "flex h-11 sm:h-9 w-full rounded-xl border border-input bg-card/60 px-3 py-2 text-base sm:text-sm text-foreground shadow-sm backdrop-blur-sm transition-[color,box-shadow,border-color] placeholder:text-muted-foreground focus:border-[hsl(var(--svc)/0.4)] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--svc)/0.15)] dark:focus:shadow-[0_0_20px_-6px_hsl(var(--svc)/0.55)] disabled:cursor-not-allowed disabled:opacity-50",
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
