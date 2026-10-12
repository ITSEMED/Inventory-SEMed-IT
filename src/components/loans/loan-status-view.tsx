import { formatDate } from "@/lib/utils";
import type { LoanStatus } from "@prisma/client";
import { TrackHeader, TrackMeter, TrackSolo, TrackNote, type TrackStep } from "@/components/public/track-frame";

export type LoanStatusData = {
  loanNo: string;
  assetLabel: string;
  assetId: string;
  borrowerFullName: string;
  departmentName: string | null;
  purpose: string;
  startDate: string;
  endDate: string;
  status: LoanStatus;
};

const STATUS_TH: Record<LoanStatus, string> = {
  requested: "รอ IT อนุมัติ",
  approved: "อนุมัติแล้ว มารับเครื่องได้",
  picked_up: "รับเครื่องไปแล้ว",
  returned: "คืนเรียบร้อยแล้ว",
  cancelled: "คำขอถูกยกเลิก",
};

/** ขั้นที่ไปถึงแล้ว — index ใน STEP_TITLES (cancelled จัดการแยก ไม่เข้าแถบขั้น) */
const REACHED: Record<LoanStatus, number> = {
  requested: 0, approved: 1, picked_up: 2, returned: 3, cancelled: 0,
};
const STEP_TITLES = [["requested", "ส่งคำขอ"], ["approved", "อนุมัติ"], ["picked_up", "รับเครื่อง"], ["returned", "คืนแล้ว"]] as const;

/** ขั้นถัดจากที่ไปถึงคือขั้นที่กำลังรออยู่ · คืนแล้ว = ครบทุกขั้น */
function loanSteps(status: LoanStatus): TrackStep[] {
  const reached = REACHED[status];
  return STEP_TITLES.map(([key, title], i) => ({
    key, title,
    state: i <= reached ? "done" : i === reached + 1 ? "now" : "todo",
  }));
}

/**
 * สถานะคำขอยืมอุปกรณ์ฝั่งผู้ยืม (หน้าติดตามสาธารณะ /track-loan/[token]) — ธีม nx (nxtk-, โครงเดียวกับ /track)
 * รหัสเดียวอาจมีหลายเครื่อง (requestGroupToken): 1 การ์ด = 1 เครื่อง แต่ละเครื่องมีแถบขั้นของตัวเอง
 */
export function LoanStatusView({ loans, trackToken }: { loans: LoanStatusData[]; trackToken: string }) {
  const first = loans[0];
  const single = loans.length === 1;
  return (
    <TrackSolo>
      <TrackHeader
        service="loan"
        kind="คำขอยืมอุปกรณ์"
        heading={single ? STATUS_TH[first.status] : `คำขอยืม ${loans.length} เครื่อง`}
        sub={`ผู้ยืม: ${first.borrowerFullName}${first.departmentName ? ` · ${first.departmentName}` : ""}`}
        trackToken={trackToken}
        finished={single && first.status === "returned"}
      />

      {loans.map((loan, i) => {
        const cancelled = loan.status === "cancelled";
        return (
          <section key={loan.loanNo} className="nxtk-card">
            <h2>
              {loan.assetLabel}
              <small>{loan.loanNo} · {loan.assetId}</small>
            </h2>
            {cancelled ? (
              <TrackNote tone="crit"><b>{STATUS_TH.cancelled}</b></TrackNote>
            ) : (
              <>
                <TrackMeter steps={loanSteps(loan.status)} refresh={i === 0} finished={loan.status === "returned"} />
                {!single && <p className="nxtk-help">{STATUS_TH[loan.status]}</p>}
              </>
            )}
            <dl className="nxtk-kv">
              <div><dt>วันที่จะใช้</dt><dd>{formatDate(loan.startDate)}</dd></div>
              <div><dt>กำหนดคืน</dt><dd>{formatDate(loan.endDate)}</dd></div>
              <div><dt>ใช้สำหรับงาน</dt><dd className="nxtk-pre">{loan.purpose}</dd></div>
            </dl>
          </section>
        );
      })}
    </TrackSolo>
  );
}
