"use client";

import { useState, useTransition } from "react";
import { Check, X } from "lucide-react";
import { decideByToken, type PublicApprovalView } from "@/lib/actions/access-approval-public";
import { formatDateTime } from "@/lib/utils";

/**
 * เนื้อหาของหน้าอนุมัติผ่านลิงก์ — แบบ B "เซ็นในสาย" (docs/mockups/public-approve-nx-minimal-b.html)
 * หัวเรื่องเป็นคำถามที่ต้องตอบ · ปุ่มตัดสินอยู่ในสายอนุมัติตรงขั้นของผู้เปิดลิงก์ · ผลขึ้นในสายเดิม
 * อนุมัติกดครั้งเดียว (ตกลงกับผู้ใช้ไว้: เปิดลิงก์แล้วกดได้เลย) · ไม่อนุมัติกางช่องเหตุผลให้ยืนยันอีกครั้ง
 */
type Phase = "ask" | "note" | "reject";
type Result = { approved: boolean; at: string; note: string };

function question(view: PublicApprovalView): React.ReactNode {
  const who = <b>{view.fullName}</b>;
  const n = view.systems.length;
  if (view.mode === "sign_only") return <>รับทราบคำขอของ {who}</>;
  if (view.kind === "modify") return <>อนุมัติให้แก้ไขสิทธิ์ของ {who} ใน {n} ระบบนี้ไหม</>;
  if (view.kind === "revoke") return <>อนุมัติให้ยกเลิกสิทธิ์ของ {who} ใน {n} ระบบนี้ไหม</>;
  return <>อนุมัติให้ {who} ใช้ {n} ระบบนี้ไหม</>;
}

