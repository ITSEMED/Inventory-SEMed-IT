import { PageShell } from "@/components/layout/page-shell";
import { requireAuth } from "@/lib/actions/_session";
import { nxFontVars } from "@/styles/nx-fonts";
import { WatermarkClient } from "./watermark-client";

export default async function PdfWatermarkPage() {
  await requireAuth();
  return (
    <PageShell title="ลายน้ำ + เลขหน้า" subtitle="ใส่ลายน้ำภาษาไทย เลขหน้า และหัวกระดาษ — ทำในเบราว์เซอร์ ไฟล์ไม่ถูกส่งขึ้นเซิร์ฟเวอร์">
      <div className={nxFontVars}>
        <div className="nasx">
          <WatermarkClient />
        </div>
      </div>
    </PageShell>
  );
}
