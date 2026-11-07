export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAdmin } from "@/lib/actions/_session";
import { getSignatureStyle } from "@/lib/signature-style-read";
import { SignatureStyleForm } from "./signature-style-form";

/**
 * การปรับเส้นลายเซ็นทั้งระบบ — ผู้เซ็นปรับเองไม่ได้ (ผู้ใช้สั่ง 2569-11-07) แอดมินตั้งที่นี่ที่เดียว
 * แบบ: docs/mockups/signature-smoothing.html แบบ B · ตรรกะ: lib/signature-ink.pure.ts
 */
export default async function SignatureStyleSettingsPage() {
  await requireAdmin();
  const style = await getSignatureStyle();
  return (
    <PageShell title="การปรับเส้นลายเซ็น" subtitle="ใช้กับกล่องเซ็นชื่อทุกจุดในระบบ ผู้เซ็นปรับเองไม่ได้">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <SignatureStyleForm style={style} />
        </div>
      </div>
    </PageShell>
  );
}
