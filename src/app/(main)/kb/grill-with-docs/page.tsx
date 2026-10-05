import { PageShell } from "@/components/layout/page-shell";
import { GrillWithDocsForm } from "@/components/kb/grill-with-docs-form";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";

export const dynamic = "force-dynamic";

export default function KbGrillWithDocsPage() {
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
