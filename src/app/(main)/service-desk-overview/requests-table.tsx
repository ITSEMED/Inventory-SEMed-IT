import Link from "next/link";
import { Inbox } from "lucide-react";
import { cn, formatDate } from "@/lib/utils";
import { EmptyState } from "@/components/ui/empty-state";
import { PRIORITY_META, ACCENT } from "@/app/(main)/repairs/requests/shared";
import { fmtBusinessMinutes } from "@/lib/service-desk-report";
import type { RequestsTabData } from "@/lib/service-desk-overview";
import { isProgrammerStream } from "@/lib/programmer-workflow";
import { ExcelExportButton } from "./excel-export-button";

/** % SLA เป็นข้อความ — "—" เมื่อยังไม่มีข้อมูล (ห้ามแสดง 0%) หรือ "รอผล N ใบ" กำกับต่อท้ายเมื่อมี */
function slaText(sla: { pct: number | null; ontime: number | null; total: number | null; waiting: number }): string {
  if (sla.pct == null || sla.total == null) return "—";
  const base = `${Math.round(sla.pct)}% (${sla.ontime}/${sla.total})`;
  return sla.waiting > 0 ? `${base} · รอผล ${sla.waiting}` : base;
}

/**
 * แท็บ "คำร้องทั้งหมด" — ตารางรวมทุกส่วนงาน (IT/HIS/CRM/งานกราฟิก) ที่ "แจ้งเข้ามา" ในช่วงเวลาที่
 * เลือก (ฐานเดียวกับ KPI — ดู docs/adr/0015) เซิร์ฟเวอร์คอมโพเนนต์ล้วน ตัวกรองส่วนงานทำผ่าน query
 * param (?streamFilter=) ไม่ใช้ client state เพื่อไม่ต้อง serialize Date ข้าม server/client boundary
 */
