import { CombinedTrackLookup } from "@/app/service/combined-track-lookup";
import "@/app/service/service-hub-nx.css";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { ServiceHero } from "@/components/public/service-hero";
import { ServicePanel } from "@/components/public/service-panel";
import { PUBLIC_SERVICES } from "@/lib/public-services";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ติดตามไอเดียปรับปรุงพัฒนาระบบ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "กรอกรหัสติดตามเพื่อดูสถานะไอเดียที่เสนอไว้ (ไม่ต้องเข้าสู่ระบบ)",
};

const SERVICE = PUBLIC_SERVICES.idea;

export default function TrackIdeaLandingPage() {
  return (
    <PublicShell width="md" accentVar={SERVICE.skin.varRef}>
      <ServiceHero
        service="idea"
        variant="landing"
        title="ติดตามไอเดียของคุณ"
        subtitle="ตรวจสอบสถานะไอเดียปรับปรุงพัฒนาระบบด้วยรหัสติดตาม 8 ตัว"
      />

      <ServicePanel service="idea">
        <CombinedTrackLookup alwaysOpen />
      </ServicePanel>

      <PublicFooter>
        <a href="/improvement-ideas" className={`mt-1 inline-flex min-h-[44px] items-center underline-offset-2 hover:underline sm:min-h-0 ${SERVICE.skin.text}`}>เสนอไอเดียใหม่ →</a>
      </PublicFooter>
    </PublicShell>
  );
}
