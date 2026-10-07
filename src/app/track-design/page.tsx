import { CombinedTrackLookup } from "@/app/service/combined-track-lookup";
import "@/app/service/service-hub-nx.css";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { ServiceHero } from "@/components/public/service-hero";
import { ServicePanel } from "@/components/public/service-panel";
import { PUBLIC_SERVICES } from "@/lib/public-services";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ติดตามงานสั่งทำกราฟิก — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "กรอกรหัสติดตามเพื่อดูสถานะงานสั่งทำกราฟิก (ไม่ต้องเข้าสู่ระบบ)",
};

const SERVICE = PUBLIC_SERVICES.design;

export default function TrackDesignLandingPage() {
  return (
    <PublicShell width="md" accentVar={SERVICE.skin.varRef}>
      <ServiceHero
        service="design"
        variant="landing"
        title="ติดตามงานสั่งทำกราฟิก"
        subtitle="ตรวจสอบสถานะงานกราฟิกด้วยรหัสติดตาม 8 ตัว"
      />

      <ServicePanel service="design">
        <CombinedTrackLookup alwaysOpen />
      </ServicePanel>

      <PublicFooter>
        <a href="/design-request" className={`mt-1 inline-flex min-h-[44px] items-center underline-offset-2 hover:underline sm:min-h-0 ${SERVICE.skin.text}`}>แจ้งงานสั่งทำกราฟิกใหม่ →</a>
      </PublicFooter>
    </PublicShell>
  );
}
