import { PageShell } from "@/components/layout/page-shell";
import { requireAuth } from "@/lib/actions/_session";
import { nxFontVars } from "@/styles/nx-fonts";
import { PdfHubClient } from "./pdf-hub-client";

export default async function PdfToolsPage() {
  // เครื่องมือในเบราว์เซอร์ล้วน ไม่แตะข้อมูลในระบบ — เปิดให้ทุกคนที่ล็อกอิน แบบเดียวกับเครื่องคำนวณ
  await requireAuth();
  return (
    <PageShell title="เครื่องมือ PDF" subtitle="รวม แปลง จัดหน้า และแยกไฟล์ PDF ในเบราว์เซอร์ — ไฟล์ไม่ถูกส่งขึ้นเซิร์ฟเวอร์">
      <div className={nxFontVars}>
        <div className="nasx">
          <PdfHubClient />
        </div>
      </div>
    </PageShell>
  );
}
