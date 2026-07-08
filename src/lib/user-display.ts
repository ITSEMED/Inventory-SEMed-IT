import type { UserRole } from "@prisma/client";

/** ตัวย่อสำหรับ avatar — จากชื่อ (2 คำแรก) ไม่มีก็ 2 ตัวแรกของ prefix อีเมล */
export function initials(name?: string | null, email?: string | null): string {
  const n = (name ?? "").trim();
  if (n) {
    const parts = n.split(/\s+/).filter(Boolean);
    return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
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
    case "staff": return "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400";
    case "viewer": return "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400";
    default: return "border-border bg-muted text-muted-foreground";
  }
}
