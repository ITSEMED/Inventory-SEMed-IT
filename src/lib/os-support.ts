/**
 * สถานะการสนับสนุนของ Windows (ตัดสินจากชื่อ OS + DisplayVersion ที่ Agent รายงาน)
 *
 * ข้อมูลอ้างอิง (Home/Pro): Windows 7/8/8.1 หมดแล้ว · Windows 10 ทุกรุ่นหมด 2025-10-14 ·
 * Windows 11 21H2 / 22H2 / 23H2 หมดแล้ว · 24H2 ขึ้นไปยังอยู่ · Server 2008/2012 หมดแล้ว
 * ⚠️ ไม่นับ ESU (จ่ายเงินต่ออายุ) — ถ้าองค์กรซื้อ ESU ให้ปรับกฎที่นี่ที่เดียว
 * ไม่รู้ชื่อ/รุ่น → "unknown" (ไม่เดาว่าหมด)
 */
export type OsSupport = "eos" | "ok" | "unknown";

const WIN11_EOS_RELEASES = new Set(["21H2", "22H2", "23H2"]);

export function osSupportStatus(osName: string | null | undefined, osRelease?: string | null): OsSupport {
  if (!osName) return "unknown";
  const n = osName.toLowerCase();
  if (/server\s*(2003|2008|2012)/.test(n)) return "eos";
  if (/server/.test(n)) return "ok";
  if (/windows\s*(xp|vista|7|8)\b/.test(n) || /windows\s*8\.1/.test(n) || /windows\s*10/.test(n)) return "eos";
  if (/windows\s*11/.test(n)) {
    if (!osRelease) return "unknown";
    return WIN11_EOS_RELEASES.has(osRelease.trim().toUpperCase()) ? "eos" : "ok";
  }
  return "unknown";
}
