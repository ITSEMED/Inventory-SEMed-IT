import { PageShell } from "@/components/layout/page-shell";
import { GrillWithDocsForm } from "@/components/kb/grill-with-docs-form";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

export default async function KbGrillWithDocsPage() {
  const denied = await viewGate("kb:view");
  if (denied) return denied;
  return (
    <PageShell title="สร้างบทความจากคู่มืออุปกรณ์" subtitle="คลังความรู้ (KEDB) — ร่างด้วย AI">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <GrillWithDocsForm />
        </div>
      </div>
    </PageShell>
  );
}
