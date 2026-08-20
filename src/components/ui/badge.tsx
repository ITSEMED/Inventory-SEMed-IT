import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * แม็ปสีความหมาย (ธีม Verdant Console) — ล็อกจาก Phase 0:
 *   primary (เขียว)    = ปกติ/ใช้งานอยู่ — เขียวเป็นทั้งแบรนด์และ "ปกติ" ตามที่ผู้ใช้เลือก
 *   warm (อำพัน)       = ต้องเฝ้าดู/ใกล้ถึงกำหนด
 *   destructive (แดง)  = วิกฤต/สูญหาย/ลบ
 *   violet (เขียวอมฟ้า) = เป็นกลาง/รอดำเนินการ (สำรอง/ใกล้เข้า) — ไม่ใช่ปกติ ไม่ใช่ปัญหา
 *   muted-foreground   = ปิดใช้งาน/จำหน่ายแล้ว — เจตนาให้จางกว่าทุกสถานะอื่น ไม่ดึงสายตา
 * ⚠️ เขียว primary กับอำพัน warm สว่างใกล้เคียงกันมากในธีมนี้ (ผู้ใช้รับทราบความเสี่ยงนี้แล้วตอนเลือก
 * โทนที่ Phase 0) badge จึงพึ่ง "รูปทรง" ร่วมด้วยเสมอ ไม่ใช่แค่สี — ดูรูปแบบ gradient ที่ต่างกันข้างล่าง */
const badgeVariants = cva(
  // shrink-0 + whitespace-nowrap: ป้ายสถานะเป็น flex item อยู่หลายที่ พอที่ไม่พอมันถูกบีบ
  // จนข้อความขึ้นสองบรรทัดในวงรีแคบ ๆ (เจอที่แถบปุ่มหน้ารายละเอียดอุปกรณ์บนมือถือ)
  "inline-flex shrink-0 items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-semibold tracking-tight transition-colors",
  {
    variants: {
      variant: {
        default:     "border-border bg-secondary text-secondary-foreground",
        secondary:   "border-border bg-muted text-muted-foreground",
        destructive: "border-destructive/25 bg-gradient-to-b from-destructive/15 to-destructive/5 text-destructive shadow-[0_0_10px_-3px_hsl(var(--destructive)/0.6)]",
        outline:     "border-border text-foreground",
        active:      "border-primary/30 bg-gradient-to-b from-primary/18 to-primary/5 text-primary shadow-[0_0_10px_-3px_hsl(var(--primary)/0.55)]",
        spare:       "border-violet/30 bg-gradient-to-b from-violet/18 to-violet/5 text-violet shadow-[0_0_10px_-3px_hsl(var(--violet)/0.55)]",
        repair:      "border-warm/30 bg-gradient-to-b from-warm/18 to-warm/5 text-warm shadow-[0_0_10px_-3px_hsl(var(--warm)/0.5)]",
        retired:     "border-border-strong/60 bg-gradient-to-b from-muted-foreground/12 to-transparent text-muted-foreground border-dashed",
        lost:        "border-destructive/30 bg-gradient-to-b from-destructive/18 to-destructive/5 text-destructive shadow-[0_0_10px_-3px_hsl(var(--destructive)/0.6)]",
        nearExpiry:     "border-warm/30 bg-gradient-to-b from-warm/18 to-warm/5 text-warm shadow-[0_0_10px_-3px_hsl(var(--warm)/0.5)]",
        pendingRenewal: "border-violet/30 bg-gradient-to-b from-violet/18 to-violet/5 text-violet shadow-[0_0_10px_-3px_hsl(var(--violet)/0.55)]",
        expired:        "border-destructive/30 bg-gradient-to-b from-destructive/18 to-destructive/5 text-destructive shadow-[0_0_10px_-3px_hsl(var(--destructive)/0.6)]",
        cancelled:      "border-border-strong/60 bg-gradient-to-b from-muted-foreground/12 to-transparent text-muted-foreground border-dashed",
        // "ต้องตรวจสอบ" ทั่วไป (เช่น ข้อมูลซ้ำ) — เจตนาแยกจาก "repair" (สถานะซ่อมอุปกรณ์) แม้สีเดียวกัน
        // เพื่อไม่ให้ป้ายเตือนข้อมูลถูกอ่านผิดว่าอุปกรณ์เสีย
        duplicate:      "border-warm/30 bg-gradient-to-b from-warm/18 to-warm/5 text-warm shadow-[0_0_10px_-3px_hsl(var(--warm)/0.5)]",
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
