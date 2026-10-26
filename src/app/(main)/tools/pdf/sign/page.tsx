import { PageShell } from "@/components/layout/page-shell";
import { requireAuth } from "@/lib/actions/_session";
import { nxFontVars } from "@/styles/nx-fonts";
import { SignClient } from "./sign-client";

export default async function PdfSignPage() {
  await requireAuth();
  return (
    <PageShell title="ลายเซ็น / ตรา" subtitle="เซ็นชื่อหรือวางรูปตราลงบนหน้า PDF — ทำในเบราว์เซอร์ ลายเซ็นไม่ถูกส่งหรือเก็บไว้ในระบบ">
      <div className={nxFontVars}>
        <div className="nasx">
          <SignClient />
        </div>
      </div>
    </PageShell>
  );
}
