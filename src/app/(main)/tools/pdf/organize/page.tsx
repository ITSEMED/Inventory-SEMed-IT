import { PageShell } from "@/components/layout/page-shell";
import { requireAuth } from "@/lib/actions/_session";
import { nxFontVars } from "@/styles/nx-fonts";
import { OrganizeClient } from "./organize-client";

export default async function PdfOrganizePage() {
  await requireAuth();
  return (
    <PageShell title="จัดหน้า PDF" subtitle="สลับลำดับ หมุน และลบหน้า — ทำในเบราว์เซอร์ ไฟล์ไม่ถูกส่งขึ้นเซิร์ฟเวอร์">
      <div className={nxFontVars}>
        <div className="nasx">
          <OrganizeClient />
        </div>
      </div>
    </PageShell>
  );
}
