import type { TrackStep } from "./track-frame";

/**
 * ขั้นจากตัวสร้างขั้นของโมดูลอื่น (done / active / todo) → ขั้นของหน้าติดตาม · active = ขั้นที่กำลังรออยู่
 *
 * อยู่ไฟล์ธรรมดา (ไม่มี "use client") เพราะหน้า server เรียกใช้ — ฟังก์ชันที่ export จากไฟล์ "use client"
 * เรียกจากฝั่ง server ไม่ได้ (พังตอนรันจริง tsc ผ่าน) ส่วน track-frame.tsx เป็นไฟล์ client
 */
export function toTrackSteps(steps: { key: string; label: string; state: string; date?: string | null; note?: string }[]): TrackStep[] {
  return steps.map((s) => ({ key: s.key, title: s.label, state: s.state === "done" ? "done" : s.state === "active" ? "now" : "todo", date: s.date, note: s.note }));
}
