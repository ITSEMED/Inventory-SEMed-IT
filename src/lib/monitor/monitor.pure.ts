/**
 * เฝ้าระวังบริการ + ทะเบียนโดเมน (/network/monitor) — ตรรกะล้วน ไม่แตะฐานข้อมูล ใช้ได้ทั้ง server และ client
 *
 * ภาพรวม (แบบ A "แผงสถานะ + เส้นนับถอยหลัง" — docs/mockups/service-monitor-a.src.html, ผู้ใช้เลือก 2569-11-12):
 * - เครื่องสแกนของโรงพยาบาล (Agent ที่ isNetworkScanner บนสาขา HOSPITAL — ตอนนี้ PC-50-01) ได้รายการบริการ
 *   ในคำตอบ heartbeat (งาน AgentComputers-IpScanPoll ทุก 5 นาที) แล้วตรวจใน process แยก (-Mode monitor)
 *   ส่งผลกลับที่ /api/agent/monitor — ไม่ต้องเพิ่ม cron (Vercel จำกัด 2 ตัว)
 * - ตรวจตลอด 24 ชม. ทุกวัน ตราบที่เครื่องตรวจเปิดอยู่ (ผู้ใช้สั่ง 2569-11-12 — เดิมตรวจแค่ จ.–ส. 08:00–18:00)
 * - ล้มรอบเดียวยังไม่นับว่าล่ม ต้องล้มติดกัน MONITOR_DOWN_AFTER รอบ (กันเน็ตกระตุก) · ช้าไม่แจ้งเตือน
 * - ช่วงที่เครื่องตรวจไม่ส่งผล = "ไม่ได้ตรวจ" ไม่ใช่ล่ม
 */
import { daysUntil } from "@/lib/utils";

export const MONITOR_CHECK_TYPES = ["http", "tcp"] as const;
export type MonitorCheckType = (typeof MONITOR_CHECK_TYPES)[number];
export const MONITOR_CHECK_TYPE_LABEL: Record<MonitorCheckType, string> = {
  http: "เว็บ (HTTP/HTTPS)",
  tcp: "เปิดพอร์ต (TCP)",
};
export type MonitorStatus = "up" | "slow" | "down" | "unknown";
export type MonitorResult = "up" | "slow" | "down";

/** ล้มติดกันกี่รอบจึงนับว่าล่ม (5 นาที × 2 = 10 นาที) */
export const MONITOR_DOWN_AFTER = 2;
export const MONITOR_INTERVAL_MIN = 5;
export const MONITOR_TIMEOUT_MS = 10_000;
export const MONITOR_DEFAULT_SLOW_MS = 3000;
/** ตลอด 24 ชม. ทุกวัน (เวลาไทย) — เครื่องปิดอยู่ช่วงไหน ช่วงนั้นเป็น "ไม่ได้ตรวจ" ไม่ใช่ล่ม */
export const MONITOR_WINDOW = { days: [0, 1, 2, 3, 4, 5, 6] as readonly number[], startHour: 0, endHour: 24 };
/** แถบวันนี้ช่องละ 10 นาที (144 ช่อง) — ช่องละ 5 นาที 288 ช่องเล็กเกินไปบนจอมือถือ · ผลที่แย่ที่สุดในช่องชนะ */
export const MONITOR_SLOT_MIN = 10;
export const MONITOR_SLOTS = ((MONITOR_WINDOW.endHour - MONITOR_WINDOW.startHour) * 60) / MONITOR_SLOT_MIN;
export const MONITOR_WINDOW_LABEL = `ตรวจทุก ${MONITOR_INTERVAL_MIN} นาที ตลอด 24 ชม. (ขณะเครื่องตรวจเปิดอยู่)`;
/** ผลล่าสุดเก่ากว่านี้ = เครื่องตรวจไม่ส่งผล · สถานะ "ล่ม" ที่เก่ากว่านี้ไม่ขึ้นแจ้งเตือน */
export const MONITOR_STALE_MIN = 30;
/** heartbeat มาถี่กว่านี้ ไม่ส่งรายการตรวจซ้ำ (งาน heartbeat ปกติของเครื่องกับงาน poll ทุก 5 นาทีชนกันได้) */
export const MONITOR_MIN_GAP_MS = 4 * 60_000;
/** ผลตรวจดิบเก็บกี่วัน — งานรายวัน (agent-computers/retention.ts) ลบส่วนที่เก่ากว่า */
export const MONITOR_CHECK_RETENTION_DAYS = 35;
/** ใบรับรองอายุไม่เกินนี้ = ออกแบบอัตโนมัติ (Let's Encrypt/Google 90 วัน) ต่ออายุเอง */
export const SHORT_CERT_MAX_DAYS = 100;
/**
 * เกณฑ์เตือนของโดเมน/ใบรับรอง — มาจาก policy (/settings/policies) ไม่ใช่ค่าคงที่แล้ว
 *  domainDays = alertWindows.domain (เข้ารายการเมื่อเหลือไม่เกิน) · certDays = alertWindows.cert
 *  (ใบที่ต่ออายุเองเตือนเมื่อเหลือไม่ถึงนี้ — เหลือน้อยขนาดนั้นแปลว่าต่ออายุเองล้มเหลว)
 */
