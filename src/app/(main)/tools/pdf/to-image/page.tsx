import { PageShell } from "@/components/layout/page-shell";
import { requireAuth } from "@/lib/actions/_session";
import { nxFontVars } from "@/styles/nx-fonts";
import { ToImageClient } from "./to-image-client";

export default async function PdfToImagePage() {
  await requireAuth();
  return (
    <PageShell title="PDF เป็นรูป" subtitle="แปลงแต่ละหน้าเป็น JPG หรือ PNG — ทำในเบราว์เซอร์ ไฟล์ไม่ถูกส่งขึ้นเซิร์ฟเวอร์">
      <div className={nxFontVars}>
        <div className="nasx">
          <ToImageClient />
        </div>
      </div>
    </PageShell>
  );
}
