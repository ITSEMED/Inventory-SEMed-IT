"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { cn, TH_TIME_ZONE } from "@/lib/utils";
import {
  PDPA_LEGAL_BASES, PDPA_REQUEST_TYPES, PDPA_RISK_LEVELS, PDPA_DATA_CATEGORIES, PDPA_REVIEW_DAYS,
  breachMinutesLeft, breachSteps, daysLeft, fmtHoursMinutes, isSensitiveCategory, labelOf,
} from "@/lib/pdpa";
import { deletePdpaActivity, deletePdpaBreach, deletePdpaRequest, reviewPdpaActivity } from "@/lib/actions/pdpa";
import type { PdpaActivityRow, PdpaBreachRow, PdpaPageData, PdpaRequestRow } from "@/lib/pdpa-query";
import { ActivityDialog, BreachDialog, BreachStepsDialog, RequestCloseDialog, RequestDialog } from "./pdpa-dialogs";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-pdpa.css";

/**
 * หน้า /pdpa — ทะเบียน PDPA กลางทั้งองค์กร (แบบที่ผู้ใช้เลือก: docs/mockups/pdpa-register.html)
 * ภาพรวมเรียงตามความเร่งด่วนทางกฎหมาย: เหตุละเมิด (72 ชม.) → คำขอเจ้าของข้อมูล (30 วัน) → แผนกที่ยังไม่ลงทะเบียน → การเปิดดูข้อมูลลับ
 */
type Tab = "ov" | "ropa" | "dsr" | "breach" | "reveal";
type Dialog =
  | { kind: "activity"; row: PdpaActivityRow | null; deptId?: number | null }
  | { kind: "request" } | { kind: "requestClose"; row: PdpaRequestRow }
  | { kind: "breach" } | { kind: "breachSteps"; row: PdpaBreachRow }
  | null;

