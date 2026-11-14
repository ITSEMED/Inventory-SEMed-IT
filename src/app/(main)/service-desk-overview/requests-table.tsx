import Link from "@/components/ui/link";
import { formatDate } from "@/lib/utils";
import { PRIORITY_META } from "@/app/(main)/repairs/requests/shared";
import { fmtBusinessMinutes } from "@/lib/service-desk-report";
import type { RequestsTabData } from "@/lib/service-desk-overview";
import { isProgrammerStream } from "@/lib/programmer-workflow";
import { accentVar, ChannelSlot, cvar, shortStream } from "@/components/service-desk/nx-parts";
import { ExcelExportButton } from "./excel-export-button";

type Sla = { pct: number | null; ontime: number | null; total: number | null; waiting: number };

/** % SLA เป็นข้อความ — "—" เมื่อยังไม่มีข้อมูล (ห้ามแสดง 0%) หรือ "รอผล N" กำกับต่อท้ายเมื่อมี */
function slaText(sla: Sla): string {
  if (sla.pct == null || sla.total == null) return "—";
  const base = `${Math.round(sla.pct)}% (${sla.ontime}/${sla.total})`;
  return sla.waiting > 0 ? `${base} · รอผล ${sla.waiting}` : base;
}

const PRIORITY_VAR: Record<string, string> = { high: "var(--nx-crit)", medium: "var(--nx-warn)", low: "var(--nx-muted)" };

/** สีของผลตัดสิน SLA — ดูจากข้อความที่ service-desk-report สร้าง (ภายใน / รอผล / เกิน) มีข้อความกำกับเสมอ ไม่พึ่งสีอย่างเดียว */
function slaTone(label: string): string {
  if (label.includes("ภายใน")) return "var(--nx-ok)";
  if (label.startsWith("รอผล")) return "var(--nx-info)";
  if (label.includes("เกิน")) return "var(--nx-crit)";
  return "var(--nx-muted)";
}
/** ข้อความสั้นในตาราง — ส่วนขยายหลัง " — " ไปอยู่ใน title */
const slaShort = (label: string) => label.split(" — ")[0].replace("เสร็จภายใน SLA", "ภายใน SLA");

/**
 * แท็บ "คำร้องทั้งหมด" — ตารางรวมทุกช่องรับงาน (IT/HIS/CRM/งานกราฟิก) ที่ "แจ้งเข้ามา" ในช่วงเวลาที่เลือก
 * (ฐานเดียวกับ KPI — ดู docs/adr/0015) เซิร์ฟเวอร์คอมโพเนนต์ล้วน ตัวกรองช่องรับงานทำผ่าน query param
 * (?streamFilter=) ไม่ใช้ client state เพื่อไม่ต้อง serialize Date ข้าม server/client boundary
 * ธีม nx: จอคอมเป็นตารางเส้นบาง · จอแคบ (≤860px) แถวละการ์ด แตะได้ทั้งใบ (ลิงก์เลขที่ขยายคลุมทั้งแถว)
 */
