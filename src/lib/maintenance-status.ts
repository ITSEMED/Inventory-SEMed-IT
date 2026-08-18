/**
 * ป้าย + สีของสถานะใบงานช่างเข้าซ่อมบำรุง — แหล่งเดียวของทั้งระบบ
 *
 * อยู่ใน lib/ ไม่ใช่ในคอมโพเนนต์ เพราะทั้ง server component (หน้ารายละเอียด, tracker)
 * และ client component (ฟอร์มแก้ไข) ต้องใช้ — ค่าคงที่ที่ export จากโมดูล "use client"
 * แล้วถูก server component ใช้จะพังตอน build (มี client-boundary.test.ts เฝ้าอยู่)
 */
export const VISIT_STATUS: Record<string, { label: string; cls: string; dot: string }> = {
  open:      { label: "กำลังดำเนินการ", cls: "border-warm/30 bg-warm/15 text-warm", dot: "bg-warm" },
  completed: { label: "เสร็จสิ้น",       cls: "border-primary/30 bg-primary/15 text-primary", dot: "bg-primary" },
  cancelled: { label: "ยกเลิก",          cls: "border-border-strong/50 bg-muted text-muted-foreground", dot: "bg-muted-foreground" },
};

export const VISIT_KIND_LABEL: Record<string, string> = { corrective: "ซ่อมเสีย", preventive: "บำรุงรักษา" };
