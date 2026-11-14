"use client";

import { useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { formatTrackToken } from "@/lib/track-token";
import { buildAccessSteps, accessRequestKindLabel } from "@/lib/access-request-flow";
import { acknowledgeAccessRequest } from "@/lib/actions/access-requests";
import { TH_TIME_ZONE } from "@/lib/utils";
import type { AccessRequestKind, AccessRequestStatus, AccessStepDecision } from "@prisma/client";
import { TrackHeader, TrackMeter, TrackTimeline, TrackFolds, TrackFold, TrackSolo, TrackNote, type TrackStep } from "@/components/public/track-frame";

type StepRow = { stepNo: number; label: string; decision: AccessStepDecision; decidedAt: Date | null; decidedByName: string | null };

/** ฟิลด์ที่หน้านี้ใช้จริงเท่านั้น — หน้าแม่ต้องประกอบ object นี้ทีละฟิลด์ ห้ามส่งทั้งแถวของ AccessRequest
 *  (เป็น client component ทุก prop ถูกเขียนลง RSC payload ของหน้าสาธารณะ) */
export type AccessReqView = {
  requestNo: string;
  kind: AccessRequestKind;
  status: AccessRequestStatus;
  firstName: string;
  lastName: string;
  departmentName: string | null;
  systems: { labelSnapshot: string }[];
  steps: StepRow[];
  outcomeApproved: boolean | null;
  outcomeReason: string | null;
  acknowledgedAt: Date | null;
  trackToken: string | null;
  /** IT ย้ายใบนี้ไปเป็นคำร้อง IT แล้ว (ยื่นผิดช่อง) — หน้านี้พาไปติดตามคำร้องใบใหม่ */
  movedTo: { requestNo: string; trackToken: string } | null;
};

function fmt(d: Date | null): string | null {
  if (!d) return null;
  return d.toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: TH_TIME_ZONE });
}

const STATUS_TH: Record<AccessRequestStatus, string> = {
  draft: "ร่าง", pending: "รออนุมัติ", rejected: "คำขอไม่ได้รับการอนุมัติ", approved: "อนุมัติแล้ว",
  provisioning: "IT กำลังดำเนินการ", completed: "ดำเนินการเสร็จแล้ว", cancelled: "คำขอถูกยกเลิกแล้ว",
};

/**
 * สถานะคำขอสิทธิ์ใช้งานระบบฝั่งผู้ขอ (หน้าติดตามสาธารณะ /track-access/[token]) — ธีม nx (nxtk-, โครงเดียวกับ /track)
 * ขั้นมาจาก buildAccessSteps (สายอนุมัติของใบนั้น) · ขั้นที่ไม่อนุมัติแสดงเป็นขั้นที่ยังไม่ผ่านพร้อมคำว่า "ไม่อนุมัติ"
 * ปุ่มสีทึบปุ่มเดียวของหน้า = "รับทราบแล้ว" ขึ้นเมื่อแจ้งผลอนุมัติแล้วและผู้ขอยังไม่กด
 */
