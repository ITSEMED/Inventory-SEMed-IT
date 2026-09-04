import { Palette } from "lucide-react";
import { TrackDesignLookup } from "./track-design-lookup";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ติดตามงานสั่งทำกราฟิก — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "กรอกรหัสติดตามเพื่อดูสถานะงานสั่งทำกราฟิก (ไม่ต้องเข้าสู่ระบบ)",
};

export default function TrackDesignLandingPage() {
  return (
    <PublicShell width="md">
      <div className="mb-8 flex flex-col items-center gap-4">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
          <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
          <Palette className="relative z-10 h-8 w-8 text-primary" />
        </div>
        <div className="text-center">
          <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">ติดตามงานสั่งทำกราฟิก</h1>
          <p className="mt-1 text-xs tracking-wide text-muted-foreground">ตรวจสอบสถานะงานกราฟิกด้วยรหัสติดตาม 8 ตัว</p>
        </div>
      </div>

      <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
        <TrackDesignLookup />
      </div>

      <PublicFooter>
        <a href="/design-request" className="mt-1 inline-flex min-h-[44px] items-center text-primary underline-offset-2 hover:underline sm:min-h-0">แจ้งงานสั่งทำกราฟิกใหม่ →</a>
      </PublicFooter>
    </PublicShell>
  );
}
