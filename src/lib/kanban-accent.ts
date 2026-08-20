/**
 * สี/badge ที่ใช้ร่วมกันในบอร์ด kanban ทั้งระบบ (repairs/requests, procurement)
 * เดิมแต่ละบอร์ดมีตารางสีของตัวเอง — procurement ก็อปมาจาก repairs ตอนที่ repairs ยังมีบั๊ก
 * (คีย์ "sky" ชี้ไปคลาส bg-violet ผิด — "รอดำเนินการ" กับ "รอสั่งของ" เลยสีเดียวกัน) แล้ว repairs
 * แก้บั๊กนี้ไปฝ่ายเดียวโดยไม่ได้ sync กลับ ทำให้บอร์ด procurement ยังผิดค้างอยู่จนถูกผู้ใช้แจ้ง 2569-08-20
 * รวมเป็นแหล่งเดียวตรงนี้กันหลุด sync กันอีก
 */

export type KanbanAccent = "neutral" | "amber" | "violet" | "sky" | "emerald" | "rose";

export const ACCENT: Record<KanbanAccent, { bar: string; dot: string; text: string; ring: string; tint: string }> = {
  neutral: { bar: "bg-muted-foreground", dot: "bg-muted-foreground", text: "text-muted-foreground", ring: "ring-border", tint: "border-border bg-muted/40" },
  amber: { bar: "bg-warm", dot: "bg-warm", text: "text-warm", ring: "ring-warm/30", tint: "border-warm/30 bg-warm/10" },
  violet: { bar: "bg-violet", dot: "bg-violet", text: "text-violet", ring: "ring-violet/30", tint: "border-violet/30 bg-violet/10" },
  sky: { bar: "bg-sky", dot: "bg-sky", text: "text-sky", ring: "ring-sky/30", tint: "border-sky/30 bg-sky/10" },
  emerald: { bar: "bg-primary", dot: "bg-primary", text: "text-primary", ring: "ring-primary/30", tint: "border-primary/30 bg-primary/10" },
  rose: { bar: "bg-destructive", dot: "bg-destructive", text: "text-destructive", ring: "ring-destructive/30", tint: "border-destructive/30 bg-destructive/10" },
};

/** สีชิปความเร่งด่วน — ป้ายข้อความเป็นของแต่ละโดเมนเอง (คำไทยไม่เหมือนกันระหว่าง repairs/procurement)
 *  แต่สีต้องชุดเดียวกันทั้งระบบ */
export const PRIORITY_CLASS: Record<"low" | "medium" | "high", string> = {
  low: "border-border-strong/40 bg-muted text-muted-foreground",
  medium: "border-violet/25 bg-violet/10 text-violet",
  high: "border-destructive/30 bg-destructive/10 text-destructive",
};
