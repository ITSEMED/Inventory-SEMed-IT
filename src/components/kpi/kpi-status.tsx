import { cn } from "@/lib/utils";
import type { KpiStatus, KpiRecordOutcome } from "@/lib/kpi/compute";

/**
 * ป้ายสถานะของงวด KPI — **แหล่งเดียวของสี+ข้อความ** ห้ามเขียนตารางสีคู่ขนานที่อื่น
 *
 * ทุกสถานะมีข้อความกำกับเสมอ ไม่สื่อด้วยสีอย่างเดียว (DESIGN.md §a11y) — และที่สำคัญกว่านั้น
 * ต้องแยก "ยังไม่กรอก" · "คำนวณไม่ได้" · "ยังไม่ถึงงวด" ออกจากกันให้ชัด เพราะทั้งสามอย่าง
 * หน้าตาเหมือนกันหมดถ้าปล่อยว่าง แต่ความหมายคนละเรื่องและต้องทำคนละอย่าง
 */
export const KPI_STATUS_META: Record<
  KpiStatus,
  {
    label: string;
    short: string;
    /** สัญลักษณ์ในช่องตารางภาพรวม — ต้องอ่านออกที่ขนาด 28px และแยกกันได้โดยไม่พึ่งสี
     *  (เคยใช้อักษรไทยตัวแรกของสถานะ แล้ว "ผ่าน" กับ "ไม่ผ่าน" กลายเป็น ผ/ไ ซึ่งแยกไม่ออก) */
    glyph: string;
    className: string;
    dot: string;
  }
> = {
  pass: {
    label: "ถึงเป้า",
    short: "ผ่าน",
    glyph: "✓",
    className: "border-primary/30 bg-primary/10 text-primary",
    dot: "bg-primary",
  },
  fail: {
    label: "ไม่ถึงเป้า",
    short: "ไม่ผ่าน",
    glyph: "✕",
    className: "border-destructive/30 bg-destructive/10 text-destructive",
    dot: "bg-destructive",
  },
  no_target: {
    label: "ไม่ได้ตั้งเป้า",
    short: "บันทึกไว้",
    glyph: "•",
    className: "border-violet/25 bg-violet/10 text-violet",
    dot: "bg-violet",
  },
  annual_target: {
    label: "นับเข้าเป้ารายปี",
    short: "รวมเข้าเป้าปี",
    glyph: "Σ",
    className: "border-sky/30 bg-sky/10 text-sky",
    dot: "bg-sky",
  },
  empty: {
    label: "ยังไม่กรอก",
    short: "ยังไม่กรอก",
    glyph: "!",
    className: "border-warm/30 bg-warm/10 text-warm",
    dot: "bg-warm",
  },
  unavailable: {
    label: "คำนวณไม่ได้",
    short: "ข้อมูลไม่พอ",
    glyph: "?",
    className: "border-border-strong bg-muted text-muted-foreground",
    dot: "bg-muted-foreground",
  },
  not_effective: {
    label: "ไม่ได้บังคับใช้",
    short: "ไม่ใช้",
    glyph: "·",
    className: "border-border bg-transparent text-muted-foreground/60",
    dot: "bg-muted-foreground/30",
  },
  future: {
    label: "ยังไม่ถึงงวด",
    short: "—",
    glyph: "",
    className: "border-border bg-transparent text-muted-foreground/60",
    dot: "bg-muted-foreground/30",
  },
};

/** ป้ายผลของ record หนึ่งแถวในตาราง "ดูรายการ" — สีเป็นแค่ตัวช่วยจัดกลุ่ม ความจริงเต็มอยู่ที่ outcomeLabel */
export const KPI_RECORD_OUTCOME_META: Record<KpiRecordOutcome, { label: string; className: string; dot: string }> = {
  counted: { label: "นับเข้าเป้า", className: "border-primary/30 bg-primary/10 text-primary", dot: "bg-primary" },
  missed: { label: "ไม่ถึงเป้า", className: "border-destructive/30 bg-destructive/10 text-destructive", dot: "bg-destructive" },
  excluded: { label: "ตัดออก/รอผล", className: "border-border-strong bg-muted text-muted-foreground", dot: "bg-muted-foreground" },
};

export function KpiRecordOutcomeBadge({ outcome, label, className }: { outcome: KpiRecordOutcome; label: string; className?: string }) {
  const meta = KPI_RECORD_OUTCOME_META[outcome];
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-2xs font-semibold", meta.className, className)}>
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", meta.dot)} aria-hidden />
      {label}
    </span>
  );
}

export function KpiStatusBadge({ status, className }: { status: KpiStatus; className?: string }) {
  const meta = KPI_STATUS_META[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-2xs font-semibold",
        meta.className,
        className
      )}
    >
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", meta.dot)} aria-hidden />
      {meta.label}
    </span>
  );
}
