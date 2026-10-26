import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { AccessRequestStatusView, type AccessReqView } from "@/components/access-requests/access-request-status-view";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { TrackNav, TrackNotFound } from "@/components/public/track-frame";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ติดตามคำขอสิทธิ์ใช้งานระบบ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "สถานะคำขอสิทธิ์ใช้งานระบบสารสนเทศ (ไม่ต้องเข้าสู่ระบบ)",
};

export default async function TrackAccessStatusPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const normalized = normalizeTrackToken(token);

  const req = normalized.length === TRACK_TOKEN_LENGTH
    ? await prisma.accessRequest.findUnique({
        where: { trackToken: normalized },
        include: {
          department: { select: { name: true } },
          systems: { select: { labelSnapshot: true } },
          steps: { orderBy: { stepNo: "asc" }, select: { stepNo: true, label: true, decision: true, decidedAt: true, decidedByName: true } },
          // ใบที่ IT ย้ายไปเป็นคำร้อง (ยื่นผิดช่อง) — ส่งแค่เลขที่ + รหัสติดตามของใบใหม่ ให้ผู้ขอไปต่อได้ด้วยรหัสเดิม
          movedToRequest: { select: { requestNo: true, trackToken: true, deletedAt: true } },
        },
      })
    : null;

  // หน้าสาธารณะ และ AccessRequestStatusView เป็น client component — ทุกฟิลด์ที่ส่งเป็น prop ถูกเขียนลง RSC payload
  // ให้เปิด view-source อ่านได้ จึงระบุฟิลด์ทีละตัว ห้ามส่งทั้งแถว (เดิมส่ง req ทั้งก้อน เลขบัตรประชาชน
  // ลายเซ็น และฟิลด์อื่นของใบคำขอจึงติดไปกับหน้าเว็บด้วย)
  const view: AccessReqView | null = req
    ? {
        requestNo: req.requestNo,
        kind: req.kind,
        status: req.status,
        firstName: req.firstName,
        lastName: req.lastName,
        departmentName: req.departmentName ?? req.department?.name ?? null,
        systems: req.systems.map((s) => ({ labelSnapshot: s.labelSnapshot })),
        steps: req.steps,
        outcomeApproved: req.outcomeApproved,
        outcomeReason: req.outcomeReason,
        acknowledgedAt: req.acknowledgedAt,
        trackToken: req.trackToken,
        movedTo: req.movedToRequest && !req.movedToRequest.deletedAt && req.movedToRequest.trackToken
          ? { requestNo: req.movedToRequest.requestNo, trackToken: req.movedToRequest.trackToken }
          : null,
      }
    : null;

  return (
    <PublicShell width={view ? "2xl" : "md"} service="access">
      <TrackNav />
      {view ? <AccessRequestStatusView req={view} /> : <TrackNotFound token={token} newHref="/access-request" newLabel="ขอสิทธิ์ใหม่" />}
      <PublicFooter />
    </PublicShell>
  );
}
