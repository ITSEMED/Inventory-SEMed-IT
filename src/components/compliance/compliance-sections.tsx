"use client";
import { TH_TIME_ZONE } from "@/lib/utils";

import { Card } from "@/components/ui/card";
import { Download, ExternalLink, ShieldCheck, Trash2, ClipboardList } from "lucide-react";
import { downloadCsv } from "@/lib/export/csv";
import type { ComplianceReport } from "@/lib/compliance/report";

const KPI_CADENCE_LABEL = { monthly: "ทุกเดือน", quarterly: "ทุกไตรมาส", yearly: "ทุกสิ้นปี" } as const;

const ACTION_TH: Record<string, string> = { create: "เพิ่ม", update: "แก้ไข", delete: "ลบ" };
const fmtTs = (iso: string) => new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

function band(pct: number): { cls: string; label: string } {
  if (pct >= 90) return { cls: "text-primary border-primary/30 bg-primary/10", label: "ครบถ้วนดี" };
  if (pct >= 70) return { cls: "text-warm border-warm/30 bg-warm/10", label: "ควรเร่งตรวจ" };
  return { cls: "text-destructive border-destructive/30 bg-destructive/10", label: "ต่ำกว่าเกณฑ์" };
}

/** การ์ดย่อยของ Section 4 — ใช้ซ้ำ 2 ครั้ง (Asset ปลดระวาง / ชิ้นส่วนเคลมไม่ผ่าน) หน้าตาเดียวกันเป๊ะ
 * ต่างแค่ label/data — แยกออกมากันโค้ดซ้ำ 2 ก้อน */