const DT = new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const D = new Intl.DateTimeFormat("th-TH", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const fmtD = (ymd: string | null) => (ymd ? D.format(new Date(`${ymd}T00:00:00Z`)) : "-");
const PAGE = 25;

function dueTone(left: number) { return left <= 3 ? "crit" : left <= 10 ? "warn" : "ok"; }
function reviewDue(a: PdpaActivityRow, todayKey: string) { return !a.reviewedAt || daysLeft(a.reviewedAt, todayKey) <= -PDPA_REVIEW_DAYS; }

const TABS: readonly Tab[] = ["ov", "ropa", "dsr", "breach", "reveal"];

export function PdpaView({ data, todayKey, canCreate, canUpdate, canDelete, initialTab }: {
  data: PdpaPageData; todayKey: string; canCreate: boolean; canUpdate: boolean; canDelete: boolean;
  /** ค่า ?tab= ของ URL (ยังไม่ได้ตรวจ) — ลิงก์จากศูนย์แจ้งเตือนเปิดแท็บเหตุละเมิด/คำขอตรง ๆ */
  initialTab?: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(() => TABS.find((t) => t === initialTab) ?? "ov");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "sensitive" | "cross" | "review">("all");
  const [deptFilter, setDeptFilter] = useState<number | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [pending, start] = useTransition();
  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 30_000);
    return () => { clearTimeout(first); clearInterval(id); };
  }, []);

  const openRequests = data.requests.filter((r) => r.status === "open").sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const openBreaches = data.breaches.filter((b) => !b.closedAt);
  const urgentBreach = openBreaches.find((b) => breachSteps(b).officePending) ?? null;
  const byDept = useMemo(() => {
    const m = new Map<number, PdpaActivityRow[]>();
    for (const a of data.activities) if (a.departmentId) m.set(a.departmentId, [...(m.get(a.departmentId) ?? []), a]);
    return m;
  }, [data.activities]);
  const covered = data.departments.filter((d) => byDept.has(d.id)).length;
  const deptCards = [...data.departments].sort((a, b) => Number(byDept.has(b.id)) - Number(byDept.has(a.id)) || (byDept.get(b.id)?.length ?? 0) - (byDept.get(a.id)?.length ?? 0));

  const done = () => { setDialog(null); router.refresh(); };
  const close = () => setDialog(null);

  async function remove(kind: "activity" | "request" | "breach", id: number, label: string) {
    const ok = await confirm({ title: `ลบ ${label}?`, description: "ลบถาวร กู้คืนไม่ได้ (ระบบเก็บร่องรอยว่าใครลบไว้ใน audit) — บันทึกทางกฎหมายควรเก็บไว้ ลบเฉพาะที่บันทึกผิด", confirmLabel: "ลบถาวร", tone: "destructive" });
    if (!ok) return;
    start(async () => {
      const r = kind === "activity" ? await deletePdpaActivity(id) : kind === "request" ? await deletePdpaRequest(id) : await deletePdpaBreach(id);
      if (r.ok) { toast.success(`ลบ ${label} แล้ว`); router.refresh(); } else toast.error(r.error ?? "ลบไม่สำเร็จ");
    });
  }
  function review(a: PdpaActivityRow) {
    start(async () => {
      const r = await reviewPdpaActivity(a.id);
      if (r.ok) { toast.success("บันทึกการทบทวนแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  const ropa = data.activities.filter((a) => {
    if (deptFilter && a.departmentId !== deptFilter) return false;
    if (filter === "sensitive" && !a.dataCategories.some(isSensitiveCategory)) return false;
    if (filter === "cross" && !a.crossBorder) return false;
    if (filter === "review" && !reviewDue(a, todayKey)) return false;
    const s = q.trim().toLowerCase();
    return !s || [a.name, a.departmentName, a.dataSubjects, a.purpose, ...a.dataCategories.map((c) => labelOf(PDPA_DATA_CATEGORIES, c))].some((x) => x?.toLowerCase().includes(s));
  });
  const counts = {
    sensitive: data.activities.filter((a) => a.dataCategories.some(isSensitiveCategory)).length,
    cross: data.activities.filter((a) => a.crossBorder).length,
    review: data.activities.filter((a) => reviewDue(a, todayKey)).length,
  };

  const primary = tab === "ropa" ? (canCreate && <button type="button" className="nxr-btn pri" onClick={() => setDialog({ kind: "activity", row: null, deptId: deptFilter })}>+ เพิ่มกิจกรรม</button>)
    : tab === "breach" ? (canCreate && <button type="button" className="nxr-btn pri" onClick={() => setDialog({ kind: "breach" })}>+ บันทึกเหตุละเมิด</button>)
    : (canCreate && <button type="button" className="nxr-btn pri" onClick={() => setDialog({ kind: "request" })}>+ บันทึกคำขอเจ้าของข้อมูล</button>);

  const tabBtn = (k: Tab, label: string, n?: number) => (
    <button type="button" className="nxr-chip" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setShown(PAGE); }}>{label}{n != null && <b>{n}</b>}</button>
  );

  return (
    <div className="nxpp">
      <div className="nxpp-wrap nx-enter">
        <div className="nxpp-head">
          <div>
            <h1>ทะเบียน PDPA</h1>
            <p>ข้อมูลส่วนบุคคลที่องค์กรเก็บ ใครขอใช้สิทธิ์ และเหตุละเมิด — ทะเบียนกลางตาม พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล</p>
          </div>
          {primary}
        </div>

        <div className="nxpp-tabs" role="tablist" aria-label="ส่วนของทะเบียน">
          {tabBtn("ov", "ภาพรวม")}
          {tabBtn("ropa", "กิจกรรมการประมวลผล", data.activities.length)}
          {tabBtn("dsr", "คำขอเจ้าของข้อมูล", openRequests.length)}
          {tabBtn("breach", "เหตุละเมิด", openBreaches.length)}
          {tabBtn("reveal", "การเปิดดูข้อมูลลับ", data.reveals.length)}
        </div>

        {tab === "ov" && (
          <>
            <div className="nxpp-act">
              {urgentBreach ? (
                <BreachCard b={urgentBreach} nowMs={nowMs} canUpdate={canUpdate} onOpen={() => setDialog({ kind: "breachSteps", row: urgentBreach })} />
              ) : (
                <section className="nxpp-card" aria-labelledby="br-q">
                  <h2 id="br-q">เหตุละเมิด</h2>
                  <div className="nxpp-quiet"><i aria-hidden="true" /><div><b>ไม่มีเหตุที่ต้องแจ้ง สคส.</b><span>{openBreaches.length ? `ยังเปิดอยู่ ${openBreaches.length} เหตุ (แจ้งแล้ว รอปิด)` : "พบเหตุใหม่ให้บันทึกทันที นาฬิกา 72 ชม. นับจากเวลาที่ทราบเหตุ"}</span></div></div>
                  {canCreate && <div className="nxpp-row-btns"><button type="button" className="nxr-btn" onClick={() => setDialog({ kind: "breach" })}>+ บันทึกเหตุละเมิด</button></div>}
                </section>
              )}
              <section className="nxpp-card" aria-labelledby="dsr-t">
                <h2 id="dsr-t">คำขอเจ้าของข้อมูลที่ยังไม่ตอบ · ตอบภายใน 30 วัน</h2>
                {openRequests.length === 0 ? <p className="nxpp-empty">ไม่มีคำขอค้าง</p> : (
                  <div className="nxpp-list">
                    {openRequests.slice(0, 5).map((r) => <RequestLi key={r.id} r={r} todayKey={todayKey} onOpen={canUpdate ? () => setDialog({ kind: "requestClose", row: r }) : undefined} />)}
                  </div>
                )}
                {openRequests.length > 5 && <button type="button" className="nxr-btn" onClick={() => setTab("dsr")}>ดูทั้งหมด {openRequests.length} คำขอ</button>}
              </section>
            </div>

            <section className="nxpp-card" aria-labelledby="cov-t">
              <h2 id="cov-t">กิจกรรมที่ลงทะเบียนแล้วรายแผนก · {covered} จาก {data.departments.length} แผนก</h2>
              <p className="nxpp-legend"><span>ตัวเลข = จำนวนกิจกรรม</span><span>กรอบประสีเหลือง = ยังไม่ลงทะเบียน</span><span>&quot;ข้อมูลอ่อนไหว&quot; = มีข้อมูลสุขภาพ/ชีวภาพ ม.26</span></p>
              <div className="nxpp-cov">
                {deptCards.map((d) => {
                  const acts = byDept.get(d.id) ?? [];
                  const sens = acts.filter((a) => a.dataCategories.some(isSensitiveCategory)).length;
                  return (
                    <button key={d.id} type="button" className={cn("nxpp-dep", acts.length === 0 && "none")}
                      onClick={() => acts.length === 0 && canCreate ? setDialog({ kind: "activity", row: null, deptId: d.id }) : (setDeptFilter(d.id), setFilter("all"), setTab("ropa"))}>
                      <b title={d.name}>{d.name}</b>
                      <small>{acts.length === 0 ? (canCreate ? "ยังไม่ลงทะเบียน — กดเพื่อเพิ่ม" : "ยังไม่ลงทะเบียน") : sens ? `ข้อมูลอ่อนไหว ${sens}` : "ไม่มีข้อมูลอ่อนไหว"}</small>
                      <em>{acts.length}</em>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="nxpp-card" aria-labelledby="rv-t">
              <h2 id="rv-t">การเปิดดูข้อมูลลับในระบบนี้ล่าสุด · บันทึกอัตโนมัติจาก audit</h2>
              <RevealList rows={data.reveals.slice(0, 5)} />
              {data.reveals.length > 5 && <button type="button" className="nxr-btn" onClick={() => setTab("reveal")}>ดูทั้งหมด</button>}
            </section>
          </>
        )}

        {tab === "ropa" && (
          <>
            <div className="nxpp-tools">
              <label className="nxpp-search"><input value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} placeholder="ค้นหากิจกรรม แผนก ประเภทข้อมูล" aria-label="ค้นหากิจกรรม" /></label>
              <div className="nxpp-tabs" role="group" aria-label="กรองกิจกรรม">
                {deptFilter && <button type="button" className="nxr-chip" aria-pressed="true" onClick={() => setDeptFilter(null)}>{data.departments.find((d) => d.id === deptFilter)?.name} ✕</button>}
                {([["all", "ทั้งหมด", data.activities.length], ["sensitive", "ข้อมูลอ่อนไหว", counts.sensitive], ["cross", "ส่งต่างประเทศ", counts.cross], ["review", "ครบรอบทบทวน", counts.review]] as const).map(([k, l, n]) => (
                  <button key={k} type="button" className="nxr-chip" aria-pressed={filter === k} onClick={() => { setFilter(k); setShown(PAGE); }}>{l} <b>{n}</b></button>
                ))}
              </div>
            </div>
            <div className="nxpp-tblw">
              {ropa.length === 0 ? <p className="nxpp-empty" style={{ padding: 20 }}>{data.activities.length ? "ไม่พบกิจกรรมที่ตรงกับตัวกรอง" : "ยังไม่มีกิจกรรม — เริ่มจากแผนกที่ถือข้อมูลสุขภาพ (ทะเบียน แลป รังสี การพยาบาล)"}</p> : (
                <table className="nxpp-tbl">
                  <thead><tr><th className="c1">กิจกรรม · แผนก</th><th className="c2">ข้อมูลที่เก็บ</th><th className="c3">ฐานทางกฎหมาย</th><th className="c4">ส่งต่อให้</th><th className="c5">เก็บนาน · ทบทวน</th></tr></thead>
                  <tbody>
                    {ropa.slice(0, shown).map((a) => {
                      const rd = reviewDue(a, todayKey);
                      return (
                        <tr key={a.id} onClick={() => setDialog({ kind: "activity", row: a })} tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") setDialog({ kind: "activity", row: a }); }}>
                          <td className="c1"><div className="nxpp-two"><b>{a.name}</b><small>{[a.departmentName ?? "ไม่ระบุแผนก", a.dataSubjects].join(" · ")}</small></div></td>
                          <td className="c2"><span className="k">ข้อมูลที่เก็บ</span><div className="nxpp-tags">{a.dataCategories.map((c) => <span key={c} className={cn("nxr-tag", isSensitiveCategory(c) && "sig")} style={isSensitiveCategory(c) ? { "--c": "var(--nx-warn)" } as React.CSSProperties : undefined}>{labelOf(PDPA_DATA_CATEGORIES, c)}</span>)}</div></td>
                          <td className="c3"><span className="k">ฐานทางกฎหมาย</span><div className="nxpp-two"><span>{labelOf(PDPA_LEGAL_BASES, a.legalBasis)}</span></div></td>
                          <td className="c4"><span className="k">ส่งต่อให้</span><div className="nxpp-two"><span>{a.recipients || "-"}</span>{a.crossBorder && <small>ต่างประเทศ: {a.crossBorder}</small>}</div></td>
                          <td className="c5"><span className="k">เก็บนาน · ทบทวน</span><div className="nxpp-two"><span>{a.retention}</span>
                            <small style={rd ? { color: "var(--nx-warn)" } : undefined}>{rd ? "ครบรอบทบทวนแล้ว" : `ทบทวนล่าสุด ${fmtD(a.reviewedAt)}`}</small>
                            {(rd && canUpdate) || canDelete ? (
                              <span className="nxpp-row-btns" onClick={(e) => e.stopPropagation()}>
                                {rd && canUpdate && <button type="button" className="nxr-btn" disabled={pending} onClick={() => review(a)}>ยืนยันว่าทบทวนแล้ว</button>}
                                {canDelete && <button type="button" className="nxr-btn" disabled={pending} aria-label={`ลบกิจกรรม ${a.name}`} onClick={() => void remove("activity", a.id, `กิจกรรม "${a.name}"`)}><Trash2 aria-hidden="true" /></button>}
                              </span>
                            ) : null}
                          </div></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {ropa.length > 0 && <div className="nxpp-foot"><span>แสดง {Math.min(shown, ropa.length)} จาก {ropa.length} กิจกรรม</span>{ropa.length > shown && <button type="button" className="nxr-btn" onClick={() => setShown(shown + PAGE)}>แสดงเพิ่ม</button>}</div>}
            </div>
          </>
        )}

        {tab === "dsr" && (
          <section className="nxpp-card" aria-label="คำขอเจ้าของข้อมูล">
            {data.requests.length === 0 ? <p className="nxpp-empty">ยังไม่มีคำขอ</p> : (
              <div className="nxpp-list">
                {data.requests.slice(0, shown).map((r) => (
                  <RequestLi key={r.id} r={r} todayKey={todayKey}
                    onOpen={r.status === "open" && canUpdate ? () => setDialog({ kind: "requestClose", row: r }) : undefined}
                    onDelete={canDelete ? () => void remove("request", r.id, `คำขอ ${r.requestNo}`) : undefined} />
                ))}
              </div>
            )}
            {data.requests.length > shown && <button type="button" className="nxr-btn" onClick={() => setShown(shown + PAGE)}>แสดงเพิ่ม</button>}
          </section>
        )}

        {tab === "breach" && (
          <section className="nxpp-card" aria-label="เหตุละเมิด">
            {data.breaches.length === 0 ? <p className="nxpp-empty">ยังไม่มีเหตุละเมิดที่บันทึกไว้</p> : (
              <div className="nxpp-list">
                {data.breaches.slice(0, shown).map((b) => {
                  const st = breachSteps(b);
                  const left = nowMs != null ? breachMinutesLeft(Date.parse(b.discoveredAt), nowMs) : null;
                  return (
                    <div key={b.id} className="nxpp-li">
                      <button type="button" className="t" style={{ all: "unset", cursor: canUpdate ? "pointer" : "default", display: "grid", gap: 2, minWidth: 0 }} disabled={!canUpdate} onClick={() => setDialog({ kind: "breachSteps", row: b })}>
                        <b>{b.breachNo} · {b.title}</b>
                        <small>{[b.departmentName, `ทราบเหตุ ${DT.format(new Date(b.discoveredAt))}`, b.riskLevel ? `ความเสี่ยง${labelOf(PDPA_RISK_LEVELS, b.riskLevel)}` : "ยังไม่ประเมินความเสี่ยง"].filter(Boolean).join(" · ")}</small>
                      </button>
                      <span className="nxpp-row-btns">
                        <span className={cn("nxpp-due", b.closedAt ? "ok" : st.officePending ? "crit" : "warn")}>
                          {b.closedAt ? "ปิดแล้ว" : st.officePending ? (left == null ? "…" : left >= 0 ? `เหลือ ${fmtHoursMinutes(left)} ชม.` : `เลย 72 ชม. แล้ว`) : "แจ้ง สคส. แล้ว"}
                        </span>
                        {canDelete && <button type="button" className="nxr-btn" disabled={pending} aria-label={`ลบเหตุ ${b.breachNo}`} onClick={() => void remove("breach", b.id, `เหตุ ${b.breachNo}`)}><Trash2 aria-hidden="true" /></button>}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {tab === "reveal" && (
          <section className="nxpp-card" aria-label="การเปิดดูข้อมูลลับ">
            <h2>เปิดดูเลขบัตรประชาชน รหัสผ่านเครื่อง และ license key · 100 รายการล่าสุด</h2>
            <RevealList rows={data.reveals.slice(0, shown)} />
            {data.reveals.length > shown && <button type="button" className="nxr-btn" onClick={() => setShown(shown + PAGE)}>แสดงเพิ่ม</button>}
          </section>
        )}
      </div>

      {dialog?.kind === "activity" && <ActivityDialog activity={dialog.row} departments={data.departments} defaultDepartmentId={dialog.deptId} onClose={close} onDone={done} />}
      {dialog?.kind === "request" && <RequestDialog departments={data.departments} onClose={close} onDone={done} />}
      {dialog?.kind === "requestClose" && <RequestCloseDialog request={dialog.row} onClose={close} onDone={done} />}
      {dialog?.kind === "breach" && <BreachDialog departments={data.departments} onClose={close} onDone={done} />}
      {dialog?.kind === "breachSteps" && <BreachStepsDialog breach={dialog.row} onClose={close} onDone={done} />}
      {confirmDialog}
    </div>
  );
}

function BreachCard({ b, nowMs, canUpdate, onOpen }: { b: PdpaBreachRow; nowMs: number | null; canUpdate: boolean; onOpen: () => void }) {
  const st = breachSteps(b);
  const left = nowMs != null ? breachMinutesLeft(Date.parse(b.discoveredAt), nowMs) : null;
  const pct = left == null ? 0 : Math.min(100, Math.max(0, ((72 * 60 - left) / (72 * 60)) * 100));
  const steps: [boolean, string][] = [
    [st.contained, b.containment ? `ระงับเหตุ: ${b.containment}` : "ระงับเหตุ"],
    [st.assessed, b.riskLevel ? `ประเมินความเสี่ยง: ${labelOf(PDPA_RISK_LEVELS, b.riskLevel)}` : "ประเมินความเสี่ยง"],
    [st.officeDone, "แจ้ง สคส. (สำนักงานคณะกรรมการคุ้มครองข้อมูลส่วนบุคคล) ภายใน 72 ชม."],
    ...(st.subjectsRequired ? [[!!b.subjectsNotifiedAt, "แจ้งเจ้าของข้อมูล — ต้องแจ้งเพราะความเสี่ยงสูง"] as [boolean, string]] : []),
  ];
  return (
    <section className="nxpp-card nxpp-breach" aria-labelledby="br-t">
      <h2 id="br-t">เหตุละเมิดที่ยังไม่ได้แจ้งสำนักงาน (ม.37) · {b.breachNo}</h2>
      <div className="nxpp-clock">
        <b>{left == null ? "--:--" : left >= 0 ? fmtHoursMinutes(left) : "เลยกำหนด"}</b>
        <span>{left != null && left >= 0 ? "ชั่วโมง เหลือก่อนครบ 72 ชม." : "ครบ 72 ชม. แล้ว — แจ้งโดยเร็วพร้อมเหตุผลที่ล่าช้า"} · ทราบเหตุ {DT.format(new Date(b.discoveredAt))}</span>
      </div>
      <div className="nxpp-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
      <p><b>{b.title}</b>{[b.departmentName, b.affectedCount ? `ประมาณ ${b.affectedCount.toLocaleString("th-TH")} ราย` : null].filter(Boolean).map((x) => ` — ${x}`).join("")}</p>
      <ol className="nxpp-steps">{steps.map(([ok, label]) => <li key={label} className={ok ? "ok" : undefined}><i aria-hidden="true" /><span>{label}</span></li>)}</ol>
      {canUpdate && <div className="nxpp-row-btns"><button type="button" className="nxr-btn" onClick={onOpen}>อัปเดตขั้นของเหตุ</button></div>}
    </section>
  );
}

function RequestLi({ r, todayKey, onOpen, onDelete }: { r: PdpaRequestRow; todayKey: string; onOpen?: () => void; onDelete?: () => void }) {
  const left = daysLeft(r.dueDate, todayKey);
  const body = (
    <span className="t"><b>{labelOf(PDPA_REQUEST_TYPES, r.requestType)} — {r.subjectName}</b>
      <small>{[r.requestNo, r.subjectType, r.departmentName, `รับเมื่อ ${fmtD(r.receivedAt)}`].filter(Boolean).join(" · ")}</small></span>
  );
  return (
    <div className="nxpp-li">
      {onOpen ? <button type="button" style={{ all: "unset", cursor: "pointer", minWidth: 0, display: "grid" }} onClick={onOpen} aria-label={`ปิดคำขอ ${r.requestNo}`}>{body}</button> : body}
      <span className="nxpp-row-btns">
        {r.status === "open"
          ? <span className={cn("nxpp-due", dueTone(left))}>{left >= 0 ? `เหลือ ${left} วัน` : `เลยกำหนด ${-left} วัน`}</span>
          : <span className="nxpp-status">{r.status === "done" ? "ดำเนินการแล้ว" : "ปฏิเสธ"}</span>}
        {onDelete && <button type="button" className="nxr-btn" aria-label={`ลบคำขอ ${r.requestNo}`} onClick={onDelete}><Trash2 aria-hidden="true" /></button>}
      </span>
    </div>
  );
}

const ENTITY_LABEL: Record<string, string> = { access_request: "คำขอสิทธิ์", employee: "พนักงาน", asset: "อุปกรณ์", software: "ซอฟต์แวร์" };
function RevealList({ rows }: { rows: PdpaPageData["reveals"] }) {
  if (rows.length === 0) return <p className="nxpp-empty">ยังไม่มีการเปิดดูข้อมูลลับ</p>;
  return (
    <div className="nxpp-list">
      {rows.map((v) => (
        <div key={v.id} className="nxpp-li">
          <span className="t"><b>{v.summary || "เปิดดูข้อมูลลับ"}</b><small>{[v.byEmail ?? "-", ENTITY_LABEL[v.entity] ?? v.entity, DT.format(new Date(v.createdAt))].join(" · ")}</small></span>
          <span className="nxpp-status">{ENTITY_LABEL[v.entity] ?? v.entity}</span>
        </div>
      ))}
    </div>
  );
}
