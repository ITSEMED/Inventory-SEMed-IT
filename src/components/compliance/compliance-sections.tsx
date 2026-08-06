"use client";

import { Card } from "@/components/ui/card";
import { Download, ExternalLink, ShieldCheck } from "lucide-react";
import { downloadCsv } from "@/lib/export/csv";
import type { ComplianceReport } from "@/lib/compliance/report";

const ACTION_TH: Record<string, string> = { create: "เพิ่ม", update: "แก้ไข", delete: "ลบ" };
const fmtTs = (iso: string) => new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

function band(pct: number): { cls: string; label: string } {
  if (pct >= 90) return { cls: "text-emerald-400 border-emerald-500/30 bg-emerald-500/10", label: "ครบถ้วนดี" };
  if (pct >= 70) return { cls: "text-amber-400 border-amber-500/30 bg-amber-500/10", label: "ควรเร่งตรวจ" };
  return { cls: "text-red-400 border-red-500/30 bg-red-500/10", label: "ต่ำกว่าเกณฑ์" };
}

export function ComplianceSections({ report }: { report: ComplianceReport }) {
  const b = band(report.inspection.coveragePct);

  function exportInspection() {
    downloadCsv(`compliance-notinspected-fy${report.fyBE}`, ["asset_id", "อุปกรณ์"], report.inspection.notInspected.map((r) => [r.assetId, r.label]));
  }
  function exportSensitive() {
    downloadCsv(`compliance-sensitive-fy${report.fyBE}`, ["เวลา", "ผู้ใช้", "อุปกรณ์", "ข้อมูลที่เปิด"], report.sensitive.map((r) => [fmtTs(r.ts), r.byEmail ?? "", r.entityRef ?? "", r.field]));
  }
  function exportChange() {
    downloadCsv(`compliance-topusers-fy${report.fyBE}`, ["ผู้ใช้", "จำนวนการเปลี่ยนแปลง"], report.change.topUsers.map((r) => [r.byEmail ?? "(ไม่ระบุ)", r.count]));
  }

  return (
    <div className="space-y-7">
      {/* 1 — Inspection coverage */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">การตรวจประจำปี (Inspection Coverage)</h2>
        {/* minmax(0, ...) กัน bare fr ดันล้นแนวนอน (DESIGN.md §5) */}
        <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
          <Card className={`flex flex-col items-center justify-center rounded-[22px] border p-6 ${b.cls}`}>
            <ShieldCheck className="mb-1 h-5 w-5" aria-hidden />
            <span className="font-manrope text-4xl font-bold tabular-nums">{report.inspection.coveragePct}%</span>
            <span className="mt-1 text-xs font-semibold">ตรวจแล้ว · {b.label}</span>
            <span className="mt-0.5 text-2xs text-muted-foreground tabular-nums">{report.inspection.inspected}/{report.inspection.total} เครื่อง</span>
          </Card>
          <Card className="rounded-[22px] p-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-medium text-foreground">ยังไม่ตรวจ ({report.inspection.notInspectedTotal.toLocaleString()})</p>
              {report.inspection.notInspected.length > 0 && (
                <button onClick={exportInspection} className="surface surface-interactive flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><Download className="h-3.5 w-3.5" aria-hidden /> Export CSV</button>
              )}
            </div>
            {report.inspection.notInspected.length === 0 ? (
              <p className="text-sm text-emerald-400">ตรวจครบทุกเครื่องแล้ว 🎉</p>
            ) : (
              <div className="max-h-72 overflow-auto">
                <table className="w-full text-sm">
                  <tbody>
                    {report.inspection.notInspected.map((r) => (
                      <tr key={r.assetId} className="border-b border-border/50">
                        <td className="py-2 pr-3 text-foreground">{r.label}</td>
                        <td className="py-2 text-right"><a href={r.href} className="inline-flex items-center gap-1 text-primary hover:underline">เปิด <ExternalLink className="h-3 w-3" aria-hidden /></a></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {report.inspection.notInspected.length > 0 && report.inspection.notInspectedTotal > report.inspection.notInspected.length && (
              <p className="mt-2 text-2xs text-muted-foreground">แสดง {report.inspection.notInspected.length.toLocaleString()} รายการแรก จากทั้งหมด {report.inspection.notInspectedTotal.toLocaleString()} — Export CSV ก็ได้เท่าที่แสดง</p>
            )}
          </Card>
        </div>
      </section>

      {/* 2 — Sensitive access */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">การเข้าถึงข้อมูลอ่อนไหว (Sensitive Access)</h2>
          {report.sensitive.length > 0 && (
            <button onClick={exportSensitive} className="surface surface-interactive flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><Download className="h-3.5 w-3.5" aria-hidden /> Export CSV</button>
          )}
        </div>
        <Card className="rounded-[22px] p-5">
          {report.sensitive.length === 0 ? (
            <p className="text-sm text-muted-foreground">ไม่มีการเปิดข้อมูลอ่อนไหวในปีงบนี้</p>
          ) : (
            <>
            {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B) */}
            <div className="hidden max-h-80 overflow-auto sm:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">เวลา</th>
                    <th className="py-2 pr-3 font-medium">ผู้ใช้</th>
                    <th className="py-2 pr-3 font-medium">อุปกรณ์</th>
                    <th className="py-2 font-medium">ข้อมูลที่เปิด</th>
                  </tr>
                </thead>
                <tbody>
                  {report.sensitive.map((r, i) => (
                    <tr key={`${r.ts}-${i}`} className="border-b border-border/50">
                      <td className="py-2 pr-3 tabular-nums text-muted-foreground">{fmtTs(r.ts)}</td>
                      <td className="py-2 pr-3 text-foreground">{r.byEmail ?? "—"}</td>
                      <td className="py-2 pr-3 text-muted-foreground">{r.entityRef ?? "—"}</td>
                      <td className="py-2 text-foreground">{r.field}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* การ์ด (<sm) */}
            <div className="max-h-80 space-y-2 overflow-auto sm:hidden">
              {report.sensitive.map((r, i) => (
                <div key={`${r.ts}-${i}`} className="space-y-1 rounded-xl border border-border p-3 text-sm">
                  <div className="flex items-center justify-between text-xs text-muted-foreground"><span>{r.byEmail ?? "—"}</span><span className="tabular-nums">{fmtTs(r.ts)}</span></div>
                  <p className="text-foreground">{r.field}</p>
                  <p className="text-xs text-muted-foreground">{r.entityRef ?? "—"}</p>
                </div>
              ))}
            </div>
            </>
          )}
          {report.sensitiveTruncated && (
            <p className="mt-2 text-2xs text-muted-foreground">แสดง 2000 รายการล่าสุด — อาจมีมากกว่านี้ กรองช่วงปีงบให้แคบลงเพื่อดูครบ</p>
          )}
        </Card>
      </section>

      {/* 3 — Change accountability */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">ความรับผิดชอบการเปลี่ยนแปลง (Change Accountability)</h2>
          {report.change.topUsers.length > 0 && (
            <button onClick={exportChange} className="surface surface-interactive flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><Download className="h-3.5 w-3.5" aria-hidden /> Export CSV</button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {["create", "update", "delete"].map((a) => {
            const n = report.change.byAction.find((x) => x.action === a)?.count ?? 0;
            return (
              <Card key={a} className="rounded-[22px] p-5">
                <p className="text-xs text-muted-foreground">{ACTION_TH[a]}</p>
                <p className="font-manrope text-2xl font-bold tabular-nums text-foreground">{n.toLocaleString()}</p>
              </Card>
            );
          })}
        </div>
        {report.change.topUsers.length > 0 && (
          <Card className="rounded-[22px] p-5">
            <p className="mb-2 text-sm font-medium text-foreground">ผู้ใช้ที่เปลี่ยนแปลงมากสุด</p>
            <table className="w-full text-sm">
              <tbody>
                {report.change.topUsers.map((u, i) => (
                  <tr key={`${u.byEmail ?? "n"}-${i}`} className="border-b border-border/50">
                    <td className="py-2 pr-3 text-foreground">{u.byEmail ?? "(ไม่ระบุ)"}</td>
                    <td className="py-2 text-right tabular-nums text-muted-foreground">{u.count.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </section>
    </div>
  );
}
