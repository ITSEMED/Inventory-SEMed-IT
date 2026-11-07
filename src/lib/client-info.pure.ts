/**
 * อุปกรณ์ที่ผู้เข้าชมใช้ — แยกจาก User-Agent ที่เบราว์เซอร์ส่งมา + ตำแหน่งโดยประมาณที่ Vercel แนบมาจาก IP
 * เก็บใน audit_logs.client (เฉพาะแถวหน้าสาธารณะ track_lookup และล็อกอินไม่สำเร็จ login_fail) แสดงที่หน้า /logs
 * pure — ใช้ได้ทั้ง server (ตอนเขียน) client (ตอนแสดง) และเทสต์
 *
 * ข้อจำกัดที่ตั้งใจยอมรับ: บอกรุ่นเครื่องไม่ได้ (Android รุ่นใหม่ส่ง "Android 10; K" เหมือนกันหมด) ·
 * iPad รุ่นใหม่แสดงตัวเป็น Mac จึงตกเป็น "คอมพิวเตอร์" · เมืองมาจาก IP ของผู้ให้บริการเน็ต คลาดได้
 */

export type ClientKind = "android" | "ios" | "ipad" | "pc" | "other";
export type ClientInfo = {
  kind: ClientKind;
  os: string | null;
  browser: string | null;
  /** เปิดจากในแอป เช่น "LINE" "Facebook" */
  inApp: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
};

export const CLIENT_KIND_LABEL: Record<ClientKind, string> = {
  android: "Android", ios: "iPhone", ipad: "iPad", pc: "คอมพิวเตอร์", other: "ไม่ทราบ",
};

/** แยกชนิดเครื่อง ระบบ เบราว์เซอร์ และแอปที่ฝังเบราว์เซอร์ จาก User-Agent */
export function parseUserAgent(ua: string | null | undefined): Pick<ClientInfo, "kind" | "os" | "browser" | "inApp"> {
  const s = ua ?? "";
  if (!s.trim()) return { kind: "other", os: null, browser: null, inApp: null };
  const inApp = /\bLine\//i.test(s) ? "LINE" : /FBAN|FBAV|FB_IAB/.test(s) ? "Facebook" : /Instagram/.test(s) ? "Instagram" : null;
  let kind: ClientKind = "other";
  let os: string | null = null;
  if (/Android/i.test(s)) { kind = "android"; os = "Android"; }
  else if (/iPad/.test(s)) { kind = "ipad"; os = "iPadOS"; }
  else if (/iPhone|iPod/.test(s)) { kind = "ios"; os = "iOS"; }
  else if (/Windows NT/.test(s)) { kind = "pc"; os = "Windows"; }
  else if (/Macintosh|Mac OS X/.test(s)) { kind = "pc"; os = "macOS"; }
  else if (/CrOS/.test(s)) { kind = "pc"; os = "ChromeOS"; }
  else if (/Linux|X11/.test(s)) { kind = "pc"; os = "Linux"; }
  // บอท/สคริปต์ (curl, bot) ไม่นับเป็นเครื่องของคน
  if (/bot|crawler|spider|curl\/|wget|python-requests|node-fetch|axios/i.test(s)) return { kind: "other", os: null, browser: "บอท/สคริปต์", inApp: null };
  // ลำดับสำคัญ: Edge/Opera/Samsung ใส่คำว่า Chrome ด้วย · Chrome บน iOS คือ CriOS · Safari แท้ไม่มี Chrome
  const browser = /Edg(e|A|iOS)?\//.test(s) ? "Edge"
    : /OPR\/|Opera/.test(s) ? "Opera"
    : /SamsungBrowser/.test(s) ? "Samsung Internet"
    : /Firefox|FxiOS/.test(s) ? "Firefox"
    : /Chrome|CriOS/.test(s) ? "Chrome"
    : /Safari/.test(s) ? "Safari"
    : null;
  return { kind, os, browser: inApp ? null : browser, inApp };
}

const SEP = "|";
const clean = (v: string | null | undefined, max: number) => (v ? v.replace(/\|/g, " ").trim().slice(0, max) || null : null);

/** เก็บเป็นข้อความสั้นคั่น "|" (ชนิดขึ้นต้นเสมอ — หน้า /logs กรองด้วย startsWith "android|") ยาวไม่เกิน VarChar(160) */
export function encodeClientInfo(c: ClientInfo): string {
  return [c.kind, clean(c.os, 20), clean(c.browser, 24), clean(c.inApp, 16), clean(c.city, 40), clean(c.region, 10), clean(c.country, 4)]
    .map((v) => v ?? "").join(SEP).slice(0, 160);
}

export function decodeClientInfo(raw: string | null | undefined): ClientInfo | null {
  if (!raw) return null;
  const [kind, os, browser, inApp, city, region, country] = raw.split(SEP);
  const k = (["android", "ios", "ipad", "pc", "other"] as const).find((x) => x === kind) ?? "other";
  const v = (x: string | undefined) => (x ? x : null);
  return { kind: k, os: v(os), browser: v(browser), inApp: v(inApp), city: v(city), region: v(region), country: v(country) };
}

/** ข้อมูลจาก header ของคำขอ — User-Agent + ตำแหน่งที่ Vercel แนบ (x-vercel-ip-city ส่งมาแบบ URL-encoded) */
export function clientInfoFromHeaders(h: { get(name: string): string | null }): ClientInfo {
  const city = h.get("x-vercel-ip-city");
  let cityDecoded: string | null = null;
  try { cityDecoded = city ? decodeURIComponent(city) : null; } catch { cityDecoded = city; }
  return {
    ...parseUserAgent(h.get("user-agent")),
    city: cityDecoded,
    region: h.get("x-vercel-ip-country-region"),
    country: h.get("x-vercel-ip-country"),
  };
}

/** ข้อความสั้นสำหรับแสดง/ส่งออก เช่น "Android · ในแอป LINE · Nonthaburi" */
export function clientInfoLabel(c: ClientInfo): string {
  return [
    c.kind === "pc" && c.os ? `คอมพิวเตอร์ ${c.os}` : CLIENT_KIND_LABEL[c.kind],
    c.inApp ? `ในแอป ${c.inApp}` : c.browser,
    c.city ?? (c.country && c.country !== "TH" ? c.country : null),
  ].filter(Boolean).join(" · ");
}

/** IP สาธารณะของบริษัท — AppSetting `office_public_ips` เก็บเป็น JSON [{ ip, label }] */
export const OFFICE_IPS_KEY = "office_public_ips";
export type OfficeIp = { ip: string; label: string };
export function parseOfficeIps(raw: string | null | undefined): OfficeIp[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v.flatMap((x) => (x && typeof x === "object" && typeof (x as OfficeIp).ip === "string"
      ? [{ ip: (x as OfficeIp).ip.trim(), label: typeof (x as OfficeIp).label === "string" ? (x as OfficeIp).label.trim() : "" }] : []))
      .filter((x) => x.ip);
  } catch { return []; }
}
