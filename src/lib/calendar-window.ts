/**
 * ช่วงเดือนที่หน้าปฏิทินโหลดข้อมูลจากฐานข้อมูล (นับจากเดือนปัจจุบัน) — แหล่งเดียว
 * หน้าปฏิทินใช้คำนวณ from/to ของ query และ EventCalendar ใช้บอกผู้ใช้เมื่อเลื่อนเลยช่วงนี้
 * (เดิมต่างคนต่างเขียนเลข -2/+3 เอง เลื่อนเกินแล้วขึ้น "0 รายการ" เงียบ ๆ เหมือนไม่มีงาน)
 */
export const CALENDAR_WINDOW = { back: 2, ahead: 3 } as const;

export function calendarWindowRange(now: Date): { from: Date; to: Date } {
  return {
    from: new Date(now.getFullYear(), now.getMonth() - CALENDAR_WINDOW.back, 1),
    to: new Date(now.getFullYear(), now.getMonth() + CALENDAR_WINDOW.ahead + 1, 0),
  };
}

/** เดือนที่ดูอยู่ (ปี, เดือน 0-11) อยู่นอกช่วงที่โหลดไว้ไหม เทียบกับวันนี้ */
export function isOutsideCalendarWindow(viewYear: number, viewMonth: number, now: Date): boolean {
  const diff = (viewYear - now.getFullYear()) * 12 + (viewMonth - now.getMonth());
  return diff < -CALENDAR_WINDOW.back || diff > CALENDAR_WINDOW.ahead;
}
