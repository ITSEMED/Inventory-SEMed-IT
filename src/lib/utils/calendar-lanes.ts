/**
 * จัด "แถบงานหลายวัน" ลงบรรทัด (lane) ของสัปดาห์หนึ่งในปฏิทิน — pure ไม่มี React/IO
 *
 * งานที่กินหลายวัน (เช่น ยืมอุปกรณ์ 8–13 ต.ค.) วาดเป็นแถบเดียวพาดข้ามช่องวัน แทนป้ายซ้ำทุกวัน
 * แถบของงานเดียวกันต้องอยู่บรรทัดเดียวตลอดทั้งสัปดาห์ และสองแถบที่วันทับกันต้องไม่อยู่บรรทัดเดียวกัน
 * สัปดาห์ถัดไปจัดใหม่อิสระ (แถบที่ข้ามสัปดาห์ถูกตัดที่วันเสาร์แล้วขึ้นต่อวันอาทิตย์)
 */

const MS_PER_DAY = 86400000;

export type LaneInput = { key: string; date: string; endDate?: string; sortTime?: string | null };

export type LaneBar<E> = {
  event: E;
  /** คอลัมน์เริ่ม 0–6 ภายในสัปดาห์ (หลังตัดให้อยู่ในช่วงที่แสดง) */
  col: number;
  /** จำนวนวันที่แถบกินในสัปดาห์นี้ */
  span: number;
  lane: number;
  /** วันเริ่มจริงของงานอยู่ในสัปดาห์นี้ (ปลายซ้ายมน) */
  startsHere: boolean;
  /** วันจบจริงของงานอยู่ในสัปดาห์นี้ (ปลายขวามน) */
  endsHere: boolean;
};

export type WeekLayout<E> = {
  bars: LaneBar<E>[];
  /** จำนวนบรรทัดที่ใช้จริง (ไม่เกิน maxLanes) */
  lanes: number;
  /** ต่อคอลัมน์: งานวันเดียวของวันนั้น เรียงตามเวลา */
  singles: E[][];
  /** ต่อคอลัมน์: จำนวนแถบหลายวันที่ไม่ได้วาดเพราะบรรทัดเต็ม */
  hiddenBars: number[];
};

const dayStart = (iso: string): number => {
  const d = new Date(iso);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** งานนี้กินมากกว่า 1 วันไหม */
export function isMultiDay(e: { date: string; endDate?: string }): boolean {
  return !!e.endDate && dayStart(e.endDate) > dayStart(e.date);
}

/**
 * @param days   เวลาเริ่มวัน (ms) ของ 7 ช่องในสัปดาห์ เรียงอาทิตย์→เสาร์ · null = ช่องนอกเดือนที่ไม่แสดง
 * @param maxLanes บรรทัดสูงสุดที่วาดแถบ — ที่เกินนับเข้า hiddenBars ของทุกวันที่แถบนั้นกิน
 */
export function layoutWeek<E extends LaneInput>(days: (number | null)[], events: E[], maxLanes = 2): WeekLayout<E> {
  const singles: E[][] = days.map(() => []);
  const hiddenBars = days.map(() => 0);
  const shown = days.map((t, i) => (t == null ? -1 : i)).filter((i) => i >= 0);
  if (shown.length === 0) return { bars: [], lanes: 0, singles, hiddenBars };
  const first = shown[0], last = shown[shown.length - 1];
  const tFirst = days[first]!, tLast = days[last]!;

  const multi: { e: E; st: number; en: number }[] = [];
  for (const e of events) {
    const st = dayStart(e.date);
    const en = e.endDate ? Math.max(dayStart(e.endDate), st) : st;
    if (en < tFirst || st > tLast) continue;
    if (en > st) multi.push({ e, st, en });
    else {
      const col = first + Math.round((st - tFirst) / MS_PER_DAY);
      singles[col].push(e);
    }
  }
  for (const list of singles) list.sort((a, b) => (a.sortTime ?? "99:99").localeCompare(b.sortTime ?? "99:99"));

  // เริ่มก่อนมาก่อน · เริ่มวันเดียวกันให้แถบยาวกว่าอยู่บน (ลำดับคงที่ ไม่กระโดดเมื่อข้อมูลชุดเดิม)
  multi.sort((a, b) => a.st - b.st || b.en - a.en || a.e.key.localeCompare(b.e.key));
  const laneEnd: number[] = []; // คอลัมน์สุดท้ายที่แต่ละบรรทัดถูกใช้
  const bars: LaneBar<E>[] = [];
  for (const m of multi) {
    const col = first + Math.max(0, Math.round((m.st - tFirst) / MS_PER_DAY));
    const endCol = first + Math.min(last - first, Math.round((m.en - tFirst) / MS_PER_DAY));
    let lane = laneEnd.findIndex((c) => c < col);
    if (lane === -1) lane = laneEnd.length;
    if (lane >= maxLanes) {
      for (let c = col; c <= endCol; c++) hiddenBars[c]++;
      continue;
    }
    laneEnd[lane] = endCol;
    bars.push({ event: m.e, col, span: endCol - col + 1, lane, startsHere: m.st >= tFirst, endsHere: m.en <= tLast });
  }
  return { bars, lanes: Math.min(laneEnd.length, maxLanes), singles, hiddenBars };
}
