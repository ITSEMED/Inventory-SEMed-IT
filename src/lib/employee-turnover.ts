/**
 * สูตรกลาง "คนเข้า-คนออก" ต่อแผนก — ใช้ที่หน้า /settings/employees/dashboard เท่านั้นตอนนี้
 * (การ์ดสรุป + กราฟเทียบแผนก + stat tile ต้องเรียกฟังก์ชันเดียวกันนี้เสมอ ห้ามคำนวณซ้ำเอง)
 *
 * ข้อมูลต้นทาง: Employee.hireDate / Employee.resignDate (ทั้งคู่ nullable — เพิ่งเปิดใช้ 2569-09-01
 * ข้อมูลเก่าจะค่อยๆ ถูกกรอกย้อนหลัง ไม่ backfill อัตโนมัติ) hireDate เป็น null แปลว่า "ยังไม่ระบุ"
 * ไม่ใช่ "ไม่เคยเข้างาน" — จึงไม่นับเป็น "เข้าใหม่" แต่ยังนับเป็นหัวคนที่มีอยู่ก่อนช่วงเวลาเสมอ
 * (สมมติฐานที่ปลอดภัยกว่า: คนที่ไม่รู้วันเข้า มักเป็นคนเก่าที่ import มาตั้งแต่ต้น ไม่ใช่คนเพิ่งเข้าใหม่)
 */

export type TurnoverPerson = {
  isActive: boolean;
  hireDate: string | null;   // yyyy-mm-dd
  resignDate: string | null; // yyyy-mm-dd
};

/** ช่วงเวลาแบบ inclusive ทั้งสองปลาย เทียบแบบวันที่ล้วน (ไม่มีเวลา) */
export type TurnoverRange = { from: Date; to: Date };

export type DeptTurnover = {
  joined: number;
  left: number;
  net: number;
  /** คนที่ isActive=true ตอนนี้ (ไม่ขึ้นกับช่วงเวลาที่เลือก) */
  headcountNow: number;
  /** ฐานคิด % — คนที่ "มีอยู่แล้ว" ก่อนวันเริ่มต้นช่วง และยังไม่พ้นสภาพก่อนวันเริ่มต้นช่วง */
  headcountAtStart: number;
  joinedPct: number;
  leftPct: number;
  /** จำนวนคนในกลุ่มที่ยังไม่ระบุวันเริ่มงานเลย — ใช้เตือนว่าตัวเลขข้างต้นอาจต่ำกว่าความจริง */
  unknownHireDate: number;
  /** คนที่พ้นสภาพแล้วแต่ไม่มีวันพ้นสภาพบันทึกไว้ — นับ "ออก" ของเขาไม่ได้เลยไม่ว่าช่วงไหน */
  unknownResignDate: number;
};

function toDateOnly(iso: string | null): Date | null {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

function inRange(date: Date | null, range: TurnoverRange): boolean {
  if (!date) return false;
  return date.getTime() >= range.from.getTime() && date.getTime() <= range.to.getTime();
}

export function deptTurnover(people: TurnoverPerson[], range: TurnoverRange): DeptTurnover {
  let joined = 0, left = 0, headcountNow = 0, headcountAtStart = 0;
  let unknownHireDate = 0, unknownResignDate = 0;
  for (const p of people) {
    const hire = toDateOnly(p.hireDate);
    const resign = toDateOnly(p.resignDate);
    if (p.isActive) headcountNow++;
    if (!p.hireDate) unknownHireDate++;
    if (!p.isActive && !p.resignDate) unknownResignDate++;
    if (inRange(hire, range)) joined++;
    if (inRange(resign, range)) left++;
    // "มีอยู่ก่อนช่วง" = ไม่รู้วันเข้า (สมมติว่าเข้ามานานแล้ว) หรือวันเข้าอยู่ก่อน range.from จริง
    const existedBeforeStart = !hire || hire.getTime() < range.from.getTime();
    // ออกไปก่อนช่วงนี้แล้ว = มีวันพ้นสภาพจริงและอยู่ก่อน range.from — หรือ "พ้นสภาพแล้วแต่ไม่รู้วันไหน"
    // ซึ่งแปลว่าออกไปก่อนที่ระบบจะเริ่มเก็บวันพ้นสภาพ (2569-09-01) จึงอยู่ก่อนทุกช่วงที่เลือกดูได้เสมอ
    // ถ้านับคนกลุ่มนี้เข้าฐานด้วย ตัวหารจะพองจนอัตราออกต่ำกว่าความจริง
    const resignedBeforeStart = resign
      ? resign.getTime() < range.from.getTime()
      : !p.isActive;
    if (existedBeforeStart && !resignedBeforeStart) headcountAtStart++;
  }
  const joinedPct = headcountAtStart > 0 ? (joined / headcountAtStart) * 100 : 0;
  const leftPct = headcountAtStart > 0 ? (left / headcountAtStart) * 100 : 0;
  return {
    joined, left, net: joined - left, headcountNow, headcountAtStart,
    joinedPct, leftPct, unknownHireDate, unknownResignDate,
  };
}

export type TurnoverPreset = "3m" | "6m" | "12m" | "fiscal";

export const TURNOVER_PRESET_LABEL: Record<TurnoverPreset, string> = {
  "3m": "3 เดือน",
  "6m": "6 เดือน",
  "12m": "12 เดือน",
  fiscal: "ปีงบปัจจุบัน",
};

/** ปีงบไทยขึ้นปีใหม่ 1 ต.ค. — สอดคล้องกับ currentFiscalYearBE() ใน src/lib/utils.ts */
export function turnoverRangeForPreset(preset: TurnoverPreset, now: Date = new Date()): TurnoverRange {
  const to = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  if (preset === "fiscal") {
    const fiscalStartGregYear = now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1;
    const from = new Date(Date.UTC(fiscalStartGregYear, 9, 1));
    return { from, to };
  }
  const monthsBack = preset === "3m" ? 3 : preset === "6m" ? 6 : 12;
  // หนีบวันให้ไม่เกินวันสุดท้ายของเดือนปลายทางก่อน — ไม่งั้น Date.UTC จะทดวันล้นไปเดือนถัดไปเอง
  // (31 พ.ค. ย้อน 3 เดือน → "31 ก.พ." → 3 มี.ค.) ทำให้ช่วงสั้นกว่าที่ระบุ คนที่เข้า/ออก 1-2 มี.ค. หลุดหาย
  const targetYear = now.getFullYear();
  const targetMonth = now.getMonth() - monthsBack;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const from = new Date(Date.UTC(targetYear, targetMonth, Math.min(now.getDate(), lastDayOfTargetMonth)));
  return { from, to };
}
