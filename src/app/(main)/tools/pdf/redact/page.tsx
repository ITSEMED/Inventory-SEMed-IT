import { PageShell } from "@/components/layout/page-shell";
import { requireAuth } from "@/lib/actions/_session";
import { nxFontVars } from "@/styles/nx-fonts";
import { RedactClient } from "./redact-client";

export default async function PdfRedactPage() {
  await requireAuth();
  return (
    <PageShell title="ปิดทับข้อมูล" subtitle="ปิดข้อมูลส่วนบุคคลแบบลบออกจริง ก่อนส่งเอกสารออกนอกองค์กร — ทำในเบราว์เซอร์ ไฟล์ไม่ถูกส่งขึ้นเซิร์ฟเวอร์">
      <div className={nxFontVars}>
        <div className="nasx">
          <RedactClient />
        </div>
      </div>
    </PageShell>
  );
}
