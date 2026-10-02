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

/** ป้ายสิทธิ์ของผู้ใช้ = ชื่อบทบาททั้งหมดที่ผูกไว้ (ADR 0021) */
export function roleLabel(names?: string[] | null): string {
  return names && names.length > 0 ? names.join(" + ") : "ไม่ระบุสิทธิ์";
}

/** สีของ badge สิทธิ์ (Tailwind classes) — ผู้ดูแลระบบสีแบรนด์ · มีบทบาทอื่น violet · ไม่มีบทบาทเทา */
export function roleBadgeClass(isAdmin: boolean, hasRole = true): string {
  if (isAdmin) return "border-primary/30 bg-primary/10 text-primary";
  return hasRole ? "border-violet/30 bg-violet/10 text-violet" : "border-border bg-muted text-muted-foreground";
}
