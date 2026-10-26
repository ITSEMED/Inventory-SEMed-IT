import { PageShell } from "@/components/layout/page-shell";
import { requireAuth } from "@/lib/actions/_session";
import { nxFontVars } from "@/styles/nx-fonts";
import { MergeClient } from "./merge-client";

export default async function PdfMergePage() {
  await requireAuth();
  return (
    <PageShell title="รวมไฟล์ PDF" subtitle="รวมหลายไฟล์เป็นไฟล์เดียว เรียงลำดับได้ — ทำในเบราว์เซอร์ ไฟล์ไม่ถูกส่งขึ้นเซิร์ฟเวอร์">
      <div className={nxFontVars}>
        <div className="nasx">
          <MergeClient />
        </div>
      </div>
    </PageShell>
  );
}
