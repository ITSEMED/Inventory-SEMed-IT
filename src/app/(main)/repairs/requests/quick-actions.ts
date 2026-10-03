/**
 * "ทำอะไรต่อ" ของคำร้องแต่ละขั้น — แหล่งเดียวที่การ์ดบนกระดาน แถวในรายการ และหน้ารายละเอียดใช้ร่วมกัน
 * ตัวแรกของแต่ละขั้น = ปุ่มหลัก · การ์ด/แถวแสดงแค่ 2 ตัวแรก (ป้ายสั้น) หน้ารายละเอียดแสดงครบ (ป้ายเต็ม + คำอธิบาย)
 *
 * ไฟล์ธรรมดา (ไม่มี "use client") เพราะหน้ารายละเอียดฝั่ง server ก็อ่านได้
 * ⚠️ สถานะที่ใส่ใน `status` ต้องอยู่ใน editableStatuses ของ workflow นั้น (ดู workflow.tsx) ไม่งั้น server ปฏิเสธ
 */
export type QuickAction = {
  key: string;
  /** take = มอบหมายให้ตัวเอง + ย้ายไปขั้นตรวจสอบ · status = เปลี่ยนสถานะ · ticket = เปิดใบซ่อม · decline = ไม่รับ (ถามเหตุผล) */
  kind: "take" | "status" | "ticket" | "decline";
  status?: string;
  short: string;
  full: string;
  desc: string;
};

const TAKE: QuickAction = { key: "take", kind: "take", short: "รับเรื่อง", full: "รับเรื่องนี้", desc: "มอบหมายให้คุณ แล้วย้ายไปขั้นกำลังตรวจสอบ" };
const DECLINE: QuickAction = { key: "decline", kind: "decline", short: "ไม่รับ", full: "ไม่รับคำร้อง", desc: "ปิดคำร้องพร้อมเหตุผล ผู้แจ้งเห็นในหน้าติดตาม" };
const TICKET: QuickAction = { key: "ticket", kind: "ticket", short: "เปิดใบซ่อม", full: "ต้องรับเครื่องมาซ่อม เปิดใบซ่อม", desc: "เลือกอุปกรณ์ เบิกอะไหล่ และให้ผู้แจ้งเซ็นส่งเครื่อง" };
const st = (status: string, short: string, full: string, desc: string): QuickAction => ({ key: status, kind: "status", status, short, full, desc });

const IT: Record<string, QuickAction[]> = {
  new: [TAKE, DECLINE],
  reviewing: [
    st("closed", "ปิดงาน", "แก้เสร็จแล้ว ปิดงาน", "ผู้แจ้งจะเห็นว่างานเสร็จ นาฬิกา SLA หยุด"),
    TICKET,
    st("waiting_parts", "รออะไหล่", "ต้องรออะไหล่", "หยุดนาฬิกา SLA ระหว่างรอของ"),
  ],
  waiting_parts: [
    st("reviewing", "ของมาแล้ว", "ของมาแล้ว ดำเนินการต่อ", "กลับไปขั้นกำลังตรวจสอบ นาฬิกา SLA เดินต่อ"),
    TICKET,
    st("closed", "ปิดงาน", "ไม่ต้องทำต่อแล้ว ปิดงาน", "ผู้แจ้งจะเห็นว่างานเสร็จ"),
  ],
};
IT.on_hold = IT.reviewing;

const PROGRAMMER: Record<string, QuickAction[]> = {
  new: [TAKE, DECLINE],
  reviewing: [
    st("testing", "ส่งทดสอบ", "แก้เสร็จแล้ว ส่งให้ผู้แจ้งทดสอบ", "ย้ายไปขั้นรอทดสอบ นาฬิกา SLA หยุดระหว่างรอผู้แจ้งยืนยัน"),
    st("closed", "ปิดงาน", "ปิดงานเลย", "ไม่ต้องรอผู้แจ้งยืนยัน"),
  ],
  testing: [
    st("closed", "ปิดงาน", "ผู้แจ้งยืนยันแล้ว ปิดงาน", "ผู้แจ้งจะเห็นว่างานเสร็จ"),
    st("reviewing", "แก้ต่อ", "ยังไม่ผ่าน กลับไปแก้ต่อ", "กลับไปขั้นกำลังแก้ไข นาฬิกา SLA เดินต่อ"),
  ],
};

export function quickActionsFor(workflowKey: "it" | "programmer", status: string): QuickAction[] {
  return (workflowKey === "it" ? IT : PROGRAMMER)[status] ?? [];
}

/** คีย์สีของคอลัมน์ (ACCENT) → ตัวแปรสีของธีม nx */
const STAGE_VAR: Record<string, string> = {
  rose: "var(--nx-crit)", amber: "var(--nx-warn)", violet: "var(--nxr-violet)", sky: "var(--nx-info)",
  emerald: "var(--nx-ok)", neutral: "var(--nx-muted)",
};
export const stageVar = (accent: string | null | undefined) => STAGE_VAR[accent ?? "neutral"] ?? STAGE_VAR.neutral;
