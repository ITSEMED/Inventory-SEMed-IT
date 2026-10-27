/** รหัสผูกจอ 6 หลัก (ขึ้นต้น 0 ได้) — rand คืน [0,1) */
export function newPairCode(rand: () => number): string {
  const n = Math.min(999_999, Math.floor(rand() * 1_000_000));
  return String(n).padStart(6, "0");
}

export const PAIR_TTL_MS = 10 * 60_000;

/** หมดอายุเมื่อ now >= expiresAt (ที่ 10:00 นาทีพอดี = หมดแล้ว) */
export function isPairExpired(expiresAt: Date, now: Date): boolean {
  return now.getTime() >= expiresAt.getTime();
}

/**
 * ป้าย "ระบบ" ของทีวีจาก User-Agent ที่จอส่งมาตอนขอรหัส (หน้าต่างเพิ่มจอแสดง "พบทีวีแล้ว · ระบบ …")
 * แอป Android ของเราต่อท้าย "SemedSignageTV/<รุ่น>" · Samsung = Tizen · LG = webOS · ไม่รู้จัก = UA ย่อ
 */
export function systemFromUserAgent(ua: string | null | undefined): string {
  const s = (ua ?? "").trim();
  if (!s) return "ไม่ทราบระบบ";
  const app = /SemedSignageTV\/([\w.]+)/.exec(s);
  if (app) return `Android TV · แอป SEMed Signage ${app[1]}`;
  const tizen = /Tizen[ /]?([\d.]+)?/i.exec(s);
  if (tizen) return `Samsung Tizen${tizen[1] ? ` ${tizen[1]}` : ""} · เบราว์เซอร์`;
  if (/Web0S|webOS/i.test(s)) return "LG webOS · เบราว์เซอร์";
  const android = /Android ([\d.]+)/.exec(s);
  if (android) return `Android ${android[1]}${/; wv\)/.test(s) ? " (WebView)" : " · เบราว์เซอร์"}`;
  if (/Windows NT/.test(s)) return "Windows · เบราว์เซอร์";
  if (/Mac OS X/.test(s)) return "macOS · เบราว์เซอร์";
  if (/Linux/.test(s)) return "Linux · เบราว์เซอร์";
  return s.length > 60 ? `${s.slice(0, 60)}…` : s;
}
