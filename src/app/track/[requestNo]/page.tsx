import { prisma } from "@/lib/prisma";
import { Cpu, ShieldCheck, SearchX } from "lucide-react";
import { StatusTracker } from "./status-tracker";
import { getAppSettings } from "@/lib/actions/app-settings";

export const dynamic = "force-dynamic";

const DEFAULTS = {
  track_title: "บริษัท เซเมด จำกัด — ติดตามสถานะแจ้งซ่อม",
  track_subtitle: "ตรวจสอบความคืบหน้าของคำร้องแจ้งปัญหา IT ด้วยเลขที่คำร้อง",
  track_footer: "ระบบนี้ไม่ต้องเข้าสู่ระบบ",
};

export const metadata = {
  title: "ติดตามสถานะแจ้งซ่อม — บริษัท เซเมด จำกัด",
  description: "ตรวจสอบสถานะคำร้องแจ้งปัญหา IT (ไม่ต้องเข้าสู่ระบบ)",
};

export default async function TrackPage({
  params,
}: {
  params: Promise<{ requestNo: string }>;
}) {
  const { requestNo } = await params;

  const [request, texts] = await Promise.all([
    prisma.repairRequest.findUnique({ where: { requestNo }, include: { department: true, convertedTicket: true } }),
    getAppSettings(["track_title", "track_subtitle", "track_footer"]),
  ]);
  const t = { ...DEFAULTS, ...Object.fromEntries(Object.entries(texts).filter(([, v]) => v)) };

  // ชื่อเจ้าหน้าที่ที่รับผิดชอบ (จาก assignedToEmail → AppUser)
  const assignee = request?.assignedToEmail
    ? await prisma.appUser.findUnique({ where: { email: request.assignedToEmail }, select: { fullName: true, firstName: true, lastName: true } })
    : null;
  const assignedToName = assignee ? ([assignee.firstName, assignee.lastName].filter(Boolean).join(" ").trim() || assignee.fullName || request!.assignedToEmail) : null;

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background grid-bg px-4 py-10">
      {/* Ambient glow */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-1/3 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/10 blur-[130px] animate-float-orb" />
        <div className="absolute bottom-1/4 right-1/4 h-64 w-64 rounded-full bg-primary/[0.06] blur-[90px]" />
      </div>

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
        </div>

        {/* Card */}
        <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
          <div className="pointer-events-none absolute top-0 left-0 h-px w-1/2 bg-gradient-to-r from-transparent via-primary to-transparent animate-beam-x" />

          {request ? (
            <StatusTracker request={request} assignedToName={assignedToName} />
          ) : (
            <div className="flex flex-col items-center gap-4 py-10 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10">
                <SearchX className="h-8 w-8 text-destructive" />
              </div>
              <div>
                <h2 className="font-manrope text-lg font-semibold text-foreground">ไม่พบคำร้องนี้</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  กรุณาตรวจสอบเลขที่คำร้องอีกครั้ง
                </p>
              </div>
              <p className="font-mono text-xs text-muted-foreground">{requestNo}</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mt-6 flex flex-col items-center gap-1.5 text-center text-xs tracking-tight text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-primary/70" />
            บริษัท เซเมด จำกัด · IT Department
          </div>
          <p>{t.track_footer}</p>
        </div>
      </div>
    </div>
  );
}
