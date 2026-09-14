import type { EmployeeOption } from "@/lib/public-form-options";

/**
 * ตัวตนผู้ใช้หน้านี้ที่จำไว้ในเบราว์เซอร์ (localStorage) — ใช้ร่วมกันทั้ง 2 จุดในหน้าเดียวกัน:
 * "คุณคือใคร" (กล่องสนับสนุนไอเดียเดิม, ImprovementIdeaListing) และ "ชื่อผู้เสนอ" (ฟอร์มเสนอไอเดียใหม่,
 * ImprovementIdeaForm) — เดิมแยกกันคนละ useState สนิท ทำให้ผู้ใช้ต้องพิมพ์/เลือกชื่อตัวเองซ้ำ 2 รอบใน
 * หน้าเดียว (ผู้ใช้ทักถามตรงๆ ว่าทำไมมีช่องชื่อทั้งข้างบนข้างล่าง) — ย้ายมาไว้ที่นี่ที่เดียวแทน
 *
 * ความสะดวก ไม่ใช่ความปลอดภัย — server ยืนยัน employeeId จริงจากทะเบียนพนักงานทุกครั้งอยู่ดี ไม่เชื่อ
 * ค่าที่มาจาก localStorage ตรงๆ (ดู api/improvement-ideas/route.ts และ .../[id]/support/route.ts)
 */
const IDEA_IDENTITY_KEY = "improvement-idea-supporter-v1";

export function loadSavedIdeaIdentity(): EmployeeOption | null {
  try {
    const raw = localStorage.getItem(IDEA_IDENTITY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.id === "number" && typeof parsed?.fullName === "string") return parsed;
  } catch {
    /* localStorage อาจถูกบล็อก (private mode) — ไม่มีให้ก็แค่ต้องเลือกใหม่ทุกครั้ง ไม่ใช่ error */
  }
  return null;
}

export function saveIdeaIdentity(emp: EmployeeOption): void {
  try {
    localStorage.setItem(IDEA_IDENTITY_KEY, JSON.stringify(emp));
  } catch {
    /* บันทึกไม่ได้ก็ไม่เป็นไร แค่ต้องเลือกใหม่รอบหน้า */
  }
}
