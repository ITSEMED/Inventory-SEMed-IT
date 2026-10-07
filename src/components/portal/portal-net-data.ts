import { NET_CORE_ICON, NET_MAIN } from "@/components/auth/login-network-data";

/**
 * แผนที่โมดูลในบาน Nexus ของหน้าเลือกระบบ ( / ) — แบบที่อนุมัติ docs/mockups/landing-nx-minimal-g.html (2569-10-07)
 * ใช้ร่วมกันสองที่: page.tsx (วาดจุด เส้น ป้าย) และ portal-stage.tsx (สัญญาณวิ่งและเส้นแสง) — ตำแหน่งต้องมาจากที่นี่ที่เดียว
 *
 * ทิศของโมดูลและไอคอนเป็นชุดเดียวกับหน้าเข้าสู่ระบบ (login-network-data.ts) ให้กดจากหน้านี้เข้าหน้า login แล้วภาพต่อเนื่องกัน
 * แต่ตัวเลขไม่เท่ากัน เพราะกล่องรูปของบานนี้แบนกว่ามาก (ราว 516×220px) จึงบีบระยะแนวตั้งลง
 * x/y เป็น % ของกล่อง .nxlp-fig · วัดด้วยสคริปต์แล้วว่าไม่ทับกันที่ 360–1920px ถ้าขยับต้องวัดใหม่
 * ลำดับของ NEXUS_MAIN ต้องตรงกับ NET_MAIN (อุปกรณ์ งานซ่อม งบประมาณ จัดซื้อ) เพราะยืมไอคอนตามลำดับ
 */
export type NexusMain = { x: number; y: number; label: string; icon: string };
export type NexusSub = { x: number; y: number; label: string; /** ลำดับของโมดูลหลักที่ต่ออยู่ */ parent: number; /** ป้ายอยู่ซ้ายของจุด */ lt?: boolean };

const MAIN_POS: [number, number][] = [[26, 28], [73, 27], [82, 66], [57, 74]];

export const NEXUS_MAIN: NexusMain[] = NET_MAIN.map((n, i) => ({ x: MAIN_POS[i][0], y: MAIN_POS[i][1], label: n.label, icon: n.icon }));
export const NEXUS_CORE_ICON = NET_CORE_ICON;

export const NEXUS_SUB: NexusSub[] = [
  { x: 6, y: 14, label: "ยืม-คืน", parent: 0 },
  { x: 5, y: 52, label: "ซอฟต์แวร์", parent: 0 },
  { x: 36, y: 7, label: "เครือข่าย", parent: 0, lt: true },
  { x: 58, y: 7, label: "คำร้อง", parent: 1 },
  { x: 94, y: 12, label: "PM", parent: 1, lt: true },
  { x: 95, y: 42, label: "KPI", parent: 2, lt: true },
  { x: 96, y: 93, label: "โครงการ", parent: 2, lt: true },
  { x: 76, y: 95, label: "คลัง", parent: 3, lt: true },
];
