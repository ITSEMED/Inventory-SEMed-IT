"use client";
import { TH_TIME_ZONE } from "@/lib/utils";

import { Download, ExternalLink } from "lucide-react";
import { downloadCsv } from "@/lib/export/csv";
import type { ComplianceReport } from "@/lib/compliance/report";
import { Tag } from "@/components/settings/nx-data-parts";
import "./nx-compliance.css";

const KPI_CADENCE_LABEL = { monthly: "ทุกเดือน", quarterly: "ทุกไตรมาส", yearly: "ทุกสิ้นปี" } as const;

const ACTION_TH: Record<string, string> = { create: "เพิ่ม", update: "แก้ไข", delete: "ลบ" };
const fmtTs = (iso: string) => new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

/** เกณฑ์ความครบถ้วน — ป้ายบอกด้วยข้อความเสมอ สีเป็นตัวเสริม */
function band(pct: number): { tone: "ok" | "warn" | "bad"; cls: string; label: string } {
  if (pct >= 90) return { tone: "ok", cls: "nxrt-ok", label: "ครบถ้วนดี" };
  if (pct >= 70) return { tone: "warn", cls: "nxrt-warn", label: "ควรเร่งตรวจ" };
  return { tone: "bad", cls: "nxrt-crit", label: "ต่ำกว่าเกณฑ์" };
}

function CsvButton({ onClick, label }: { onClick: () => void; label: string }) {
  return <button type="button" className="nxr-btn" onClick={onClick} aria-label={`ส่งออก CSV: ${label}`}><Download aria-hidden="true" />CSV</button>;
}

function OpenLink({ href, label, text = "เปิด" }: { href: string; label: string; text?: string }) {
  return <a className="nxr-btn" href={href} aria-label={`${text} ${label}`}>{text}<ExternalLink aria-hidden="true" /></a>;
}

