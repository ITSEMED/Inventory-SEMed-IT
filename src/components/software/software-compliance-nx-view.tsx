"use client";

import { useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { Check, Minus } from "lucide-react";
import { NxPdfActions } from "@/components/reports/nx-report-toolbar";
import { downloadCsv } from "@/lib/export/csv";
import type { ReportSpec } from "@/lib/export/report-document";
import { ORG } from "@/lib/export/pdf-theme";
import {
  buildFindings, checkLicense, licenseResult, matchesComplianceFilter, summarizeCompliance,
  COMPLIANCE_CHECKS, RESULT_LABEL, type CheckResult, type ComplianceFilter, type ComplianceLicense,
} from "@/lib/software/compliance.pure";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-software.css";
import "./nx-software-compliance.css";
import { usePolicy } from "@/components/policy-provider";

/** ใบสิทธิ์ 1 ใบในรายงาน — ประกอบฝั่ง server ที่ software/compliance/page.tsx (แผนย่อยรวมเข้าใบแม่แล้ว ไม่มีใบที่ยกเลิก) */
export type ComplianceRow = ComplianceLicense & {
  logoUrl: string | null;
  /** ผู้ผลิต · ประเภท · รอบจ่าย */
  kindLabel: string;
};

const vars = (v: Record<string, string>) => v as CSSProperties;
const PLAN_CLASS = ["", "b", "c"];
const planClass = (i: number) => PLAN_CLASS[Math.min(i, PLAN_CLASS.length - 1)];
const TONE: Record<CheckResult, string> = { fail: "var(--nx-crit)", note: "var(--nx-warn)", pass: "var(--nx-ok)" };
const RESULT_FILTERS: { key: "all" | CheckResult; label: string }[] = [
  { key: "all", label: "ทั้งหมด" }, { key: "fail", label: "ไม่ผ่าน" }, { key: "note", label: "มีข้อสังเกต" }, { key: "pass", label: "ผ่านทุกข้อ" },
];

function termText(days: number | null): string {
  if (days == null) return "ไม่มีวันหมดอายุ";
  return days < 0 ? `หมดอายุแล้ว ${-days} วัน` : `เหลือ ${days} วัน`;
}
function termTone(days: number | null, LICENSE_EXPIRING_DAYS: number): string | null {
  if (days == null) return null;
  if (days <= 30) return "var(--nx-crit)";
  return days <= LICENSE_EXPIRING_DAYS ? "var(--nx-warn)" : null;
}
const seatsText = (r: ComplianceRow) => r.plans.map((p) => `${r.plans.length > 1 ? `${p.name} ` : ""}${p.used}/${p.total ?? "ไม่ระบุ"}`).join(" · ");
const evidenceText = (r: ComplianceRow) =>
  [r.hasContract ? "สัญญา" : null, r.keyCount > 0 ? `คีย์ ${r.keyCount}` : null, r.isoNo ? `ISO ${r.isoNo}` : null].filter(Boolean).join(" · ") || "ไม่มี";

/** รายงาน Compliance `/software/compliance` — แบบ: docs/mockups/software-compliance-nx-minimal.html */
export function SoftwareComplianceNxView({ rows, cancelledCount, seatBases, asOfLabel, todayISO, preparedBy }: {
  /** ผู้ออกรายงาน (บัญชีที่ล็อกอิน) — พิมพ์ท้ายทุกหน้าของ PDF */
  preparedBy?: { name: string; jobTitle?: string | null };
  rows: ComplianceRow[];
  /** ใบที่ยกเลิกการใช้งานแล้ว — ไม่อยู่ในขอบเขตของรายงาน แสดงเป็นจำนวนท้ายตาราง */
  cancelledCount: number;
  seatBases: string[];
  /** วันที่ออกรายงาน จัดรูปฝั่ง server ตามเวลาไทย */
  asOfLabel: string;
  todayISO: string;
}) {
  const LICENSE_EXPIRING_DAYS = usePolicy().alertWindows.license;
  const [filter, setFilter] = useState<ComplianceFilter>("all");
  const ledgerRef = useRef<HTMLElement>(null);

  const findings = useMemo(() => buildFindings(rows), [rows]);
  const summary = useMemo(() => summarizeCompliance(rows, findings), [rows, findings]);
  const shown = useMemo(() => rows.filter((r) => matchesComplianceFilter(r, filter)), [rows, filter]);
  const activeCheck = COMPLIANCE_CHECKS.find((c) => c.key === filter);
  const fails = findings.filter((f) => f.severity === "fail");
  const notes = findings.filter((f) => f.severity === "note");

  const pdfSpec: ReportSpec = useMemo(() => ({
    title: "รายงานตรวจลิขสิทธิ์ซอฟต์แวร์",
    org: ORG,
    preparedBy,
    docSlug: "software-compliance",
    generatedAt: asOfLabel,
    // ช่องเซ็น ผู้จัดทำ/ผู้ตรวจสอบ/ผู้อนุมัติ — 1 ใน 6 รายงานที่ยื่นผู้บริหาร (ผู้ใช้เลือก 2569-10-18)
    signoff: true,
    signDate: asOfLabel,
    logo: true,
    filterSummary: `ใบสิทธิ์ที่ใช้งานอยู่ ${summary.licenses} ใบ ${summary.plans} แผน · ไม่รวมที่ยกเลิกแล้ว ${cancelledCount} ใบ`,
    kpis: [
      { label: "ใบสิทธิ์ที่ตรวจ", value: String(summary.licenses) },
      { label: "ข้อที่ไม่เป็นไปตามสิทธิ์", value: String(summary.failFindings), ...(summary.failFindings ? { tone: "critical" as const } : {}) },
      { label: "ข้อสังเกต", value: String(summary.noteFindings), ...(summary.noteFindings ? { tone: "warn" as const } : {}) },
    ],
    callouts: [
      summary.failFindings
        ? { tone: "critical" as const, text: `พบข้อที่ไม่เป็นไปตามสิทธิ์ ${summary.failFindings} ข้อ ใน ${summary.byResult.fail} ใบ ต้องแก้ก่อนรับการตรวจ` }
        : { tone: "ok" as const, text: "ไม่มีใบสิทธิ์ที่ใช้เกินสิทธิ์หรือหมดอายุ" },
      ...(summary.noteFindings ? [{ tone: "warn" as const, text: `มีข้อสังเกต ${summary.noteFindings} ข้อ ดูรายการในตาราง "สิ่งที่ตรวจพบ"` }] : []),
    ],
    ...(summary.compliantPct != null ? { charts: [{ type: "gauge" as const, heading: "ใบสิทธิ์ที่ไม่มีข้อไม่ผ่าน", value: summary.compliantPct }] } : {}),
    appendix: true,
    tables: [
      ...(findings.length ? [{
        heading: `สิ่งที่ตรวจพบ (${findings.length})`,
        columns: ["ระดับ", "ใบสิทธิ์", "สิ่งที่พบ", "สิ่งที่ต้องทำ"],
        colFlex: [1, 1.4, 2.4, 2],
        rows: findings.map((f) => [f.severity === "fail" ? "ไม่เป็นไปตามสิทธิ์" : "ข้อสังเกต", f.licenseName, f.what, f.action]),
      }] : []),
      {
        heading: `ผลตรวจรายใบ (${rows.length})`,
        columns: ["ใบสิทธิ์", "ใช้ / สิทธิ์", "หมดอายุ", "หลักฐาน", "ผล"],
        colFlex: [1.6, 1.6, 1.1, 1.7, 1.1],
        rows: rows.map((r) => [r.name, seatsText(r), r.endLabel ?? "ไม่มีวันหมดอายุ", evidenceText(r), RESULT_LABEL[licenseResult(r)]]),
      },
      {
        heading: "ขอบเขตและวิธีนับ",
        columns: ["หัวข้อ", "รายละเอียด"],
        colFlex: [1, 3],
        rows: [
          ["นับที่นั่งที่ใช้จาก", [...seatBases, "ที่นั่งที่บันทึกมือในใบสิทธิ์"].join(" · ")],
          ["เกณฑ์ใกล้หมดอายุ", `เหลือไม่เกิน ${LICENSE_EXPIRING_DAYS} วัน นับตามเวลาไทย`],
          ["แผนของใบเดียวกัน", "ตรวจแยกรายแผน แผนที่ว่างชดเชยแผนที่เกินไม่ได้"],
        ],
      },
    ],
  }), [rows, findings, summary, cancelledCount, seatBases, asOfLabel]);

  function exportCsv() {
    const headers = ["ใบสิทธิ์", "ประเภท", "แผน", "ที่นั่งที่ใช้", "สิทธิ์ที่ซื้อ", "วันหมดอายุ", "วันที่เหลือ", "สัญญา", "จำนวนคีย์", "ทะเบียน ISO", ...COMPLIANCE_CHECKS.map((c) => c.label), "ผล"];
    const mark: Record<CheckResult, string> = { pass: "ผ่าน", note: "ข้อสังเกต", fail: "ไม่ผ่าน" };
    const body = rows.flatMap((r) => r.plans.map((p) => [
      r.name, r.kindLabel, p.name, p.used, p.total ?? "", r.endISO ?? "", r.daysToExpiry ?? "",
      r.hasContract ? "มี" : "ไม่มี", r.keyCount, r.isoNo ?? "", ...COMPLIANCE_CHECKS.map((c) => mark[checkLicense(r, c.key)]), RESULT_LABEL[licenseResult(r)],
    ]));
    downloadCsv(`software-compliance-${todayISO}`, headers, body);
  }

  function pickCheck(key: ComplianceFilter) {
    setFilter(filter === key ? "all" : key);
    ledgerRef.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }

  if (rows.length === 0) {
    return (
      <div className="nxr nxrp nxsw">
        <div className="nxr-wrap nx-enter">
          <header className="nxrp-title"><div><h1>รายงานตรวจลิขสิทธิ์ซอฟต์แวร์</h1><p>ใช้ซอฟต์แวร์ตรงตามสิทธิ์ที่ซื้อหรือไม่ · สำหรับ Software Audit และ ISO 9001</p></div></header>
          <p className="nx-card nxsw-empty">
            ยังไม่มีใบสิทธิ์ที่ใช้งานอยู่ให้ตรวจ{cancelledCount > 0 ? ` (ยกเลิกแล้ว ${cancelledCount} ใบ)` : ""} · <Link href="/software" className="nxsw-lnk">ไปที่ทะเบียนลิขสิทธิ์</Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="nxr nxrp nxsw">
      <div className="nxr-wrap nx-enter">
        <header className="nxrp-title">
          <div>
            <h1>รายงานตรวจลิขสิทธิ์ซอฟต์แวร์</h1>
            <p>ใช้ซอฟต์แวร์ตรงตามสิทธิ์ที่ซื้อหรือไม่ · สำหรับ Software Audit และ ISO 9001</p>
          </div>
        </header>

        <div className="nxrp-bar">
          <span className="nxswc-asof">ตรวจ ณ วันที่ <b>{asOfLabel}</b> · ใบสิทธิ์ที่ใช้งานอยู่ <b>{summary.licenses}</b> ใบ <b>{summary.plans}</b> แผน</span>
          <div className="nxswc-out">
            <button type="button" className="nxr-btn" onClick={exportCsv}>CSV</button>
            <NxPdfActions pdfSpec={pdfSpec} pdfName={`software-compliance-${todayISO}`} />
          </div>
        </div>

        <div className="nxsw-top">
          <section className="nx-hero" aria-label="ผลตรวจรวม">
            <p className="nx-k">ข้อที่ไม่เป็นไปตามสิทธิ์</p>
            <p className={`nx-num${fails.length ? " low" : ""}`}><b>{fails.length}</b><span>ข้อ</span></p>
            <p className="nx-sub">
              {fails.length > 0 ? <span style={{ color: "var(--nx-crit)" }}>ต้องแก้ก่อนรับการตรวจ</span> : <span>ไม่มีใบที่ใช้เกินสิทธิ์หรือหมดอายุ</span>}
              {notes.length > 0 && <span style={{ color: "var(--nx-warn)" }}>ข้อสังเกต {notes.length} ข้อ</span>}
            </p>
          </section>

          <section className="nx-card nxswc-checks">
            <div className="nxsw-th">
              <h2>ผลตรวจรายข้อ</h2>
              <div className="nxswc-key" aria-hidden="true">
                <span>1 ช่อง = 1 ใบสิทธิ์</span>
                <span className="nxswc-cells"><i />ผ่าน</span>
                <span className="nxswc-cells"><i className="note" />ข้อสังเกต</span>
                <span className="nxswc-cells"><i className="fail" />ไม่ผ่าน</span>
              </div>
            </div>
            <div className="nxswc-list">
              {COMPLIANCE_CHECKS.map((c) => {
                const res = rows.map((r) => checkLicense(r, c.key));
                const f = res.filter((x) => x === "fail").length;
                const n = res.filter((x) => x === "note").length;
                return (
                  <button key={c.key} type="button" className="nxswc-chk" aria-pressed={filter === c.key} title="กดเพื่อดูเฉพาะใบที่ยังไม่ผ่านข้อนี้" onClick={() => pickCheck(c.key)}>
                    <span className="q">{c.label}<small>{c.hint}</small></span>
                    <span className="nxswc-cells" aria-hidden="true">{res.map((x, i) => <i key={rows[i].id} className={x === "pass" ? undefined : x} title={rows[i].name} />)}</span>
                    <span className={`nxswc-st${f ? " fail" : n ? " note" : ""}`}>{f ? `ไม่ผ่าน ${f} ใบ` : n ? `ข้อสังเกต ${n} ใบ` : `ผ่านทั้ง ${rows.length} ใบ`}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <section className="nx-card nxswc-find" aria-label="สิ่งที่ตรวจพบ">
          <div className="nxswc-h">
            <h2>สิ่งที่ตรวจพบ</h2>
            {findings.length > 0 && <span>ไม่เป็นไปตามสิทธิ์ {fails.length} · ข้อสังเกต {notes.length}</span>}
          </div>
          {findings.length === 0 ? (
            <p className="nxswc-none"><span className="nxswc-st" aria-hidden="true" />ไม่พบข้อที่ไม่เป็นไปตามสิทธิ์และไม่มีข้อสังเกต</p>
          ) : findings.map((f, i) => (
            <div key={i} className="nxswc-f">
              <span className={`nxswc-st ${f.severity}`}>{f.severity === "fail" ? "ไม่เป็นไปตามสิทธิ์" : "ข้อสังเกต"}</span>
              <span className="w">{f.licenseName}<small>{f.what}</small></span>
              <span className="do"><small>สิ่งที่ต้องทำ</small>{f.action}</span>
              <Link href={`/software/${f.licenseId}`} className="nxr-btn" aria-label={`เปิดใบสิทธิ์ ${f.licenseName}`}>เปิดใบสิทธิ์</Link>
            </div>
          ))}
        </section>

        <section className="nx-card nxswc-led" ref={ledgerRef} aria-label="ผลตรวจรายใบ">
          <div className="nxswc-h">
            <h2>ผลตรวจรายใบ</h2>
            <div className="nxswc-filters" role="group" aria-label="กรองตามผลตรวจ">
              {RESULT_FILTERS.map((f) => (
                <button key={f.key} type="button" className="nxr-chip" aria-pressed={filter === f.key} onClick={() => setFilter(filter === f.key ? "all" : f.key)}>
                  {f.label}<i>{f.key === "all" ? rows.length : summary.byResult[f.key]}</i>
                </button>
              ))}
              {activeCheck && (
                <button type="button" className="nxr-chip" aria-pressed="true" aria-label={`เลิกกรอง ยังไม่ผ่าน: ${activeCheck.label}`} onClick={() => setFilter("all")}>
                  ยังไม่ผ่าน: {activeCheck.label} ✕
                </button>
              )}
            </div>
          </div>
          <div className="nxswc-hd" aria-hidden="true">
            <span>ใบสิทธิ์</span><span>สิทธิ์ที่ซื้อเทียบกับที่ใช้</span><span>อายุสิทธิ์</span><span>หลักฐาน</span><span className="text-right">ผล</span>
          </div>
          {shown.length === 0 ? (
            <p className="nxswc-none">{activeCheck ? "ทุกใบผ่านข้อนี้" : "ไม่มีใบสิทธิ์ในกลุ่มนี้"}</p>
          ) : shown.map((r) => {
            const result = licenseResult(r);
            const multi = r.plans.length > 1;
            const tone = termTone(r.daysToExpiry, LICENSE_EXPIRING_DAYS);
            return (
              <Link key={r.id} href={`/software/${r.id}`} className={`nxswc-row${multi ? " nxsw-hue" : ""}`} aria-label={`เปิดใบสิทธิ์ ${r.name} ผล ${RESULT_LABEL[result]}`}>
                <div className="nxswc-id">
                  <span className="nxsw-logo" aria-hidden="true">
                    {r.logoUrl
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={r.logoUrl} alt="" />
                      : r.name.slice(0, 2).toUpperCase()}
                  </span>
                  <div><b>{r.name}</b><small>{r.kindLabel || "ไม่ได้ระบุผู้ผลิต"}</small></div>
                </div>
                <span className="nxsw-verdict" style={vars({ "--c": TONE[result] })}>{RESULT_LABEL[result]}</span>
                <div className="pl">
                  <p className="lb">สิทธิ์ที่ซื้อเทียบกับที่ใช้</p>
                  {r.plans.map((p, pi) => {
                    const dot = multi ? <i className={`dot ${planClass(pi)}`.trim()} aria-hidden="true" /> : null;
                    if (p.total == null) {
                      return <div key={p.id} className="nxsw-plan"><span className="pn">{dot}{p.name}</span><span /><span className="pv">{p.used}<small>ไม่ได้ระบุจำนวนสิทธิ์</small></span></div>;
                    }
                    const max = Math.max(p.used, p.total, 1) * 1.04;
                    const over = p.used > p.total;
                    return (
                      <div key={p.id} className="nxsw-plan">
                        <span className="pn">{dot}{p.name}</span>
                        <span className="nxsw-meter" role="img" aria-label={`ใช้ ${p.used} จากสิทธิ์ ${p.total}`}>
                          <i className={planClass(pi) || undefined} style={{ width: `${(Math.min(p.used, p.total) / max) * 100}%` }} />
                          {over && <i className="over" style={{ left: `${(p.total / max) * 100}%`, width: `${((p.used - p.total) / max) * 100}%` }} />}
                          <u style={{ left: `${(p.total / max) * 100}%` }} />
                        </span>
                        <span className="pv">{p.used} / {p.total}{over ? <small className="over">เกิน {p.used - p.total}</small> : <small>ว่าง {p.total - p.used}</small>}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="nxswc-term">
                  <p className="lb">อายุสิทธิ์</p>
                  <b>{r.endLabel ? `ถึง ${r.endLabel}` : "ไม่มีวันหมดอายุ"}</b>
                  {r.endLabel && <small style={tone ? vars({ "--c": tone }) : undefined}>{termText(r.daysToExpiry)}</small>}
                </div>
                <div className="nxswc-ev">
                  <p className="lb">หลักฐาน</p>
                  <Evidence ok={r.hasContract} yes="สัญญา / ใบสั่งซื้อ" no="ไม่มีสัญญา" />
                  <Evidence ok={r.keyCount > 0} yes={`คีย์ ${r.keyCount} รายการ`} no="ไม่มีคีย์" />
                  <Evidence ok={!!r.isoNo} yes={`ทะเบียน ISO ${r.isoNo}`} no="ยังไม่ผูกทะเบียน ISO" />
                </div>
              </Link>
            );
          })}
          <div className="nxswc-meth">
            <div><small>ขอบเขต</small><span>ใบสิทธิ์ที่ใช้งานอยู่ {rows.length} ใบ · ไม่รวมที่ยกเลิกแล้ว {cancelledCount} ใบ</span></div>
            <div><small>นับที่นั่งที่ใช้จาก</small><span>{[...seatBases, "ที่นั่งที่บันทึกมือในใบสิทธิ์"].join(" · ")}</span></div>
            <div><small>เกณฑ์ใกล้หมดอายุ</small><span>เหลือไม่เกิน {LICENSE_EXPIRING_DAYS} วัน นับตามเวลาไทย</span></div>
            <div><small>แผนของใบเดียวกัน</small><span>ตรวจแยกรายแผน แผนที่ว่างชดเชยแผนที่เกินไม่ได้</span></div>
          </div>
        </section>
      </div>
    </div>
  );
}

function Evidence({ ok, yes, no }: { ok: boolean; yes: string; no: string }) {
  return (
    <span className={ok ? "y" : "n"}>
      {ok ? <Check className="nxsw-ic" aria-hidden="true" /> : <Minus className="nxsw-ic" aria-hidden="true" />}
      {ok ? yes : no}
    </span>
  );
}
