import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { Palette, SearchX, Search } from "lucide-react";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { TrackPill } from "@/components/public/track-pill";
import { StepTracker, type StepItem } from "@/components/ui/step-tracker";
import { RefreshButton } from "@/components/ui/refresh-button";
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
  const stepItems: StepItem[] = STEP_ORDER.map((s, i) => ({
    key: s,
    label: s === "new" ? "แจ้งงาน" : s === "accepted" ? "รับงานแล้ว" : s === "in_progress" ? "กำลังทำ" : "ส่งงานแล้ว",
    state: currentIndex < 0 ? "todo" : i < currentIndex ? "done" : i === currentIndex ? "active" : "todo",
  }));

  return (
    <PublicShell width="2xl" service="design">
      <div className="mb-8 flex flex-col items-center gap-4">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
          <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
          <Palette className="relative z-10 h-8 w-8 text-primary" />
        </div>
        <div className="text-center">
          <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">ติดตามงานสั่งทำกราฟิก</h1>
          <p className="mt-1 text-xs tracking-wide text-muted-foreground">สถานะงานสั่งทำกราฟิก</p>
        </div>
        <TrackPill label="ค้นหาด้วยรหัสอื่น" direction="back" />
      </div>

      <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
        <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
        {req ? (
          <div className="space-y-6">
            <div className="space-y-2 rounded-xl border border-border bg-background/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-primary">{req.requestNo}</span>
                <RefreshButton />
              </div>
              <div className="rounded-lg border border-border/70 bg-muted/20 px-3 py-2">
                <p className="text-xs text-muted-foreground">ผู้ขอ</p>
                <p className="text-sm font-semibold text-foreground">{req.requesterName}</p>
                <p className="text-xs text-muted-foreground">{req.department ? `แผนก ${req.department.name}` : "ไม่ระบุแผนก"}{req.requesterPhone ? ` · ☎ ${req.requesterPhone}` : ""}</p>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>ลักษณะงาน: {req.workType}</span>
                <span>แจ้งเมื่อ: {formatDate(req.createdAt)}</span>
              </div>
              {req.status === "cancelled" && (
                <p className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">งานนี้ถูกยกเลิกแล้ว</p>
              )}
              {req.status !== "cancelled" && (
                <p className="text-xs text-muted-foreground">
                  {req.committedDueDate ? `กำหนดส่ง: ${formatDate(req.committedDueDate)}` : `วันที่ขอ (เบื้องต้น): ${formatDate(req.requestedDueDate)} — รอฝ่ายกราฟิกยืนยันวันส่งจริง`}
                </p>
              )}
              <p className="text-sm text-foreground">{req.title}</p>
            </div>

            {req.status !== "cancelled" && <StepTracker steps={stepItems} />}

            {req.status === "delivered" && req.deliveredAt && (
              <p className="rounded-xl border border-primary/25 bg-primary/10 px-4 py-3 text-sm text-primary">ส่งงานแล้วเมื่อ {formatDate(req.deliveredAt)}</p>
            )}
            {req.status !== "cancelled" && req.status !== "delivered" && (
              <p className="rounded-xl border border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">สถานะปัจจุบัน: {DESIGN_STATUS_META[req.status].label}</p>
            )}

            {req.status === "delivered" && req.trackToken && (
              <RatingWidget
                endpoint={`/api/track-design/${req.trackToken}/rate`}
                existingRating={req.rating}
                existingComment={req.ratingComment}
              />
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10">
              <SearchX className="h-8 w-8 text-destructive" />
            </div>
            <div>
              <h2 className="font-manrope text-lg font-semibold text-foreground">ไม่พบงานนี้</h2>
              <p className="mt-1 text-sm text-muted-foreground">กรุณาตรวจสอบรหัสติดตามอีกครั้ง</p>
            </div>
            <p className="break-all font-mono text-xs text-muted-foreground">{token.slice(0, 40)}</p>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
              <a href="/service" className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2 text-sm font-medium text-primary transition-colors hover:bg-primary/15">
                <Search className="h-3.5 w-3.5" /> ลองใส่รหัสใหม่
              </a>
              <a href="/design-request" className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
                แจ้งงานใหม่ →
              </a>
            </div>
          </div>
        )}
      </div>

      <PublicFooter />
    </PublicShell>
  );
}
