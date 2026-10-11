export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAdmin } from "@/lib/actions/_session";
import { loadRcaSettings } from "@/lib/rca-query";
import { RcaSettingsForm } from "./rca-settings-form";

export default async function RcaSettingsPage() {
  await requireAdmin();
  const settings = await loadRcaSettings();
  return (
    <PageShell title="ตั้งค่า RCA/CAPA" subtitle="หมวดก้างปลา และเกณฑ์แนะนำให้เปิดเรื่อง RCA">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <RcaSettingsForm settings={settings} />
        </div>
      </div>
    </PageShell>
  );
}
