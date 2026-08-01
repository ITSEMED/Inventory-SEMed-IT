import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { Cpu, ShieldCheck, SearchX, ArrowLeft, Search } from "lucide-react";
import { StatusTracker } from "./status-tracker";
import { getAppSettings } from "@/lib/actions/app-settings";
import { getTicketConfig } from "@/lib/ticket-config";
import { NebulaAmbient } from "@/components/layout/nebula-ambient";

export const dynamic = "force-dynamic";

const DEFAULTS = {
  track_title: "โรงพยาบาลซีเมดลีฟวิ่งแคร์ — ติดตามสถานะแจ้งซ่อม",
  track_subtitle: "ตรวจสอบความคืบหน้าของคำร้องแจ้งปัญหา IT ด้วยรหัสติดตาม 8 ตัว",
  track_footer: "ระบบนี้ไม่ต้องเข้าสู่ระบบ",
};

export const metadata = {
  title: "ติดตามสถานะแจ้งซ่อม — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "ตรวจสอบสถานะคำร้องแจ้งปัญหา IT (ไม่ต้องเข้าสู่ระบบ)",
};

export default async function TrackPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const normalized = normalizeTrackToken(token);

  // ลิงก์เก่าที่เป็นเลขคำร้อง (RQ-20260721-0042) จะ normalize ไม่ได้ครบ 8 ตัว
  // หรือได้ค่าที่ไม่ตรงกับ token ใด → ตกไปที่หน้า "ไม่พบคำร้อง" เอง
  // ช่องโหว่ไล่เดาเลขจึงปิดโดยไม่ต้องเขียน logic ปฏิเสธแยก
  // หน้านี้เป็นสาธารณะ (ใครถือรหัสติดตามก็เปิดได้) และ StatusTracker เป็น client component
  // → ทุกฟิลด์ที่ส่งเป็น prop จะถูก serialize ลง RSC payload ให้เปิด view-source อ่านได้หมด
  // จึงต้อง select เฉพาะที่หน้าจอใช้จริงเท่านั้น ห้าม include ทั้ง entity
  // (ที่ต้องกันไว้: ipAddress ผู้แจ้ง, assignedToEmail, resolutionNote, extraData, attachments
  //  และใบซ่อมทั้งใบ — ค่าซ่อม/ชื่อร้าน/ชื่อช่าง/เลขเคลม ล้วนเป็นข้อมูลภายใน)
  const [request, texts, ticketCfg] = await Promise.all([
    normalized.length === TRACK_TOKEN_LENGTH
      ? prisma.repairRequest.findUnique({
          where: { trackToken: normalized },
          select: {
            requestNo: true, trackToken: true, status: true,
            createdAt: true, updatedAt: true,
            description: true, location: true, problemTypes: true,
            reporterName: true, reporterSurname: true, reporterPhone: true,
            rating: true, ratingComment: true,
            assignedToEmail: true, // ใช้หาชื่อผู้ดูแลด้านล่างเท่านั้น ไม่ส่งต่อให้ client
            department: { select: { name: true } },
            convertedTicket: { select: { status: true, sentDate: true, returnedDate: true, createdAt: true } },
          },
        })
      : Promise.resolve(null),
    getAppSettings(["track_title", "track_subtitle", "track_footer"]),
    getTicketConfig(),
  ]);
  const t = { ...DEFAULTS, ...Object.fromEntries(Object.entries(texts).filter(([, v]) => v)) };

  // ชื่อเจ้าหน้าที่ที่รับผิดชอบ (จาก assignedToEmail → AppUser)
  const assignee = request?.assignedToEmail
    ? await prisma.appUser.findUnique({ where: { email: request.assignedToEmail }, select: { fullName: true, firstName: true, lastName: true } })
    : null;
  const assignedToName = assignee ? ([assignee.firstName, assignee.lastName].filter(Boolean).join(" ").trim() || assignee.fullName || request!.assignedToEmail) : null;

  // ตัด assignedToEmail ออกก่อนส่งให้ client component — ใช้หาชื่อผู้ดูแลข้างบนเสร็จแล้วเท่านั้น
  const requestView = request ? (({ assignedToEmail: _assignedToEmail, ...rest }) => rest)(request) : null;

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <NebulaAmbient />

      <div className="relative z-10 w-full max-w-2xl">
        {/* Logo / header */}
        <div className="mb-8 flex flex-col items-center gap-4">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
            <Cpu className="relative z-10 h-8 w-8 text-primary" />
          </div>
          <div className="text-center">
            <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">{t.track_title}</h1>
            <p className="mt-1 text-xs tracking-wide text-muted-foreground">{t.track_subtitle}</p>
          </div>

          {/* ย้อนกลับไปหน้าค้นหารหัสอื่น — ใช้ /service ที่ค้นหาได้ทั้งซ่อม/เบิก/ยืมในช่องเดียว ไม่ใช่แค่แจ้งซ่อม */}
          <a
            href="/service"
            className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/[0.07] px-4 py-2 text-xs font-medium text-primary backdrop-blur-sm transition-all hover:border-primary/50 hover:bg-primary/[0.12] hover:shadow-[0_0_20px_-6px_hsl(var(--primary)/0.6)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            ค้นหาด้วยรหัสอื่น
            <Search className="h-3.5 w-3.5" />
          </a>
        </div>

        {/* Card */}
        <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
          <div className="pointer-events-none absolute top-0 left-0 h-px w-1/2 bg-gradient-to-r from-transparent via-primary to-transparent animate-beam-x" />

          {requestView ? (
            <StatusTracker request={requestView} assignedToName={assignedToName} onHoldLabel={ticketCfg.statusLabels.on_hold} />
          ) : (
            <div className="flex flex-col items-center gap-4 py-10 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10">
                <SearchX className="h-8 w-8 text-destructive" />
              </div>
              <div>
                <h2 className="font-manrope text-lg font-semibold text-foreground">ไม่พบคำร้องนี้</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  กรุณาตรวจสอบรหัสติดตามอีกครั้ง
                </p>
              </div>
              <p className="break-all font-mono text-xs text-muted-foreground">{token.slice(0, 40)}</p>
              {/* ไม่ทำทางตัน — เปิดทางกลับไปค้นหาใหม่ หรือแจ้งปัญหาใหม่ */}
              <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                <a href="/service" className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2 text-sm font-medium text-primary transition-colors hover:bg-primary/15">
                  <Search className="h-3.5 w-3.5" /> ลองใส่รหัสใหม่
                </a>
                <a href="/report-issue" className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
                  แจ้งปัญหาใหม่ →
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mt-6 flex flex-col items-center gap-1.5 text-center text-xs tracking-tight text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-primary/70" />
            โรงพยาบาลซีเมดลีฟวิ่งแคร์ · IT Department
          </div>
          <p>{t.track_footer}</p>
          <a href="/report-issue" className="mt-1 text-primary underline-offset-2 hover:underline">แจ้งปัญหาใหม่ →</a>
        </div>
      </div>
    </div>
  );
}
