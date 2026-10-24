/**
 * คำในช่องเหตุผลของฟอร์มขอสิทธิ์ ที่น่าจะเป็นเรื่องรหัสผ่าน ไม่ใช่คำขอสิทธิ์ — ใช้แค่แสดงข้อความส่งต่อไปแจ้ง IT
 * (PasswordRedirect slim) ไม่บล็อกการส่ง เพราะคำขอสิทธิ์จริงบางใบก็พูดถึงรหัสผ่านได้
 * "ล็อก" ไม่นับ "ล็อกอิน" (คำขอ user ใหม่มักเขียนว่า "ใช้ล็อกอิน…")
 */
export const PASSWORD_HINT_RE = /ลืมรหัส|รีเซ็ต|รีเซต|reset|ล็อ[กค](?!อิน)|locked|เข้า(ระบบ|ใช้งาน|โปรแกรม)?\s?ไม่ได้|password|พาสเวิร์ด|เปลี่ยนรหัส/i;

export function looksLikePasswordIssue(text: string): boolean {
  return PASSWORD_HINT_RE.test(text);
}