function WipeSubCard({ title, total, withEvidence, coveragePct, missing, onExport }: {
  title: string; total: number; withEvidence: number; coveragePct: number;
  missing: { label: string; href: string }[]; onExport: () => void;
}) {
  const b = band(coveragePct);
  return (
    <Card className="p-5">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-medium text-foreground">{title}</p>
        {missing.length > 0 && (
          <button onClick={onExport} className="surface surface-interactive flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-2xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><Download className="h-3 w-3" aria-hidden /> CSV</button>
        )}
      </div>
      {total === 0 ? (
        <p className="text-sm text-muted-foreground">ไม่มีรายการในช่วงนี้</p>
      ) : (
        <>
          <div className="mb-2 flex items-center gap-2">
            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-semibold ${b.cls}`}>{coveragePct}% · {b.label}</span>
            <span className="text-2xs text-muted-foreground tabular-nums">{withEvidence}/{total} มีหลักฐาน</span>
          </div>
          {missing.length === 0 ? (
            <p className="text-sm text-primary">ครบทุกรายการแล้ว 🎉</p>
          ) : (
            <div className="max-h-48 overflow-auto">
              <table className="w-full text-sm">
                <tbody>
                  {missing.map((r) => (
                    <tr key={r.href} className="border-b border-border/50">
                      <td className="py-1.5 pr-3 text-foreground">{r.label}</td>
                      <td className="py-3 text-right sm:py-1.5"><a href={r.href} className="tap-target inline-flex items-center gap-1 text-primary hover:underline">เปิด <ExternalLink className="h-3 w-3" aria-hidden /></a></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Card>
  );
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
  function exportWipeAsset() {
    downloadCsv(`compliance-wipe-asset-fy${report.fyBE}`, ["asset_id", "อุปกรณ์"], report.wipeEvidence.asset.missing.map((r) => [r.assetId, r.label]));
  }
  function exportWipeComponent() {
    downloadCsv(`compliance-wipe-component-fy${report.fyBE}`, ["เลขใบซ่อม", "ชิ้นส่วน"], report.wipeEvidence.component.missing.map((r) => [r.ticketNo, r.label]));
  }

  return (
    <div className="space-y-7">
      {/* 1 — Inspection coverage */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">การตรวจประจำปี (Inspection Coverage)</h2>
        {/* minmax(0, ...) กัน bare fr ดันล้นแนวนอน (DESIGN.md §5) */}
        <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
          <Card className={`flex flex-col items-center justify-center border p-6 ${b.cls}`}>
            <ShieldCheck className="mb-1 h-5 w-5" aria-hidden />
            <span className="font-manrope text-4xl font-bold tabular-nums">{report.inspection.coveragePct}%</span>
            <span className="mt-1 text-xs font-semibold">ตรวจแล้ว · {b.label}</span>
            <span className="mt-0.5 text-2xs text-muted-foreground tabular-nums">{report.inspection.inspected}/{report.inspection.total} เครื่อง</span>
          </Card>
          <Card className="p-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-medium text-foreground">ยังไม่ตรวจ ({report.inspection.notInspectedTotal.toLocaleString()})</p>
              {report.inspection.notInspected.length > 0 && (
                <button onClick={exportInspection} className="surface surface-interactive flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><Download className="h-3.5 w-3.5" aria-hidden /> Export CSV</button>
              )}
            </div>
            {report.inspection.notInspected.length === 0 ? (
              <p className="text-sm text-primary">ตรวจครบทุกเครื่องแล้ว 🎉</p>
            ) : (
              <div className="max-h-72 overflow-auto">
                <table className="w-full text-sm">
                  <tbody>
                    {report.inspection.notInspected.map((r) => (
                      <tr key={r.assetId} className="border-b border-border/50">
                        <td className="py-2 pr-3 text-foreground">{r.label}</td>
                        <td className="py-3 text-right sm:py-2"><a href={r.href} className="tap-target inline-flex items-center gap-1 text-primary hover:underline">เปิด <ExternalLink className="h-3 w-3" aria-hidden /></a></td>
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
        <Card className="p-5">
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
              <Card key={a} className="p-5">
                <p className="text-xs text-muted-foreground">{ACTION_TH[a]}</p>
                <p className="kpi-value font-manrope text-foreground">{n.toLocaleString()}</p>
              </Card>
            );
          })}
        </div>
        {report.change.topUsers.length > 0 && (
          <Card className="p-5">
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

      {/* 4 — Wipe Evidence coverage */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <Trash2 className="h-3.5 w-3.5" aria-hidden /> หลักฐานการล้าง/ทำลายข้อมูล (Wipe Evidence Coverage)
        </h2>
        {report.wipeEvidence.beforeTracking ? (
          <Card className="p-5 text-sm text-muted-foreground">ปีงบนี้อยู่ก่อนวันที่ระบบเริ่มเก็บข้อมูลนี้ (2569-08-29) — ยังไม่มีข้อมูลให้แสดง ไม่ใช่ว่าไม่ครบ</Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <WipeSubCard
              title={`Asset ปลดระวาง (${report.wipeEvidence.asset.total.toLocaleString()})`}
              total={report.wipeEvidence.asset.total} withEvidence={report.wipeEvidence.asset.withEvidence}
              coveragePct={report.wipeEvidence.asset.coveragePct} missing={report.wipeEvidence.asset.missing}
              onExport={exportWipeAsset}
            />
            <WipeSubCard
              title={`ชิ้นส่วนเคลมไม่ผ่าน (${report.wipeEvidence.component.total.toLocaleString()})`}
              total={report.wipeEvidence.component.total} withEvidence={report.wipeEvidence.component.withEvidence}
              coveragePct={report.wipeEvidence.component.coveragePct} missing={report.wipeEvidence.component.missing.map((m) => ({ label: m.label, href: m.href }))}
              onExport={exportWipeComponent}
            />
          </div>
        )}
      </section>

      {/* 5 — KPI record completeness — นับตามปีปฏิทิน คนละแกนเวลากับปีงบของหน้านี้ทั้งหมด จึงติดป้าย
          ปี พ.ศ. ปฏิทินกำกับทุกการ์ดชัดเจน กันผู้ตรวจ ISO สับสนกับปีงบด้านบน */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <ClipboardList className="h-3.5 w-3.5" aria-hidden /> ความครบถ้วนบันทึก KPI (KPI Record Completeness)
        </h2>
        <p className="text-2xs text-muted-foreground">
          นับตามปีปฏิทิน (ไม่ใช่ปีงบด้านบน) — ปีงบไทยคาบเกี่ยว 2 ปีปฏิทินเสมอ จึงแสดงแยกเป็น 2 การ์ด
          · นับเฉพาะ KPI ที่กรอกมือ ข้อที่ระบบคำนวณให้อัตโนมัติไม่นับ (ไม่มีอะไรให้คนกรอก)
        </p>
        {report.kpiCompleteness.length === 0 ? (
          <Card className="p-5 text-sm text-muted-foreground">ยังไม่มี KPI ที่ต้องกรอกในช่วงนี้</Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {report.kpiCompleteness.map((kc) => {
              const b = band(kc.coveragePct);
              const missingRows = kc.rows.flatMap((r) =>
                r.missing.map((m) => ({ key: `${r.metricId}-${m.month}`, label: `${r.metricName} · ${m.label}`, href: `/kpi/${r.metricKey}?year=${kc.year}` }))
              );
              return (
                <Card key={kc.year} className="p-5">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-sm font-medium text-foreground">ปีปฏิทิน {kc.year + 543}</p>
                    {missingRows.length > 0 && (
                      <button
                        onClick={() => downloadCsv(`kpi-completeness-${kc.year}`, ["ตัวชี้วัด", "งวดที่ยังไม่กรอก"], kc.rows.flatMap((r) => r.missing.map((m) => [r.metricName, m.label])))}
                        className="surface surface-interactive flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-2xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                      >
                        <Download className="h-3 w-3" aria-hidden /> CSV
                      </button>
                    )}
                  </div>
                  {kc.totalDue === 0 ? (
                    <p className="text-sm text-muted-foreground">ยังไม่มีงวดที่ถึงกำหนดในปีนี้</p>
                  ) : (
                    <>
                      <div className="mb-2 flex items-center gap-2">
                        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-semibold ${b.cls}`}>{kc.coveragePct}% · {b.label}</span>
                        <span className="text-2xs text-muted-foreground tabular-nums">{kc.totalFilled}/{kc.totalDue} งวดกรอกแล้ว</span>
                      </div>
                      {missingRows.length === 0 ? (
                        <p className="text-sm text-primary">กรอกครบทุกงวดแล้ว 🎉</p>
                      ) : (
                        <div className="max-h-48 overflow-auto">
                          <table className="w-full text-sm">
                            <tbody>
                              {missingRows.map((r) => (
                                <tr key={r.key} className="border-b border-border/50">
                                  <td className="py-1.5 pr-3 text-foreground">{r.label}</td>
                                  <td className="py-3 text-right sm:py-1.5"><a href={r.href} className="tap-target inline-flex items-center gap-1 text-primary hover:underline">กรอก <ExternalLink className="h-3 w-3" aria-hidden /></a></td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                      <p className="mt-2 text-2xs text-muted-foreground">
                        {kc.rows.map((r) => `${r.metricName} (${KPI_CADENCE_LABEL[r.cadence]})`).join(" · ")}
                      </p>
                    </>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