export type ExpiryThresholds = { domainDays: number; certDays: number };

const TH_OFFSET_MS = 7 * 3600_000;

/** วันในสัปดาห์ (0=อา.) และนาทีของวันตามเวลาไทย — ประเทศไทยไม่มีเวลาออมแสง ใช้ +7 ตายตัวได้ */
export function thClock(ms: number): { dow: number; minutes: number; dayStartMs: number } {
  const t = new Date(ms + TH_OFFSET_MS);
  const minutes = t.getUTCHours() * 60 + t.getUTCMinutes();
  const dayStartMs = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) - TH_OFFSET_MS;
  return { dow: t.getUTCDay(), minutes, dayStartMs };
}

export function inMonitorWindow(ms: number): boolean {
  const { dow, minutes } = thClock(ms);
  return MONITOR_WINDOW.days.includes(dow) && minutes >= MONITOR_WINDOW.startHour * 60 && minutes < MONITOR_WINDOW.endHour * 60;
}

export function classifyResult(ok: boolean, ms: number | null, slowMs: number): MonitorResult {
  if (!ok) return "down";
  return ms != null && ms > slowMs ? "slow" : "up";
}

export type MonitorStateLike = { status: string; failStreak: number; failSince: Date | null };
export type MonitorTransition = {
  status: MonitorStatus; failStreak: number; failSince: Date | null;
  /** สถานะเปลี่ยน → ปิดเหตุชนิดนี้ (ถ้ามี) แล้วเปิดเหตุใหม่ (ถ้ามี) */
  close: "down" | "slow" | null;
  open: { kind: "down" | "slow"; startedAt: Date } | null;
};

/** ผลตรวจรอบใหม่ → สถานะถัดไป ตามกติกาล้มติดกัน */
export function nextMonitorState(prev: MonitorStateLike, raw: MonitorResult, at: Date): MonitorTransition {
  const prevStatus = (["up", "slow", "down"].includes(prev.status) ? prev.status : "unknown") as MonitorStatus;
  let status: MonitorStatus;
  let failStreak = 0;
  let failSince: Date | null = null;
  if (raw === "down") {
    failStreak = prev.failStreak + 1;
    failSince = prev.failSince ?? at;
    status = failStreak >= MONITOR_DOWN_AFTER ? "down" : prevStatus;
  } else {
    status = raw;
  }
  if (status === prevStatus) return { status, failStreak, failSince, close: null, open: null };
  const close = prevStatus === "down" || prevStatus === "slow" ? prevStatus : null;
  const open = status === "down" ? { kind: "down" as const, startedAt: failSince ?? at }
    : status === "slow" ? { kind: "slow" as const, startedAt: at } : null;
  return { status, failStreak, failSince, close, open };
}

/** ช่องของแถบวันนี้: u ปกติ · s ช้า · d ล่ม · x ถึงเวลาแล้วแต่ไม่มีผลตรวจ · "" ยังไม่ถึงเวลา/ไม่ใช่วันตรวจ */
export type StripCell = "u" | "s" | "d" | "x" | "";
const RANK: Record<MonitorResult, number> = { up: 0, slow: 1, down: 2 };
const CELL: Record<MonitorResult, StripCell> = { up: "u", slow: "s", down: "d" };