export function AllRequestsTable({
  data, streamFilter, query,
}: {
  data: RequestsTabData;
  streamFilter: string | null;
  /** query string อื่นที่ต้องคงไว้ตอนกดกรองส่วนงาน (เช่น period/from/to) — ขึ้นต้นด้วย & เสมอถ้าไม่ว่าง */
  query: string;
}) {
  const rows = streamFilter ? data.rows.filter((r) => r.streamCode === streamFilter) : data.rows;
  const hasProgrammer = data.streams.some((s) => isProgrammerStream(s.code));

  return (
    <div className="space-y-4">
      {/* ---------- แถบสรุปต่อส่วนงาน ---------- */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {data.streams.map((s) => (
          <div key={s.code} className="surface p-4">
            <div className="flex items-center gap-1.5">
              <span className={cn("h-2 w-2 shrink-0 rounded-full", (ACCENT[s.accent] ?? ACCENT.neutral).dot)} aria-hidden />
              <h3 className="truncate text-sm font-semibold text-foreground">{s.name}</h3>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center">
              <div><p className="font-manrope text-lg font-bold tabular-nums text-foreground">{s.intake}</p><p className="text-2xs text-muted-foreground">รับเข้า</p></div>
              <div><p className="font-manrope text-lg font-bold tabular-nums text-foreground">{s.finished}</p><p className="text-2xs text-muted-foreground">จบแล้ว</p></div>
              <div><p className="font-manrope text-lg font-bold tabular-nums text-foreground">{s.openNow}</p><p className="text-2xs text-muted-foreground">ค้าง (ตอนนี้)</p></div>
            </div>
            <p className="mt-2 truncate text-2xs text-muted-foreground">%ทัน SLA: <span className="font-semibold text-foreground">{slaText(s.sla)}</span></p>
          </div>
        ))}
        <div className="surface p-4">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 shrink-0 rounded-full bg-violet" aria-hidden />
            <h3 className="truncate text-sm font-semibold text-foreground">งานกราฟิก</h3>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
            <div><p className="font-manrope text-lg font-bold tabular-nums text-foreground">{data.design.intake}</p><p className="text-2xs text-muted-foreground">รับเข้า</p></div>
            <div><p className="font-manrope text-lg font-bold tabular-nums text-foreground">{data.design.finished}</p><p className="text-2xs text-muted-foreground">จบแล้ว</p></div>
            <div><p className="font-manrope text-lg font-bold tabular-nums text-foreground">{data.design.openNow}</p><p className="text-2xs text-muted-foreground">ค้าง (ตอนนี้)</p></div>
          </div>
          <p className="mt-2 text-2xs text-muted-foreground">วัด &ldquo;ส่งตรงกำหนด&rdquo; คนละกฎจากคำร้อง (ดูรายละเอียดที่ /design)</p>
        </div>
      </div>

      {hasProgrammer && (
        <p className="text-2xs text-muted-foreground">
          %ตอบรับทัน SLA รวม HIS+CRM เป็นก้อนเดียว (ตรงกับตัวชี้วัด KPI P1 เป๊ะ):{" "}
          <span className="font-semibold text-foreground">{slaText(data.programmerCombinedSla)}</span>
          {" — "}
          <Link href="/kpi/p1_ack_sla" className="text-primary underline-offset-4 hover:underline">ดู KPI P1</Link>
        </p>
      )}

      {/* ---------- ชิปกรองส่วนงาน + ส่งออก Excel ---------- */}
      {data.streams.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-2xs font-medium text-muted-foreground">ส่วนงาน:</span>
          <Link href={`/service-desk-overview?tab=requests${query}`}
            className={cn("neb-pill flex h-11 items-center rounded-xl px-3 text-xs sm:h-8", !streamFilter && "neb-pill-active")}>
            ทั้งหมด
          </Link>
          {data.streams.map((s) => (
            <Link key={s.code} href={`/service-desk-overview?tab=requests&streamFilter=${s.code}${query}`}
              className={cn("neb-pill flex h-11 items-center gap-1.5 rounded-xl px-3 text-xs sm:h-8", streamFilter === s.code && "neb-pill-active")}>
              <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", (ACCENT[s.accent] ?? ACCENT.neutral).dot)} aria-hidden />
              {s.name}
            </Link>
          ))}
          <Link href={`/service-desk-overview?tab=requests&streamFilter=design${query}`}
            className={cn("neb-pill flex h-11 items-center gap-1.5 rounded-xl px-3 text-xs sm:h-8", streamFilter === "design" && "neb-pill-active")}>
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet" aria-hidden />
            งานกราฟิก
          </Link>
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
      )}

      {/* ---------- ตาราง ---------- */}
      {rows.length === 0 ? (
        <EmptyState icon={<Inbox className="h-6 w-6" />} title="ไม่มีคำร้องในช่วงเวลานี้" description="ลองเปลี่ยนช่วงเวลาหรือตัวกรองส่วนงานดู" />
      ) : (
        <div className="surface overflow-x-auto p-0">
          <table className="w-full min-w-[860px] text-left text-xs">
            <thead>
              <tr className="border-b border-border text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
                <th className="px-3 py-2.5">เลขที่</th>
                <th className="px-3 py-2.5">ส่วนงาน</th>
                <th className="px-3 py-2.5">เรื่อง</th>
                <th className="px-3 py-2.5">ผู้แจ้ง / แผนก</th>
                <th className="px-3 py-2.5">ความเร่งด่วน</th>
                <th className="px-3 py-2.5">สถานะ</th>
                <th className="px-3 py-2.5">แจ้งเมื่อ</th>
                <th className="px-3 py-2.5">ใช้เวลา</th>
                <th className="px-3 py-2.5">ผลตัดสิน SLA</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 1000).map((r) => {
                const pm = r.priority ? PRIORITY_META[r.priority] ?? PRIORITY_META.medium : null;
                const accent = ACCENT[r.streamAccent] ?? ACCENT.neutral;
                return (
                  <tr key={`${r.kind}-${r.id}`} className="border-b border-border/50 hover:bg-muted/40">
                    <td className="px-3 py-2.5">
                      <Link href={r.href} className="font-mono text-2xs text-primary hover:underline" translate="no">{r.requestNo}</Link>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex items-center gap-1 text-2xs text-muted-foreground">
                        <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", accent.dot)} aria-hidden />
                        {r.streamName}
                      </span>
                    </td>
                    <td className="max-w-[240px] truncate px-3 py-2.5">{r.title || "—"}</td>
                    <td className="px-3 py-2.5">
                      <div className="truncate text-foreground">{r.reporterName}</div>
                      {r.departmentName && <div className="truncate text-2xs text-muted-foreground">{r.departmentName}</div>}
                    </td>
                    <td className="px-3 py-2.5">{pm ? <span className={cn("rounded-md px-1.5 py-0.5 text-2xs", pm.className)}>{pm.short}</span> : "—"}</td>
                    <td className="px-3 py-2.5">{r.statusLabel}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-2xs text-muted-foreground">{formatDate(r.createdAt)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-2xs text-muted-foreground">
                      {r.durationMinutes != null ? fmtBusinessMinutes(r.durationMinutes) : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-2xs text-muted-foreground">{r.slaOutcomeLabel}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length > 1000 && (
            <p className="border-t border-border px-3 py-2.5 text-2xs text-muted-foreground">
              แสดง 1,000 จาก {rows.length} รายการ — แคบช่วงเวลาลงเพื่อดูครบทุกใบ
            </p>
          )}
        </div>
      )}
    </div>
  );
}
