"use client";

import { useState, useTransition } from "react";
import { Check, X } from "lucide-react";
import { decideChangeByToken, type PublicChangeView } from "@/lib/actions/change-approval-public";
import { formatDateTime } from "@/lib/utils";

type Phase = "ask" | "note" | "reject";

/**
 * เนื้อหาหน้าอนุมัติใบขอเปลี่ยนแปลงผ่านลิงก์ — โครงเดียวกับ approve-access-view.tsx ("เซ็นในสาย")
 * หัวเรื่องเป็นคำถามที่ต้องตอบ · แผนย่อให้อ่านพอตัดสินใจ (ลงมือเมื่อไร ระบบหยุดนานไหม ย้อนกลับอย่างไร)
 */
export function ApproveChangeView({ token, view }: { token: string; view: PublicChangeView }) {
  const [pending, start] = useTransition();
  const [phase, setPhase] = useState<Phase>("ask");
  const [result, setResult] = useState<{ approved: boolean; at: string; note: string } | null>(null);
  const [error, setError] = useState("");
  const [noteError, setNoteError] = useState("");
  const [note, setNote] = useState("");
  const total = view.priorSteps.length + 1 + view.laterSteps.length;
  const isLast = view.laterSteps.length === 0;

  function decide(approve: boolean) {
    setError(""); setNoteError("");
    if (!approve && !note.trim()) { setNoteError("กรอกเหตุผลที่ไม่อนุมัติก่อน"); document.getElementById("ap-note")?.focus(); return; }
    start(async () => {
      const r = await decideChangeByToken({ rawToken: token, approve, note: note.trim() || undefined });
      if (r.ok) setResult({ approved: approve, at: new Date().toISOString(), note: note.trim() });
      else setError(r.error ?? "เกิดข้อผิดพลาด");
    });
  }

  return (
    <>
      <header className="nxap-q">
        <h1>
          {result
            ? result.approved ? "คุณอนุมัติการเปลี่ยนแปลงนี้แล้ว" : "คุณไม่อนุมัติการเปลี่ยนแปลงนี้"
            : <>{view.retroactive ? "อนุมัติย้อนหลัง" : "อนุมัติให้"}<b> {view.title} </b>{view.retroactive ? "ไหม" : `ในระบบ ${view.systemName} ไหม`}</>}
        </h1>
        {result && (
          <p className="nxap-who" role="status">
            {result.approved ? (isLast ? "อนุมัติครบทุกขั้นแล้ว ทีม IT ลงมือตามกำหนด" : `ใบไปต่อที่ขั้น ${view.stepNo + 1} จาก ${total}`) : "ใบหยุดที่ขั้นนี้ เหตุผลของคุณถูกบันทึกไว้กับใบ"}
          </p>
        )}
        <p className="nxap-who">{view.systemName} · {view.typeLabel} · ความเสี่ยง{view.riskLabel} · <b>{view.changeNo}</b></p>
        <ul className="nxap-chips" aria-label="ช่วงลงมือ">
          <li>ลงมือ {view.whenLabel}</li><li>ใช้เวลา {view.durationLabel}</li><li>ระบบหยุด {view.downtimeLabel}</li><li>ผู้ลงมือ {view.implementerName}</li>
        </ul>
        <p className="nxap-why"><b>เหตุผล</b>{view.reason}</p>
        <p className="nxap-why" style={{ whiteSpace: "pre-line" }}><b>ทำอะไร</b>{view.plan}</p>
        <p className="nxap-why"><b>ถ้าพลาด</b>{view.impactLabel} · {view.likelihoodLabel}</p>
        <p className="nxap-why"><b>ทดสอบหลังลง</b>{view.testPlan}</p>
        <p className="nxap-why"><b>แผนย้อนกลับ ({view.rollbackLabel})</b>{view.rollbackPlan}</p>
        {view.userNotice && <p className="nxap-why"><b>แจ้งผู้ใช้</b>{view.userNotice}</p>}
      </header>

      <ol className="nxap-rail" aria-label="สายอนุมัติ">
        {view.priorSteps.map((s, i) => (
          <li key={`p${i}`} className="done">
            <b>{s.label}<span className="nx-sr"> (อนุมัติแล้ว)</span></b>
            <small>{s.decidedByName ? `${s.decidedByName} · ` : ""}<time>{formatDateTime(s.decidedAt)}</time></small>
          </li>
        ))}
        {result ? (
          <li className={`${result.approved ? "done" : "stop"} mine fresh`}>
            <b>{view.stepLabel}</b>
            <small>คุณ{result.approved ? "อนุมัติ" : "ไม่อนุมัติ"} · <time>{formatDateTime(result.at)}</time></small>
            {result.note && <q>{result.note}</q>}
          </li>
        ) : (
          <li className="now mine">
            <div className="nxap-turn">
              <h2>ขั้นของคุณ<small>{view.stepLabel}{view.retroactive ? " (ย้อนหลัง — งานฉุกเฉินลงมือไปแล้ว)" : ""}</small></h2>
              {phase !== "ask" && (
                <div className={noteError ? "nxsf-f bad" : "nxsf-f"}>
                  <label className="nxsf-lb" htmlFor="ap-note">{phase === "reject" ? "เหตุผลที่ไม่อนุมัติ" : <>หมายเหตุ <small>ไม่บังคับ</small></>}</label>
                  <textarea id="ap-note" className="nxsf-in" rows={3} autoFocus value={note}
                    onChange={(e) => { setNote(e.target.value); if (noteError) setNoteError(""); }}
                    aria-invalid={noteError ? true : undefined} aria-describedby={phase === "reject" ? "ap-note-msg" : undefined} />
                  {phase === "reject" && (noteError ? <p className="nxsf-err" id="ap-note-msg">{noteError}</p> : <p className="nxsf-help" id="ap-note-msg">เหตุผลนี้ถูกบันทึกไว้กับใบ</p>)}
                </div>
              )}
              {phase === "reject" ? (
                <div className="nxap-btns">
                  <button type="button" className="nxsf-alt" disabled={pending} onClick={() => { setPhase("ask"); setNoteError(""); }}>ย้อนกลับ</button>
                  <button type="button" className="nxsf-send" disabled={pending} onClick={() => decide(false)}>{pending ? "กำลังบันทึก…" : "ยืนยันไม่อนุมัติ"}</button>
                </div>
              ) : (
                <div className="nxap-btns">
                  <button type="button" className="nxsf-alt" disabled={pending} onClick={() => setPhase("reject")}><X aria-hidden="true" />ไม่อนุมัติ</button>
                  <button type="button" className="nxsf-send" disabled={pending} onClick={() => decide(true)}><Check aria-hidden="true" />{pending ? "กำลังบันทึก…" : "อนุมัติ"}</button>
                </div>
              )}
              {phase === "ask" && <button type="button" className="nxap-more" onClick={() => setPhase("note")}>เพิ่มหมายเหตุ</button>}
              {error && <p className="nxsf-err" role="alert">{error}</p>}
            </div>
          </li>
        )}
        {view.laterSteps.map((s, i) => (
          <li key={`l${i}`} className={result && !result.approved ? "todo off" : result && i === 0 ? "now" : "todo"}>
            <b>{s.label}</b>{result && result.approved && i === 0 && <small>รอขั้นนี้ตัดสิน</small>}
          </li>
        ))}
      </ol>
      <p className="nxap-fine">{result ? "ปิดหน้านี้ได้เลย ลิงก์นี้ใช้ซ้ำไม่ได้แล้ว" : "กดอนุมัติแล้วบันทึกทันที แก้ไขภายหลังไม่ได้"}</p>
    </>
  );
}
