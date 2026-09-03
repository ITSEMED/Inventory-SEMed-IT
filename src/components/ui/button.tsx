import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { Loader2 } from "lucide-react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium tracking-tight transition-[color,background-color,border-color,box-shadow,filter,opacity] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        // 2569-09-03 — minimal modern pass (ฝั่งสว่างเท่านั้น): ปุ่มหลัก/destructive/outline เดิมมี
        // ไล่เฉด/เรืองแสงเป็นค่าเริ่มต้นเสมอ เข้ากับพื้นดำสนิทของโหมดมืด แต่บนพื้นสว่างดูจัดเกินความจำเป็น
        // โหมดสว่างเปลี่ยนเป็นพื้นทึบสีเดียว ไม่มีเรืองแสง (text-primary-foreground เป็นสีขาวที่วัด
        // คอนทราสต์ไว้แล้วสำหรับบน --primary ทึบโดยเฉพาะ — ดูคอมเมนต์ที่ globals.css) ไล่เฉด/เรืองแสง
        // เดิมย้ายไปหลัง dark: ทั้งหมด โหมดมืดจึงเหมือนเดิมทุกพิกเซล
        default: "bg-primary text-primary-foreground shadow-sm hover:brightness-110 dark:bg-gradient-to-br dark:from-primary dark:to-violet glow-primary-sm",
        destructive: "bg-destructive text-destructive-foreground shadow-sm hover:brightness-110 dark:shadow-[0_0_18px_-6px_hsl(var(--destructive)/0.7)]",
        outline: "border border-input bg-card/50 backdrop-blur-sm hover:border-primary/40 hover:bg-foreground/[0.04] dark:hover:shadow-[0_0_18px_-8px_hsl(var(--primary)/0.6)]",
        secondary: "bg-secondary text-secondary-foreground hover:bg-muted",
        ghost: "hover:bg-foreground/[0.06] hover:text-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        primary: "bg-primary text-primary-foreground font-semibold shadow-sm hover:brightness-110 dark:bg-gradient-to-br dark:from-primary dark:to-violet glow-primary-sm",
      },
      /**
       * ขนาดเป็น mobile-first: จอเล็กได้เป้ากด ≥44px ตามเกณฑ์ แล้วหดลงที่ `sm:` (≥640px)
       * ซึ่งเป็นจอที่ใช้เมาส์เล็งได้แม่นกว่า — แก้ที่นี่ที่เดียวได้ทั้งแอป
       * (เดิม default 36px · sm 32px · icon 36px เตี้ยกว่าเกณฑ์ทุกตัว กดพลาดตลอดบนมือถือ)
       *
       * ที่ไหนส่ง className ความสูงมาเองจะทับค่านี้ (twMerge) — ที่นั่นต้องดูแลเป้ากดเอง
       */
      size: {
        default: "h-11 px-4 py-2 sm:h-9",
        // เดิม h-10 (40px) — ตกหล่นจากการไล่แก้รอบก่อน (default/icon ได้ h-11 แต่ sm หลุด) ยังขาดเกณฑ์
        // 44px มือถืออยู่ 4px — เจอจริงที่ /settings/trash "กู้คืน"/"ลบถาวร" ผ่าน audit sweep
        sm: "h-11 rounded-lg px-3 text-xs sm:h-8",
        lg: "h-12 rounded-xl px-8 sm:h-10",
        icon: "h-11 w-11 sm:h-9 sm:w-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** แสดง spinner นำหน้า + คงป้ายเดิม + กันกดซ้ำ (MUST: loading button คงป้าย ไม่สลับข้อความ) */
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, disabled, children, type, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    // asChild ใช้ Slot ที่รับลูกเดียว — ไม่แทรก spinner (เลี่ยง error); ปุ่มปกติแทรก spinner ได้
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        /**
         * ดีฟอลต์เป็น "button" ไม่ใช่ปล่อยว่าง — <button> ที่ไม่ระบุ type คือ type="submit" ตามสเปก HTML
         * ปุ่มธรรมดาที่บังเอิญไปอยู่ใน <form> จึงกดแล้ว submit ฟอร์มทั้งใบโดยไม่มีใครตั้งใจ
         * เจอของจริงมาแล้ว: ปุ่ม "เปลี่ยน" (เลือกเครื่องใหม่) ใน open-repair-dialog.tsx กดแล้วเปิด
         * ใบซ่อมให้เครื่องเก่าที่กำลังจะทิ้ง เพราะ setState ถูกคิวไว้แต่ submit ยิงในจังหวะเดียวกัน
         * (ผู้ใช้แจ้งทางอ้อมตอนรีวิวมือถือ 2569-08-30 — ตัวนั้นเป็น <button> ดิบ ตัวนี้คือปิดทั้งตระกูล)
         *
         * ตรวจแล้วว่าปลอดภัย: ทุกไฟล์ที่มี <form> คู่กับ <Button> ระบุ type="submit" ให้ปุ่มส่งฟอร์ม
         * ไว้ชัดเจนอยู่แล้วทุกจุด (79 แห่ง) ไม่มีที่ไหนพึ่ง implicit submit เลย
         *
         * ยกเว้น asChild — Slot ส่ง prop ต่อให้ลูกที่อาจเป็น <Link>/<a> ซึ่งไม่มี attribute type
         */
        type={asChild ? type : (type ?? "button")}
        {...props}
      >
        {asChild ? (
          children
        ) : (
          <>
            {loading && <Loader2 className="animate-spin" aria-hidden />}
            {children}
          </>
        )}
      </Comp>
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
