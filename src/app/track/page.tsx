import { Cpu, ShieldCheck } from "lucide-react";
import { getAppSettings } from "@/lib/actions/app-settings";
import { TrackLookup } from "./track-lookup";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ติดตามสถานะแจ้งซ่อม — บริษัท เซเมด จำกัด",
  description: "กรอกเลขที่คำร้องเพื่อติดตามสถานะ (ไม่ต้องเข้าสู่ระบบ)",
};

export default async function TrackLandingPage() {
  const texts = await getAppSettings(["track_title", "track_subtitle", "track_footer"]);
  const t = {
    title: texts.track_title ?? "บริษัท เซเมด จำกัด — ติดตามสถานะแจ้งซ่อม",
    subtitle: texts.track_subtitle ?? "ตรวจสอบความคืบหน้าของคำร้องแจ้งปัญหา IT ด้วยเลขที่คำร้อง",
    footer: texts.track_footer ?? "ระบบนี้ไม่ต้องเข้าสู่ระบบ",
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background grid-bg px-4 py-10">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-1/3 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/10 blur-[130px] animate-float-orb" />
      </div>
      <div className="relative z-10 w-full max-w-md">
        <div className="mb-8 flex flex-col items-center gap-4">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
            <Cpu className="relative z-10 h-8 w-8 text-primary" />
          </div>
          <div className="text-center">
            <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">{t.title}</h1>
            <p className="mt-1 text-xs tracking-wide text-muted-foreground">{t.subtitle}</p>
          </div>
        </div>

        <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
          <TrackLookup />
        </div>

        <div className="mt-6 flex flex-col items-center gap-1.5 text-center text-xs tracking-tight text-muted-foreground">
          <div className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-primary/70" /> บริษัท เซเมด จำกัด · IT Department</div>
          <p>{t.footer}</p>
          <a href="/report-issue" className="mt-1 text-primary underline-offset-2 hover:underline">แจ้งปัญหาใหม่ →</a>
        </div>
      </div>
    </div>
  );
}
