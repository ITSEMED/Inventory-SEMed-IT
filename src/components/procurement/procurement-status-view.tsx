import { PROC_STATUS_TH, PROC_ITEM_TH, ITEM_STATUS_CLASS, procColumnOf, type ItemStatus } from "@/lib/procurement";
import { buildProcSteps } from "@/lib/procurement-flow";
import { cn, TH_TIME_ZONE } from "@/lib/utils";
import type { ProcurementStatus } from "@prisma/client";
import { TrackHeader, TrackMeter, TrackTimeline, TrackFolds, TrackFold, TrackSolo, TrackNote } from "@/components/public/track-frame";
import { toTrackSteps } from "@/components/public/track-steps";

export type ProcReqItem = {
  lineNo: number; itemDescription: string; quantity: number; issuedQty: number; status: ItemStatus;
  createdAssetLabel: string | null;
  /** เหตุผลที่ไม่อนุมัติ/ตัดออก — ส่งมาเฉพาะรายการที่ปิดแบบไม่ได้ของ */
  resolutionNote: string | null;
};

type ProcReq = {
  requestNo: string;
  items: ProcReqItem[];
  status: ProcurementStatus;
  reporterName: string;
  department: { name: string } | null;
  resolutionNote: string | null;
  createdAt: Date;
  closedAt: Date | null;
};

function fmt(d: Date | null): string {
  if (!d) return "-";
  // timeZone จำเป็น — Vercel รันเป็น UTC เวลาจะเพี้ยน 7 ชม. ถ้าไม่ระบุ
  return new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: TH_TIME_ZONE }).format(d);
}

/**
 * สถานะคำขอเบิกอุปกรณ์ฝั่งผู้ขอ (หน้าติดตามสาธารณะ /track-request/[token]) — ธีม nx (nxtk-, โครงเดียวกับ /track)
 * ขั้นมาจาก buildProcSteps ตัวเดียวกับหน้า IT — เดิมคิด STEP_INDEX เองอีกชุด สองหน้าเลยพูดไม่ตรงกัน
 * ไม่แสดงอีเมลเจ้าหน้าที่ (เดิมโชว์ approvedByEmail ให้ใครก็ได้ที่มีลิงก์เห็น)
 * รายการที่ขออยู่บนหน้า ไม่พับ — ผู้ขอมาดูว่า "ของแต่ละชิ้นได้หรือยัง" เป็นหลัก
 */
export function ProcurementStatusView({ req, trackToken }: { req: ProcReq; trackToken: string }) {
  const col = procColumnOf(req.status, req.items);
  const issued = col === "issued";
  const negative = col === "rejected";
  const awaiting = col === "awaiting";
  const steps = toTrackSteps(buildProcSteps({ status: req.status }, req.items));
  const heading = issued ? "จ่ายอุปกรณ์แล้ว"
    : req.status === "rejected" ? "คำขอนี้ไม่ได้รับการอนุมัติ"
    : negative ? "คำขอนี้ถูกยกเลิกแล้ว"
    : awaiting ? "รอของเข้าคลัง"
    : PROC_STATUS_TH[req.status];

  return (
    <TrackSolo>
      <TrackHeader
        service="procurement"
        kind="คำขอเบิกอุปกรณ์"
        heading={heading}
        sub={`ผู้ขอ: ${req.reporterName}${req.department ? ` · ${req.department.name}` : ""}`}
        requestNo={req.requestNo}
        trackToken={trackToken}
        finished={issued}
      />
      {!negative && <TrackMeter steps={steps} finished={issued} />}

      {awaiting && (
        <TrackNote tone="warn">อุปกรณ์บางรายการยังไม่มีในคลัง IT กำลังดำเนินการจัดหา เมื่อของเข้าคลังแล้ว IT จะจ่ายให้ต่อทันที</TrackNote>
      )}
      {negative && req.resolutionNote && (
        <TrackNote tone="crit"><b>เหตุผล</b> {req.resolutionNote}</TrackNote>
      )}

      <section className="nxtk-sec">
        <h2>รายการที่ขอ</h2>
        <ul className="nxtk-items">
          {req.items.map((i) => (
            <li key={i.lineNo}>
              <div className="top">
                <b>{i.itemDescription} × {i.quantity}</b>
                <span className={cn("tag", ITEM_STATUS_CLASS[i.status])}>{PROC_ITEM_TH[i.status]}</span>
              </div>
              {i.createdAssetLabel && <small className="mono">{i.createdAssetLabel}</small>}
              {i.resolutionNote && <small>เหตุผล: {i.resolutionNote}</small>}
            </li>
          ))}
        </ul>
      </section>

      <TrackFolds>
        {!negative && (
          <TrackFold id="track-steps" title="ขั้นของคำขอทั้งหมด" openOnWide>
            <TrackTimeline steps={steps} finished={issued} />
          </TrackFold>
        )}
        <TrackFold id="track-detail" title="รายละเอียดคำขอ">
          <dl className="nxtk-kv">
            <div><dt>ผู้ขอ</dt><dd>{req.reporterName}</dd></div>
            <div><dt>แผนก</dt><dd>{req.department?.name ?? "ไม่ระบุแผนก"}</dd></div>
            <div><dt>วันที่ยื่นคำขอ</dt><dd>{fmt(req.createdAt)}</dd></div>
            {req.closedAt && <div><dt>{issued ? "วันที่จ่าย" : "วันที่ปิดเรื่อง"}</dt><dd>{fmt(req.closedAt)}</dd></div>}
          </dl>
        </TrackFold>
      </TrackFolds>
    </TrackSolo>
  );
}
