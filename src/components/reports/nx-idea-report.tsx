"use client";

import { Select } from "@/components/ui/select";
import * as React from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { Presentation } from "lucide-react";
import { NxPdfActions } from "@/components/reports/nx-report-toolbar";
import { IDEA_STATUS_META, IDEA_STATUS_ORDER, IDEA_SYSTEM_TAG_LABEL } from "@/lib/idea/status";
import { FY_MONTHS, NO_DEPT, TH_MONTHS_SHORT, buildIdeaReport, shortThaiDate, type IdeaReportRow } from "@/lib/idea/report.pure";
import { buildIdeaReportSpec, ideaReportExcelRows } from "@/lib/export/idea-report-spec";
import type { IdeaStatus, IdeaSystemTag } from "@prisma/client";
import "@/components/repairs/nx-repair-report.css";
import "./nx-report-ideas.css";

const PER = 10;
const PST: Record<string, string> = { pending: "รอเริ่ม", in_progress: "กำลังทำ", done: "เสร็จแล้ว", delayed: "ล่าช้า" };

/** ปุ่มของหัวหน้า: ปีงบ · นำเสนอ · Excel/พิมพ์/PDF */
export function IdeaReportActions({ fy, years, rows, generatedAt, preparedBy }: { fy: number; years: number[]; rows: IdeaReportRow[]; generatedAt: string; preparedBy: string | null }) {
  const router = useRouter();
  const spec = React.useMemo(() => buildIdeaReportSpec({ fy, rows, report: buildIdeaReport(rows), generatedAt, preparedBy: preparedBy ? { name: preparedBy } : undefined }), [fy, rows, generatedAt, preparedBy]);
  const excel = React.useMemo(() => ideaReportExcelRows(rows), [rows]);
  return (
    <div className="nxir-bar">
      <Select className="nxir-in" aria-label="ปีงบประมาณ" value={fy} onChange={(e) => router.push(`/reports/ideas?fy=${e.target.value}`)}>
        {years.map((y) => <option key={y} value={y}>ปีงบ {y}</option>)}
      </Select>
      <Link className="nxr-btn" href={`/reports/ideas/present?fy=${fy}`}><Presentation aria-hidden="true" />นำเสนอ</Link>
      <NxPdfActions pdfSpec={spec} pdfName={`ideas-report-${fy}`} excelRows={excel} excelName={`ideas-report-${fy}`} />
    </div>
  );
}

type Filter = { st: IdeaStatus | null; tag: IdeaSystemTag | null; dept: string | null; q: string; page: number };

