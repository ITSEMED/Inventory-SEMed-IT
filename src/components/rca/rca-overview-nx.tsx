"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Settings, X } from "lucide-react";
import { cn, formatDate } from "@/lib/utils";
import { CAPA_KIND_META, CAPA_STATUS_META, RCA_STATUS_META } from "@/lib/rca/status";
import {
  capaDueNote, capaRank, caseBlocker, caseStage, RCA_BOARD_STAGES, recurrenceAxisRange, repeatAxisRange, type RcaStage,
} from "@/lib/rca/rca-view.pure";
import type { CapaListItem, RcaListItem, loadRcaOverview } from "@/lib/rca-query";
import type { FmeaData } from "@/lib/fmea-query";
import { NewRcaCaseDialog } from "@/components/rca/new-case-dialog";
import { CapaStepButton } from "@/components/rca/capa-step";
import { FmeaTab } from "@/components/rca/fmea-tab";
import { CapaBar, RcaAxis, TONE_COLOR, WhyDots } from "@/components/rca/rca-parts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-rca.css";

type Overview = Awaited<ReturnType<typeof loadRcaOverview>>;
type Tab = "cases" | "actions" | "fmea";
type ActionFilter = "all" | "mine" | "overdue" | "awaiting";
type BoardStage = Exclude<RcaStage, "cancelled">;

const LIST_ID = "nxrc-list";
const PAGE_SIZES = [25, 50, 100] as const;
/** จำนวนการ์ดที่คอลัมน์ "พ้นช่วงเฝ้าดู" แสดงบนกระดาน — คอลัมน์นี้โตไม่มีที่สิ้นสุด ที่เหลือดูในตาราง */
const SETTLED_ON_BOARD = 3;
const CASE_COLOR: Record<RcaListItem["status"], string> = { analyzing: "var(--nx-warn)", actioning: "var(--nx-info)", closed: "var(--nx-ok)", cancelled: "var(--nx-muted)" };
const FILTER_LABEL: Record<ActionFilter, string> = { all: "ทั้งหมด", mine: "ของฉัน", overdue: "เกินกำหนด", awaiting: "รอตรวจผล" };

function capaColor(a: CapaListItem): string {
  if (a.status === "verified") return "var(--nx-ok)";
  if (a.status === "done_pending_verify") return "var(--nx-warn)";
  if (a.overdue) return "var(--nx-crit)";
  return a.status === "in_progress" ? "var(--nx-info)" : "var(--nx-muted)";
}

/**
 * หน้าภาพรวม RCA (ธีม nx) — แบบที่อนุมัติ: docs/mockups/rca-nx-minimal-b.html
 * กระดานเรียงตามขั้นของงาน RCA: ควรเปิดเรื่อง → วิเคราะห์สาเหตุ → ดำเนินมาตรการ → เฝ้าดูหลังปิด → พ้นช่วงเฝ้าดู
 * การ์ดแต่ละใบบอก "ติดอยู่ที่อะไร" จาก caseBlocker() (อ่านกติกาเดียวกับ assessCaseTransition ฝั่ง server)
 * ตัวเลข ขั้น และลำดับ มาจาก lib/rca/rca-view.pure.ts กับ lib/rca-query.ts — ที่นี่ไม่คำนวณเอง · วันที่เป็น yyyy-mm-dd ที่ server คิดตามเวลาไทย
 */
