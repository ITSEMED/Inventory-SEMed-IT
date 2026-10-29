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

const TAKE: QuickAction = { key: "take", kind: "take", short: "รับเรื่อง", full: "รับเรื่อง", desc: "ตั้งคุณเป็นผู้รับผิดชอบ แล้วย้ายไปขั้นกำลังตรวจสอบ" };
const DECLINE: QuickAction = { key: "decline", kind: "decline", short: "ไม่รับ", full: "ไม่รับคำร้อง", desc: "ใช้เมื่อซ้ำหรืออยู่นอกขอบเขตงาน ระบบจะถามเหตุผลและแจ้งผู้แจ้ง" };
const TICKET: QuickAction = { key: "ticket", kind: "ticket", short: "เปิดใบซ่อม", full: "เปิดใบซ่อม", desc: "ใช้เมื่อต้องรับเครื่องมาซ่อมหรือส่งร้าน ระบบจะถามอุปกรณ์และให้ผู้แจ้งเซ็นส่งเครื่อง" };
const st = (status: string, short: string, full: string, desc: string): QuickAction => ({ key: status, kind: "status", status, short, full, desc });

const IT: Record<string, QuickAction[]> = {
  new: [TAKE, DECLINE],
  reviewing: [
    st("closed", "ปิดงาน", "ปิดงาน", "ใช้เมื่อแก้เสร็จแล้ว ผู้แจ้งจะเห็นว่างานเสร็จ เวลา SLA หยุดนับ"),
    TICKET,
    // ตำแหน่งที่ 3 โดยตั้งใจ — การ์ดบนกระดานแสดงแค่ 2 ตัวแรก (ปิดงาน/เปิดใบซ่อม) ให้คงเดิม (mockup it-testing-stage)
    st("testing", "ส่งทดสอบ", "ส่งให้ผู้แจ้งทดสอบ", "ใช้เมื่อแก้แล้วแต่อยากให้ผู้แจ้งลองใช้ก่อน เวลา SLA หยุดนับระหว่างรอ"),
    st("waiting_parts", "รออะไหล่", "รออะไหล่", "ใช้เมื่อสั่งของแล้วต้องรอ เวลา SLA หยุดนับระหว่างรอ"),
  ],
  testing: [
    st("closed", "ปิดงาน", "ปิดงาน", "ใช้เมื่อผู้แจ้งยืนยันว่าใช้งานได้แล้ว"),
    st("reviewing", "แก้ต่อ", "กลับไปแก้ต่อ", "ใช้เมื่อผู้แจ้งทดสอบแล้วยังไม่ผ่าน เวลา SLA เริ่มนับต่อ"),
  ],
  waiting_parts: [
    st("reviewing", "ของมาแล้ว", "อะไหล่มาถึงแล้ว", "ย้ายกลับไปขั้นกำลังตรวจสอบ เวลา SLA เริ่มนับต่อ"),
    TICKET,
    st("closed", "ปิดงาน", "ปิดงาน", "ใช้เมื่อไม่ต้องทำต่อแล้ว ผู้แจ้งจะเห็นว่างานเสร็จ"),
  ],
};
IT.on_hold = IT.reviewing;

const PROGRAMMER: Record<string, QuickAction[]> = {
  new: [TAKE, DECLINE],
  reviewing: [
    st("testing", "ส่งทดสอบ", "ส่งให้ผู้แจ้งทดสอบ", "ใช้เมื่อแก้เสร็จแล้ว รอผู้แจ้งยืนยัน เวลา SLA หยุดนับระหว่างรอ"),
    st("closed", "ปิดงาน", "ปิดงาน", "ใช้เมื่อไม่ต้องรอผู้แจ้งยืนยัน"),
  ],
  testing: [
    st("closed", "ปิดงาน", "ปิดงาน", "ใช้เมื่อผู้แจ้งยืนยันว่าใช้งานได้แล้ว"),
    st("reviewing", "แก้ต่อ", "กลับไปแก้ต่อ", "ใช้เมื่อผู้แจ้งทดสอบแล้วยังไม่ผ่าน เวลา SLA เริ่มนับต่อ"),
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
