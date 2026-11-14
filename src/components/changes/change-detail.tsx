"use client";

import { useState, useTransition, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowUpRight, CalendarRange, Check, ChevronLeft, MoreHorizontal, Play, Plus } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/ui/use-confirm";
import { cn } from "@/lib/utils";
import { calendarOnlyHref } from "@/lib/calendar-kinds";
import { beginChange, deleteChangeDraft, resendChangeApproval } from "@/lib/actions/changes";
import { IMPACT_TH, LIKELIHOOD_TH, activeStep, canCancelChange, canEditChange, changeStatusView, fmtChangeMinutes } from "@/lib/changes";
import type { ChangeRow, ChangeSystemRow } from "@/lib/changes-server";
import { RiskMark, TypeMark, waitsFor, type ChangeViewer } from "@/components/changes/changes-view";
import { ChangeFormDialog, type ChangeFormOptions } from "@/components/changes/change-form-dialog";
import { CancelChangeDialog, ChangeResultDialog, DecideChangeDialog } from "@/components/changes/change-action-dialogs";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-changes.css";

const VIA_TH: Record<string, string> = { app: "ในระบบ", line: "การ์ด LINE", link: "ลิงก์อนุมัติ" };
type Open = { kind: "decide"; approve: boolean } | { kind: "result" } | { kind: "cancel" } | { kind: "edit" } | null;

/**
 * หน้ารายละเอียดใบขอเปลี่ยนแปลง — แบบ: docs/mockups/changes-nx-a.html (มุมมอง "หน้ารายละเอียด")
 * ปุ่มทึบปุ่มเดียว = ขั้นถัดไปของใบสำหรับคนที่เปิด (อนุมัติ → เริ่มลงมือ → บันทึกผล) · คำสั่งรองอยู่ในเมนู "…"
 */