/** การ์ดย่อยของส่วนที่ 4 — ใช้ซ้ำ 2 ครั้ง (Asset ปลดระวาง / ชิ้นส่วนเคลมไม่ผ่าน) ต่างแค่ label/data */
function WipeSubCard({ title, total, withEvidence, coveragePct, missing, onExport }: {
  title: string; total: number; withEvidence: number; coveragePct: number;
  missing: { label: string; href: string }[]; onExport: () => void;
}) {
  const b = band(coveragePct);
  return (
    <div className="nx-card nx-still nxrt-pad">
      <div className="nxcp-head">
        <b>{title}</b>
        {missing.length > 0 && <CsvButton onClick={onExport} label={title} />}
      </div>
      {total === 0 ? (
        <p className="nxdm-note">ไม่มีรายการในช่วงนี้</p>
      ) : (
        <>
          <div className="nxcp-meta">
            <Tag tone={b.tone}>{coveragePct}% · {b.label}</Tag>
            <span>{withEvidence}/{total} มีหลักฐาน</span>
          </div>
          {missing.length === 0 ? (
            <p className="nxcp-ok">ครบทุกรายการแล้ว</p>
          ) : (
            <div className="nxcp-scroll sm">
              {missing.map((r) => (
                <div key={r.href} className="nxcp-line"><span>{r.label}</span><OpenLink href={r.href} label={r.label} /></div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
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
    <>
      {/* 1 — การตรวจประจำปี */}
      <section className="nxdm-sec">
        <h2>การตรวจประจำปี (Inspection Coverage)</h2>
        <div className="nxcp-split">
          <div className="nx-card nx-still nxcp-score">
            <strong className={b.cls}>{report.inspection.coveragePct}%</strong>
            <Tag tone={b.tone}>ตรวจแล้ว · {b.label}</Tag>
            <small>{report.inspection.inspected.toLocaleString()}/{report.inspection.total.toLocaleString()} เครื่อง</small>
          </div>
          <div className="nx-card nx-still nxrt-pad">
            <div className="nxcp-head">
              <b>ยังไม่ตรวจ ({report.inspection.notInspectedTotal.toLocaleString()})</b>
              {report.inspection.notInspected.length > 0 && <CsvButton onClick={exportInspection} label="อุปกรณ์ที่ยังไม่ตรวจ" />}
            </div>
            {report.inspection.notInspected.length === 0 ? (
              <p className="nxcp-ok">ตรวจครบทุกเครื่องแล้ว</p>
            ) : (
              <div className="nxcp-scroll">
                {report.inspection.notInspected.map((r) => (
                  <div key={r.assetId} className="nxcp-line"><span>{r.label}</span><OpenLink href={r.href} label={r.label} /></div>
                ))}
              </div>
            )}
            {report.inspection.notInspected.length > 0 && report.inspection.notInspectedTotal > report.inspection.notInspected.length && (
              <p className="nxdm-note">แสดง {report.inspection.notInspected.length.toLocaleString()} รายการแรก จากทั้งหมด {report.inspection.notInspectedTotal.toLocaleString()} — ไฟล์ CSV ได้เท่าที่แสดง</p>
            )}
          </div>
        </div>
      </section>

      {/* 2 — การเข้าถึงข้อมูลอ่อนไหว */}
      <section className="nxdm-sec">
        <h2>
          การเข้าถึงข้อมูลอ่อนไหว (Sensitive Access)
          {report.sensitive.length > 0 && <CsvButton onClick={exportSensitive} label="การเข้าถึงข้อมูลอ่อนไหว" />}
        </h2>
        <div className="nx-card nx-still nxrt-tblc">
          {report.sensitive.length === 0 ? (
            <div className="nxdm-empty"><b>ไม่มีการเปิดข้อมูลอ่อนไหวในปีงบนี้</b></div>
          ) : (
            <div className="nxcp-scroll">
              <table className="nxrt-tbl">
                <thead>
                  <tr><th>เวลา</th><th>ผู้ใช้</th><th>อุปกรณ์</th><th>ข้อมูลที่เปิด</th></tr>
                </thead>
                <tbody>
                  {report.sensitive.map((r, i) => (
                    <tr key={`${r.ts}-${i}`}>
                      <td className="nw">{fmtTs(r.ts)}</td>
                      <td data-l="ผู้ใช้">{r.byEmail ?? "—"}</td>
                      <td data-l="อุปกรณ์">{r.entityRef ?? "—"}</td>
                      <td data-l="ข้อมูลที่เปิด">{r.field}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {report.sensitiveTruncated && (
            <p className="nxdm-note" style={{ padding: "12px 22px" }}>แสดง 2000 รายการล่าสุด — อาจมีมากกว่านี้ กรองช่วงปีงบให้แคบลงเพื่อดูครบ</p>
          )}
        </div>
      </section>

      {/* 3 — ความรับผิดชอบการเปลี่ยนแปลง */}
      <section className="nxdm-sec">
        <h2>
          ความรับผิดชอบการเปลี่ยนแปลง (Change Accountability)
          {report.change.topUsers.length > 0 && <CsvButton onClick={exportChange} label="ผู้ใช้ที่เปลี่ยนแปลงมากสุด" />}
        </h2>
        <div className="nxdm-tiles">
          {["create", "update", "delete"].map((a) => {
            const n = report.change.byAction.find((x) => x.action === a)?.count ?? 0;
            return (
              <div key={a} className="nx-card nx-still nxdm-tile">
                <h3>{ACTION_TH[a]}</h3>
                <strong>{n.toLocaleString()}<span>ครั้ง</span></strong>
              </div>
            );
          })}
        </div>
        {report.change.topUsers.length > 0 && (
          <div className="nx-card nx-still nxrt-pad">
            <div className="nxcp-head"><b>ผู้ใช้ที่เปลี่ยนแปลงมากสุด</b></div>
            <div>
              {report.change.topUsers.map((u, i) => (
                <div key={`${u.byEmail ?? "n"}-${i}`} className="nxcp-line num"><span>{u.byEmail ?? "(ไม่ระบุ)"}</span><span>{u.count.toLocaleString()} ครั้ง</span></div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 4 — หลักฐานการล้าง/ทำลายข้อมูล */}
      <section className="nxdm-sec">
        <h2>หลักฐานการล้าง/ทำลายข้อมูล (Wipe Evidence Coverage)</h2>
        {report.wipeEvidence.beforeTracking ? (
          <div className="nx-card nx-still nxrt-pad"><p className="nxdm-note">ปีงบนี้อยู่ก่อนวันที่ระบบเริ่มเก็บข้อมูลนี้ (2569-08-29) — ยังไม่มีข้อมูลให้แสดง ไม่ใช่ว่าไม่ครบ</p></div>
        ) : (
          <div className="nxdm-two">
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

      {/* 5 — ความครบถ้วนบันทึก KPI — นับตามปีปฏิทิน คนละแกนเวลากับปีงบของหน้านี้ทั้งหมด จึงติดป้าย
          ปี พ.ศ. ปฏิทินกำกับทุกการ์ดชัดเจน กันผู้ตรวจ ISO สับสนกับปีงบด้านบน */}
      <section className="nxdm-sec">
        <h2>ความครบถ้วนบันทึก KPI (KPI Record Completeness)</h2>
        <p className="nxdm-note">
          นับตามปีปฏิทิน (ไม่ใช่ปีงบด้านบน) — ปีงบไทยคาบเกี่ยว 2 ปีปฏิทินเสมอ จึงแสดงแยกเป็น 2 การ์ด
          · นับเฉพาะ KPI ที่กรอกมือ ข้อที่ระบบคำนวณให้อัตโนมัติไม่นับ (ไม่มีอะไรให้คนกรอก)
        </p>
        {report.kpiCompleteness.length === 0 ? (
          <div className="nx-card nx-still nxrt-pad"><p className="nxdm-note">ยังไม่มี KPI ที่ต้องกรอกในช่วงนี้</p></div>
        ) : (
          <div className="nxdm-two">
            {report.kpiCompleteness.map((kc) => {
              const kb = band(kc.coveragePct);
              const missingRows = kc.rows.flatMap((r) =>
                r.missing.map((m) => ({ key: `${r.metricId}-${m.month}`, label: `${r.metricName} · ${m.label}`, href: `/kpi/${r.metricKey}?year=${kc.year}` }))
              );
              return (
                <div key={kc.year} className="nx-card nx-still nxrt-pad">
                  <div className="nxcp-head">
                    <b>ปีปฏิทิน {kc.year + 543}</b>
                    {missingRows.length > 0 && (
                      <CsvButton
                        label={`งวด KPI ที่ยังไม่กรอก ปี ${kc.year + 543}`}
                        onClick={() => downloadCsv(`kpi-completeness-${kc.year}`, ["ตัวชี้วัด", "งวดที่ยังไม่กรอก"], kc.rows.flatMap((r) => r.missing.map((m) => [r.metricName, m.label])))}
                      />
                    )}
                  </div>
                  {kc.totalDue === 0 ? (
                    <p className="nxdm-note">ยังไม่มีงวดที่ถึงกำหนดในปีนี้</p>
                  ) : (
                    <>
                      <div className="nxcp-meta">
                        <Tag tone={kb.tone}>{kc.coveragePct}% · {kb.label}</Tag>
                        <span>{kc.totalFilled}/{kc.totalDue} งวดกรอกแล้ว</span>
                      </div>
                      {missingRows.length === 0 ? (
                        <p className="nxcp-ok">กรอกครบทุกงวดแล้ว</p>
                      ) : (
                        <div className="nxcp-scroll sm">
                          {missingRows.map((r) => (
                            <div key={r.key} className="nxcp-line"><span>{r.label}</span><OpenLink href={r.href} label={r.label} text="กรอก" /></div>
                          ))}
                        </div>
                      )}
                      <p className="nxdm-note">{kc.rows.map((r) => `${r.metricName} (${KPI_CADENCE_LABEL[r.cadence]})`).join(" · ")}</p>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
