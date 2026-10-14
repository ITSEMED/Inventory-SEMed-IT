/**
 * ตำแหน่งพนักงานระดับแคมปัส (พิกัดโลกของฉาก: x, ความสูง, z และว่ากำลังมองเห็นอยู่ไหม) — campus-env.ts เขียนทุกเฟรม · ประตูอัตโนมัติของผิวนอก (exterior-real.ts) อ่านไปเปิดเมื่อมีคนเดินเข้าใกล้
 * เก็บแยกไฟล์ให้สองโมดูลไม่ต้อง import กัน
 */
import type { Vehicle } from "../campus-traffic.pure";
/** รถที่วิ่งอยู่เฟรมล่าสุด (พิกัดแคมปัส) แยกตามที่มา: env = รถผ่านซอย กระบะ มอเตอร์ไซค์ส่งเอกสาร (buildCampusEnv) · lots = รถเข้าออกลานจอด (buildCampusProps) — สองส่วนอ่านของกันเพื่อหยุดรอกัน */
export const trafficBoard: { env: Vehicle[]; lots: Vehicle[] } = { env: [], lots: [] };
/** hx, hz = ทิศที่กำลังเดิน (0, 0 = ยืนอยู่) — ใช้ตัดสินว่าคนกำลังจะข้ามทางม้าลายหรือแค่เดินผ่าน */
export const walkerSensor: { n: number; x: number[]; y: number[]; z: number[]; shown: boolean[]; hx: number[]; hz: number[] } = { n: 0, x: [], y: [], z: [], shown: [], hx: [], hz: [] };
