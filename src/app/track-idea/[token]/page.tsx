import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { Lightbulb, SearchX, Search, Users } from "lucide-react";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { TrackPill } from "@/components/public/track-pill";
import { StepTracker, type StepItem } from "@/components/ui/step-tracker";
import { RefreshButton } from "@/components/ui/refresh-button";
import { formatDate } from "@/lib/utils";
import { IDEA_SYSTEM_TAG_LABEL } from "@/lib/idea/status";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ติดตามไอเดียปรับปรุงพัฒนาระบบ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "สถานะไอเดียปรับปรุงพัฒนาระบบ (ไม่ต้องเข้าสู่ระบบ)",
};

/**
 * เส้นทาง "บวก" ที่แสดงเป็นสเต็ปเรียงลำดับ — new → reviewing → promoted เท่านั้น
 * "parked"/"rejected" ไม่ใช่ก้าวถัดไปของเส้นทางนี้ (ปักไว้ที่ T-B: parked ไม่ใช่ความล้มเหลว ไม่ใช่
 * ขั้นระหว่างทาง) จึงแสดงแยกเป็นข้อความอธิบายต่างหาก ไม่ยัดใส่ StepTracker เดียวกัน — ตามแพทเทิร์น
 * เดียวกับที่ track-design แยก "cancelled" ออกจากเส้นความคืบหน้าปกติ
 *
 * ⚠️ ห้ามเขียนข้อความที่สื่อว่ามีกำหนดตอบ/มีกรอบเวลา (T-K) — คลังไอเดียไม่มี SLA โดยนิยาม
 */
const STEP_ORDER = ["new", "reviewing", "promoted"] as const;

export default async function TrackIdeaStatusPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const normalized = normalizeTrackToken(token);

  // หน้าสาธารณะ — select เฉพาะที่จอนี้ใช้จริง ห้าม include ทั้ง entity (กัน ipAddress รั่ว)
  // rejectionReason เห็นได้ที่นี่เท่านั้น (T-B: "เห็นได้ที่หน้าติดตามของผู้เสนอเท่านั้น")
  const idea = normalized.length === TRACK_TOKEN_LENGTH
    ? await prisma.improvementIdea.findUnique({
        where: { trackToken: normalized },
        select: {
          ideaNo: true, status: true, title: true, description: true, systemTag: true,
          createdAt: true, reporterName: true, rejectionReason: true,
          frequency: true, workaround: true,
          department: { select: { name: true } },
          _count: { select: { supporters: true } },
        },
      })
    : null;

  const onPositivePath = idea ? idea.status === "new" || idea.status === "reviewing" || idea.status === "promoted" : false;
  const currentIndex = onPositivePath ? STEP_ORDER.indexOf(idea!.status as (typeof STEP_ORDER)[number]) : -1;
  const stepItems: StepItem[] = STEP_ORDER.map((s, i) => ({
    key: s,
    label: s === "new" ? "เสนอไอเดีย" : s === "reviewing" ? "กำลังพิจารณา" : "ยกเป็นโครงการแล้ว",
    state: currentIndex < 0 ? "todo" : i < currentIndex ? "done" : i === currentIndex ? "active" : "todo",
  }));

  return (
    <PublicShell width="2xl" service="idea">
      <div className="mb-8 flex flex-col items-center gap-4">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-gold/25 bg-gold/10">
          <div className="absolute inset-0 rounded-2xl bg-gold/15 blur-md" />
          <Lightbulb className="relative z-10 h-8 w-8 text-gold" />
        </div>
        <div className="text-center">
          <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">ติดตามไอเดียของคุณ</h1>
          <p className="mt-1 text-xs tracking-wide text-muted-foreground">สถานะไอเดียปรับปรุงพัฒนาระบบ</p>
        </div>
        <TrackPill label="ค้นหาด้วยรหัสอื่น" direction="back" />
      </div>

      <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
        <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-gold/10 blur-3xl" />
        {idea ? (
          <div className="space-y-6">
            <div className="space-y-2 rounded-xl border border-border bg-background/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-gold">{idea.ideaNo}</span>
                <RefreshButton />
              </div>
              <div className="rounded-lg border border-border/70 bg-muted/20 px-3 py-2">
                <p className="text-xs text-muted-foreground">ผู้เสนอ</p>
                <p className="text-sm font-semibold text-foreground">{idea.reporterName}</p>
                <p className="text-xs text-muted-foreground">{idea.department ? `แผนก ${idea.department.name}` : "ไม่ระบุแผนก"} · {IDEA_SYSTEM_TAG_LABEL[idea.systemTag]}</p>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>เสนอเมื่อ: {formatDate(idea.createdAt)}</span>
                <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" aria-hidden="true" /> เจอปัญหาเดียวกัน {idea._count.supporters} คน</span>
              </div>
              <p className="break-words text-sm text-foreground">{idea.title}</p>
            </div>

            {idea.status === "parked" && (
              <p className="rounded-xl border border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
                ไอเดียนี้ถูกเก็บไว้พิจารณาต่อ — ยังไม่ถูกปฏิเสธ รอโอกาส/งบประมาณที่เหมาะสม ไม่มีกำหนดเวลาที่แน่นอน
              </p>
            )}
            {idea.status === "rejected" && (
              <div className="space-y-1 rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                <p className="font-medium">ไอเดียนี้ยังไม่ได้รับการดำเนินการในตอนนี้</p>
                {idea.rejectionReason && <p className="text-destructive/90">เหตุผล: {idea.rejectionReason}</p>}
              </div>
            )}

            {onPositivePath && <StepTracker steps={stepItems} />}

            {idea.status === "promoted" && (
              <p className="rounded-xl border border-primary/25 bg-primary/10 px-4 py-3 text-sm text-primary">ไอเดียนี้ถูกเลือกให้ดำเนินการเป็นโครงการแล้ว — ขอบคุณที่ช่วยพัฒนาองค์กรของเรา</p>
            )}

            <div className="space-y-1 rounded-xl border border-border bg-background/60 p-4">
              <p className="text-xs text-muted-foreground">รายละเอียดที่เสนอ</p>
              <p className="whitespace-pre-wrap break-words text-sm text-foreground">{idea.description}</p>
              {(idea.frequency || idea.workaround) && (
                <div className="mt-2 grid grid-cols-1 gap-2 border-t border-border pt-2 sm:grid-cols-2">
                  {idea.frequency && (
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">เจอบ่อยแค่ไหน</p>
                      <p className="break-words text-sm text-foreground">{idea.frequency}</p>
                    </div>
                  )}
                  {idea.workaround && (
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">ตอนนี้ทำอย่างไรแทน</p>
                      <p className="break-words text-sm text-foreground">{idea.workaround}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10">
              <SearchX className="h-8 w-8 text-destructive" />
            </div>
            <div>
              <h2 className="font-manrope text-lg font-semibold text-foreground">ไม่พบไอเดียนี้</h2>
              <p className="mt-1 text-sm text-muted-foreground">กรุณาตรวจสอบรหัสติดตามอีกครั้ง</p>
            </div>
            <p className="break-all font-mono text-xs text-muted-foreground">{token.slice(0, 40)}</p>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
              <a href="/service" className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2 text-sm font-medium text-primary transition-colors hover:bg-primary/15">
                <Search className="h-3.5 w-3.5" /> ลองใส่รหัสใหม่
              </a>
              <a href="/improvement-ideas" className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
                เสนอไอเดียใหม่ →
              </a>
            </div>
          </div>
        )}
      </div>

      <PublicFooter />
    </PublicShell>
  );
}
