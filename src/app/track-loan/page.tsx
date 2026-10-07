import { CombinedTrackLookup } from "@/app/service/combined-track-lookup";
import "@/app/service/service-hub-nx.css";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { ServiceHero } from "@/components/public/service-hero";
import { ServicePanel } from "@/components/public/service-panel";
import { PUBLIC_SERVICES } from "@/lib/public-services";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ติดตามการยืมอุปกรณ์ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "กรอกรหัสติดตามเพื่อดูสถานะคำขอยืมอุปกรณ์ IT (ไม่ต้องเข้าสู่ระบบ)",
};

const SERVICE = PUBLIC_SERVICES.loan;

export default function TrackLoanLandingPage() {
  return (
    <PublicShell width="md" accentVar={SERVICE.skin.varRef}>
      <ServiceHero
        service="loan"
        variant="landing"
        title="ติดตามการยืมอุปกรณ์"
        subtitle="ตรวจสอบสถานะคำขอยืมอุปกรณ์ IT ด้วยรหัสติดตาม 8 ตัว"
      />

      <ServicePanel service="loan">
        <CombinedTrackLookup alwaysOpen />
      </ServicePanel>

      <PublicFooter>
        <a href="/loan-request" className={`mt-1 inline-flex min-h-[44px] items-center underline-offset-2 hover:underline sm:min-h-0 ${SERVICE.skin.text}`}>ขอยืมอุปกรณ์ใหม่ →</a>
      </PublicFooter>
    </PublicShell>
  );
}