/** แถบ MONITOR_SLOTS ช่อง (ช่องละ MONITOR_SLOT_MIN นาที) ของวันที่ nowMs อยู่ — เลือกผลที่แย่ที่สุดในช่อง */
export function dayStrip(checks: { atMs: number; result: MonitorResult }[], nowMs: number, sinceMs?: number): StripCell[] {
  const { dow, minutes, dayStartMs } = thClock(nowMs);
  const cells: StripCell[] = new Array(MONITOR_SLOTS).fill("");
  if (!MONITOR_WINDOW.days.includes(dow)) return cells;
  const start = dayStartMs + MONITOR_WINDOW.startHour * 3600_000;
  const best: (MonitorResult | null)[] = new Array(MONITOR_SLOTS).fill(null);
  for (const c of checks) {
    const i = Math.floor((c.atMs - start) / (MONITOR_SLOT_MIN * 60_000));
    if (i < 0 || i >= MONITOR_SLOTS) continue;
    const cur = best[i];
    if (cur == null || RANK[c.result] > RANK[cur]) best[i] = c.result;
  }
  // ช่องที่ "ผ่านมาแล้ว" = จบช่องก่อนเวลานี้ · ช่องปัจจุบันยังไม่มีผลก็ยังไม่นับว่าขาด
  const nowSlot = Math.floor((minutes - MONITOR_WINDOW.startHour * 60) / MONITOR_SLOT_MIN);
  for (let i = 0; i < MONITOR_SLOTS; i++) {
    const r = best[i];
    if (r) cells[i] = CELL[r];
    else if (i < nowSlot && (sinceMs == null || start + (i + 1) * MONITOR_SLOT_MIN * 60_000 > sinceMs)) cells[i] = "x";
  }
  return cells;
}

/** % ใช้ได้ (ไม่ล่ม) และเวลาตอบเฉลี่ยของรอบที่ตอบ — null เมื่อยังไม่มีผลตรวจ */
export function uptimeOf(checks: { result: MonitorResult; ms: number | null }[]): { pct: number | null; avgMs: number | null; n: number } {
  if (!checks.length) return { pct: null, avgMs: null, n: 0 };
  const ok = checks.filter((c) => c.result !== "down");
  const ms = ok.map((c) => c.ms).filter((v): v is number => v != null);
  return {
    pct: (ok.length / checks.length) * 100,
    avgMs: ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : null,
    n: checks.length,
  };
}

export function fmtPct(pct: number | null): string {
  if (pct == null) return "—";
  if (pct >= 99.95) return "100%";
  return `${pct.toFixed(1)}%`;
}

