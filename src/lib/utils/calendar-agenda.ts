/**
 * ตรรกะของ "มุมมองรายการ" ในปฏิทิน — pure ไม่มี React/IO
 *
 * ปัญหาที่แก้: ตารางเดือนคือมุมมองสำหรับ *หาที่ทาง* ไม่ใช่สำหรับ *ลงมือทำ*
 * คำถาม "วันนี้ต้องทำอะไร" ตอบด้วยรายการเรียงตามวันได้ทันที แต่ตารางเดือนบังคับให้กวาดสายตา 42 ช่อง
 *
 * และของเดิม PM ที่เลยมาแล้ววันที่ 3 กับที่นัดไว้วันที่ 28 แสดงผลเหมือนกันเป๊ะ
 */

export type AgendaInput = {
  key: string;
  date: string;
  endDate?: string;
  kind: string;
  label: string;
  href: string;
};

/** เลยกำหนดแล้ว / วันนี้ / ยังไม่ถึง — ต้องมีข้อความหรือไอคอนกำกับด้วย ไม่ใช่สีอย่างเดียว */
export type EventTiming = "overdue" | "today" | "upcoming";

const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const parse = (s: string | undefined): Date | null => {
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
};

export function eventTiming(e: { date: string; endDate?: string }, now: Date): EventTiming {
  const start = parse(e.date);
  if (!start) return "upcoming";
  // งานช่วงวันยึด "วันสุดท้าย" เป็นเส้นตาย — ที่ยังไม่จบไม่ใช่เลยกำหนด มันยังดำเนินอยู่
  const end = parse(e.endDate) ?? start;
  const t = day(now);
  if (day(end) < t) return "overdue";
  if (day(start) <= t) return "today";
  return "upcoming";
}

export type AgendaDay = { day: number; timing: EventTiming; items: AgendaInput[] };

/**
 * จัดกลุ่มตามวันของเดือนที่กำลังดู เรียงเก่า→ใหม่
 *
 * ต่างจากตารางเดือนตรงที่ **งานช่วงหลายวันโผล่ครั้งเดียว** ไม่ใช่ซ้ำทุกวันในช่วง
 * (ตารางต้องวาดทุกช่องเพื่อให้เห็นว่ากินยาวแค่ไหน แต่รายการที่ซ้ำ 5 บรรทัดคือ noise)
 */
export function buildAgenda(events: AgendaInput[], now: Date, year: number, month: number): AgendaDay[] {
  const byDay = new Map<number, AgendaInput[]>();
  const monthStart = new Date(year, month, 1);
  const monthEnd = new Date(year, month + 1, 0);

  for (const e of events) {
    const start = parse(e.date);
    if (!start) continue;
    const end = parse(e.endDate) ?? start;
    if (day(end) < day(monthStart) || day(start) > day(monthEnd)) continue;
    // งานที่เริ่มเดือนก่อนแต่คาบมาถึงเดือนนี้ ต้องไม่หาย — ยึดวันแรกของเดือนที่กำลังดูแทน
    const anchor = day(start) < day(monthStart) ? 1 : start.getDate();
    const arr = byDay.get(anchor) ?? [];
    arr.push(e);
    byDay.set(anchor, arr);
  }

  return [...byDay.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([d, items]) => ({
      day: d,
      // สถานะของกลุ่มยึดตามรายการที่เร่งที่สุดในวันนั้น
      timing: items.some((i) => eventTiming(i, now) === "overdue") ? "overdue" as const
        : items.some((i) => eventTiming(i, now) === "today") ? "today" as const
        : "upcoming" as const,
      items,
    }));
}
