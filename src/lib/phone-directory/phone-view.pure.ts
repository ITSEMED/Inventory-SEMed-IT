/**
 * ตรรกะของหน้าทะเบียนเบอร์โทร (/network/phone-directory) ที่ไม่ผูกกับ React/ฐานข้อมูล — มีเทสต์ใน phone-view.pure.test.ts
 * หน้าจอ: app/(main)/network/phone-directory/nx-phone-directory.tsx
 */

export const digitsOf = (s: string) => s.replace(/\D/g, "");

/** เบอร์มือถือ 10 หลักแสดงเป็น 0xx-xxx-xxxx เท่ากันทุกแถว (แสดงผลเท่านั้น ไม่แก้ค่าที่เก็บ) · เบอร์รูปแบบอื่นคืนค่าเดิม */
export function formatPhoneNumber(n: string): string {
  const raw = n.trim();
  if (!/^[\d\s-]+$/.test(raw)) return raw;
  const d = digitsOf(raw);
  return d.length === 10 && d.startsWith("0") ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : raw;
}

/**
 * คำค้นตรงกับแถวหรือไม่ — เทียบข้อความแบบไม่สนตัวพิมพ์ และเทียบเฉพาะตัวเลขของเบอร์เมื่อคำค้นมีตัวเลขตั้งแต่ 3 หลัก
 * (พิมพ์ 0863073585 เจอ 086-307-3585 และกลับกัน)
 */
export function matchesPhoneQuery(query: string, haystack: string, number: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (haystack.toLowerCase().includes(q)) return true;
  const qd = digitsOf(q);
  return qd.length >= 3 && digitsOf(number).includes(qd);
}

/**
 * แยกเบอร์ภายใน (2–4 หลัก) ออกจากข้อความของเบอร์ — "(02-199-2111) 110" = สายนอก 02-199-2111 ต่อ 110
 * เบอร์ที่ไม่ใช่เบอร์ภายใน (เบอร์เต็ม เบอร์ที่มีคำว่า "ต่อ") คืน ext = null
 */
export function parseExtension(n: string): { ext: string | null; prefix: string | null } {
  let prefix: string | null = null;
  const rest = n.replace(/^\s*\(([^)]*)\)\s*/, (_, p: string) => { prefix = p.trim() || null; return ""; }).trim();
  return { ext: /^\d{2,4}$/.test(rest) ? rest : null, prefix };
}

/** ช่วงของแผ่นเบอร์ภายใน: เบอร์ 3 หลักจัดเป็นช่วงละ 10 เบอร์ ("110–119") ที่เหลืออยู่กลุ่ม "เบอร์อื่น" */
export const OTHER_BLOCK = "เบอร์อื่น";
export function extensionBlock(ext: string | null): string {
  return ext && ext.length === 3 ? `${ext.slice(0, 2)}0–${ext.slice(0, 2)}9` : OTHER_BLOCK;
}

/** คีย์เรียงของเบอร์โต๊ะ: เบอร์ภายในเรียงตามค่าตัวเลขก่อน เบอร์อื่นตามหลังเรียงตามข้อความ */
export function deskSortKey(n: string): string {
  const { ext } = parseExtension(n);
  return ext ? ext.padStart(6, "0") : `z${n}`;
}

/** เบอร์ที่มีมากกว่า 1 รายการ (เทียบข้อความตรงตัวเหมือนของเดิม) */
export function duplicateNumbers(numbers: string[]): Set<string> {
  const counts = new Map<string, number>();
  for (const n of numbers) counts.set(n, (counts.get(n) ?? 0) + 1);
  return new Set([...counts].filter(([, c]) => c > 1).map(([n]) => n));
}

/** จัดแถวเป็นช่วงของแผ่นเบอร์ เรียงเบอร์ในช่วงและเรียงช่วงจากน้อยไปมาก ("เบอร์อื่น" อยู่ท้าย) */
export function groupByBlock<T extends { number: string }>(rows: T[]): Array<{ block: string; rows: T[] }> {
  const sorted = [...rows].sort((a, b) => deskSortKey(a.number).localeCompare(deskSortKey(b.number)));
  const groups = new Map<string, T[]>();
  for (const r of sorted) {
    const block = extensionBlock(parseExtension(r.number).ext);
    const list = groups.get(block);
    if (list) list.push(r); else groups.set(block, [r]);
  }
  return [...groups].map(([block, list]) => ({ block, rows: list }))
    .sort((a, b) => (a.block === OTHER_BLOCK ? 1 : b.block === OTHER_BLOCK ? -1 : a.block.localeCompare(b.block)));
}

/** ข้อความวันคงเหลือของวันหมดอายุซิม */
export function daysLeftLabel(days: number): string {
  return days < 0 ? `เลยมาแล้ว ${-days} วัน` : days === 0 ? "หมดอายุวันนี้" : `อีก ${days} วัน`;
}

/** ซิมที่ต้องต่ออายุ: เหลือไม่เกิน 30 วัน หรือเลยกำหนดแล้ว (เกณฑ์เดียวกับกฎธุรกิจข้อ 6) */
/** SIM ใกล้หมด = เหลือไม่เกิน `windowDays` วัน — policy.alertWindows.sim (/settings/policies) */
export const isSimExpiring = (daysLeft: number | null, windowDays: number) => daysLeft != null && daysLeft <= windowDays;