export function ApproveAccessView({ token, view }: { token: string; view: PublicApprovalView }) {
  const [pending, start] = useTransition();
  const [phase, setPhase] = useState<Phase>("ask");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [noteError, setNoteError] = useState("");
  const [note, setNote] = useState("");

  const sign = view.mode === "sign_only";
  const total = view.priorSteps.length + 1 + view.laterSteps.length;
  const isLast = view.laterSteps.length === 0;

  function decide(approve: boolean) {
    setError("");
    setNoteError("");
    // ไม่อนุมัติต้องบอกเหตุผล — ผู้ขอและ IT ต้องรู้ว่าต้องแก้อะไรก่อนยื่นใหม่ (server เช็คซ้ำอีกชั้น)
    if (!approve && !note.trim()) {
      setNoteError("กรอกเหตุผลที่ไม่อนุมัติก่อน");
      document.getElementById("ap-note")?.focus();
      return;
    }
    start(async () => {
      const r = await decideByToken({ rawToken: token, approve, note: note.trim() || undefined });
      if (r.ok) setResult({ approved: approve, at: new Date().toISOString(), note: note.trim() });
      else setError(r.error ?? "เกิดข้อผิดพลาด");
    });
  }

  const heading = result
    ? result.approved
      ? sign ? "คุณลงนามรับทราบคำขอนี้แล้ว" : "คุณอนุมัติคำขอนี้แล้ว"
      : "คุณไม่อนุมัติคำขอนี้"
    : question(view);
  const outcome = result
    ? result.approved
      ? isLast ? "อนุมัติครบทุกขั้นแล้ว ฝ่าย IT ดำเนินการต่อ" : `ใบคำขอไปต่อที่ขั้น ${view.stepNo + 1} จาก ${total}`
      : "ใบคำขอหยุดที่ขั้นนี้ เหตุผลของคุณถูกบันทึกไว้กับใบคำขอ"
    : null;

  return (
    <>
      <header className="nxap-q">
        <h1>{heading}</h1>
        {outcome && <p className="nxap-who" role="status">{outcome}</p>}
        <p className="nxap-who">
          {result ? `${view.fullName} · ` : ""}
          {view.departmentName ? `${view.departmentName} · ` : ""}
          {view.kindLabel} · <b>{view.requestNo}</b>
        </p>
        {view.systems.length > 0 && (
          <ul className="nxap-chips" aria-label="ระบบที่ขอ">
            {view.systems.map((s) => <li key={s}>{s}</li>)}
          </ul>
        )}
        {view.reason && (
          <p className="nxap-why">
            <b>เหตุผลที่ขอ</b>
            {view.reason}
          </p>
        )}
      </header>

      <ol className="nxap-rail" aria-label="สายอนุมัติ">
        {view.priorSteps.map((s, i) => (
          <li key={`p${i}`} className="done">
            <b>{s.label}<span className="nx-sr"> (อนุมัติแล้ว)</span></b>
            <small>
              {s.decidedByName ? `${s.decidedByName} · ` : ""}
              <time>{formatDateTime(s.decidedAt)}</time>
            </small>
          </li>
        ))}

        {result ? (
          <li className={`${result.approved ? "done" : "stop"} mine fresh`}>
            <b>{view.stepLabel}</b>
            <small>
              คุณ{result.approved ? (sign ? "ลงนามรับทราบ" : "อนุมัติ") : "ไม่อนุมัติ"} · <time>{formatDateTime(result.at)}</time>
            </small>
            {result.note && <q>{result.note}</q>}
          </li>
        ) : (
          <li className="now mine">
            <div className="nxap-turn">
              <h2>
                ขั้นของคุณ
                <small>{view.stepLabel}</small>
              </h2>
              {phase !== "ask" && (
                <div className={noteError ? "nxsf-f bad" : "nxsf-f"}>
                  <label className="nxsf-lb" htmlFor="ap-note">
                    {phase === "reject" ? "เหตุผลที่ไม่อนุมัติ" : <>หมายเหตุ <small>ไม่บังคับ</small></>}
                  </label>
                  <textarea
                    id="ap-note" className="nxsf-in" rows={3} autoFocus value={note}
                    onChange={(e) => { setNote(e.target.value); if (noteError) setNoteError(""); }}
                    aria-invalid={noteError ? true : undefined} aria-describedby={phase === "reject" ? "ap-note-msg" : undefined}
                  />
                  {phase === "reject" && (noteError
                    ? <p className="nxsf-err" id="ap-note-msg">{noteError}</p>
                    : <p className="nxsf-help" id="ap-note-msg">เหตุผลนี้ถูกบันทึกไว้กับใบคำขอ</p>)}
                </div>
              )}
              {phase === "reject" ? (
                <div className="nxap-btns">
                  <button type="button" className="nxsf-alt" disabled={pending} onClick={() => { setPhase("ask"); setNoteError(""); }}>ย้อนกลับ</button>
                  <button type="button" className="nxsf-send" disabled={pending} onClick={() => decide(false)}>
                    {pending ? "กำลังบันทึก…" : "ยืนยันไม่อนุมัติ"}
                  </button>
                </div>
              ) : (
                <div className={sign ? "nxap-btns one" : "nxap-btns"}>
                  {!sign && (
                    <button type="button" className="nxsf-alt" disabled={pending} onClick={() => setPhase("reject")}>
                      <X aria-hidden="true" />ไม่อนุมัติ
                    </button>
                  )}
                  <button type="button" className="nxsf-send" disabled={pending} onClick={() => decide(true)}>
                    <Check aria-hidden="true" />
                    {pending ? "กำลังบันทึก…" : sign ? "ยืนยันรับทราบ" : "อนุมัติ"}
                  </button>
                </div>
              )}
              {phase === "ask" && (
                <button type="button" className="nxap-more" onClick={() => setPhase("note")}>เพิ่มหมายเหตุ</button>
              )}
              {error && <p className="nxsf-err" role="alert">{error}</p>}
            </div>
          </li>
        )}

        {view.laterSteps.map((s, i) => {
          if (result && !result.approved) {
            return <li key={`l${i}`} className="todo off"><b>{s.label}<span className="nx-sr"> (ไม่ไปต่อ)</span></b></li>;
          }
          if (result && i === 0) {
            return (
              <li key={`l${i}`} className="now">
                <b>{s.label}<span className="nx-sr"> (ขั้นปัจจุบัน)</span></b>
                <small>รอขั้นนี้ตัดสิน</small>
              </li>
            );
          }
          return <li key={`l${i}`} className="todo"><b>{s.label}<span className="nx-sr"> (ยังไม่ถึง)</span></b></li>;
        })}
      </ol>

      <p className="nxap-fine">
        {result
          ? "ปิดหน้านี้ได้เลย ลิงก์นี้ใช้ซ้ำไม่ได้แล้ว"
          : `${sign ? "กดยืนยัน" : "กดอนุมัติ"}แล้วบันทึกทันที แก้ไขภายหลังไม่ได้`}
      </p>
    </>
  );
}
