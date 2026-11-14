"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { decideAgentEnrollment } from "@/lib/actions/agent-computers";
import { formatSilence } from "@/lib/agent-computers/overview-view.pure";
import type { EnrollmentQueueRow } from "@/lib/agent-computers/enrollment-queue";
import { AGENT_HEARTBEAT_MINUTES } from "@/lib/agent-computers/thresholds.pure";

/**
 * คิว "เครื่องใหม่รออนุมัติ" บนแท็บรายการเครื่อง (แบบ A — docs/mockups/agent-enrollment-nx.html)
 * ไม่มีเครื่องรอและไม่มีเครื่องที่ปฏิเสธ = ไม่วาดอะไรเลย · ที่มาของสถานะ: src/lib/agent-computers/enrollment.ts
 */
export function AgentEnrollmentQueue({ rows, canWrite }: { rows: EnrollmentQueueRow[]; canWrite: boolean }) {
  const waiting = rows.filter((r) => r.status === "pending");
  const rejected = rows.filter((r) => r.status === "rejected");
  if (rows.length === 0) return null;

  return (
    <section className="nx-card nxag-enr" aria-labelledby="nxag-enr-h">
      <div className="nxag-ch">
        <h2 id="nxag-enr-h">{waiting.length > 0 ? `เครื่องใหม่รออนุมัติ · ${waiting.length} เครื่อง` : "ไม่มีเครื่องใหม่รออนุมัติ"}</h2>
        <small>ยังไม่นับในภาพรวม รายงาน และผูกทะเบียนไม่ได้จนกว่าจะอนุมัติ — อนุมัติแล้วเครื่องจะสแกนเต็มในรอบถัดไป (~{AGENT_HEARTBEAT_MINUTES} นาที)</small>
      </div>
      {waiting.length > 0 && (
        <ul className="nxag-enr-l">
          {waiting.map((r) => <QueueRow key={r.id} row={r} canWrite={canWrite} />)}
        </ul>
      )}
      {rejected.length > 0 && (
        <details className="nxag-enr-x">
          <summary>ปฏิเสธแล้ว {rejected.length} เครื่อง — เครื่องเหล่านี้ส่งข้อมูลเข้ามาไม่ได้</summary>
          <ul className="nxag-enr-l">
            {rejected.map((r) => <QueueRow key={r.id} row={r} canWrite={canWrite} />)}
          </ul>
        </details>
      )}
    </section>
  );
}

function QueueRow({ row, canWrite }: { row: EnrollmentQueueRow; canWrite: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [done, setDone] = useState(false);

  function decide(decision: "approve" | "reject") {
    start(async () => {
      const r = await decideAgentEnrollment(row.id, decision);
      if (!r.ok) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      setDone(true);
      toast.success(decision === "approve" ? `อนุมัติ "${row.hostname}" แล้ว — จะขึ้นในรายการหลังสแกนรอบถัดไป` : `ปฏิเสธ "${row.hostname}" แล้ว`);
      router.refresh();
    });
  }

  const machine = [row.manufacturer, row.model].filter(Boolean).join(" ") || "ไม่ทราบรุ่น";
  const meta = [row.serialNo ? `S/N ${row.serialNo}` : "ไม่มี S/N", row.osName ?? "ไม่ทราบระบบ"].join(" · ");
  const when = row.status === "rejected" && row.decidedMinutes != null
    ? `ปฏิเสธเมื่อ ${formatSilence(row.decidedMinutes)}ที่แล้ว${row.decidedBy ? ` โดย ${row.decidedBy}` : ""}`
    : `ติดต่อครั้งแรก ${formatSilence(row.firstSeenMinutes)}ที่แล้ว`;

  return (
    <li className="nxag-enr-r">
      <span className="h"><b>{row.hostname}</b><small>{[row.ipAddress, when].filter(Boolean).join(" · ")}</small></span>
      <span className="t"><span className="lb">เครื่อง</span>{machine}<small>{meta}</small></span>
      <span className="t">
        <span className="lb">ในทะเบียน</span>
        {row.serialMatchAssetCode
          ? <span className="nxag-tag">S/N ตรงกับ {row.serialMatchAssetCode}</span>
          : <span className="nxag-tag warn">ไม่พบเครื่องที่ S/N ตรงกัน</span>}
        {row.loggedOnUser && <small>ผู้ใช้ที่ล็อกอิน {row.loggedOnUser}</small>}
      </span>
      {canWrite && (
        <span className="acts">
          <button type="button" className="nxag-btn ok" disabled={busy || done} onClick={() => decide("approve")}>อนุมัติ</button>
          {row.status === "pending" && (
            <button type="button" className="nxag-btn" disabled={busy || done} onClick={() => decide("reject")}>ปฏิเสธ</button>
          )}
        </span>
      )}
    </li>
  );
}
