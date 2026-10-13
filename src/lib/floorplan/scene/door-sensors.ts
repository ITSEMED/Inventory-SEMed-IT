/**
 * ตำแหน่งพนักงานระดับแคมปัส (พิกัดโลกของฉาก: x, ความสูง, z และว่ากำลังมองเห็นอยู่ไหม) — campus-env.ts เขียนทุกเฟรม · ประตูอัตโนมัติของผิวนอก (exterior-real.ts) อ่านไปเปิดเมื่อมีคนเดินเข้าใกล้
 * เก็บแยกไฟล์ให้สองโมดูลไม่ต้อง import กัน
 */
export const walkerSensor: { n: number; x: number[]; y: number[]; z: number[]; shown: boolean[] } = { n: 0, x: [], y: [], z: [], shown: [] };
