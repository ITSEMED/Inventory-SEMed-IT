/**
 * สร้างไฟล์ iCalendar (.ics) จากรายการในปฏิทินงาน (C5) — pure ไม่มี React/IO
 *
 * ทุกรายการเป็น "ทั้งวัน" (VALUE=DATE) เพราะข้อมูลต้นทางส่วนใหญ่เป็น @db.Date ไม่มีเขตเวลา —
 * ถ้าใส่เวลาจะต้องเดาเขตเวลา แล้วเลื่อนวันผิดในแอปปฏิทินของผู้ใช้ (บั๊กคลาสเดียวกับ Vercel รัน UTC)
 * เวลานัดของช่าง (sortTime) ไปอยู่ใน SUMMARY ที่ label มีเวลานำหน้าอยู่แล้ว
 */
export type IcsEvent = {
  key: string;
  date: string; // ISO — ใช้เฉพาะส่วนวันที่ yyyy-mm-dd
  endDate?: string; // งานช่วงวัน (ยืมอุปกรณ์) — รวมวันสุดท้าย
  label: string;
  href?: string;
  statusLabel?: string;
  detail?: { label: string; value: string }[];
};

const CRLF = "\r\n";

/** เครื่องหมาย backslash, semicolon, comma และขึ้นบรรทัดใหม่ ต้อง escape ตาม RFC 5545 §3.3.11 */
export function icsEscape(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** พับบรรทัดที่ยาวเกิน 75 ไบต์ (UTF-8) — ต่อบรรทัดถัดไปด้วยช่องว่าง 1 ตัว ห้ามตัดกลางตัวอักษร */
export function icsFold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let curBytes = 0;
  let limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (curBytes + b > limit) {
      out.push(cur);
      cur = "";
      curBytes = 0;
      limit = 74; // บรรทัดต่อมีช่องว่างนำหน้า 1 ไบต์
    }
    cur += ch;
    curBytes += b;
  }
  if (cur) out.push(cur);
  return out.join(CRLF + " ");
}

const ymd = (iso: string) => iso.slice(0, 10).replace(/-/g, "");

/** วันถัดไปของ yyyymmdd — DTEND ของงานทั้งวันเป็น exclusive */
function nextDay(compact: string): string {
  const d = new Date(Date.UTC(Number(compact.slice(0, 4)), Number(compact.slice(4, 6)) - 1, Number(compact.slice(6, 8)) + 1));
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

export function buildIcs(events: IcsEvent[], opts: { origin?: string; now?: Date; calName?: string } = {}): string {
  const stamp = (opts.now ?? new Date()).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SEMed Nexus//Calendar//TH",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(opts.calName ?? "ปฏิทินงาน SEMed Nexus")}`,
  ];
  for (const e of events) {
    const start = ymd(e.date);
    const lastDay = e.endDate ? ymd(e.endDate) : start;
    const end = nextDay(lastDay < start ? start : lastDay);
    const desc = [
      e.statusLabel ? `สถานะ: ${e.statusLabel}` : null,
      // รายการกลุ่มของปฏิทิน (ประกัน/ไลเซนส์) ใช้ label "•" เป็นหัวข้อย่อย — ไม่ต้องพิมพ์ "•: ..."
      ...(e.detail ?? []).map((d) => (d.label === "•" ? `• ${d.value}` : `${d.label}: ${d.value}`)),
      e.href && opts.origin ? `เปิดในระบบ: ${opts.origin}${e.href}` : null,
    ]
      .filter(Boolean)
      .join("\n");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${icsEscape(e.key)}@semed-nexus`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${icsEscape(e.label)}`,
    );
    if (desc) lines.push(`DESCRIPTION:${icsEscape(desc)}`);
    if (e.href && opts.origin) lines.push(`URL:${opts.origin}${e.href}`);
    lines.push("TRANSP:TRANSPARENT", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(icsFold).join(CRLF) + CRLF;
}