export function RcaOverviewNx({ overview, owners, meEmail, fmea, fmeaCaps, canCreate }: {
  overview: Overview;
  owners: { email: string; name: string }[];
  meEmail: string | null;
  fmea: FmeaData;
  fmeaCaps: { canEdit: boolean; canDelete: boolean; canCreateRca: boolean };
  /** มีสิทธิ์ rca:create — เห็นปุ่มเปิดเรื่อง (action ฝั่ง server ตรวจซ้ำ) */
  canCreate: boolean;
}) {
  const router = useRouter();
  const { cases, actions, shouldDo, recurrences, settings, todayKey } = overview;
  const [tab, setTab] = useState<Tab>("cases");
  const [mode, setMode] = useState<"board" | "table">("board");
  const [stage, setStage] = useState<BoardStage | null>(null);
  const [filter, setFilter] = useState<ActionFilter>("all");
  const [queue, setQueue] = useState<Exclude<ActionFilter, "all">>("mine");
  const [query, setQuery] = useState("");
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES[0]);
  const me = meEmail?.toLowerCase() ?? null;
  const watch = settings.recurrenceWatchDays;

  const STAGE: Record<BoardStage, { label: string; hint: string }> = {
    analyzing: { label: "วิเคราะห์สาเหตุ", hint: "ไล่ถามทำไมจนถึงสาเหตุราก แล้วกำหนดมาตรการ" },
    actioning: { label: "ดำเนินมาตรการ", hint: "ทำมาตรการให้เสร็จ แล้วตรวจว่าได้ผล" },
    watch: { label: "เฝ้าดูหลังปิด", hint: `ปิดแล้วไม่เกิน ${watch} วัน ดูว่าเสียอีกไหม` },
    settled: { label: "พ้นช่วงเฝ้าดู", hint: `ไม่เกิดซ้ำใน ${watch} วัน` },
  };

  const staged = useMemo(() => cases.map((c) => ({
    c, stage: caseStage(c, todayKey, watch),
    blocker: caseBlocker({ status: c.status, hasRootCause: c.hasRootCause, actions: c.actionStates, closedDateKey: c.closedDateKey, recurred: c.recurred }, todayKey, watch),
  })), [cases, todayKey, watch]);
  const byStage = (k: BoardStage) => staged.filter((x) => x.stage === k);

  // คิวมาตรการ: เฉพาะเรื่องที่อยู่ขั้นดำเนินมาตรการ (นิยามเดียวกับตัวนับเดิมของหน้า)
  const live = useMemo(() => actions.filter((a) => a.caseStatus === "actioning"), [actions]);
  const sets = useMemo(() => ({
    mine: live.filter((a) => !!me && a.ownerEmail.toLowerCase() === me && (a.status === "pending" || a.status === "in_progress")),
    overdue: live.filter((a) => a.overdue),
    awaiting: live.filter((a) => a.status === "done_pending_verify"),
  }), [live, me]);
  const allActions = useMemo(() => actions.filter((a) => a.status !== "cancelled"), [actions]);

  const q = query.trim().toLowerCase();
  const has = (...v: (string | null | undefined)[]) => !q || v.some((x) => x?.toLowerCase().includes(q));

  function reset() { setPageNo(1); setQuery(""); }
  function toList() { document.getElementById(LIST_ID)?.scrollIntoView({ block: "start" }); }
  function openTable(k: BoardStage) { setTab("cases"); setMode("table"); setStage(k); reset(); }

  const stepButton = (a: CapaListItem) => a.caseStatus === "actioning" ? (
    <CapaStepButton
      action={{ id: a.id, title: a.title, kind: a.kind, status: a.status, ownerEmail: a.ownerEmail, successCriteria: a.successCriteria, verifyAfterDateKey: a.verifyAfterDateKey, evidenceNote: a.evidenceNote, attachmentCount: a.attachmentCount }}
      meEmail={meEmail} todayKey={todayKey}
    />
  ) : null;
  const due = (a: CapaListItem) => {
    const note = capaDueNote(a, todayKey);
    const text = note?.text ?? (a.status === "done_pending_verify" && a.verifyAfterDateKey ? `ตรวจผลได้ตั้งแต่ ${formatDate(a.verifyAfterDateKey)}` : null);
    return { late: !!note?.late, date: formatDate(a.dueDateKey), text };
  };
  const dash = <span className="nxrp-dash">—</span>;

  const pager = (total: number, from: number, shown: number) => total > PAGE_SIZES[0] ? (
    <div className="nxrc-pager">
      <p>แสดง <b>{from + 1}–{from + shown}</b> จาก <b>{total}</b> รายการ</p>
      <div className="nxrc-pager-r">
        <Select className="nxrp-sel" value={pageSize} aria-label="จำนวนรายการต่อหน้า" onChange={(e) => { setPageSize(Number(e.target.value)); setPageNo(1); }}>
          {PAGE_SIZES.map((s) => <option key={s} value={s}>{`หน้าละ ${s} รายการ`}</option>)}
        </Select>
        <button type="button" className="nxr-btn" disabled={pageNo <= 1} onClick={() => { setPageNo(pageNo - 1); toList(); }}><ChevronLeft aria-hidden="true" />ก่อนหน้า</button>
        <span className="pg" aria-live="polite">หน้า {pageNo} จาก {Math.ceil(total / pageSize)}</span>
        <button type="button" className="nxr-btn" disabled={pageNo >= Math.ceil(total / pageSize)} onClick={() => { setPageNo(pageNo + 1); toList(); }}>ถัดไป<ChevronRight aria-hidden="true" /></button>
      </div>
    </div>
  ) : null;
  /** หน้าปัจจุบันของรายการ — เลขหน้าที่เกินช่วง (เช่นหลังกรองแล้วรายการลดลง) ถูกดึงกลับ */
  function pageOf<T>(list: T[]): { from: number; rows: T[] } {
    const pages = Math.max(1, Math.ceil(list.length / pageSize));
    const from = (Math.min(pageNo, pages) - 1) * pageSize;
    return { from, rows: list.slice(from, from + pageSize) };
  }

  // ── มุมมองเรื่อง: กระดาน ──
  const board = (
    <>
      <div className="nxrc-board">
        <section className="nxrc-col" aria-label="ควรเปิดเรื่อง">
          <header>
            <h2>ควรเปิดเรื่อง<span>{shouldDo.length + recurrences.length}</span></h2>
            <p>ซ่อมตั้งแต่ {settings.repeatMinCount} ครั้งใน {settings.repeatWindowDays} วัน หรือเสียอีกหลังปิดเรื่อง</p>
          </header>
          {shouldDo.length + recurrences.length > 0 ? (
            <div className="cards">
              {recurrences.map((r) => {
                const range = recurrenceAxisRange(r.closedDateKey, watch);
                return (
                  <div key={`r${r.caseId}`} className="nxrc-card sig">
                    <b>{r.assetLabel}</b>
                    <span className="at">เสียอีกหลังปิดเรื่อง <Link href={`/rca/${r.caseNo}`} style={{ color: "inherit" }}>{r.caseNo}</Link></span>
                    <RcaAxis dateKeys={[r.dateKey]} {...range} fromLabel={`ปิด ${formatDate(r.closedDateKey)}`} toLabel={`ครบ ${watch} วัน`} closedLine tone="crit" />
                    <span className="who">ใบซ่อมใหม่ {r.ticketNo} เมื่อ {formatDate(r.dateKey)}</span>
                    {canCreate && (
                      <NewRcaCaseDialog nx owners={owners} meEmail={meEmail} label="เปิดเรื่องใหม่ (เกิดซ้ำ)"
                        prefill={{ title: `เกิดซ้ำ: ${r.assetLabel}`, problem: `เกิดซ้ำหลังปิดเรื่อง ${r.caseNo} — ใบซ่อมใหม่ ${r.ticketNo}`, assetId: r.assetId, assetLabel: r.assetLabel, parentCaseId: r.caseId }} />
                    )}
                  </div>
                );
              })}
              {shouldDo.map((s) => {
                const range = repeatAxisRange(todayKey, settings.repeatWindowDays);
                return (
                  <div key={`s${s.assetId}`} className="nxrc-card sig">
                    <b>{s.assetLabel}</b>
                    <span className="at">ซ่อม {s.count} ครั้งใน {settings.repeatWindowDays} วัน</span>
                    <RcaAxis dateKeys={s.dateKeys} {...range} fromLabel={formatDate(range.fromKey)} toLabel="วันนี้" />
                    <span className="who">ล่าสุด {s.lastTicketNo} เมื่อ {formatDate(s.lastDateKey)}</span>
                    {canCreate && (
                      <NewRcaCaseDialog nx owners={owners} meEmail={meEmail} label="เปิดเรื่อง"
                        prefill={{ title: `${s.assetLabel} เสียซ้ำ`, problem: `ซ่อม ${s.count} ครั้งในช่วง ${settings.repeatWindowDays} วันล่าสุด (ล่าสุดใบซ่อม ${s.lastTicketNo})`, assetId: s.assetId, assetLabel: s.assetLabel }} />
                    )}
                  </div>
                );
              })}
            </div>
          ) : <p className="none">ไม่มีเครื่องที่ซ่อมซ้ำ</p>}
        </section>

        {RCA_BOARD_STAGES.map((k) => {
          const list = byStage(k);
          const limit = k === "settled" ? SETTLED_ON_BOARD : list.length;
          return (
            <section key={k} className="nxrc-col" aria-label={STAGE[k].label}>
              <header><h2>{STAGE[k].label}<span>{list.length}</span></h2><p>{STAGE[k].hint}</p></header>
              {list.length > 0 ? (
                <>
                  <div className="cards">
                    {list.slice(0, limit).map(({ c, blocker }) => (
                      <Link key={c.id} href={`/rca/${c.caseNo}`} className="nxrc-card" style={{ textDecoration: "none" }}>
                        <span className="no" translate="no">{c.caseNo}</span>
                        <b>{c.title}</b>
                        {c.sourceLabel && <span className="at">{c.sourceLabel}</span>}
                        {c.status === "analyzing" ? <WhyDots count={c.whyCount} hasRootCause={c.hasRootCause} /> : <CapaBar actions={c.actionStates} />}
                        <span className="who">{c.ownerName}</span>
                        <span className={cn("nxrc-blk", blocker.ready && "go")} style={{ "--c": TONE_COLOR[blocker.tone] } as CSSProperties}>{blocker.text}</span>
                      </Link>
                    ))}
                  </div>
                  {list.length > limit && <button type="button" className="nxrc-more" onClick={() => openTable(k)}>ดูทั้ง {list.length} เรื่องในตาราง</button>}
                </>
              ) : <p className="none">ไม่มีเรื่องในขั้นนี้</p>}
            </section>
          );
        })}
      </div>

      <section className="nx-card nxrc-queue nx-still" aria-label="มาตรการที่ต้องจัดการ">
        <header>
          <h2>มาตรการที่ต้องจัดการ</h2>
          <div className="nxrc-chips" role="group" aria-label="เลือกคิวมาตรการ">
            {(["mine", "overdue", "awaiting"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={queue === k} onClick={() => setQueue(k)}>{FILTER_LABEL[k]} <b>{sets[k].length}</b></button>
            ))}
          </div>
        </header>
        {sets[queue].length > 0 ? (
          <ul className="nxrc-qs">
            {[...sets[queue]].sort((a, b) => a.dueDateKey.localeCompare(b.dueDateKey) || a.id - b.id).map((a) => {
              const d = due(a);
              return (
                <li key={a.id}>
                  <div><b>{a.title}</b><span className="sub">{CAPA_KIND_META[a.kind].label}</span></div>
                  <div className="cs"><Link href={`/rca/${a.caseNo}`} translate="no">{a.caseNo}</Link><span className="sub">{a.ownerName}</span></div>
                  <div className={cn("du", d.late && "late")}>{d.date}{d.text && <small>{d.text}</small>}</div>
                  <div>{stepButton(a)}</div>
                </li>
              );
            })}
          </ul>
        ) : <p className="none">{cases.length ? "ไม่มีมาตรการในคิวนี้" : "มาตรการจะมาอยู่ที่นี่เมื่อเรื่องแรกผ่านขั้นวิเคราะห์"}</p>}
      </section>
    </>
  );

  // ── มุมมองเรื่อง: ตาราง ──
  const caseTable = () => {
    const shown = staged.filter((x) => (!stage || x.stage === stage) && has(x.c.caseNo, x.c.title, x.c.sourceLabel, x.c.ownerName));
    const { from, rows } = pageOf(shown);
    return (
      <section className="nxrp-box nx-still nxrp-list-anchor" id={LIST_ID} aria-label="เรื่อง RCA">
        <div className="nxrp-bh">
          <h2>เรื่อง RCA · {stage || q ? `${shown.length} จาก ${cases.length} เรื่อง` : `${cases.length} เรื่อง`}</h2>
          <div className="nxrp-bh-r">
            {stage && <button type="button" className="nxrp-fx" aria-label={`เอาตัวกรอง ${STAGE[stage].label} ออก`} onClick={() => { setStage(null); setPageNo(1); }}>{STAGE[stage].label}<X aria-hidden="true" /></button>}
          </div>
        </div>
        <div className="nxrc-tools">
          <input type="search" className="nxrc-q" value={query} placeholder="ค้นหาเลขที่ เรื่อง เครื่อง หรือผู้รับผิดชอบ" aria-label="ค้นหาเรื่อง RCA" onChange={(e) => { setQuery(e.target.value); setPageNo(1); }} />
          <div className="nxrc-chips" role="group" aria-label="กรองตามขั้น">
            {RCA_BOARD_STAGES.map((k) => (
              <button key={k} type="button" aria-pressed={stage === k} onClick={() => { setStage(stage === k ? null : k); setPageNo(1); }}>{STAGE[k].label} <b>{byStage(k).length}</b></button>
            ))}
          </div>
        </div>
        {shown.length > 0 ? (
          <>
            <table className="nxrc-led">
              <thead><tr><th className="w-no">เลขที่</th><th>เรื่อง</th><th className="w-o">ผู้รับผิดชอบ</th><th className="w-m">มาตรการ</th><th className="w-d">เปิดเมื่อ</th><th className="w-s">ติดอยู่ที่</th></tr></thead>
              <tbody>
                {rows.map(({ c, blocker }) => (
                  <tr key={c.id} className="row" onClick={() => router.push(`/rca/${c.caseNo}`)}>
                    <td className="c-no" translate="no"><span className="k">เลขที่</span>{c.caseNo}</td>
                    <td className="c-t"><Link href={`/rca/${c.caseNo}`} onClick={(e) => e.stopPropagation()}>{c.title}</Link>{c.sourceLabel && <span className="sub">{c.sourceLabel}</span>}</td>
                    <td className="c-o"><span className="k">ผู้รับผิดชอบ</span>{c.ownerName}</td>
                    <td className="c-m"><span className="k">มาตรการ</span><CapaBar actions={c.actionStates} withText emptyText={c.status === "analyzing" ? "ยังไม่มีมาตรการ" : "ไม่มีมาตรการ"} /></td>
                    <td className="c-d"><span className="k">เปิดเมื่อ</span>{formatDate(c.createdAt)}</td>
                    <td className="c-s">
                      <span className="nxrp-pill" style={{ "--c": CASE_COLOR[c.status] } as CSSProperties}>{RCA_STATUS_META[c.status].label}</span>
                      <div className="nxrc-watch"><span>{blocker.text}</span></div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {pager(shown.length, from, rows.length)}
          </>
        ) : (
          <div className="nxrp-none">
            <b>{cases.length ? "ไม่มีเรื่องที่ตรงกับที่เลือก" : "ยังไม่มีเรื่อง RCA"}</b>
            {cases.length ? "ลบคำค้นหรือกดตัวกรองอีกครั้งเพื่อเอาออก" : "เปิดเรื่องแรกได้จากคอลัมน์ ควรเปิดเรื่อง ในกระดาน หรือจากหน้าอุปกรณ์ ใบซ่อม และเหตุขัดข้อง"}
          </div>
        )}
      </section>
    );
  };

  // ── มุมมองมาตรการ ──
  const actionTable = () => {
    const pool = filter === "all" ? allActions : sets[filter];
    const shown = pool.filter((a) => has(a.title, a.caseNo, a.caseTitle, a.ownerName)).sort((a, b) => capaRank(a) - capaRank(b) || a.dueDateKey.localeCompare(b.dueDateKey) || a.id - b.id);
    const { from, rows } = pageOf(shown);
    const count = (k: ActionFilter) => (k === "all" ? allActions.length : sets[k].length);
    return (
      <section className="nxrp-box nx-still nxrp-list-anchor" id={LIST_ID} aria-label="มาตรการแก้ไขและป้องกัน">
        <div className="nxrp-bh"><h2>มาตรการ (CAPA) · {shown.length} ข้อ</h2></div>
        <div className="nxrc-tools">
          <input type="search" className="nxrc-q" value={query} placeholder="ค้นหามาตรการ เรื่อง หรือผู้รับผิดชอบ" aria-label="ค้นหามาตรการ" onChange={(e) => { setQuery(e.target.value); setPageNo(1); }} />
          <div className="nxrc-chips" role="group" aria-label="กรองมาตรการ">
            {(Object.keys(FILTER_LABEL) as ActionFilter[]).map((k) => (
              <button key={k} type="button" aria-pressed={filter === k} onClick={() => { setFilter(k); setPageNo(1); }}>{FILTER_LABEL[k]} <b>{count(k)}</b></button>
            ))}
          </div>
        </div>
        {shown.length > 0 ? (
          <>
            <table className="nxrc-led">
              <thead><tr><th>มาตรการ</th><th className="w-c">เรื่อง</th><th className="w-o">ผู้รับผิดชอบ</th><th className="w-due">กำหนดเสร็จ</th><th className="w-s">สถานะ</th><th className="w-x">ขั้นถัดไป</th></tr></thead>
              <tbody>
                {rows.map((a) => {
                  const d = due(a);
                  return (
                    <tr key={a.id} className="row" onClick={() => router.push(`/rca/${a.caseNo}`)}>
                      <td className="c-t">
                        <b>{a.title}</b>
                        <span className="sub">{CAPA_KIND_META[a.kind].label}</span>
                        {a.selfVerified && <span className="sub" style={{ color: "var(--nx-warn)" }}>ตรวจผลโดยผู้ดำเนินการเอง</span>}
                      </td>
                      <td className="c-c"><span className="k">เรื่อง</span><Link href={`/rca/${a.caseNo}`} translate="no" onClick={(e) => e.stopPropagation()}>{a.caseNo}</Link><span className="sub" style={{ display: "block", fontSize: "13.5px" }}>{a.caseTitle}</span></td>
                      <td className="c-o"><span className="k">ผู้รับผิดชอบ</span>{a.ownerName}</td>
                      <td className={cn("c-due", d.late && "late")}><span className="k">กำหนดเสร็จ</span>{d.date}{d.text && <small>{d.text}</small>}</td>
                      <td className="c-s"><span className="nxrp-pill" style={{ "--c": capaColor(a) } as CSSProperties}>{a.overdue ? "เกินกำหนด" : CAPA_STATUS_META[a.status].label}</span></td>
                      {/* หยุดการคลิกไม่ให้ทะลุไปเปิดหน้าเรื่อง — ปุ่มขั้นถัดไปเปิดหน้าต่างของมันเอง */}
                      <td className="c-x" onClick={(e) => e.stopPropagation()}><span className="k">ขั้นถัดไป</span>{stepButton(a) ?? dash}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {pager(shown.length, from, rows.length)}
          </>
        ) : (
          <div className="nxrp-none">
            <b>{allActions.length ? "ไม่มีมาตรการในตัวกรองนี้" : "ยังไม่มีมาตรการ"}</b>
            {allActions.length ? "เลือกตัวกรองอื่นหรือลบคำค้น" : "มาตรการเพิ่มได้ในหน้าเรื่อง RCA หลังวิเคราะห์สาเหตุ"}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="nxr nxrp nxrc">
      <div className="nxr-wrap nx-enter">
        <header className="nxrp-title">
          <div>
            <h1>วิเคราะห์สาเหตุราก (RCA)</h1>
            <p>หาต้นเหตุของปัญหาที่เกิดซ้ำ แล้วติดตามมาตรการจนตรวจผลได้</p>
          </div>
          <div className="nxrc-head-r">
            <Link href="/settings/rca" className="nxr-btn"><Settings aria-hidden="true" />ตั้งค่า RCA</Link>
            {canCreate && <NewRcaCaseDialog nx className="pri" owners={owners} meEmail={meEmail} label="เปิดเรื่อง RCA" />}
          </div>
        </header>

        <div className="nxrc-tabs nx-still">
          <div className="nx-seg" role="group" aria-label="มุมมอง">
            {([["cases", "เรื่อง RCA", cases.length], ["actions", "มาตรการ (CAPA)", allActions.length], ["fmea", "FMEA", fmea.rows.length]] as const).map(([k, label, n]) => (
              <button key={k} type="button" aria-pressed={tab === k} onClick={() => { setTab(k); reset(); }}>{label}<span>{n}</span></button>
            ))}
          </div>
          {tab === "cases" && (
            <div className="nx-seg" role="group" aria-label="รูปแบบการแสดงเรื่อง">
              <button type="button" aria-pressed={mode === "board"} onClick={() => { setMode("board"); setStage(null); reset(); }}>กระดานตามขั้น</button>
              <button type="button" aria-pressed={mode === "table"} onClick={() => { setMode("table"); reset(); }}>ตาราง</button>
            </div>
          )}
        </div>

        {tab === "cases" && (mode === "board" ? board : caseTable())}
        {tab === "actions" && actionTable()}
        {tab === "fmea" && <FmeaTab data={fmea} owners={owners} meEmail={meEmail} {...fmeaCaps} />}
      </div>
    </div>
  );
}
