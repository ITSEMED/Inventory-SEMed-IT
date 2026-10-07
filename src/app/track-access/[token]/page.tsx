import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { KeyRound, SearchX, Search } from "lucide-react";
import { AccessRequestStatusView } from "@/components/access-requests/access-request-status-view";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { TrackPill } from "@/components/public/track-pill";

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
        },
      })
    : null;

  return (
    <PublicShell width="2xl" service="access">
      <div className="mb-8 flex flex-col items-center gap-4">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-sky/25 bg-sky/10">
          <div className="absolute inset-0 rounded-2xl bg-sky/15 blur-md" />
          <KeyRound className="relative z-10 h-8 w-8 text-sky" />
        </div>
        <div className="text-center">
          <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">ติดตามคำขอสิทธิ์ใช้งานระบบ</h1>
          <p className="mt-1 text-xs tracking-wide text-muted-foreground">สถานะคำขอสิทธิ์/ยกเลิกสิทธิ์ใช้งานระบบ IT</p>
        </div>
        <TrackPill label="ค้นหาด้วยรหัสอื่น" direction="back" />
      </div>

      <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
        <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-sky/10 blur-3xl" />
        {req ? (
          <AccessRequestStatusView req={req} />
        ) : (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10">
              <SearchX className="h-8 w-8 text-destructive" />
            </div>
            <div>
              <h2 className="font-manrope text-lg font-semibold text-foreground">ไม่พบคำขอนี้</h2>
              <p className="mt-1 text-sm text-muted-foreground">กรุณาตรวจสอบรหัสติดตามอีกครั้ง</p>
            </div>
            <p className="break-all font-mono text-xs text-muted-foreground">{token.slice(0, 40)}</p>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
              <a href="/service" className="inline-flex items-center gap-1.5 rounded-xl border border-sky/30 bg-sky/10 px-4 py-2 text-sm font-medium text-sky transition-colors hover:bg-sky/15">
                <Search className="h-3.5 w-3.5" /> ลองใส่รหัสใหม่
              </a>
              <a href="/access-request" className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
                ขอสิทธิ์ใหม่ →
              </a>
            </div>
          </div>
        )}
      </div>

      <PublicFooter />
    </PublicShell>
  );
}
