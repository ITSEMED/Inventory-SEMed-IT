/**
 * แปลงอีเมล (createdByEmail ฯลฯ) → ชื่อจริงที่แสดงผลได้ — pure ไม่ import prisma
 * ให้ client component (เช่น ตาราง) import ไปใช้ตรงๆ ได้โดยไม่ลาก DB client ติดไปด้วย
 *
 * ลำดับ fallback ตามแบบที่ดีที่สุดที่มีอยู่แล้วใน src/app/track/[token]/page.tsx:
 * firstName+lastName → fullName → อีเมลดิบ → null
 */
export type NamedUser = {
  email: string | null;
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
};

function nameOfUser(u: NamedUser): string | null {
  const full = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
  if (full) return full;
  const fallback = u.fullName?.trim();
  if (fallback) return fallback;
  return null;
}

/** สร้างแผนที่ email → ชื่อที่ดีที่สุดที่หาได้ (ไม่รวมอีเมลดิบ — ให้ resolveName เป็นคน fallback ตอนอ่าน) */
export function buildNameMap(users: NamedUser[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const u of users) {
    if (!u.email) continue;
    const name = nameOfUser(u);
    if (name) map[u.email] = name;
  }
  return map;
}

/** email → ชื่อที่แสดงผล: เจอในแผนที่ใช้ชื่อ, ไม่เจอ fallback เป็นอีเมลดิบ, ไม่มีอีเมลเลย → null */
export function resolveName(map: Record<string, string>, email: string | null | undefined): string | null {
  if (!email) return null;
  return map[email] ?? email;
}
