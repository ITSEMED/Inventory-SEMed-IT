/**
 * ป้าย + สีของสถานะใบงานช่างเข้าซ่อมบำรุง — แหล่งเดียวของทั้งระบบ
 *
 * อยู่ใน lib/ ไม่ใช่ในคอมโพเนนต์ เพราะทั้ง server component (หน้ารายละเอียด, tracker)
 * และ client component (ฟอร์มแก้ไข) ต้องใช้ — ค่าคงที่ที่ export จากโมดูล "use client"
 * แล้วถูก server component ใช้จะพังตอน build (มี client-boundary.test.ts เฝ้าอยู่)
 */
export const VISIT_STATUS: Record<string, { label: string; cls: string; dot: string }> = {
  open:      { label: "กำลังดำเนินการ", cls: "border-amber-500/30 bg-amber-500/15 text-amber-500", dot: "bg-amber-500" },
  completed: { label: "เสร็จสิ้น",       cls: "border-emerald-500/30 bg-emerald-500/15 text-emerald-500", dot: "bg-emerald-500" },
  cancelled: { label: "ยกเลิก",          cls: "border-red-500/30 bg-red-500/15 text-red-500", dot: "bg-red-500" },
};

export const VISIT_KIND_LABEL: Record<string, string> = { corrective: "ซ่อมเสีย", preventive: "บำรุงรักษา" };
