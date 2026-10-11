import { formatDateTime, formatTime } from "@/lib/utils";
import { nasAgeText, nasFreshness, type NasFreshLevel } from "./report-util";

/**
 * เนื้อหาของแถบ "ความสดของข้อมูล" บนหน้า /network/nas (แบบ: docs/mockups/nas-freshness.html) — ฟังก์ชันล้วน สร้างฝั่ง server แล้วส่งลงหน้าจอ
 * ตอบ 2 คำถาม: ข้อมูลที่เห็นเป็นของเมื่อไร · ถ้าไม่สด ติดที่ช่วงไหนของเส้นทาง NAS → ตัวส่ง → เว็บ และต้องไปทำอะไร
 * ระดับและจุดที่ติดมาจาก nasFreshness() (src/lib/nas/report-util.ts) ที่เดียว ห้ามคิดเกณฑ์ชั่วโมงซ้ำที่นี่
 */
export type NasPathState = "ok" | "bad" | "idle";
export type NasFreshnessView = {
  level: NasFreshLevel;
  pill: string;
  /** "ข้อมูลจาก NAS เมื่อ 8 ต.ค. 2569 10:54" */
  when: string;
  /** "3 วันก่อน" */
  age: string | null;
  sub: string;
  steps: Array<{ state: NasPathState; title: string; detail: string }>;
  /** [จุดที่ติด, สิ่งที่ต้องทำ] — null = ไม่มีอะไรต้องแก้ */
  fix: [string, string] | null;
};

const PILL: Record<NasFreshLevel, string> = { fresh: "ข้อมูลสด", late: "ล่าช้า", offline: "ขาดการติดต่อ", never: "ยังไม่มีข้อมูล" };
const HOUR_MS = 3_600_000;

export function buildNasFreshnessView(
  d: { collectedAt: string | null; lastReportAt: string | null; lastCollectorError: string | null; lastMapError: string | null; diskCount: number; volumeCount: number },
  nowMs: number,
): NasFreshnessView {
  const f = nasFreshness(d, nowMs), level = f.level;
  const age = f.ageMs != null ? nasAgeText(f.ageMs) : null;
  const contact = d.lastReportAt ? `ติดต่อมาเมื่อ ${formatDateTime(d.lastReportAt)}${f.forwarderAgeMs != null ? ` (${nasAgeText(f.forwarderAgeMs)})` : ""}` : "ยังไม่เคยติดต่อเข้ามา";
  // ตัวส่งยังติดต่อมาแต่อ่านไฟล์ไม่ได้ ถือว่าติดที่ตัวส่งแม้ข้อมูลยังไม่ถึงเกณฑ์ล่าช้า (รอบถัดไปก็จะไม่ได้ข้อมูลใหม่)
  const stuck = f.stuck ?? (d.lastCollectorError && f.forwarderAlive ? "smb" : null);

  const nasStep: NasFreshnessView["steps"][number] =
    stuck === "nas" ? { state: "bad", title: "NAS เขียนไฟล์สถานะ", detail: `ครั้งล่าสุด ${formatDateTime(d.collectedAt)} — ไม่มีไฟล์ใหม่` }
    : stuck === "smb" ? { state: "idle", title: "NAS เขียนไฟล์สถานะ", detail: "ไม่ทราบ — ตัวส่งอ่านไฟล์ไม่ได้" }
    : stuck === "forwarder" ? { state: "idle", title: "NAS เขียนไฟล์สถานะ", detail: "ไม่ทราบ — ไม่มีเครื่องไปอ่าน" }
    : { state: "ok", title: "NAS เขียนไฟล์สถานะ", detail: `ล่าสุด ${formatDateTime(d.collectedAt)}` };
  const forwarderStep: NasFreshnessView["steps"][number] =
    stuck === "smb" ? { state: "bad", title: "ตัวส่งในวง LAN", detail: `${contact} แต่อ่านโฟลเดอร์แชร์ไม่ได้ (${(d.lastCollectorError ?? "").slice(0, 80)})` }
    : stuck === "forwarder" ? { state: "bad", title: "ตัวส่งในวง LAN", detail: d.lastReportAt ? `เงียบตั้งแต่ ${formatDateTime(d.lastReportAt)}` : "ยังไม่เคยติดต่อเข้ามา" }
    : { state: "ok", title: "ตัวส่งในวง LAN", detail: contact };
  const webStep: NasFreshnessView["steps"][number] =
    d.lastMapError ? { state: "bad", title: "เว็บรับและแปลงข้อมูล", detail: "แปลงรายงานล่าสุดไม่ได้ — หน้านี้แสดงข้อมูลชุดก่อนหน้า" }
    : stuck === "forwarder" ? { state: "idle", title: "เว็บรับและแปลงข้อมูล", detail: "ไม่มีรายงานเข้ามา" }
    : stuck === "smb" ? { state: "ok", title: "เว็บรับและแปลงข้อมูล", detail: "พร้อมรับ" }
    : stuck === "nas" ? { state: "ok", title: "เว็บรับและแปลงข้อมูล", detail: "รับได้ปกติ แต่เป็นไฟล์ชุดเดิม" }
    : { state: "ok", title: "เว็บรับและแปลงข้อมูล", detail: `ดิสก์ ${d.diskCount} ลูก · ${d.volumeCount} วอลุ่ม` };

  const fix: NasFreshnessView["fix"] =
    stuck === "nas" ? ["ติดที่ NAS", "เปิด DSM › Control Panel › Task Scheduler ตรวจว่างานสคริปต์สถานะเปิดใช้และตั้งรอบทุก 1 ชั่วโมง · ถ้ารันแล้วล้ม สาเหตุอยู่ในไฟล์ last-error.txt ในโฟลเดอร์ nas-Status"]
    : stuck === "smb" ? ["ติดที่ตัวส่ง", "ตรวจบัญชีและรหัสผ่านของโฟลเดอร์แชร์ แล้วรัน setup.ps1 ใหม่บนเครื่องตัวส่ง"]
    : stuck === "forwarder" ? ["ติดที่ตัวส่ง", "ตรวจว่าเครื่องตัวส่งเปิดอยู่ และงาน “SEMed NAS Status Forwarder” ใน Task Scheduler ของ Windows ยังทำงาน"]
    : d.lastMapError ? ["ติดที่เว็บ", `${d.lastMapError.slice(0, 200)} — แก้ตัวแปลงแล้วกด “แปลงซ้ำ” ที่แถบจัดการด้านบน`]
    : null;

  const sub =
    level === "never" ? "ยังไม่เคยได้รับข้อมูลที่แปลงได้จาก NAS เครื่องนี้"
    : level === "fresh" ? `รอบถัดไปประมาณ ${formatTime(new Date(new Date(d.collectedAt as string).getTime() + HOUR_MS))} น.`
    : level === "late" ? `ขาดไป ${Math.floor((f.ageMs as number) / HOUR_MS)} รอบ · ปกติข้อมูลเข้าทุก 1 ชั่วโมง`
    : "ตัวเลขทั้งหน้าเป็นของเวลานั้น ไม่ใช่ปัจจุบัน · ปกติข้อมูลเข้าทุก 1 ชั่วโมง";

  return {
    level, pill: PILL[level], age, sub, fix,
    when: d.collectedAt ? `ข้อมูลจาก NAS เมื่อ ${formatDateTime(d.collectedAt)} น.` : "ยังไม่มีข้อมูลจาก NAS",
    steps: [nasStep, forwarderStep, webStep],
  };
}
