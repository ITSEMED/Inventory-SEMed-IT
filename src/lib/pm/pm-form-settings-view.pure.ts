/**
 * ตรรกะการแสดงผลของหน้าตั้งค่าแม่แบบใบบันทึกผล PM (/pm/settings) — ไม่แตะ Prisma/React · เทสต์ที่ pm-form-settings-view.pure.test.ts
 *
 * หน้านี้ตั้งค่าครั้งเดียว: เอาไฟล์ PDF ฟอร์มที่อนุมัติแล้วมาวาง แล้วบอกระบบว่าค่าแต่ละตัวพิมพ์ทับตรงไหน
 * คำถามแรกของคนเปิดคือ "ตอนนี้พิมพ์ใบบันทึกผลได้หรือยัง ยังขาดขั้นไหน" → setupSteps()
 * หน้าจอ (components/settings/pm-form-layout-editor.tsx) ห้ามตัดสินสถานะของขั้นเอง
 */

export type StepState = "done" | "now" | "wait";
export type SetupStep = { key: "file" | "place" | "save"; state: StepState; title: string; detail: string };

export function setupSteps(s: {
  hasTemplate: boolean;
  /** ขนาดหน้าแรกของไฟล์ เช่น "A4 แนวตั้ง" — มีเมื่อ hasTemplate */
  pageLabel?: string;
  placed: number;
  total: number;
  /** จำนวนช่องที่บันทึกไว้แล้วในฐานข้อมูล */
  saved: number;
  dirty: boolean;
}): SetupStep[] {
  const file: SetupStep = s.hasTemplate
    ? { key: "file", state: "done", title: "ไฟล์ PDF ต้นฉบับ", detail: `${s.pageLabel ?? "มีไฟล์แล้ว"} · หน้าแรกของไฟล์` }
    : { key: "file", state: "now", title: "ไฟล์ PDF ต้นฉบับ", detail: "ยังไม่ได้อัปโหลด" };
  // ขั้นวางช่อง "เสร็จ" เมื่อมีช่องที่บันทึกไว้แล้วและไม่มีอะไรค้าง — ไม่บังคับว่าต้องวางครบทุกช่อง (ฟอร์มจริงอาจไม่มีที่ให้ทุกค่า)
  const placedAndSaved = s.hasTemplate && s.saved > 0 && !s.dirty;
  const place: SetupStep = {
    key: "place",
    state: !s.hasTemplate ? "wait" : placedAndSaved ? "done" : "now",
    title: "วางช่องข้อมูลบนกระดาษ",
    detail: s.hasTemplate ? `วางแล้ว ${s.placed} จาก ${s.total} ช่อง` : "ทำได้หลังมีไฟล์ต้นฉบับ",
  };
  const save: SetupStep = {
    key: "save",
    state: placedAndSaved ? "done" : s.hasTemplate && s.dirty ? "now" : "wait",
    title: "บันทึก แล้วพิมพ์จากหน้าลงผลได้",
    detail: !s.hasTemplate
      ? "ตอนนี้ปุ่มพิมพ์ใบบันทึกผลยังใช้ไม่ได้"
      : s.dirty ? "มีการแก้ไขที่ยังไม่ได้บันทึก"
      : s.saved > 0 ? "บันทึกแล้ว พิมพ์ได้จากหน้าลงผลของงาน PM" : "ยังไม่ได้วางช่อง ใบที่พิมพ์จะเป็นฟอร์มเปล่า",
  };
  return [file, place, save];
}

/** "A4 แนวตั้ง" / "A4 แนวนอน" / "595 × 842 pt" จากขนาดหน้า (หน่วย pt) */
export function pageSizeLabel(widthPt: number, heightPt: number): string {
  const near = (a: number, b: number) => Math.abs(a - b) <= 2;
  if (near(widthPt, 595) && near(heightPt, 842)) return "A4 แนวตั้ง";
  if (near(widthPt, 842) && near(heightPt, 595)) return "A4 แนวนอน";
  return `${Math.round(widthPt)} × ${Math.round(heightPt)} pt`;
}

/** จำนวนช่องที่ต่างจากที่บันทึกไว้ (เพิ่ม · แก้ · เอาออก) */
export function unsavedCount<T>(current: Record<string, T>, saved: Record<string, T>): number {
  const keys = new Set([...Object.keys(current), ...Object.keys(saved)]);
  let n = 0;
  for (const k of keys) if (JSON.stringify(current[k]) !== JSON.stringify(saved[k])) n++;
  return n;
}

/** ตำแหน่ง y (pt) ของแถวที่ซ้ำ ไม่รวมแถวแรก — ใช้วาดเงาบนกระดาษ · ระยะห่าง 0 = ทับกันหมด ไม่ต้องวาด */
export function ghostRowOffsets(rowCount: number, rowHeight: number): number[] {
  if (rowCount <= 1 || rowHeight <= 0) return [];
  return Array.from({ length: rowCount - 1 }, (_, i) => rowHeight * (i + 1));
}
