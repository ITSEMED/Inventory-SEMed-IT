import type { FlowStepState, FlowTone } from "@/components/ui/flow-tracker";

/**
 * ขั้นตอนของใบงานซ่อม/เคลม — pure ไม่มี React
 *
 * แยกออกมาจาก buildSteps เดิมใน components/repairs/repair-timeline.tsx (ไทม์ไลน์แนวตั้งที่เขียนเอง)
 * เพื่อให้หน้าใบซ่อมใช้ <FlowTracker> ตัวเดียวกับใบยืม/คำขอเบิก/คำร้อง แทนที่จะมี stepper คนละแบบ 4 แบบ
 * ตรรกะการนับขั้นยกมาตรงจากของเดิมทั้งหมด ไม่ได้เปลี่ยนความหมาย
 */

export type RepairTimelineInput = {
  /** repair = ส่งซ่อมภายนอก · claim = เคลม · internal = ทีม IT ซ่อมเอง */
  type: string;
  status: string;
  vendorName?: string | null;
  technicianName?: string | null;
  /** ชื่อผู้เปิดใบ — โชว์ที่ขั้น "เปิดใบงาน" (แทนบรรทัด "เปิดใบงาน … โดย …" ที่เคยซ้ำอยู่ 3 ที่) */
  createdByName?: string | null;
  createdAt: string | Date;
  sentDate?: string | Date | null;
  expectedReturn?: string | Date | null;
  returnedDate?: string | Date | null;
};

export type RepairStep = {
  key: "open" | "sent" | "progress" | "done" | "cancel";
  label: string;
  state: FlowStepState;
  at: Date | null;
  /** true = ค่ามาจากฟิลด์วันที่ล้วน (@db.Date เที่ยงคืน UTC) — ห้ามแสดงเวลา ไม่งั้นได้ 07:00 ปลอม */
  dateOnly: boolean;
  /** ชื่อร้าน/ช่าง ประกอบขั้นนั้น */
  sub: string | null;
};

const asDate = (v: string | Date | null | undefined): Date | null => {
  if (!v) return null;
  const d = typeof v === "string" ? new Date(v) : v;
  return isNaN(d.getTime()) ? null : d;
};

/** ป้ายขั้น "ส่งของออก" ต่างกันตามชนิดใบ — ซ่อมเองไม่ได้ส่งไปไหน */
export function sentStepLabel(type: string): string {
  if (type === "claim") return "ส่งเคลม";
  if (type === "internal") return "เริ่มซ่อม";
  return "ส่งซ่อม";
}

export function buildRepairSteps(t: RepairTimelineInput): RepairStep[] {
  const created = asDate(t.createdAt);

  // ใบที่ยกเลิกมีแค่ 2 ขั้น — แสดงเส้นทาง 4 ขั้นเต็มจะหลอกว่ายังเดินต่อได้
  if (t.status === "cancelled") {
    return [
      { key: "open", label: "เปิดใบงาน", state: "done", at: created, dateOnly: false, sub: t.createdByName ?? null },
      { key: "cancel", label: "ยกเลิกใบงาน", state: "done", at: asDate(t.returnedDate), dateOnly: true, sub: null },
    ];
  }

  const sent = asDate(t.sentDate);
  const returned = asDate(t.returnedDate);
  // ยกมาจากของเดิม: returned=3 · in_progress/waiting_parts=2 · มีวันส่งแล้ว=1 · ที่เหลือ=0
  const reached = t.status === "returned" ? 3 : (t.status === "in_progress" || t.status === "waiting_parts") ? 2 : sent ? 1 : 0;
  const done = t.status === "returned";

  const defs: { key: RepairStep["key"]; label: string; at: Date | null; dateOnly: boolean; sub: string | null }[] = [
    { key: "open", label: "เปิดใบงาน", at: created, dateOnly: false, sub: t.createdByName ?? null },
    { key: "sent", label: sentStepLabel(t.type), at: sent, dateOnly: true, sub: t.vendorName ?? null },
    { key: "progress", label: t.status === "waiting_parts" ? "รออะไหล่" : "กำลังดำเนินการ", at: null, dateOnly: false, sub: t.technicianName ?? null },
    { key: "done", label: "รับคืน / เสร็จสิ้น", at: returned, dateOnly: true, sub: null },
  ];

  return defs.map((d, i) => ({
    ...d,
    state: i < reached ? "done" : i === reached ? (done ? "done" : "active") : "todo",
  }));
}

export function repairTone(status: string): FlowTone {
  if (status === "returned") return "done";
  if (status === "cancelled") return "dead";
  return "pending";
}

export function repairHeadline(t: RepairTimelineInput): string {
  const outward = t.type !== "internal";
  switch (t.status) {
    case "returned": return "รับเครื่องคืนเรียบร้อย — ปิดงานแล้ว";
    case "cancelled": return "ใบงานนี้ถูกยกเลิก — ไม่นับเป็นค่าใช้จ่าย";
    case "in_progress": return outward ? "อยู่ระหว่างซ่อมที่ร้าน" : "ทีม IT กำลังซ่อมอยู่";
    case "waiting_parts": return "ติดรออะไหล่ — สั่งของแล้วรอของมาถึงก่อนซ่อมต่อได้";
    default:
      return t.sentDate
        ? (outward ? "ส่งของออกไปแล้ว — รอร้านตอบกลับ" : "เริ่มงานแล้ว")
        : (outward ? "เปิดใบงานแล้ว — ยังไม่ได้ส่งของออก" : "เปิดใบงานแล้ว — ยังไม่เริ่มซ่อม");
  }
}
