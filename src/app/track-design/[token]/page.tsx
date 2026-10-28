import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { TrackNav, TrackNotFound, TrackHeader, TrackMeter, TrackTimeline, TrackFolds, TrackFold, TrackSolo, TrackNote } from "@/components/public/track-frame";
import { toTrackSteps } from "@/components/public/track-steps";
import { formatDate } from "@/lib/utils";
import { DESIGN_STATUS_META } from "@/lib/design/status";
import { RatingWidget } from "@/components/public/rating-widget";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ติดตามงานสั่งทำกราฟิก — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "สถานะงานสั่งทำกราฟิก (ไม่ต้องเข้าสู่ระบบ)",
};

/** ลำดับขั้นที่ผู้ขอเห็น — cancelled เป็นเส้นทางแยก ไม่ได้อยู่ในเส้นความคืบหน้าปกติ */
const STEP_ORDER = ["new", "accepted", "in_progress", "delivered"] as const;

export default async function TrackDesignStatusPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const normalized = normalizeTrackToken(token);

  // หน้าสาธารณะ — select เฉพาะที่จอนี้ใช้จริง ห้าม include ทั้ง entity (กัน ipAddress/extraData รั่ว)
  const req = normalized.length === TRACK_TOKEN_LENGTH
    ? await prisma.designRequest.findUnique({
        where: { trackToken: normalized },
        select: {
          requestNo: true, status: true, title: true, workType: true, description: true,
          createdAt: true, requestedDueDate: true, committedDueDate: true, deliveredAt: true,
          requesterName: true, requesterPhone: true, trackToken: true,
          rating: true, ratingComment: true,
          department: { select: { name: true } },
        },
      })
    : null;

  const currentIndex = req ? (req.status === "cancelled" ? -1 : req.status === "review" ? STEP_ORDER.indexOf("in_progress") : STEP_ORDER.indexOf(req.status as (typeof STEP_ORDER)[number])) : -1;
  const stepItems = STEP_ORDER.map((s, i) => ({
    key: s,
    label: s === "new" ? "แจ้งงาน" : s === "accepted" ? "รับงานแล้ว" : s === "in_progress" ? "กำลังทำ" : "ส่งงานแล้ว",
    state: currentIndex < 0 ? "todo" : i < currentIndex ? "done" : i === currentIndex ? "active" : "todo",
  }));

  const cancelled = req?.status === "cancelled";
  const steps = toTrackSteps(stepItems.map((s) => ({
    ...s,
    date: s.key === "new" && req ? formatDate(req.createdAt) : s.key === "delivered" && req?.deliveredAt ? formatDate(req.deliveredAt) : null,
  })));
  // ส่งงานแล้ว = ถึงขั้นสุดท้าย ไม่มีขั้นที่กำลังรอ
  if (req?.status === "delivered") steps.forEach((s) => { s.state = "done"; });

  return (
    <PublicShell width={req ? "2xl" : "md"} service="design">
      <TrackNav />
      {req ? (
        <TrackSolo>
          <TrackHeader
            service="design"
            kind="งานสั่งทำกราฟิก"
            heading={cancelled ? "งานนี้ถูกยกเลิกแล้ว" : req.status === "delivered" ? "ส่งงานแล้ว" : DESIGN_STATUS_META[req.status].label}
            sub={cancelled ? null : req.committedDueDate ? `กำหนดส่ง: ${formatDate(req.committedDueDate)}` : `วันที่ขอ (เบื้องต้น): ${formatDate(req.requestedDueDate)} — รอฝ่ายกราฟิกยืนยันวันส่งจริง`}
            requestNo={req.requestNo}
            trackToken={req.trackToken}
            topic={req.title}
            finished={req.status === "delivered"}
          />
          {!cancelled && <TrackMeter steps={steps} finished={req.status === "delivered"} />}
          {cancelled && <TrackNote tone="crit"><b>ยกเลิกแล้ว</b> งานนี้ไม่ได้ดำเนินการต่อ</TrackNote>}

          {req.status === "delivered" && req.trackToken && (
            <RatingWidget
              id="rate"
              endpoint={`/api/track-design/${req.trackToken}/rate`}
              existingRating={req.rating}
              existingComment={req.ratingComment}
            />
          )}

          <TrackFolds>
            {!cancelled && (
              <TrackFold id="track-steps" title="ขั้นของงานทั้งหมด" openOnWide>
                <TrackTimeline steps={steps} finished={req.status === "delivered"} />
              </TrackFold>
            )}
            <TrackFold id="track-detail" title="งานที่แจ้งไว้" openOnWide>
              <p className="nxtk-desc">{req.title}</p>
              <dl className="nxtk-kv">
                <div><dt>ลักษณะงาน</dt><dd>{req.workType}</dd></div>
                <div><dt>ผู้ขอ</dt><dd>{req.requesterName}</dd></div>
                <div><dt>แผนก</dt><dd>{req.department?.name ?? "ไม่ระบุแผนก"}</dd></div>
                <div><dt>แจ้งเมื่อ</dt><dd>{formatDate(req.createdAt)}</dd></div>
              </dl>
            </TrackFold>
          </TrackFolds>
        </TrackSolo>
      ) : (
        <TrackNotFound token={token} newHref="/design-request" newLabel="แจ้งงานใหม่" />
      )}
      <PublicFooter />
    </PublicShell>
  );
}
