import type { UserRole } from "@prisma/client";

/** คำนำหน้าชื่อ — ไม่นับเป็นอักษรย่อ (เดิม "นาย รัชชานนท์" ได้ "นร" แทน "รส" · เจอที่หน้าคำขอสิทธิ์ 2569-09-29) */
const NAME_TITLES = new Set(["นาย", "นาง", "นางสาว", "น.ส.", "นส.", "ด.ช.", "ด.ญ.", "ดร.", "mr.", "mrs.", "ms.", "miss", "dr."]);
/** สระหน้า (เ แ โ ใ ไ) เขียนก่อนพยัญชนะ — ตัวแรกของ "เสือสิงห์" คือ "เ" ต้องข้ามไปเอา "ส" */
const firstLetter = (word: string) => [...word].find((ch) => !/[เแโใไ]/.test(ch)) ?? word[0];

/** ตัวย่อสำหรับ avatar — ตัวแรกของชื่อ + ตัวแรกของนามสกุล (ข้ามคำนำหน้า) ไม่มีชื่อก็ 2 ตัวแรกของ prefix อีเมล */
export function initials(name?: string | null, email?: string | null): string {
  const n = (name ?? "").trim();
  if (n) {
    const all = n.split(/\s+/).filter(Boolean);
    const parts = all.filter((w) => !NAME_TITLES.has(w.toLowerCase()));
    const use = parts.length > 0 ? parts : all;
    return (firstLetter(use[0]) + (use[1] ? firstLetter(use[1]) : "")).toUpperCase();
  }
  const prefix = (email ?? "").split("@")[0];
  return (prefix.slice(0, 2) || "?").toUpperCase();
}

export function roleLabel(role?: UserRole | null): string {
  switch (role) {
    case "admin": return "ผู้ดูแลระบบ";
    case "staff": return "เจ้าหน้าที่";
    case "viewer": return "ผู้ดูอย่างเดียว";
    default: return "ไม่ระบุสิทธิ์";
  }
}

export function roleDescription(role?: UserRole | null): string {
  switch (role) {
    case "admin": return "เข้าถึงได้ทุกส่วน จัดการผู้ใช้ สำรองข้อมูล และตั้งค่าระบบ";
    case "staff": return "เพิ่ม/แก้ไขข้อมูลอุปกรณ์ เบิก-จ่าย งานซ่อม และรายงานได้";
    case "viewer": return "ดูข้อมูลได้อย่างเดียว แก้ไขไม่ได้";
    default: return "ยังไม่ได้กำหนดสิทธิ์การใช้งานในระบบ";
  }
}

/** สีของ badge สิทธิ์ (Tailwind classes) */
export function roleBadgeClass(role?: UserRole | null): string {
  switch (role) {
    case "admin": return "border-primary/30 bg-primary/10 text-primary";
    case "staff": return "border-violet/30 bg-violet/10 text-violet";
    case "viewer": return "border-warm/30 bg-warm/10 text-warm";
    default: return "border-border bg-muted text-muted-foreground";
  }
}