export function AllRequestsTable({ data, streamFilter, query, rangeLabel, perDay }: {
  data: RequestsTabData;
  /** นาทีทำการต่อวันจากค่าตั้งจริง (ServiceDeskOverview.minutesPerDay) */
  perDay: number;
  streamFilter: string | null;
  /** query string ของช่วงเวลา (period/from/to) ที่ต้องคงไว้ตอนกดกรอง — ขึ้นต้นด้วย & เสมอถ้าไม่ว่าง */
  query: string;
  rangeLabel: string;
}) {
  const rows = streamFilter ? data.rows.filter((r) => r.streamCode === streamFilter) : data.rows;
  const hasProgrammer = data.streams.some((s) => isProgrammerStream(s.code));
  const countOf = (code: string) => data.rows.filter((r) => r.streamCode === code).length;
  const filters = [
    { code: null as string | null, label: "ทั้งหมด", count: data.rows.length },
    ...data.streams.map((s) => ({ code: s.code as string | null, label: shortStream(s.code, s.name), count: countOf(s.code) })),
    { code: "design" as string | null, label: "กราฟิก", count: countOf("design") },
  ];

  return (
    <div className="nxsd-stack">
      {/* ---------- สรุปต่อช่องรับงาน ---------- */}
      <section className="nx-card" aria-labelledby="sdo-sum">
        <div className="nxsd-hd"><h2 id="sdo-sum">สรุปตามช่องรับงาน</h2><span>{rangeLabel}</span></div>
        <div className="nxsd-chan">
          {data.streams.map((s) => (
            <ChannelSlot key={s.code} label={shortStream(s.code, s.name)} fullName={s.name} color={accentVar(s.accent)}
              value={s.intake} unit="รับเข้า" line1={`จบแล้ว ${s.finished} · ค้างตอนนี้ ${s.openNow}`} line2={`ทัน SLA ${slaText(s.sla)}`} />
          ))}
          <ChannelSlot label="กราฟิก" fullName="งานกราฟิก" color={accentVar("violet")} value={data.design.intake} unit="รับเข้า"
            line1={`จบแล้ว ${data.design.finished} · ค้างตอนนี้ ${data.design.openNow}`} line2="วัดส่งตรงกำหนด ดูที่หน้างานกราฟิก" />
        </div>
        {hasProgrammer && (
          <p className="nx-note" style={{ marginTop: 14 }}>
            ตอบรับทัน SLA รวม HIS และ CRM เป็นก้อนเดียว (ตรงกับ KPI P1): <b style={{ color: "var(--nx-text)", fontWeight: 500 }}>{slaText(data.programmerCombinedSla)}</b>{" "}
            <Link href="/kpi/p1_ack_sla" className="nxsd-link">ดู KPI P1</Link>
          </p>
        )}
      </section>

      {/* ---------- ตัวกรองช่องรับงาน + ส่งออก Excel ---------- */}
      <div className="nxsd-tools">
        <nav className="nxsd-filter" aria-label="กรองช่องรับงาน">
          <span>ช่องรับงาน</span>
          {filters.map((f) => (
            <Link key={f.code ?? "all"} className="nx-chip"
              href={`/service-desk-overview?tab=requests${f.code ? `&streamFilter=${f.code}` : ""}${query}`}
              aria-current={streamFilter === f.code ? "true" : undefined}>
              {f.label}<small>{f.count}</small>
            </Link>
          ))}
        </nav>
        <ExcelExportButton
          name="service-desk-requests"
          rows={rows.map((r) => ({
            เลขที่: r.requestNo, ส่วนงาน: r.streamName, เรื่อง: r.title, ผู้แจ้ง: r.reporterName,
            แผนก: r.departmentName ?? "", ความเร่งด่วน: r.priority ?? "", สถานะ: r.statusLabel,
            แจ้งเมื่อ: formatDate(r.createdAt), จบเมื่อ: r.finishedAt ? formatDate(r.finishedAt) : "",
            ผลตัดสินSLA: r.slaOutcomeLabel,
          }))}
        />
      </div>

      {/* ---------- ตาราง ---------- */}
      {rows.length === 0 ? (
        <div className="nx-card"><p className="nx-note" style={{ marginTop: 0 }}>ไม่มีคำร้องในช่วงเวลานี้ ลองเปลี่ยนช่วงเวลาหรือตัวกรองช่องรับงาน</p></div>
      ) : (
        <div className="nxsd-tbl">
          <table>
            <thead>
              <tr><th>เลขที่</th><th>เรื่อง / ผู้แจ้ง</th><th>ช่อง</th><th>ความเร่งด่วน</th><th>สถานะ</th><th>แจ้งเมื่อ</th><th>ใช้เวลา</th><th>ผล SLA</th></tr>
            </thead>
            <tbody>
              {rows.slice(0, 1000).map((r) => {
                const pm = r.priority ? PRIORITY_META[r.priority] ?? PRIORITY_META.medium : null;
                const priority = pm ? <span className="nxsd-tag" style={cvar(PRIORITY_VAR[r.priority ?? ""] ?? "var(--nx-muted)")}>{pm.short}</span> : null;
                const finished = r.finishedAt != null;
                const status = <span className="nxsd-tag" style={cvar(finished ? "var(--nx-muted)" : "var(--nx-warn)")}>{r.statusLabel}</span>;
                const sla = <span className="nxsd-tag" style={cvar(slaTone(r.slaOutcomeLabel))} title={r.slaOutcomeLabel}>{slaShort(r.slaOutcomeLabel)}</span>;
                const date = formatDate(r.createdAt);
                const dur = r.durationMinutes != null ? fmtBusinessMinutes(r.durationMinutes, perDay) : null;
                return (
                  <tr key={`${r.kind}-${r.id}`}>
                    <td><Link href={r.href} className="no" translate="no">{r.requestNo}</Link></td>
                    <td className="c-sub sub">
                      <b title={r.title}>{r.title || "—"}</b>
                      <span>{r.reporterName}{r.departmentName ? ` · ${r.departmentName}` : ""}</span>
                    </td>
                    <td className="c-ch nw" title={r.streamName}>{shortStream(r.streamCode, r.streamName)}</td>
                    <td className="c-hide">{priority ?? "—"}</td>
                    <td className="c-st">{status}</td>
                    <td className="num c-hide">{date}</td>
                    <td className="num c-hide">{dur ?? "—"}</td>
                    <td className="c-hide">{sla}</td>
                    {/* จอแคบ: รวมความเร่งด่วน/วันที่/เวลา/ผล SLA ไว้บรรทัดเดียว (ช่องแยกด้านบนถูกซ่อน) */}
                    <td className="c-meta">{priority}<span className="num">{date}{dur ? ` · ${dur}` : ""}</span>{sla}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="nxsd-tfoot">
            <span>{rows.length > 1000 ? `แสดง 1,000 จาก ${rows.length.toLocaleString("th-TH")} รายการ เลือกช่วงเวลาให้แคบลงเพื่อดูครบ` : `${rows.length} รายการ`}</span>
            <span>{rangeLabel}</span>
          </div>
        </div>
      )}
    </div>
  );
}
