"use client";

import { Select } from "@/components/ui/select";
import { useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import * as RP from "@radix-ui/react-popover";
import { Check, ChevronRight, Download, Lock, MoreHorizontal, Presentation } from "lucide-react";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-kpi.css";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { KPI_STATUS_META } from "@/components/kpi/kpi-status";
import { NxKpiChart, type NxKpiPoint } from "@/components/kpi/nx-kpi-chart";
import { Status } from "@/components/kpi/nx-kpi-parts";
import type { KpiStatus } from "@/lib/kpi/compute";
import { KPI_ROLE_ORDER, kpiRoleLabel } from "@/lib/kpi/definitions";
import { buildKpiTodos, countKpiCells, periodsText, type KpiOverviewCell, type KpiOverviewRow } from "@/lib/kpi/overview-view.pure";
import type { ReportSpec } from "@/lib/export/report-document";
import { REPORT_FONT_PT_CHOICES } from "@/lib/export/report-font";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { useReportFontPt } from "@/lib/export/use-report-font-pt";

/** ตัวกรองของตารางรายเดือน — สถานะของงวด หรือ "locked" (ส่งรายงานแล้ว) */
type Filter = "" | "pass" | "fail" | "empty" | "locked";
const FILTER_LABEL: Record<Exclude<Filter, "">, string> = { pass: "ถึงเป้า", fail: "ไม่ถึงเป้า", empty: "ยังไม่กรอก", locked: "ส่งรายงานแล้ว" };
const LEGEND: KpiStatus[] = ["pass", "fail", "empty", "annual_target", "no_target", "unavailable", "future"];
const TODO_FIRST = 5;

const hitCell = (c: KpiOverviewCell, f: Filter) => c.effective && (f === "locked" ? c.locked : c.status === f);
/** ค่าในช่องตาราง: ย่อหน่วยเวลาให้พอดีช่อง 56px ("10 นาที" → "10น.") */
const shortValue = (v: string) => v.replace(" นาที", "น.").replace(" ชม.", "ชม.");

/**
 * ภาพรวม KPI (/kpi) — แบบ A "สมุดส่งผลประจำงวด" ธีม nx
 * เรื่องที่ต้องทำต่ออยู่บนสุด (รวม "ยังไม่ได้กรอก" กับ "จุดที่น่าเป็นห่วง" ของหน้าเดิม) · แถบสัดส่วนสถานะกดกรองตารางรายเดือน
 * ตัวเลขทุกตัวมาจาก loadKpiYear() ผ่าน page.tsx — ไฟล์นี้ไม่คำนวณผลของ KPI เอง
 */
export function NxKpiOverview({ year, years, rows, trend, holidaysConfigured, pdfSpec, canAdmin }: {
  year: number;
  years: number[];
  rows: KpiOverviewRow[];
  trend: NxKpiPoint[];
  holidaysConfigured: boolean;
  pdfSpec: ReportSpec;
  canAdmin: boolean;
}) {
  const [filter, setFilter] = useState<Filter>("");
  const [todoAll, setTodoAll] = useState(false);
  const be = year + 543;
  const n = countKpiCells(rows);
  const judged = n.pass + n.fail;
  const todos = buildKpiTodos(rows);
  const shown = todoAll ? todos : todos.slice(0, TODO_FIRST);
  const hit = (r: KpiOverviewRow) => !filter || r.cells.some((c) => hitCell(c, filter));

  const monthly = rows.filter((r) => r.cadence === "monthly");
  const current = monthly.filter((r) => !r.retired);
  const retired = monthly.filter((r) => r.retired && hit(r));
  const others = rows.filter((r) => r.cadence !== "monthly");
  const roles = [...KPI_ROLE_ORDER, ...new Set(current.map((r) => r.role).filter((r) => !KPI_ROLE_ORDER.includes(r)))];
  const toggle = (f: Filter) => setFilter((v) => (v === f ? "" : f));
  const key = (f: Exclude<Filter, "">, count: number) => (
    <button type="button" className="nxkpi-key" data-s={f} aria-pressed={filter === f} onClick={() => toggle(f)}>
      <b>{count}</b>
      <span><i />{FILTER_LABEL[f]}</span>
    </button>
  );

  return (
    <div className="nxr nxrp nxkpi">
      <div className="nxr-wrap nx-enter">
        <div className="nxrp-title">
          <div>
            <h1>ตัวชี้วัด KPI</h1>
            <p>ใบบันทึก KPI (FM-MR-16-1) · ปีงบ {be}</p>
          </div>
          <OverviewTools year={year} years={years} pdfSpec={pdfSpec} canAdmin={canAdmin} />
        </div>

        {/* เตือนก่อนที่ตัวเลขจะผิดโดยไม่มีใครรู้ — ไม่คำนวณเงียบ ๆ แล้วให้ค่าที่เชื่อไม่ได้ */}
        {!holidaysConfigured && (
          <div className="nxkpi-banner" role="status">
            <b>ยังไม่ได้ตั้งวันหยุดของปี {be}</b>
            <span>ตัวเลขที่คิดจากเวลาทำการ (เช่น แก้เสร็จภายใน SLA) ยังไม่หักวันหยุดนักขัตฤกษ์</span>
            <Link className="nxkpi-link" href="/settings/service-desk?tab=holidays">ตั้งวันหยุด</Link>
          </div>
        )}

        <div className="nxkpi-top">
          <section className="nx-card nx-still nxkpi-hero">
            <span className="nxkpi-k">ผลปี {be} ถึงตอนนี้</span>
            <div className="nxkpi-fig">
              <span className="nxkpi-num">{judged ? Math.round((n.pass / judged) * 100) : "—"}{judged > 0 && <small>%</small>}</span>
              <p>{judged ? `ถึงเป้า ${n.pass} จาก ${judged} งวดที่ตัดสินแล้ว` : "ยังไม่มีงวดที่ตัดสินผล"}</p>
            </div>
            <div className="nxkpi-bar" role="img" aria-label={`ถึงเป้า ${n.pass} ไม่ถึงเป้า ${n.fail} ยังไม่กรอก ${n.empty}`}>
              {(["pass", "fail", "empty"] as const).map((s) => n[s] > 0 && <i key={s} data-s={s} style={{ flex: n[s] }} />)}
            </div>
            <div className="nxkpi-keys" role="group" aria-label="กรองตารางรายเดือนตามสถานะ">
              {key("pass", n.pass)}{key("fail", n.fail)}{key("empty", n.empty)}{key("locked", n.locked)}
            </div>
          </section>

          <section className="nx-card nx-still nxkpi-todo">
            <div className="nxkpi-h"><h2>ต้องทำต่อ</h2><span>{todos.length} เรื่อง</span></div>
            {todos.length === 0 ? (
              <p className="nxkpi-empty">ไม่มีงวดที่ค้างกรอก และไม่มีข้อที่ไม่ถึงเป้าติดกัน</p>
            ) : (
              <ul>
                {shown.map((t) => (
                  <li key={`${t.key}:${t.kind}`}>
                    <Link href={`/kpi/${t.key}?year=${year}`}>
                      <span className="nxkpi-code">{t.code}</span>
                      <span>
                        <b>{t.name}</b>
                        <small data-s={t.kind === "empty" ? "empty" : "fail"}>
                          <i />
                          {t.kind === "empty" ? `ยังไม่กรอก ${periodsText(t.periods)}` : `ไม่ถึงเป้า ${t.periods.length} เดือนติดกัน (${t.periods.join(", ")})`}
                        </small>
                      </span>
                      <em>{t.kind === "fail_streak" ? "เขียนคำอธิบาย" : t.auto ? "ตรวจผล" : "กรอกผล"}<ChevronRight aria-hidden="true" /></em>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {todos.length > TODO_FIRST && (
              <button type="button" className="nxkpi-more" aria-expanded={todoAll} onClick={() => setTodoAll((v) => !v)}>
                {todoAll ? "ย่อรายการ" : `ดูอีก ${todos.length - TODO_FIRST} เรื่อง`}
              </button>
            )}
          </section>
        </div>

        <div className="nxkpi-sec">
          <div className="nxkpi-h">
            <h2>ผลรายเดือน ปี {be}{filter ? ` · เฉพาะข้อที่มีงวด “${FILTER_LABEL[filter]}”` : ""}</h2>
            {filter ? <button type="button" className="nxr-btn" onClick={() => setFilter("")}>ล้างตัวกรอง</button> : <span>กดช่องเพื่อดูค่าและเปิดใบของข้อนั้น</span>}
          </div>
          {monthly.length === 0 && <section className="nx-card nx-still nxkpi-box"><p className="nxkpi-empty">ยังไม่มี KPI รายเดือน เพิ่มได้ที่หน้าตั้งค่า KPI</p></section>}
          {roles.map((role) => {
            const list = current.filter((r) => r.role === role && hit(r));
            if (list.length === 0) return null;
            return (
              <section key={role} className="nx-card nx-still nxkpi-box">
                <div className="nxkpi-h"><h2>{kpiRoleLabel(role)}</h2><span>{list.length} ข้อ</span></div>
                <Matrix rows={list} year={year} filter={filter} caption={`สถานะ KPI รายเดือนของปี ${be} — ${kpiRoleLabel(role)}`} />
              </section>
            );
          })}
          {filter && current.length > 0 && !current.some(hit) && (
            <section className="nx-card nx-still nxkpi-box"><p className="nxkpi-empty">ชุดปัจจุบันไม่มีงวดที่ “{FILTER_LABEL[filter]}”</p></section>
          )}
          {/* ชุดที่สิ้นสุดแล้ว (เช่น KPI เดิมถึง ส.ค. 2569) พับไว้ล่าง — ไม่ให้ปนกับชุดที่ใช้อยู่ตอนนี้ · กางเองเมื่อตัวกรองไปโดน */}
          {retired.length > 0 && (
            <section className="nx-card nx-still nxkpi-box">
              <details className="nxkpi-old" key={filter} open={filter !== "" || undefined}>
                <summary>ชุดเดิมที่สิ้นสุดแล้ว · {retired.length} ข้อ<span>กางดู</span></summary>
                <Matrix rows={retired} year={year} filter={filter} caption={`สถานะ KPI รายเดือนของปี ${be} — ชุดเดิมที่สิ้นสุดแล้ว`} />
              </details>
            </section>
          )}
          <div className="nxkpi-lgd">
            {LEGEND.map((s) => <Status key={s} status={s} label={`${KPI_STATUS_META[s].glyph ? `${KPI_STATUS_META[s].glyph} ` : ""}${KPI_STATUS_META[s].label}`} />)}
            <span className="nxkpi-st" data-s="locked"><Lock aria-hidden="true" />ส่งรายงานแล้ว</span>
          </div>
        </div>

        {others.length > 0 && (
          <section className="nx-card nx-still nxkpi-box">
            <div className="nxkpi-h"><h2>รายไตรมาส / รายปี</h2><span>{others.length} ข้อ</span></div>
            <ul className="nxkpi-others">
              {others.map((r) => (
                <li key={r.id}>
                  <Link className="nxkpi-link" href={`/kpi/${r.key}?year=${year}`}>{r.name}</Link>
                  <span className="nxkpi-hint">{r.cadence === "quarterly" ? "รายไตรมาส" : "รายปี"}{r.targetText ? ` · เป้า ${r.targetText}` : ""}</span>
                  <div>{r.cells.filter((c) => c.effective).map((c) => <Status key={c.month} status={c.status} label={`${c.short}: ${c.valueText ?? "—"} · ${KPI_STATUS_META[c.status].label}`} />)}</div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="nx-card nx-still nxkpi-box">
          <div className="nxkpi-h"><h2>% ผ่านเกณฑ์รวมทุกข้อ รายเดือน</h2><span>เส้นประ = เดือนที่ยังไม่จบ</span></div>
          {trend.some((p) => p.v != null)
            ? <NxKpiChart points={trend} max={100} ticks={[0, 50, 100]} suffix="%" line ariaLabel="แนวโน้มร้อยละของงวดที่ผ่านเกณฑ์ รายเดือน" />
            : <p className="nxkpi-empty">ยังไม่มีข้อมูลพอจะวาดกราฟแนวโน้ม</p>}
        </section>
      </div>
    </div>
  );
}

/** ตารางสถานะรายเดือนของ KPI ชุดหนึ่ง — จอแคบ (เนื้อหา ≤960px) กลายเป็นการ์ดต่อข้อ ช่องละเดือนพร้อมชื่อเดือนและค่า */
function Matrix({ rows, year, filter, caption }: { rows: KpiOverviewRow[]; year: number; filter: Filter; caption: string }) {
  const head = rows[0]?.cells ?? [];
  return (
    <table className={`nxkpi-mx${filter ? " flt" : ""}`}>
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          <th scope="col">ตัวชี้วัด</th>
          {head.map((c) => <th key={c.month} scope="col">{c.short}</th>)}
          <th scope="col">รวมทั้งปี</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <th scope="row">
              <Link href={`/kpi/${r.key}?year=${year}`}>
                <span className="nxkpi-code">{r.code}</span>
                <span style={{ minWidth: 0 }}>
                  <b>{r.name}</b>
                  {r.targetText && <small>เป้า {r.targetText}</small>}
                </span>
              </Link>
            </th>
            {r.cells.map((c) => (
              <td key={c.month}>
                {c.effective
                  ? <Cell cell={c} row={r} year={year} hit={filter !== "" && hitCell(c, filter)} />
                  : <span className="nxkpi-na" title="ไม่ได้บังคับใช้ในงวดนี้">·</span>}
              </td>
            ))}
            <td className="tot">
              {r.totalText}
              {r.yearStatus && <Status status={r.yearStatus} />}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** ช่อง 1 งวด — กดแล้วเห็นค่าจริงและลิงก์ไปใบของข้อนั้น (มือถือไม่มี hover จึงต้องกดได้) · เนื้อหาเด้งอยู่นอก .nasx ใช้ token กลาง */
function Cell({ cell, row, year, hit }: { cell: KpiOverviewCell; row: KpiOverviewRow; year: number; hit: boolean }) {
  const meta = KPI_STATUS_META[cell.status];
  return (
    <RP.Root>
      <RP.Trigger className={`nxkpi-c${hit ? " hit" : ""}`} data-s={cell.status} aria-label={`${cell.label}: ${meta.label}${cell.valueText ? ` (${cell.valueText})` : ""}${cell.locked ? " ส่งรายงานแล้ว" : ""}`}>
        <s>{cell.short}</s>
        <span aria-hidden="true">{meta.glyph}</span>
        {cell.valueText && <u>{shortValue(cell.valueText)}</u>}
        {cell.locked && <Lock aria-hidden="true" />}
      </RP.Trigger>
      <RP.Portal>
        <RP.Content side="top" sideOffset={6} collisionPadding={12} className="pointer-events-auto z-[120] w-56 rounded-xl border border-border bg-popover p-3 text-sm shadow-[0_18px_50px_-18px_rgba(0,0,0,0.55)]">
          <p className="font-semibold text-foreground">{cell.label} {year + 543}</p>
          <p className="mt-1 text-muted-foreground">{meta.label}{cell.locked ? " · ส่งรายงานแล้ว (ล็อกค่า)" : ""}</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{cell.valueText ?? "—"}</p>
          <p className="mt-1 text-muted-foreground">{row.code} {row.name}</p>
          <Link href={`/kpi/${row.key}?year=${year}`} className="mt-1 inline-flex min-h-11 items-center text-primary underline-offset-4 hover:underline">เปิดใบ KPI →</Link>
          <RP.Arrow className="fill-popover" />
        </RP.Content>
      </RP.Portal>
    </RP.Root>
  );
}

/** ปี · ส่งออก PDF ภาพรวม · เมนูตัวเลือก (ขนาดตัวอักษรและโหมดสีของ PDF เก็บใน localStorage ใช้ร่วมทั้งแอป) */
function OverviewTools({ year, years, pdfSpec, canAdmin }: { year: number; years: number[]; pdfSpec: ReportSpec; canAdmin: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [inkSaver, setInkSaver] = useInkSaver();
  const [fontPt, setFontPt] = useReportFontPt();

  async function exportPdf() {
    setBusy(true);
    try {
      const { downloadReportPdf } = await import("@/lib/export/report-document");
      await downloadReportPdf({ ...pdfSpec, inkSaver, page: { ...pdfSpec.page, fontPt } }, `kpi-overview-${year}.pdf`);
    } catch (e) {
      console.error("kpi overview pdf failed", e);
      toast.error("สร้าง PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="nxkpi-tools">
      {/* ปีเป็นปีปฏิทิน (ม.ค.–ธ.ค. ตามฟอร์ม FM-MR-16-1) เก็บใน URL ให้แชร์ลิงก์และกดย้อนกลับได้ */}
      <Select className="nxkpi-sel" aria-label="ปีของใบ KPI" value={String(year)} disabled={pending}
        onChange={(e) => { const y = e.target.value; startTransition(() => router.push(`/kpi?year=${y}`)); }}>
        {years.map((y) => <option key={y} value={y}>พ.ศ. {y + 543}</option>)}
      </Select>
      <Link className="nxr-btn" href={`/kpi/present?year=${year}`}><Presentation aria-hidden="true" />นำเสนอ</Link>
      <button type="button" className="nxr-btn" disabled={busy} onClick={exportPdf}><Download aria-hidden="true" />{busy ? "กำลังสร้าง…" : "ส่งออก PDF ภาพรวม"}</button>
      <DropdownMenu>
        <DropdownMenuTrigger className="nxr-btn" aria-label="ตัวเลือกเพิ่มเติม"><MoreHorizontal aria-hidden="true" /></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          {REPORT_FONT_PT_CHOICES.map((c) => (
            <DropdownMenuItem key={c.pt} className="min-h-11 text-sm" role="menuitemradio" aria-checked={fontPt === c.pt} onSelect={(e) => { e.preventDefault(); setFontPt(c.pt); }}>
              <Check className={`h-4 w-4 ${fontPt === c.pt ? "text-primary" : "text-transparent"}`} aria-hidden /> ตัวอักษรของ PDF {c.label} {c.pt}pt
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem className="min-h-11 text-sm" role="menuitemcheckbox" aria-checked={inkSaver} onSelect={(e) => { e.preventDefault(); setInkSaver(!inkSaver); }}>
            <Check className={`h-4 w-4 ${inkSaver ? "text-primary" : "text-transparent"}`} aria-hidden /> PDF แบบประหยัดหมึก
          </DropdownMenuItem>
          <DropdownMenuItem asChild className="min-h-11 text-sm"><Link href="/settings/service-desk?tab=holidays">ตั้งเวลาทำการ / วันหยุดองค์กร</Link></DropdownMenuItem>
          {canAdmin && <DropdownMenuItem asChild className="min-h-11 text-sm"><Link href="/kpi/settings">ตั้งค่า KPI (เป้า ช่วงบังคับใช้)</Link></DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