export function NxIdeaReport({ fy, rows, started }: { fy: number; rows: IdeaReportRow[]; started: number }) {
  const r = React.useMemo(() => buildIdeaReport(rows), [rows]);
  const [F, setF] = React.useState<Filter>({ st: null, tag: null, dept: null, q: "", page: 1 });
  const set = (p: Partial<Filter>) => setF((f) => ({ ...f, page: 1, ...p }));
  const toggle = <K extends "st" | "tag" | "dept">(k: K, v: Filter[K]) => set({ [k]: F[k] === v ? null : v } as Partial<Filter>);

  const stMax = Math.max(1, ...IDEA_STATUS_ORDER.map((s) => r.byStatus[s]));
  const mMax = Math.max(1, ...r.byMonth);
  const tags: IdeaSystemTag[] = ["his", "crm", "other"];
  const tMax = Math.max(1, ...tags.map((t) => r.byTag[t]));
  const pMax = Math.max(1, ...r.proposers.map((p) => p.count));
  const aMax = Math.max(1, ...r.affected.map((a) => a.people));

  const q = F.q.trim().toLowerCase();
  const list = rows
    .filter((x) => (!F.st || x.status === F.st) && (!F.tag || x.systemTag === F.tag) && (!F.dept || (x.department ?? NO_DEPT) === F.dept)
      && (!q || `${x.ideaNo} ${x.title} ${x.department ?? ""}`.toLowerCase().includes(q)))
    .sort((a, b) => b.createdDate.localeCompare(a.createdDate) || b.id - a.id);
  const pages = Math.max(1, Math.ceil(list.length / PER));
  const page = Math.min(F.page, pages);
  const pg = list.slice((page - 1) * PER, page * PER);
  const chips = ([F.st && ["st", `สถานะ: ${IDEA_STATUS_META[F.st].label}`], F.tag && ["tag", `ระบบ: ${IDEA_SYSTEM_TAG_LABEL[F.tag]}`], F.dept && ["dept", `แผนก: ${F.dept}`]]
    .filter(Boolean) as [keyof Filter, string][]);

  return (
    <div className="nxir">
      <div className="nxir-hero">
        <section className="nxir-card" aria-labelledby="nxir-h1">
          <h2 id="nxir-h1">ส่งเข้ามาในปีงบนี้</h2>
          <div className="nxir-big"><b>{r.total}</b><span>ใบ</span><small>ตัดสินแล้ว <b>{r.decided}</b> ใบ · ยังเปิดอยู่ <b>{r.open}</b> ใบ (ใหม่ กำลังพิจารณา พักไว้)</small></div>
        </section>
        <section className="nxir-card nxir-rate" aria-labelledby="nxir-h2">
          <h2 id="nxir-h2">อัตรายกเป็นโครงการ</h2>
          <div className="v">{r.promotionRate == null ? <><b className="nil">—</b><span>ยังไม่มีใบที่ตัดสินในปีงบนี้</span></> : <><b>{r.promotionRate}%</b><span>{r.promoted} จาก {r.decided} ใบที่ตัดสินแล้ว</span></>}</div>
          <div className="nxir-split" role="img" aria-label={`ยกเป็นโครงการ ${r.promoted} ใบ ไม่ผ่าน ${r.rejected} ใบ`}>
            {r.decided > 0 && <><i className="p" style={{ width: `${(r.promoted / r.decided) * 100}%` }} /><i className="x" style={{ width: `${(r.rejected / r.decided) * 100}%` }} /></>}
          </div>
          <div className="nxir-key"><span style={{ "--c": "var(--nx-text)" } as React.CSSProperties}>ยกเป็นโครงการ {r.promoted}</span><span style={{ "--c": "var(--nx-crit)" } as React.CSSProperties}>ไม่ผ่าน {r.rejected}</span></div>
          <p className="nxir-note">คิดจากใบที่ตัดสินแล้วเท่านั้น ใบที่ยังพิจารณาหรือพักไว้ไม่นับทั้งเศษและส่วน</p>
        </section>
      </div>

      <section aria-labelledby="nxir-h3">
        <h2 id="nxir-h3" className="nxir-sec-h">สถานะตอนนี้ · กดเพื่อกรองรายการท้ายหน้า</h2>
        <div className="nxir-pipe">
          {IDEA_STATUS_ORDER.map((s, i) => {
            const c = r.byStatus[s];
            return (
              <button key={s} type="button" className={`nxir-st s-${s}${c ? "" : " zero"}`} aria-pressed={F.st === s} onClick={() => toggle("st", s)}>
                <em>{i < 2 ? "รอตัดสิน" : s === "parked" ? "ยังไม่ปิด" : "ปิดเรื่อง"}</em><b>{c}</b><span>{IDEA_STATUS_META[s].label}</span>
                <i style={{ "--p": `${(c / stMax) * 100}%` } as React.CSSProperties} />
              </button>
            );
          })}
        </div>
      </section>

      <div className="nxir-grid">
        <section className="nxir-card c8" aria-labelledby="nxir-h4">
          <h2 id="nxir-h4">ส่งเข้ารายเดือน <small>ปีงบ {fy}</small></h2>
          <div className="nxir-mon" role="img" aria-label={FY_MONTHS.map((m, i) => `${TH_MONTHS_SHORT[m - 1]} ${r.byMonth[i]} ใบ`).join(", ")}>
            {FY_MONTHS.map((m, i) => {
              const fut = i >= started;
              return (
                <div key={m} className={fut ? "fut" : ""}>
                  <div className="bar"><b>{fut ? "–" : r.byMonth[i]}</b><i style={{ "--v": fut ? 0 : r.byMonth[i] / mMax } as React.CSSProperties} /></div>
                  <em>{TH_MONTHS_SHORT[m - 1]}</em>
                </div>
              );
            })}
          </div>
          {started < 12 && <p className="nxir-note">เดือนที่ยังไม่ถึงแสดงเป็นเส้นประ</p>}
        </section>

        <section className="nxir-card c4" aria-labelledby="nxir-h5">
          <h2 id="nxir-h5">แยกตามระบบ <small>กดเพื่อกรอง</small></h2>
          <ul className="nxir-rows">
            {tags.map((t, i) => (
              <li key={t}><button type="button" className="nxir-row" aria-pressed={F.tag === t} onClick={() => toggle("tag", t)} style={{ "--c": `var(--nx-c${i + 1})` } as React.CSSProperties}>
                <span>{IDEA_SYSTEM_TAG_LABEL[t]}</span><b>{r.byTag[t]} ใบ</b><i style={{ "--p": `${(r.byTag[t] / tMax) * 100}%` } as React.CSSProperties} />
              </button></li>
            ))}
          </ul>
        </section>

        <section className="nxir-card c6" aria-labelledby="nxir-h6">
          <h2 id="nxir-h6">แผนกที่เสนอ <small>นับใบ · กดเพื่อกรอง</small></h2>
          {r.proposers.length ? (
            <ul className="nxir-rows">
              {r.proposers.map((p) => (
                <li key={p.name}><button type="button" className="nxir-row" aria-pressed={F.dept === p.name} onClick={() => toggle("dept", p.name)}>
                  <span>{p.name}</span><b>{p.count} ใบ</b><i style={{ "--p": `${(p.count / pMax) * 100}%` } as React.CSSProperties} />
                </button></li>
              ))}
            </ul>
          ) : <p className="nxir-empty">ยังไม่มีไอเดียในปีงบนี้</p>}
        </section>

        <section className="nxir-card c6" aria-labelledby="nxir-h7">
          <h2 id="nxir-h7">แผนกที่เจอปัญหาเดียวกัน <small>นับคน ตามแผนกปัจจุบันของพนักงาน</small></h2>
          {r.affected.length ? (
            <ul className="nxir-rows">
              {r.affected.map((a) => (
                <li key={a.name}><div className="nxir-row" style={{ "--c": "var(--nx-c3)" } as React.CSSProperties}>
                  <span>{a.name}</span><b>{a.people} คน<small>{a.ideas} ใบ</small></b><i style={{ "--p": `${(a.people / aMax) * 100}%` } as React.CSSProperties} />
                </div></li>
              ))}
            </ul>
          ) : <p className="nxir-empty">ยังไม่มีใครกด &quot;เจอปัญหาเดียวกัน&quot; กับไอเดียของปีงบนี้</p>}
        </section>

        <section className="nxir-card c6" aria-labelledby="nxir-h8">
          <h2 id="nxir-h8">เจอปัญหาเดียวกันมากที่สุด <small>10 อันดับ · เฉพาะใบที่ยังไม่ปิดเรื่อง</small></h2>
          {r.top.length ? (
            <ol className="nxir-top">
              {r.top.map((x, i) => (
                <li key={x.id}><Link className="nxir-tp" href={`/ideas?id=${x.id}`} aria-label={`เปิดไอเดีย ${x.ideaNo}`}>
                  <em>{i + 1}</em><span>{x.title}</span><small>{IDEA_SYSTEM_TAG_LABEL[x.systemTag]} · {x.department ?? NO_DEPT} · {IDEA_STATUS_META[x.status].label}</small><b>{x.supporters.length} คน</b>
                </Link></li>
              ))}
            </ol>
          ) : <p className="nxir-empty">ยังไม่มีใบที่เปิดอยู่และมีคนกด</p>}
        </section>

        <section className="nxir-card c6 nxir-tblc" aria-labelledby="nxir-h9">
          <h2 id="nxir-h9">โครงการที่มาจากไอเดีย <small>%Result คำนวณแบบเดียวกับหมวดงบ</small></h2>
          {r.projects.length ? (
            <table className="nxir-tbl">
              <thead><tr><th>โครงการ</th><th>สถานะ</th><th>%Result</th></tr></thead>
              <tbody>
                {r.projects.map((x) => (
                  <tr key={x.id}>
                    <td><Link className="stretch" href={`/budget/projects/${x.project!.id}`}>{x.project!.name}</Link><div className="nxir-mono" style={{ color: "var(--nx-muted)", marginTop: 2 }}>จาก {x.ideaNo}</div></td>
                    <td data-l="สถานะ"><span className={`nxir-tag p-${x.project!.status}`}>{PST[x.project!.status]}</span></td>
                    <td data-l="%Result"><div className="nxir-pct"><i style={{ "--p": `${x.project!.resultPct}%` } as React.CSSProperties} /><span className="nw">{x.project!.resultPct}%</span></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="nxir-empty" style={{ padding: "6px 22px 24px", textAlign: "left" }}>ยังไม่มีไอเดียของปีงบนี้ที่ยกเป็นโครงการ</p>}
        </section>

        <section className="nxir-card c12 nxir-tblc" aria-labelledby="nxir-h10">
          <div className="nxir-tools">
            <h2 id="nxir-h10">ไอเดียในปีงบนี้ <b>{list.length} ใบ</b></h2>
            <input type="search" className="nxir-in" placeholder="ค้นหาเลขที่ ชื่อเรื่อง แผนก" aria-label="ค้นหาไอเดียในรายการ" value={F.q} onChange={(e) => set({ q: e.target.value })} />
          </div>
          {chips.length > 0 && (
            <div className="nxir-chips">
              {chips.map(([k, l]) => <button key={k} type="button" className="nxir-chip" aria-label={`เอาตัวกรอง ${l} ออก`} onClick={() => set({ [k]: null } as Partial<Filter>)}>{l} ✕</button>)}
            </div>
          )}
          {pg.length ? (
            <table className="nxir-tbl">
              <thead><tr><th>เลขที่</th><th>เรื่อง</th><th>ระบบ</th><th>แผนกผู้เสนอ</th><th>สถานะ</th><th className="r">เจอปัญหาเดียวกัน</th><th>วันที่ส่ง</th></tr></thead>
              <tbody>
                {pg.map((x) => (
                  <tr key={x.id}>
                    <td className="nxir-mono nw">{x.ideaNo}</td>
                    <td><Link className="stretch" href={`/ideas?id=${x.id}`}>{x.title}</Link></td>
                    <td data-l="ระบบ" className="mu">{IDEA_SYSTEM_TAG_LABEL[x.systemTag]}</td>
                    <td data-l="แผนก" className="mu">{x.department ?? NO_DEPT}</td>
                    <td><span className={`nxir-tag s-${x.status}`}>{IDEA_STATUS_META[x.status].label}</span></td>
                    <td data-l="เจอปัญหาเดียวกัน" className="r">{x.supporters.length} คน</td>
                    <td data-l="วันที่ส่ง" className="nw mu">{shortThaiDate(x.createdDate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="nxir-empty">{rows.length ? "ไม่มีไอเดียที่ตรงกับตัวกรอง" : "ยังไม่มีไอเดียที่ส่งเข้ามาในปีงบนี้"}</p>}
          <div className="nxir-pg">
            <span>{list.length ? `${(page - 1) * PER + 1}–${Math.min(page * PER, list.length)} จาก ${list.length} ใบ` : "0 ใบ"}</span>
            <div>
              <button type="button" className="nxr-btn" disabled={page <= 1} onClick={() => setF((f) => ({ ...f, page: page - 1 }))}>ก่อนหน้า</button>
              <span>หน้า {page} / {pages}</span>
              <button type="button" className="nxr-btn" disabled={page >= pages} onClick={() => setF((f) => ({ ...f, page: page + 1 }))}>ถัดไป</button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