export function ChangeDetail({ row, clash, systems, viewer, canUpdate, canDelete, nowMs, options, incidents, rcaCases }: {
  row: ChangeRow; clash: { changeNo: string; title: string; time: string }[]; systems: ChangeSystemRow[];
  viewer: ChangeViewer; canUpdate: boolean; canDelete: boolean; nowMs: number;
  options: ChangeFormOptions; incidents: { id: number; label: string }[]; rcaCases: { id: number; label: string }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState<Open>(null);
  const [busy, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const st = changeStatusView(row);
  const act = activeStep(row.steps);
  const mine = waitsFor(row, viewer);
  const close = () => setOpen(null);

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, done: string, after?: () => void) {
    start(async () => {
      const r = await fn();
      if (!r.ok) { toast.error(r.error ?? "ทำรายการไม่สำเร็จ"); return; }
      toast.success(done);
      if (after) after(); else router.refresh();
    });
  }
  async function begin() {
    if (!(await confirm({ title: "เริ่มลงมือตอนนี้?", description: `บันทึกเวลาเริ่มของ ${row.changeNo} เป็นตอนนี้ แก้เวลาได้ตอนบันทึกผล`, confirmLabel: "เริ่มลงมือ" }))) return;
    run(() => beginChange(row.id), "บันทึกเวลาเริ่มลงมือแล้ว เมื่อทดสอบเสร็จให้กดบันทึกผล");
  }
  const isDraft = row.status === "draft";
  async function removeDraft() {
    const ok = await confirm(isDraft
      ? { title: "ลบใบร่างนี้?", description: `${row.changeNo} ยังไม่เคยส่งให้ใคร ลบแล้วกู้คืนไม่ได้`, confirmLabel: "ลบใบร่าง", tone: "destructive" }
      : { title: `ลบ ${row.changeNo} ถาวร?`, description: `ใบนี้ส่งเข้าสายอนุมัติแล้ว (${st.label}) — ลบแล้วประวัติการอนุมัติและผลการลงมือหายทั้งหมด กู้คืนไม่ได้ ถ้าเป็นใบจริงที่ไม่ทำแล้วให้ "ยกเลิกใบนี้" แทน`, confirmLabel: "ลบถาวร", tone: "destructive" });
    if (!ok) return;
    run(() => deleteChangeDraft(row.id), `ลบ ${row.changeNo} แล้ว`, () => router.push("/changes"));
  }

  // ปุ่มหลัก = ขั้นถัดไปของใบสำหรับคนที่เปิดหน้า
  let primary: React.ReactNode = null;
  let secondary: React.ReactNode = null;
  if (mine && act) {
    primary = <button type="button" className="nxr-btn pri" onClick={() => setOpen({ kind: "decide", approve: true })}><Check aria-hidden="true" />{act.retroactive ? "อนุมัติย้อนหลัง" : `อนุมัติขั้นที่ ${act.stepNo}`}</button>;
    secondary = <button type="button" className="nxr-btn" onClick={() => setOpen({ kind: "decide", approve: false })}>ไม่อนุมัติ</button>;
  } else if (canUpdate && row.status === "approved") {
    primary = <button type="button" className="nxr-btn pri" disabled={busy} onClick={begin}><Play aria-hidden="true" />เริ่มลงมือ</button>;
  } else if (canUpdate && row.status === "in_progress") {
    primary = <button type="button" className="nxr-btn pri" onClick={() => setOpen({ kind: "result" })}>บันทึกผล</button>;
  } else if (canUpdate && row.status === "draft") {
    primary = <button type="button" className="nxr-btn pri" onClick={() => setOpen({ kind: "edit" })}>แก้แล้วส่งขออนุมัติ</button>;
  }
  const menu = [
    canUpdate && canEditChange(row.status) && row.status !== "draft" && { key: "edit", label: "แก้ใบ (สายอนุมัติเริ่มใหม่)", on: () => setOpen({ kind: "edit" }) },
    canUpdate && act && row.status !== "cancelled" && { key: "line", label: "ส่ง LINE ขออนุมัติซ้ำ", on: () => run(() => resendChangeApproval(row.id), "ส่ง LINE ให้ผู้อนุมัติแล้ว") },
    canUpdate && row.status === "done" && { key: "result", label: "แก้ผล / ผูกเหตุขัดข้อง", on: () => setOpen({ kind: "result" }) },
    canUpdate && canCancelChange(row.status) && { key: "cancel", label: "ยกเลิกใบนี้", on: () => setOpen({ kind: "cancel" }) },
    canDelete && (isDraft || viewer.isAdmin) && { key: "delete", label: isDraft ? "ลบใบร่าง" : "ลบใบนี้ถาวร (ผู้ดูแลระบบ)", on: removeDraft },
  ].filter(Boolean) as { key: string; label: string; on: () => void }[];

  const chain = row.steps.length ? (
    <ol className="nxcg-steps">
      <li><b>ยื่นขอ · {row.implementerName}</b><em>{row.submittedLabel ?? "ยังไม่ส่ง"}</em></li>
      {row.steps.map((s) => {
        const isNow = act?.id === s.id && (row.status === "pending" || s.retroactive);
        const cls = s.decision === "approved" ? "" : s.decision === "rejected" ? "no" : isNow ? "now" : ["rejected", "cancelled"].includes(row.status) ? "skip" : "wait";
        const who = s.approverName ?? "ยังไม่ได้ตั้งผู้อนุมัติ (ผู้ดูแลระบบตัดสินแทน)";
        return (
          <li key={s.id} className={cls}>
            <b>ขั้น {s.stepNo} · {s.label}{s.retroactive ? " (ย้อนหลัง)" : ""}</b>
            <em>{s.decision !== "pending" ? s.decidedAtLabel : isNow ? "รอตัดสินใจ" : cls === "skip" ? "ไม่ได้ถึงขั้นนี้" : "รอขั้นก่อนหน้า"}</em>
            <span>
              {s.decision !== "pending"
                ? `${s.decision === "approved" ? "อนุมัติ" : "ไม่อนุมัติ"} โดย ${s.decidedByName ?? who}${s.decidedVia ? ` ผ่าน${VIA_TH[s.decidedVia] ?? s.decidedVia}` : ""}${s.note ? ` — ${s.note}` : ""}`
                : isNow && s.approverIsImplementer ? `${who} เป็นผู้ลงมือของใบนี้เอง — ผู้ดูแลระบบอนุมัติแทน`
                : isNow ? `${who}${s.approverHasLine ? " · ส่งการ์ด LINE ให้แล้ว" : s.approverName ? " · ยังไม่ผูก LINE ต้องเข้ามาอนุมัติในระบบ" : ""}` : who}
            </span>
          </li>
        );
      })}
    </ol>
  ) : <p className="nxcg-note">{row.changeType === "standard" ? "งานประเภทมาตรฐาน อนุมัติไว้ล่วงหน้าแล้ว ไม่ต้องผ่านสายอนุมัติรายครั้ง ลงทะเบียนไว้ให้รู้ว่าทำเมื่อไร" : "ยังไม่ได้ส่งขออนุมัติ"}</p>;

  const planned = fmtChangeMinutes(row.plannedMinutes);
  const run2 = row.startedLabel ? (
    <ol className="nxcg-steps">
      <li><b>เริ่มลงมือ</b><time>{row.startedLabel}</time></li>
      {row.endedLabel ? (
        <li className={row.result === "rolled_back" ? "no" : undefined}>
          <b>{row.result === "rolled_back" ? "ย้อนกลับเสร็จ" : "ลงเสร็จ"}</b><time>{row.endedLabel}</time>
          <span>
            ใช้เวลาจริง {fmtChangeMinutes(row.endedAtIso && row.startedAtIso ? (Date.parse(row.endedAtIso) - Date.parse(row.startedAtIso)) / 60000 : null)} จากแผน {planned}
            {row.actualDowntimeMinutes != null && ` · ระบบหยุดจริง ${fmtChangeMinutes(row.actualDowntimeMinutes, "ไม่หยุด")} จากแผน ${fmtChangeMinutes(row.downtimeMinutes, "ไม่หยุด")}`}
          </span>
        </li>
      ) : <li className="now"><b>ทดสอบหลังลง แล้วบันทึกผล</b><em>กำลังลงมือ</em></li>}
    </ol>
  ) : <p className="nxcg-note">{row.status === "cancelled" ? `ยกเลิกแล้ว — ${row.cancelReason ?? ""}` : row.status === "rejected" ? "ไม่ได้ลงมือ เพราะไม่ผ่านการอนุมัติ" : "ยังไม่ได้เริ่มลงมือ · ปุ่มเริ่มลงมือใช้ได้เมื่อผ่านสายอนุมัติครบ"}</p>;

  return (
    <div className="nxr nxrp nxcg">
      {confirmDialog}
      <div className="nxr-wrap nx-enter">
        <Link href="/changes" className="nxcg-back"><ChevronLeft aria-hidden="true" />การเปลี่ยนแปลงระบบ</Link>
        <header className="nxrp-title nxcg-title">
          <div>
            <h1>{row.title}</h1>
            <p>
              <b>{row.changeNo}</b><span>{row.systemName}</span><TypeMark type={row.changeType} /><RiskMark level={row.riskLevel} />
              <span className="nxrp-pill" style={{ "--c": st.tone } as CSSProperties}>{st.label}</span>
              {st.sub && <span>{st.sub}</span>}
            </p>
          </div>
          <div className="nxcg-head-r">
            {menu.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger className="nxr-btn" aria-label={`คำสั่งอื่นของ ${row.changeNo}`}><MoreHorizontal aria-hidden="true" />อื่น ๆ</DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  {menu.map((m) => <DropdownMenuItem key={m.key} className="min-h-11 text-sm" onSelect={() => m.on()}>{m.label}</DropdownMenuItem>)}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {secondary}{primary}
          </div>
        </header>

        {clash.length > 0 && (
          <p className="nxcg-note crit">
            {row.systemName} มีงานอื่นในวันเดียวกัน:{" "}
            {clash.map((c, i) => <span key={c.changeNo}>{i > 0 && ", "}<Link href={`/changes/${c.changeNo}`} style={{ color: "inherit", textUnderlineOffset: 4 }}>{c.changeNo} {c.title} {c.time} น.</Link></span>)}
            {" "}— ถ้าพัง จะไม่รู้ว่างานไหนเป็นต้นเหตุ ควรเลื่อนให้ห่างกัน
          </p>
        )}

        <div className="nxcg-dt">
          <div className="nxcg-col">
            <section className="nx-card nxcg-card">
              <h2>ช่วงลงมือ</h2>
              <dl className="nxcg-facts">
                <div><dt>เริ่ม</dt><dd>{row.timeRange.split("–")[0]} น.<small>{row.dateLabel}</small></dd></div>
                <div><dt>ใช้เวลา</dt><dd>{planned}<small>ถึง {row.timeRange.split("–")[1]} น.</small></dd></div>
                <div><dt>ระบบหยุด</dt><dd>{fmtChangeMinutes(row.downtimeMinutes, "ไม่หยุด")}<small>{row.downtimeMinutes ? (row.inBusinessHours ? "อยู่ในเวลาทำการ" : "นอกเวลาทำการ") : "ผู้ใช้ทำงานต่อได้"}</small></dd></div>
                <div><dt>ย้อนกลับได้ใน</dt><dd>{fmtChangeMinutes(row.rollbackMinutes)}<small>ตามแผนย้อนกลับ</small></dd></div>
              </dl>
              {row.inBusinessHours && <p className="nxcg-note warn">ระบบหยุดในเวลาทำการ ผู้ใช้จะใช้ระบบไม่ได้ระหว่างนั้น ถ้าเลื่อนไปนอกเวลาทำการได้ควรเลื่อน</p>}
              <p className={cn("nxcg-note", !row.userNotice && row.downtimeMinutes > 0 && "warn")}>{row.userNotice ?? (row.downtimeMinutes > 0 ? "ยังไม่ได้บันทึกว่าแจ้งผู้ใช้ล่วงหน้าแล้ว" : "ไม่ต้องแจ้งผู้ใช้ (ระบบไม่หยุด)")}</p>
            </section>
            <section className="nx-card nxcg-card">
              <h2>แผน</h2>
              <dl className="nxcg-kv">
                <div><dt>ทำอะไร</dt><dd>{row.plan || "—"}</dd></div>
                <div><dt>ทำไม</dt><dd>{row.reason || "—"}</dd></div>
                <div><dt>ผลกระทบถ้าพลาด · โอกาสพลาด</dt><dd>{IMPACT_TH[row.impact]} · {LIKELIHOOD_TH[row.likelihood]}</dd></div>
                <div><dt>ทดสอบหลังลงอย่างไร</dt><dd>{row.testPlan || "—"}</dd></div>
                <div className="back"><dt><span>แผนย้อนกลับ</span><span>{fmtChangeMinutes(row.rollbackMinutes)}</span></dt><dd>{row.rollbackPlan || "—"}</dd></div>
              </dl>
            </section>
          </div>
          <div className="nxcg-col">
            <section className="nx-card nxcg-card"><h2>สายอนุมัติ</h2>{chain}</section>
            <section className="nx-card nxcg-card">
              <h2>ลงมือและผล</h2>
              {run2}
              {row.resultNote && <p className={cn("nxcg-note", row.result === "rolled_back" && "crit")}>{row.resultNote}</p>}
            </section>
            <section className="nx-card nxcg-card">
              <h2>เกี่ยวข้อง</h2>
              <ul className="nxcg-links">
                {row.sourceRequest && <li><Link href={`/repairs/requests/${row.sourceRequest.id}`}><span>คำร้อง {row.sourceRequest.requestNo}<br /><small>ต้นเรื่องของงานนี้</small></span><ArrowUpRight aria-hidden="true" /></Link></li>}
                {row.incident && <li><Link href={`/incidents/${row.incident.id}`}><span>{row.incident.title}<br /><small>เหตุขัดข้องที่เกิดจากงานนี้</small></span><ArrowUpRight aria-hidden="true" /></Link></li>}
                {row.rcaCase && <li><Link href={`/rca/${row.rcaCase.caseNo}`}><span>{row.rcaCase.caseNo} {row.rcaCase.title}<br /><small>วิเคราะห์สาเหตุราก</small></span><ArrowUpRight aria-hidden="true" /></Link></li>}
                <li><Link href={calendarOnlyHref("change", "changes")}><span>ปฏิทิน<br /><small>{row.dateLabel}</small></span><CalendarRange aria-hidden="true" /></Link></li>
                {row.status === "done" && !row.incident && <li><Link href="/incidents"><span>บันทึกเหตุขัดข้อง<br /><small>ถ้าพบปัญหาหลังลงมือ แล้วกลับมาผูกที่ แก้ผล</small></span><Plus aria-hidden="true" /></Link></li>}
              </ul>
              <p className="nxcg-note">สร้างโดย {row.createdByEmail ?? "—"} เมื่อ {row.createdLabel}</p>
            </section>
          </div>
        </div>
      </div>

      {open?.kind === "decide" && act && <DecideChangeDialog row={row} approve={open.approve} stepLabel={act.label} onClose={close} />}
      {open?.kind === "result" && <ChangeResultDialog row={row} nowMs={nowMs} incidents={incidents} rcaCases={rcaCases} onClose={close} />}
      {open?.kind === "cancel" && <CancelChangeDialog row={row} onClose={close} />}
      {open?.kind === "edit" && (
        <ChangeFormDialog row={row} systems={systems.filter((s) => s.isActive || s.id === row.systemId)} options={options} viewerEmail={viewer.email} rows={[]} onClose={close} />
      )}
    </div>
  );
}