export function fmtMs(ms: number | null): string {
  if (ms == null) return "—";
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} วิ` : `${ms} ms`;
}

// ── เป้าหมาย ─────────────────────────────────────────────────────────────────

/** ชื่อโฮสต์ของเป้าหมาย (URL หรือ host:port) — ตัวพิมพ์เล็ก */
export function targetHost(type: string, target: string): string | null {
  try {
    if (type === "http") return new URL(target).hostname.toLowerCase();
    const i = target.lastIndexOf(":");
    return (i > 0 ? target.slice(0, i) : target).trim().toLowerCase() || null;
  } catch {
    return null;
  }
}

/** เป้าหมายอยู่ในวง LAN (ตรวจได้จากในองค์กรเท่านั้น) หรือบนอินเทอร์เน็ต */
export function isInternalHost(host: string | null): boolean {
  if (!host) return false;
  const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
  }
  return !host.includes(".") || host.endsWith(".local") || host.endsWith(".lan");
}

/** ตรวจเป้าหมายก่อนบันทึก — คืนข้อความผิดพลาด หรือ null */
export function targetError(type: string, target: string): string | null {
  const t = target.trim();
  if (!t) return "กรุณากรอกที่อยู่ที่จะตรวจ";
  if (t.length > 300) return "ที่อยู่ยาวเกิน 300 ตัวอักษร";
  // สคริปต์บนเครื่องตรวจรับเฉพาะ ASCII (PowerShell 5.1) — โดเมนภาษาไทยให้กรอกแบบ xn--
  if (/[^\x21-\x7e]/.test(t)) return "ที่อยู่ต้องเป็นตัวอักษรภาษาอังกฤษ ไม่มีช่องว่าง (โดเมนภาษาไทยให้ใช้แบบ xn--)";
  if (type === "http") {
    let u: URL;
    try { u = new URL(t); } catch { return "ต้องเป็น URL เต็ม เช่น https://example.com"; }
    if (u.protocol !== "http:" && u.protocol !== "https:") return "ต้องขึ้นต้นด้วย http:// หรือ https://";
    if (u.username || u.password) return "ห้ามใส่ชื่อผู้ใช้/รหัสผ่านใน URL";
    return null;
  }
  if (type === "tcp") {
    const i = t.lastIndexOf(":");
    if (i <= 0) return "ต้องอยู่ในรูป host:port เช่น 192.168.1.1:443";
    const port = Number(t.slice(i + 1));
    if (!Number.isInteger(port) || port < 1 || port > 65535) return "พอร์ตต้องเป็นตัวเลข 1–65535";
    if (!/^[a-z0-9.-]+$/i.test(t.slice(0, i))) return "ชื่อเครื่องหรือ IP ไม่ถูกต้อง";
    return null;
  }
  return "ชนิดการตรวจไม่ถูกต้อง";
}

export function isMonitorCheckType(v: string): v is MonitorCheckType {
  return (MONITOR_CHECK_TYPES as readonly string[]).includes(v);
}

export function isPaused(pausedUntil: Date | string | null | undefined, nowMs: number): boolean {
  if (!pausedUntil) return false;
  const t = typeof pausedUntil === "string" ? Date.parse(pausedUntil) : pausedUntil.getTime();
  return t > nowMs;
}

// ── ใบรับรอง / วันหมดอายุ ────────────────────────────────────────────────────

/** อ่านชนิดของใบรับรองจากอายุ: ≤100 วัน = ออกแบบอัตโนมัติ ต่ออายุเอง */
export function certIsAutoRenew(notBefore: Date | string | null, notAfter: Date | string | null): boolean {
  if (!notBefore || !notAfter) return false;
  const a = new Date(notBefore).getTime(), b = new Date(notAfter).getTime();
  return Number.isFinite(a) && Number.isFinite(b) && b - a <= SHORT_CERT_MAX_DAYS * 86400_000;
}

/** ข้อความผลตรวจใบรับรองของ .NET (SslPolicyErrors) → ภาษาไทย · null = ถูกต้อง */
export function sslErrorLabel(errors: string | null | undefined): string | null {
  if (!errors || errors === "None") return null;
  const parts: string[] = [];
  if (errors.includes("RemoteCertificateNameMismatch")) parts.push("ชื่อในใบรับรองไม่ตรงกับที่อยู่");
  if (errors.includes("RemoteCertificateChainErrors")) parts.push("ใบรับรองไม่น่าเชื่อถือ (ออกเอง/หมดอายุ/ขาดใบกลาง)");
  if (errors.includes("RemoteCertificateNotAvailable")) parts.push("ไม่ได้รับใบรับรอง");
  return parts.length ? parts.join(" · ") : errors;
}

export type ExpiryKind = "domain" | "ssl" | "host";
export type ExpiryItem = {
  key: string; kind: ExpiryKind; name: string;
  /** yyyy-mm-dd ตามวันไทย */
  date: string; days: number;
  source: string; sub: string | null;
  /** ใบรับรองที่ต่ออายุเอง — เตือนเฉพาะเมื่อเหลือไม่ถึง certDays */
  auto: boolean;
  /** ควรขึ้นแจ้งเตือนตอนนี้ */
  alert: boolean;
  href: string | null;
  /** id ของแถวต้นทาง (โดเมน/บริการ/สัญญา) */
  refId: number;
};

export type ExpiryDomainIn = { id: number; name: string; expiresAt: Date | string; vendorName: string | null; price: number | null; billingCycle: string | null; registeredAt: Date | string | null; autoRenew: boolean;
  /** ผูกสัญญาแล้ว — ผู้เรียกส่งวันหมด/ราคาของสัญญามาแทน และไม่เตือนซ้ำ (contractExpiring เตือนแล้ว) */
  contractNo?: string | null };
export type ExpiryServiceIn = { id: number; name: string; checkType: string; target: string; sslNotBefore: Date | string | null; sslNotAfter: Date | string | null; sslIssuer: string | null; sslErrors: string | null };
export type ExpiryContractIn = { id: number; contractNo: string; title: string; endDate: Date | string; vendorName: string | null; value: number | null; billingCycle: string | null };

const BILLING_LABEL: Record<string, string> = { yearly: "ปี", annual: "ปี", biennial: "2 ปี", monthly: "เดือน", quarterly: "ไตรมาส" };
export const DOMAIN_BILLING_CYCLES = [["yearly", "รายปี"], ["biennial", "ทุก 2 ปี"], ["other", "อื่น ๆ"]] as const;

export function fmtBaht(v: number | null): string | null {
  if (v == null) return null;
  return `${v.toLocaleString("th-TH", { maximumFractionDigits: 2 })} บาท`;
}
const priceText = (v: number | null, cycle: string | null) => {
  const p = fmtBaht(v);
  if (!p) return null;
  const per = cycle ? BILLING_LABEL[cycle] : null;
  return per ? `${p}/${per}` : p;
};
const ymdTh = (d: Date | string) => {
  const t = new Date(new Date(d).getTime() + TH_OFFSET_MS);
  return t.toISOString().slice(0, 10);
};
/** คอลัมน์ @db.Date (เที่ยงคืน UTC) เป็นวันที่อยู่แล้ว — อ่านตรง ๆ ไม่บวกเวลาไทย */
const ymdDate = (d: Date | string) => new Date(d).toISOString().slice(0, 10);
/** yyyy-mm-dd → "15 ม.ค. 2568" (ปฏิทินไทย ไม่ขึ้นกับเขตเวลาของเครื่องที่รัน) */
export const thDayLabel = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString("th-TH", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

/**
 * รายการวันหมดอายุทั้งหมด (โดเมน · ใบรับรองที่อ่านจากการตรวจจริง · สัญญาโฮสติ้ง/VPS ที่ผูกกับบริการ)
 * ใบรับรองซ้ำโฮสต์ (หลายบริการชี้โฮสต์เดียวกัน) แสดงครั้งเดียว · เรียงตามวันที่เหลือ
 */
export function expiryItems(input: { domains: ExpiryDomainIn[]; services: ExpiryServiceIn[]; contracts: ExpiryContractIn[] }, now: Date, th: ExpiryThresholds): ExpiryItem[] {
  const out: ExpiryItem[] = [];
  for (const d of input.domains) {
    const days = daysUntil(d.expiresAt, now) ?? 0;
    const reg = d.registeredAt ? `จดทะเบียน ${thDayLabel(ymdDate(d.registeredAt))}` : null;
    out.push({
      key: `d${d.id}`, kind: "domain", name: d.name, date: ymdDate(d.expiresAt), days,
      source: [d.vendorName ?? "ยังไม่ระบุผู้รับจด", priceText(d.price, d.billingCycle)].filter(Boolean).join(" · "),
      sub: [d.contractNo ? `สัญญา ${d.contractNo} — แจ้งเตือนจากทะเบียนสัญญา` : null, reg, d.autoRenew ? "ตั้งต่ออายุอัตโนมัติไว้" : null].filter(Boolean).join(" · ") || null,
      auto: false, alert: !d.contractNo && days <= th.domainDays, href: d.contractNo ? `/contracts/${d.contractNo}` : null, refId: d.id,
    });
  }
  const seenHost = new Set<string>();
  for (const s of input.services) {
    if (!s.sslNotAfter) continue;
    const host = targetHost(s.checkType, s.target) ?? s.name;
    if (seenHost.has(host)) continue;
    seenHost.add(host);
    const days = daysUntil(s.sslNotAfter, now) ?? 0;
    const auto = certIsAutoRenew(s.sslNotBefore, s.sslNotAfter);
    const err = sslErrorLabel(s.sslErrors);
    out.push({
      key: `s${s.id}`, kind: "ssl", name: host, date: ymdTh(s.sslNotAfter), days,
      source: `อ่านจากใบรับรองจริง${s.sslIssuer ? ` · ผู้ออก ${s.sslIssuer}` : ""}`,
      sub: err ?? (auto ? `รอบละไม่เกิน ${SHORT_CERT_MAX_DAYS} วัน ต่ออายุเอง — เตือนเมื่อเหลือไม่ถึง ${th.certDays} วัน` : null),
      auto, alert: auto ? days < th.certDays : days <= th.domainDays, href: null, refId: s.id,
    });
  }
  for (const c of input.contracts) {
    const days = daysUntil(c.endDate, now) ?? 0;
    out.push({
      key: `c${c.id}`, kind: "host", name: c.title, date: ymdDate(c.endDate), days,
      source: [c.vendorName, priceText(c.value, c.billingCycle)].filter(Boolean).join(" · ") || "ทะเบียนสัญญา",
      sub: `สัญญา ${c.contractNo} — แจ้งเตือนจากทะเบียนสัญญา`,
      // สัญญาเตือนผ่านหมวด contractExpiring อยู่แล้ว ไม่เตือนซ้ำที่นี่
      auto: false, alert: false, href: `/contracts/${c.contractNo}`, refId: c.id,
    });
  }
  return out.sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
}

// ── แจ้งเตือน ────────────────────────────────────────────────────────────────

export type MonitorAlertItem = { entityId: number; conditionParts: string; name: string; sub: string; href: string; days: number | null };
const HREF = "/network/monitor";

/** หมวด serviceDown — บริการที่ล่มอยู่และผลยังสด (เก่ากว่า MONITOR_STALE_MIN ไม่นับ: เครื่องตรวจปิด/หลุด สถานะค้าง ยืนยันไม่ได้) */
export function buildServiceDownAlerts(
  services: { id: number; name: string; target: string; status: string; statusSince: Date | null; failSince: Date | null; lastCheckedAt: Date | null; lastError: string | null; pausedUntil: Date | null }[],
  nowMs: number,
): MonitorAlertItem[] {
  const out: MonitorAlertItem[] = [];
  for (const s of services) {
    if (s.status !== "down" || isPaused(s.pausedUntil, nowMs) || !s.lastCheckedAt) continue;
    if (nowMs - s.lastCheckedAt.getTime() > MONITOR_STALE_MIN * 60_000) continue;
    const since = s.failSince ?? s.statusSince;
    const mins = since ? Math.max(0, Math.round((nowMs - since.getTime()) / 60_000)) : null;
    out.push({
      entityId: s.id, conditionParts: since ? since.toISOString() : "down",
      name: s.name,
      sub: `ล่ม${mins != null ? `มา ${mins >= 120 ? `${Math.floor(mins / 60)} ชม.` : `${mins} นาที`}` : ""}${s.lastError ? ` · ${s.lastError}` : ""} · ${s.target}`,
      href: HREF, days: null,
    });
  }
  return out;
}

/**
 * หมวด domainExpiring — โดเมน + ใบรับรอง (สัญญาโฮสติ้งไม่รวม: เตือนผ่าน contractExpiring แล้ว)
 * entityId: โดเมน = id ของโดเมน · ใบรับรอง = -id ของบริการ (ติดลบกันชนกัน — หมวดเดียวมี entity ได้ชนิดเดียว)
 */
export function buildDomainExpiryAlerts(items: ExpiryItem[]): MonitorAlertItem[] {
  return items.filter((i) => i.alert && i.kind !== "host").map((i) => ({
    entityId: i.kind === "ssl" ? -i.refId : i.refId,
    conditionParts: `${i.kind}|${i.date}`,
    name: `${i.kind === "ssl" ? "ใบรับรอง SSL" : "โดเมน"} ${i.name}`,
    sub: i.days < 0 ? `หมดอายุไปแล้ว ${-i.days} วัน (${thDayLabel(i.date)})` : i.days === 0 ? `หมดอายุวันนี้` : `หมดอายุใน ${i.days} วัน (${thDayLabel(i.date)})`,
    href: HREF, days: i.days,
  }));
}
