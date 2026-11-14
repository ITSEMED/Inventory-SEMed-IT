"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, PenLine, Plus, Search } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { VISIT_KIND_LABEL } from "@/lib/maintenance-status";
import { formatDuration, roundDurationMinutes } from "@/lib/utils/visit-round";
import {
  buildRibbon, dateKeyOf, dowOf, holdText, needsExpense, roundPhase, shiftKey, shortDate, shortDateYear, visitWait,
  WAIT_KINDS, WAIT_KIND_META, type VisitWait, type WaitKind, type WaitStep, type WaitTone,
} from "@/lib/maintenance/visit-view.pure";
import { CreateVisitDialog, type VendorOption } from "./create-visit-dialog";
import { VisitStepDialog, type StepRequest } from "./visit-dialogs";
import type { VisitRound } from "./visit-rounds";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-maintenance.css";

export type OverviewVisit = {
  id: number;
  visitNo: string;
  assetId: string;
  assetLabel: string;
  /** สถานที่ของเครื่อง (Asset.location) — null = ไม่ได้ระบุ */
  where: string | null;
  kind: "corrective" | "preventive";
  status: "open" | "completed" | "cancelled";
  vendorName: string | null;
  /** วันจบงาน หรือวันของรอบล่าสุด เป็น "YYYY-MM-DD" — ใช้เรียงและกรองใบที่ปิดแล้ว */
  doneKey: string;
  rounds: VisitRound[];
  partsCost: number;
  laborCost: number;
  totalCost: number | null;
  /** จำนวนใบเบิกจ่ายที่ผูกกับใบงานนี้ (ไม่นับที่ลบแล้ว) */
  expenseCount: number;
};

const TONE: Record<WaitTone, string> = { muted: "var(--nx-muted)", warn: "var(--nx-warn)", crit: "var(--nx-crit)", info: "var(--nx-info)", ok: "var(--nx-ok)" };
const STEP_ORDER: Record<WaitStep, number> = { missed: 0, onsite: 1, due: 2, unclosed: 3, sign: 4, rebook: 5, close: 6, upcoming: 7, none: 8 };
const PAGE_SIZE = 25;
const CLOSED_ID = "nxmv-closed";
type Period = "all" | "month" | "q" | "year";
const PERIOD_LABEL: Record<Period, string> = { all: "ย้อนหลัง 18 เดือน", month: "เดือนนี้", q: "90 วันล่าสุด", year: "ปีนี้" };
const tone = (c: string) => ({ "--c": c }) as CSSProperties;
const shortName = (v: OverviewVisit) => v.assetLabel || v.assetId;

/**
 * หน้ารายการ "ช่างเข้าซ่อมบำรุง (on-site)" ธีม nx — แบบที่อนุมัติ: docs/mockups/maintenance-nx-minimal.html (แบบ A)
 * เรียงตามคำถามของเจ้าบ้าน: ใครจะเข้ามาวันไหน → ใบงานไหนยังเปิดและตอนนี้รอใคร → ปิดแล้วจ่ายร้านไปเท่าไร
 * "รอใคร" และปุ่มขั้นถัดไปมาจาก visitWait() (lib/maintenance/visit-view.pure.ts) — ที่นี่ไม่คิดสถานะเอง
 * todayKey / nowHM เป็นเวลาไทยที่ server คิดแล้วส่งลงมา
 */
