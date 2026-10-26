import { PageShell } from "@/components/layout/page-shell";
import { requireAuth } from "@/lib/actions/_session";
import { nxFontVars } from "@/styles/nx-fonts";
import { SplitClient } from "./split-client";

export default async function PdfSplitPage() {
  await requireAuth();
  return (
    <PageShell title="แยก / ดึงหน้า PDF" subtitle="เอาเฉพาะบางหน้า หรือแยกทุกหน้าเป็นไฟล์ละหน้า — ทำในเบราว์เซอร์ ไฟล์ไม่ถูกส่งขึ้นเซิร์ฟเวอร์">
      <div className={nxFontVars}>
        <div className="nasx">
          <SplitClient />
        </div>
      </div>
    </PageShell>
  );
}
