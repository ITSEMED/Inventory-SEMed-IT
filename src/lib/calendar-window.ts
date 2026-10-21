import { todayISOInThailand } from "./utils";

/**
 * ช่วงเดือนที่หน้าปฏิทินโหลดข้อมูลจากฐานข้อมูล (นับจากเดือนปัจจุบัน) — แหล่งเดียว
 * หน้าปฏิทินใช้คำนวณ from/to ของ query และ EventCalendar ใช้บอกผู้ใช้เมื่อเลื่อนเลยช่วงนี้
 * (เดิมต่างคนต่างเขียนเลข -2/+3 เอง เลื่อนเกินแล้วขึ้น "0 รายการ" เงียบ ๆ เหมือนไม่มีงาน)
 */
export const CALENDAR_WINDOW = { back: 2, ahead: 3 } as const;

/**
 * ขอบเขตของ query ฝั่ง server ตามปฏิทินไทย: 00:00 น. ไทยของวันที่ 1 ของเดือนแรก ถึง 23:59:59.999 น. ไทยของ
 * วันสุดท้ายของเดือนสุดท้าย — ใช้ได้ทั้งคอลัมน์ timestamp และ @db.Date (เที่ยงคืน UTC ของวันนั้นอยู่ในช่วงเสมอ)
 * เดิมคิดตามเวลาเครื่องและ `to` เป็น 00:00 น. ของวันสุดท้าย → งานในวันสุดท้ายของช่วงตกหล่น และบน UTC เพี้ยนทั้งช่วง
 */
export function calendarWindowRange(now: Date): { from: Date; to: Date } {
  const [y, m] = todayISOInThailand(now).split("-").map(Number); // m = 1..12
  const first = new Date(Date.UTC(y, m - 1 - CALENDAR_WINDOW.back, 1));
  const last = new Date(Date.UTC(y, m + CALENDAR_WINDOW.ahead, 0)); // วันที่ 0 ของเดือนถัดไป = วันสุดท้ายของเดือน
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return {
    from: new Date(`${iso(first)}T00:00:00.000+07:00`),
    to: new Date(`${iso(last)}T23:59:59.999+07:00`),
  };
}

/** เดือนที่ดูอยู่ (ปี, เดือน 0-11) อยู่นอกช่วงที่โหลดไว้ไหม เทียบกับวันนี้ */
export function isOutsideCalendarWindow(viewYear: number, viewMonth: number, now: Date): boolean {
  const diff = (viewYear - now.getFullYear()) * 12 + (viewMonth - now.getMonth());
  return diff < -CALENDAR_WINDOW.back || diff > CALENDAR_WINDOW.ahead;
}