export function MaintenanceOverviewNx({ visits, vendors, todayKey, nowHM }: {
  visits: OverviewVisit[];
  vendors: VendorOption[];
  todayKey: string;
  nowHM: string;
}) {
  const router = useRouter();
  const [wait, setWait] = useState<WaitKind | "all">("all");
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [period, setPeriod] = useState<Period>("all");
  const [noExpense, setNoExpense] = useState(false);
  const [page, setPage] = useState(1);
  const [step, setStep] = useState<StepRequest | null>(null);

  // เรียงตามความเร่ง: เลยวันนัด → ช่างอยู่หน้างาน → ถึงวันนัด → งานฝั่งเรา → นัดไว้ข้างหน้า (ใกล้สุดก่อน)
  const open = useMemo(() => visits.filter((v) => v.status === "open").map((v) => ({ v, w: visitWait(v.rounds, todayKey, nowHM) }))
    .sort((a, b) => STEP_ORDER[a.w.step] - STEP_ORDER[b.w.step] || (a.w.round?.visitDate ?? "").localeCompare(b.w.round?.visitDate ?? "")), [visits, todayKey, nowHM]);
  const closed = useMemo(() => visits.filter((v) => v.status !== "open").sort((a, b) => b.doneKey.localeCompare(a.doneKey)), [visits]);
  const ribbon = useMemo(() => buildRibbon(open.map((x) => x.v), todayKey), [open, todayKey]);
  const missed = open.filter((x) => x.w.step === "missed");
  const shown = open.filter((x) => wait === "all" || x.w.kind === wait);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const from = period === "month" ? `${todayKey.slice(0, 7)}-01` : period === "q" ? shiftKey(todayKey, -90) : period === "year" ? `${todayKey.slice(0, 4)}-01-01` : "";
    return closed.filter((c) =>
      (!s || [c.visitNo, c.assetId, c.assetLabel, c.vendorName ?? "", c.where ?? ""].some((x) => x.toLowerCase().includes(s))) &&
      (!kind || c.kind === kind) && (!from || c.doneKey >= from) && (!noExpense || needsExpense(c)));
  }, [closed, q, kind, period, noExpense, todayKey]);
  const done = filtered.filter((c) => c.status === "completed");
  const sum = (k: "partsCost" | "laborCost") => done.reduce((t, c) => t + c[k], 0);
  const noExpenseCount = closed.filter(needsExpense).length;
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageNo = Math.min(page, pages);
  const startAt = (pageNo - 1) * PAGE_SIZE;
  const rows = filtered.slice(startAt, startAt + PAGE_SIZE);
  const refilter = (fn: () => void) => { fn(); setPage(1); };
  const goPage = (n: number) => { setPage(n); document.getElementById(CLOSED_ID)?.scrollIntoView({ block: "start" }); };

  const stepButton = (v: OverviewVisit, w: VisitWait<VisitRound>) => w.action.key === "close"
    ? <Link href={`/maintenance/${v.visitNo}`} className="nxr-btn" onClick={(e) => e.stopPropagation()}>{w.action.label}</Link>
    : <button type="button" className="nxr-btn" onClick={(e) => { e.stopPropagation(); setStep({ visitId: v.id, rounds: v.rounds, action: w.action.key as StepRequest["action"], todayKey }); }}>{w.action.label}</button>;

  const createButton = (pri: boolean) => (
    <CreateVisitDialog vendors={vendors} nx renderTrigger={(openDialog) => (
      <button type="button" className={pri ? "nxr-btn pri" : "nxr-btn"} onClick={openDialog}><Plus aria-hidden="true" />บันทึกการเข้าซ่อม</button>
    )} />
  );

  return (
    <div className="nxr nxrp nxmv">
      <div className="nxr-wrap">
        <header className="nxrp-title">
          <div>
            <h1>ช่างเข้าซ่อมบำรุงที่หน้างาน</h1>
            <p>ช่างจากร้านภายนอกเข้ามาทำงานกับอุปกรณ์ของเรา เก็บรอบที่เข้า เวลาเข้า-ออก ลายเซ็น และค่าใช้จ่าย</p>
          </div>
          {createButton(true)}
        </header>

        <section className="nxmv-sec" aria-label="ช่างเข้าหน้างาน 8 วัน">
          <div className="nxmv-sech">
            <h2>ช่างเข้าหน้างาน</h2>
            <p>วันนี้ถึง {dowOf(ribbon[ribbon.length - 1].key)} {shortDateYear(ribbon[ribbon.length - 1].key)}</p>
          </div>
          <div className="nxmv-panel">
            {missed.length > 0 && (
              <div className="nxmv-miss">
                <b>เลยวันนัด {missed.length} รอบ</b>
                <span>{missed.map(({ v, w }) => `${shortName(v)} ${w.note ?? ""}${v.vendorName ? ` · ${v.vendorName}` : ""}`).join(" , ")}</span>
                <Link href={`/maintenance/${missed[0].v.visitNo}`} className="nxr-btn">เปิดใบงาน</Link>
              </div>
            )}
            <div className="nxmv-rib">
              {ribbon.map((d, i) => (
                <div key={d.key} className={`nxmv-day${i === 0 ? " today" : ""}${d.events.length ? "" : " none"}`}>
                  <div className="nxmv-dh">
                    <span>{i === 0 ? "วันนี้ · " : ""}{dowOf(d.key)} {shortDate(d.key)}</span>
                    <b>{d.events.length}<small>รอบ</small></b>
                  </div>
                  {d.events.length > 0 ? (
                    <div className="nxmv-evs">
                      {d.events.map(({ visit: v, round: r }) => {
                        const phase = roundPhase(r);
                        const st = phase === "live" ? { t: `อยู่หน้างาน เข้า ${r.startTime}`, c: TONE.info }
                          : phase === "ended" ? { t: r.endTime ? `ออกแล้ว ${r.endTime}` : "จบรอบแล้ว", c: TONE.muted }
                          : i === 0 ? { t: "ยังไม่เข้า", c: TONE.warn } : null;
                        return (
                          <Link key={r.id} href={`/maintenance/${v.visitNo}`} className="nxmv-ev">
                            <time>{r.scheduledTime ? `นัด ${r.scheduledTime}` : "ไม่ระบุเวลา"}</time>
                            <b>{shortName(v)}</b>
                            <span>{[v.where, v.vendorName].filter(Boolean).join(" · ") || v.assetId}</span>
                            {st && <span className="st" style={tone(st.c)}>{st.t}</span>}
                          </Link>
                        );
                      })}
                    </div>
                  ) : <p className="nxmv-noev">ไม่มีนัด</p>}
                </div>
              ))}
            </div>
            <p className="nxmv-rest">วันที่ไม่แสดงคือวันที่ไม่มีนัด</p>
          </div>
        </section>

        <section className="nxmv-sec" aria-label="ใบงานที่ยังเปิดอยู่">
          <div className="nxmv-sech">
            <h2>ใบงานที่ยังเปิดอยู่<b>{open.length}</b></h2>
            {open.length > 0 && (wait === "all"
              ? <p>กดช่องด้านล่างเพื่อดูเฉพาะกลุ่ม</p>
              : <p>แสดง {shown.length} จาก {open.length} ใบ · <button type="button" className="nxmv-lnk" onClick={() => setWait("all")}>ดูทั้งหมด</button></p>)}
          </div>
          <div className="nxmv-panel">
            {open.length === 0 ? (
              <div className="nxmv-empty">
                <b>ยังไม่มีใบงานช่างเข้าหน้างาน</b>
                <p>เมื่อนัดช่างจากร้านภายนอกเข้ามาซ่อมหรือบำรุงรักษาอุปกรณ์ ให้บันทึกที่นี่ ระบบจะเก็บรอบที่ช่างเข้า เวลาเข้า-ออก ลายเซ็น และค่าใช้จ่ายของเครื่องนั้น</p>
                {createButton(false)}
              </div>
            ) : (
              <>
                <div className="nxmv-strip" role="group" aria-label="ตอนนี้รอใคร">
                  {WAIT_KINDS.map((k) => (
                    <button key={k} type="button" className="nxmv-cell" aria-pressed={wait === k} onClick={() => setWait(wait === k ? "all" : k)}>
                      <em>{WAIT_KIND_META[k].label}</em>
                      <b>{open.filter((x) => x.w.kind === k).length}</b>
                      <span>{WAIT_KIND_META[k].hint}</span>
                    </button>
                  ))}
                </div>
                <div className="nxmv-jobs">
                  {shown.length === 0 && <p className="nxmv-none">ไม่มีใบงานในกลุ่มนี้</p>}
                  {shown.map(({ v, w }) => (
                    <article key={v.id} className="nxmv-job" onClick={() => router.push(`/maintenance/${v.visitNo}`)}>
                      <div className="nxmv-id">
                        <div className="top">
                          <Link href={`/maintenance/${v.visitNo}`} translate="no" onClick={(e) => e.stopPropagation()}>{v.visitNo}</Link>
                          <span className="nxr-tag">{VISIT_KIND_LABEL[v.kind]}</span>
                        </div>
                        <b>{v.assetId} · {v.assetLabel}</b>
                        {v.where && <span>{v.where}</span>}
                        <span>{v.vendorName ? `ร้าน ${v.vendorName}` : "ยังไม่ระบุร้าน"}</span>
                      </div>
                      <ol className="nxmv-trk" aria-label={`รอบที่ช่างเข้า ${v.rounds.length} รอบ`}>
                        {v.rounds.map((r) => {
                          const phase = roundPhase(r);
                          const dur = formatDuration(roundDurationMinutes(r));
                          return (
                            <li key={r.id} className={`nxmv-rd${phase === "plan" ? " plan" : ""}`}>
                              <em>รอบ {r.roundNo}</em>
                              <b>{shortDate(dateKeyOf(r.visitDate))}</b>
                              <span className="t">
                                {phase === "plan" ? (r.scheduledTime ? `นัด ${r.scheduledTime}` : "ไม่ได้ระบุเวลานัด")
                                  : r.startTime ? `${r.startTime}${r.endTime ? `–${r.endTime}` : " ยังไม่ออก"}${dur ? ` · ${dur}` : ""}` : "ไม่ได้บันทึกเวลา"}
                              </span>
                              <span className="o">{phase === "plan" ? "ยังไม่เข้า" : phase === "live" ? "กำลังทำงาน" : r.outcome === "done" ? "จบงาน" : `ค้าง: ${holdText(r)}`}</span>
                              {phase === "ended" && (r.signedAt
                                ? <span className="nxmv-sg y"><Check aria-hidden="true" />เซ็นแล้ว</span>
                                : <span className="nxmv-sg"><PenLine aria-hidden="true" />ยังไม่เซ็น</span>)}
                            </li>
                          );
                        })}
                      </ol>
                      <div className="nxmv-nx">
                        <div className="nxmv-wait" style={tone(TONE[w.tone])}>
                          <div>{w.title}{w.note && <small>{w.note}</small>}</div>
                        </div>
                        {stepButton(v, w)}
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}
          </div>
        </section>

        {closed.length > 0 && (
          <section className="nxmv-sec" id={CLOSED_ID} aria-label="ปิดงานแล้ว">
            <div className="nxmv-sech">
              <h2>ปิดงานแล้ว<b>{closed.length}</b></h2>
              <p>ย้อนหลัง 18 เดือน</p>
            </div>
            <div className="nxmv-panel">
              <div className="nxmv-tools">
                <label className="nxr-search">
                  <Search aria-hidden="true" />
                  <input type="search" value={q} onChange={(e) => refilter(() => setQ(e.target.value))} placeholder="ค้นหาเลขที่ อุปกรณ์ ร้าน" aria-label="ค้นหาใบงานที่ปิดแล้ว" />
                </label>
                <Select className="nxmv-sel" value={kind} onChange={(e) => refilter(() => setKind(e.target.value))} aria-label="ประเภทงาน">
                  <option value="">ทุกประเภทงาน</option>
                  <option value="corrective">{VISIT_KIND_LABEL.corrective}</option>
                  <option value="preventive">{VISIT_KIND_LABEL.preventive}</option>
                </Select>
                <Select className="nxmv-sel" value={period} onChange={(e) => refilter(() => setPeriod(e.target.value as Period))} aria-label="ช่วงเวลา">
                  {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => <option key={p} value={p}>{PERIOD_LABEL[p]}</option>)}
                </Select>
              </div>
              <div className="nxmv-sums">
                <div><em>ใบงานที่แสดง</em><b>{filtered.length}</b></div>
                <div><em>ค่าอะไหล่</em><b>{formatCurrency(sum("partsCost"))}</b></div>
                <div><em>ค่าแรง</em><b>{formatCurrency(sum("laborCost"))}</b></div>
                <button type="button" aria-pressed={noExpense} onClick={() => refilter(() => setNoExpense(!noExpense))}>
                  <em>ยังไม่ออกใบเบิกจ่าย</em><b>{noExpenseCount} ใบ</b>
                </button>
              </div>
              {rows.length === 0 ? <p className="nxmv-none">ไม่พบใบงานตามที่ค้นหา</p> : (
                <table className="nxmv-tbl">
                  <thead>
                    <tr>
                      <th className="w-no">เลขที่</th><th>อุปกรณ์</th><th className="w-vd">ร้าน</th><th className="w-rd">ช่างเข้า</th>
                      <th className="w-m r">ค่าใช้จ่าย</th><th className="w-ex">ใบเบิกจ่าย</th><th className="w-d">วันจบงาน</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((c) => {
                      const total = c.totalCost ?? 0;
                      const onSite = formatDuration(c.rounds.reduce<number | null>((t, r) => { const m = roundDurationMinutes(r); return m == null ? t : (t ?? 0) + m; }, null));
                      return (
                        <tr key={c.id} onClick={() => router.push(`/maintenance/${c.visitNo}`)}>
                          <td><Link href={`/maintenance/${c.visitNo}`} translate="no" onClick={(e) => e.stopPropagation()}>{c.visitNo}</Link><small>{VISIT_KIND_LABEL[c.kind]}</small></td>
                          <td className="full">{c.assetId} · {c.assetLabel}{c.where && <small>{c.where}</small>}</td>
                          <td><span className="k">ร้าน</span>{c.vendorName ?? <span className="nxrp-dash">ไม่ระบุ</span>}</td>
                          <td><span className="k">ช่างเข้า</span>{c.status === "cancelled" ? <span className="nxrp-dash">ยกเลิก</span> : <>{c.rounds.length} รอบ{onSite && <small>อยู่หน้างาน {onSite}</small>}</>}</td>
                          <td className="r"><span className="k">ค่าใช้จ่าย</span>{total > 0 ? <>{formatCurrency(total)}<small>อะไหล่ {c.partsCost.toLocaleString("th-TH")} · แรง {c.laborCost.toLocaleString("th-TH")}</small></> : <span className="nxrp-dash">ไม่มี</span>}</td>
                          <td><span className="k">ใบเบิกจ่าย</span>{c.status === "cancelled" || total <= 0
                            ? <span className="nxrp-dash">ไม่ต้องออก</span>
                            : <span className="nxrp-pill" style={tone(c.expenseCount > 0 ? TONE.ok : TONE.warn)}>{c.expenseCount > 0 ? "ออกแล้ว" : "ยังไม่ออก"}</span>}</td>
                          <td><span className="k">วันจบงาน</span>{shortDateYear(c.doneKey)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {filtered.length > PAGE_SIZE && (
                <div className="nxmv-pager">
                  <p>แสดง <b>{startAt + 1}–{startAt + rows.length}</b> จาก <b>{filtered.length}</b> ใบ</p>
                  <div>
                    <button type="button" className="nxr-btn" disabled={pageNo <= 1} onClick={() => goPage(pageNo - 1)}><ChevronLeft aria-hidden="true" />ก่อนหน้า</button>
                    <span className="pg">หน้า {pageNo} จาก {pages}</span>
                    <button type="button" className="nxr-btn" disabled={pageNo >= pages} onClick={() => goPage(pageNo + 1)}>ถัดไป<ChevronRight aria-hidden="true" /></button>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}
      </div>
      <VisitStepDialog key={step ? `${step.visitId}-${step.action}` : "none"} request={step} onClose={() => setStep(null)} />
    </div>
  );
}