export function AccessRequestStatusView({ req }: { req: AccessReqView }) {
  const [pending, start] = useTransition();
  const [acked, setAcked] = useState(!!req.acknowledgedAt);
  const [error, setError] = useState("");

  const stepStates = buildAccessSteps(req.steps);
  const sorted = [...req.steps].sort((a, b) => a.stepNo - b.stepNo);
  const steps: TrackStep[] = stepStates.map((s, i) => ({
    key: s.key,
    title: s.label,
    state: s.state === "done" ? "done" : s.state === "active" ? "now" : "todo",
    date: fmt(sorted[i]?.decidedAt ?? null),
    note: s.state === "rejected" ? "ไม่อนุมัติ" : undefined,
  }));
  const waiting = stepStates.find((s) => s.state === "active");
  // จบแบบสำเร็จ = IT ดำเนินการเสร็จแล้ว (แถบและสายอนุมัติเป็นสีสำเร็จ)
  const finished = req.status === "completed";
  const heading = req.status === "pending" && waiting ? `รออนุมัติ: ${waiting.label}` : STATUS_TH[req.status];

  function handleAck() {
    if (!req.trackToken) return;
    setError("");
    start(async () => {
      const r = await acknowledgeAccessRequest(req.trackToken!);
      if (r.ok) setAcked(true);
      else setError("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง");
    });
  }

  // ย้ายไปเป็นคำร้อง IT แล้ว — mockup access-move-to-it-nx-minimal.html ข้อ 3 (2569-10-26)
  if (req.movedTo) {
    return (
      <TrackSolo>
        <TrackHeader
          service="access"
          kind={accessRequestKindLabel(req.kind)}
          heading="ย้ายไปเป็นคำร้อง IT แล้ว"
          sub="เรื่องนี้ไม่ต้องผ่านการอนุมัติสิทธิ์ ฝ่าย IT ย้ายไปเป็นคำร้องแจ้งปัญหาให้แล้ว ติดตามงานและคุยกับเจ้าหน้าที่ต่อได้ที่คำร้องใบใหม่"
          requestNo={req.requestNo}
          trackToken={req.trackToken}
        />
        <section className="nxtk-act">
          <h2>คำร้องใบใหม่ {req.movedTo.requestNo}</h2>
          <p>รหัสติดตามใบใหม่ <b className="mono" translate="no">{formatTrackToken(req.movedTo.trackToken)}</b> — เก็บไว้ใช้แทนรหัสเดิมได้</p>
          <Link className="nxsf-send" href={`/track/${req.movedTo.trackToken}`}>ติดตามคำร้องใบใหม่<ArrowRight aria-hidden /></Link>
        </section>
      </TrackSolo>
    );
  }

  return (
    <TrackSolo>
      <TrackHeader
        service="access"
        kind={accessRequestKindLabel(req.kind)}
        heading={heading}
        sub={`ผู้ขอ: ${req.firstName} ${req.lastName}${req.departmentName ? ` · ${req.departmentName}` : ""}`}
        requestNo={req.requestNo}
        trackToken={req.trackToken}
        finished={finished}
      />
      {steps.length > 0 && <TrackMeter steps={steps} finished={finished} />}

      {req.outcomeApproved === false && (
        <TrackNote tone="crit"><b>ไม่อนุมัติ</b>{req.outcomeReason ? ` เหตุผล: ${req.outcomeReason}` : ""}</TrackNote>
      )}
      {req.outcomeApproved && !acked && req.trackToken && (
        <section className="nxtk-act">
          <h2>คำขอของคุณได้รับอนุมัติแล้ว</h2>
          <p>กดรับทราบเพื่อบันทึกว่าคุณเห็นผลการพิจารณาแล้ว</p>
          {error && <p className="nxtk-err" role="alert">{error}</p>}
          <button type="button" className="nxsf-send" disabled={pending} aria-busy={pending || undefined} onClick={handleAck}>
            {pending ? <Loader2 className="spin" aria-hidden /> : <Check aria-hidden />}
            {pending ? "กำลังบันทึก…" : "รับทราบแล้ว"}
          </button>
        </section>
      )}
      {req.outcomeApproved && acked && <TrackNote tone="ok"><b>อนุมัติแล้ว</b> คุณกดรับทราบแล้ว</TrackNote>}

      <TrackFolds>
        {steps.length > 0 && (
          <TrackFold id="track-steps" title="สายอนุมัติทั้งหมด" openOnWide>
            <TrackTimeline steps={steps} finished={finished} />
          </TrackFold>
        )}
        <TrackFold id="track-detail" title="เรื่องที่ขอ" openOnWide>
          <dl className="nxtk-kv">
            <div><dt>ผู้ขอ</dt><dd>{req.firstName} {req.lastName}</dd></div>
            <div><dt>แผนก</dt><dd>{req.departmentName ?? "ไม่ระบุแผนก"}</dd></div>
            <div><dt>ระบบที่ขอ</dt><dd>{req.systems.map((s) => s.labelSnapshot).join(", ") || "-"}</dd></div>
          </dl>
        </TrackFold>
      </TrackFolds>
    </TrackSolo>
  );
}
