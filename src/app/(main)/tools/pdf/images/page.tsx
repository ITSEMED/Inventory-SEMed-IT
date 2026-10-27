import { PageShell } from "@/components/layout/page-shell";
import { requireAuth } from "@/lib/actions/_session";
import { nxFontVars } from "@/styles/nx-fonts";
import { ImagesClient } from "./images-client";

export default async function PdfImagesPage() {
  await requireAuth();
  return (
    <PageShell title="รูปเป็น PDF" subtitle="รูป JPG/PNG เป็น PDF หน้าละรูป หน้าพอดีรูปหรือ A4 — ทำในเบราว์เซอร์ ไฟล์ไม่ถูกส่งขึ้นเซิร์ฟเวอร์">
      <div className={nxFontVars}>
        <div className="nasx">
          <ImagesClient />
        </div>
      </div>
    </PageShell>
  );
}
