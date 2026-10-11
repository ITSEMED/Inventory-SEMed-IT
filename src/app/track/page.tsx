import { getAppSettings } from "@/lib/actions/app-settings";
import { TICKET_FORM_TEXT_DEFAULTS } from "@/lib/ticket-form-texts";
import { CombinedTrackLookup } from "@/app/service/combined-track-lookup";
import "@/app/service/service-hub-nx.css";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { ServiceHero } from "@/components/public/service-hero";
import { ServicePanel } from "@/components/public/service-panel";
import { PUBLIC_SERVICES } from "@/lib/public-services";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ติดตามสถานะแจ้งซ่อม — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "กรอกรหัสติดตามเพื่อดูสถานะคำร้อง (ไม่ต้องเข้าสู่ระบบ)",
};

const SERVICE = PUBLIC_SERVICES.repair;

export default async function TrackLandingPage() {
  const texts = await getAppSettings(["track_title", "track_subtitle", "track_footer"]);
  const t = {
    title: texts.track_title ?? TICKET_FORM_TEXT_DEFAULTS.track_title,
    subtitle: texts.track_subtitle ?? TICKET_FORM_TEXT_DEFAULTS.track_subtitle,
    footer: texts.track_footer ?? TICKET_FORM_TEXT_DEFAULTS.track_footer,
  };

  return (
    <PublicShell width="md" accentVar={SERVICE.skin.varRef}>
      <ServiceHero service="repair" variant="landing" title={t.title} subtitle={t.subtitle} />

      <ServicePanel service="repair">
        <CombinedTrackLookup alwaysOpen />
      </ServicePanel>

      <PublicFooter note={t.footer}>
        <a href="/report-issue" className={`mt-1 inline-flex min-h-[44px] items-center underline-offset-2 hover:underline sm:min-h-0 ${SERVICE.skin.text}`}>แจ้งปัญหาใหม่ →</a>
      </PublicFooter>
    </PublicShell>
  );
}
