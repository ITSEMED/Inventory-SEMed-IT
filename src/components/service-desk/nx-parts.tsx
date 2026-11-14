import type { CSSProperties, ReactNode } from "react";
import Link from "@/components/ui/link";

/**
 * ชิ้นส่วนที่หน้า /service-desk-overview ใช้ร่วมกันทั้งสองแท็บ (ธีม nx) — ไฟล์ธรรมดา ไม่ใช่ "use client"
 * ใช้ได้จาก server component ตรง ๆ
 */

/** สีของช่องรับงาน/ขั้นของงาน — คีย์ชุดเดียวกับ ACCENT ของกระดานคำร้อง (ตั้งได้ที่ตั้งค่าประเภทคำร้อง) */
const ACCENT_VAR: Record<string, string> = {
  sky: "var(--nx-info)", amber: "var(--nx-warn)", emerald: "var(--nx-ok)", rose: "var(--nx-crit)",
  violet: "var(--nxsd-violet)", neutral: "var(--nx-muted)",
};
export const accentVar = (key: string | null | undefined) => ACCENT_VAR[key ?? "neutral"] ?? ACCENT_VAR.neutral;
export const cvar = (color: string) => ({ "--c": color }) as CSSProperties;

/** ชื่อย่อของช่องรับงาน — ชื่อเต็ม ("แจ้งปัญหา IT ทั่วไปภายในองค์กร") ยาวเกินช่อง ใช้ชื่อเต็มใน title/aria-label แทน */
const SHORT: Record<string, string> = { it_support: "IT", his: "HIS", crm: "CRM", facility: "รปภ/แม่บ้าน/รถ", design: "กราฟิก" };
export const shortStream = (code: string, name: string) => SHORT[code] ?? name;

/** อายุงานแบบสั้น — เกิน 48 ชม. อ่านเป็นวันง่ายกว่า */
export function fmtAge(hours: number): string {
  if (hours < 1) return "< 1 ชม.";
  if (hours < 48) return `${Math.floor(hours)} ชม.`;
  return `${Math.floor(hours / 24)} วัน`;
}

/**
 * เวลาแบบผสม ("1 วันทำการ 2 ชม. 20 นาที") → ตัวเลขใหญ่เท่ากันทุกตัว หน่วยตัวเล็ก
 * รับข้อความจาก fmtBusinessMinutes ตรง ๆ (ไม่คำนวณเวลาเอง — สูตรอยู่ที่ business-minutes-format ที่เดียว)
 */
export function Duration({ text }: { text: string }): ReactNode {
  const tokens = text.match(/\d+(?:\.\d+)?|[^\d]+/g) ?? [text];
  return (
    <b>
      {tokens.map((t, i) =>
        /^\d/.test(t) ? <i key={i}>{t}</i> : <small key={i}>{t.trim().replace("วันทำการ", "วัน").replace(/^น\.$/, "นาที")}</small>,
      )}
    </b>
  );
}

/** ช่องสรุปของช่องรับงานหนึ่งช่อง — ใช้ทั้งการ์ด "แบ่งตามช่องรับงาน" (เป็นลิงก์) และแถบสรุปของแท็บคำร้อง */
export function ChannelSlot({ href, label, fullName, color, value, unit, line1, line2, line2Tone, go }: {
  href?: string; label: string; fullName: string; color: string; value: number; unit: string;
  line1: string; line2?: string; line2Tone?: "bad" | "warn"; go?: string;
}) {
  const body = (
    <>
      <span className="nm">{label}</span>
      <b>{value.toLocaleString("th-TH")}<small>{unit}</small></b>
      <span className="st">{line1}</span>
      {line2 && <span className={`mt${line2Tone ? ` ${line2Tone}` : ""}`}>{line2}</span>}
      {go && <span className="go">{go}</span>}
    </>
  );
  const cls = `nxsd-ch${value === 0 ? " zero" : ""}`;
  return href
    ? <Link className={cls} href={href} style={cvar(color)} title={fullName} aria-label={`${fullName} ${value} ${unit}`}>{body}</Link>
    : <div className={cls} style={cvar(color)} title={fullName}>{body}</div>;
}
