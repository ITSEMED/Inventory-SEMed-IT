export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { getOperator, hasCap } from "@/lib/actions/_session";
import { listTrash } from "@/lib/actions/trash";
import { TrashView } from "@/components/settings/trash-view";
import { prisma } from "@/lib/prisma";
import { TRASH_AUTO_PURGE_KEY, parseAutoPurgeDays } from "@/lib/trash-kinds";

export default async function TrashPage() {
  const op = await getOperator();
  const isStaff = op.isSystemAdmin || (await hasCap("masterdata:update"));
  if (!isStaff) {
    return (
      <PageShell title="ถังขยะ" subtitle="รายการที่ถูกลบ (กู้คืนได้)">
        <p className="text-sm text-muted-foreground">เฉพาะเจ้าหน้าที่ขึ้นไปเท่านั้น</p>
      </PageShell>
    );
  }
  const [data, autoRow] = await Promise.all([
    listTrash(),
    prisma.appSetting.findUnique({ where: { key: TRASH_AUTO_PURGE_KEY }, select: { value: true } }),
  ]);

  return (
    <PageShell title="ถังขยะ" subtitle="รายการที่ถูกลบ กู้คืนได้">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          {/* nowMs: "ลบเมื่อ N วันก่อน" คิดจากเวลาของ server ให้ HTML ฝั่ง server กับเบราว์เซอร์ตรงกัน */}
          <TrashView data={data} isAdmin={op.isSystemAdmin} nowMs={Date.now()} autoDays={parseAutoPurgeDays(autoRow?.value)} />
        </div>
      </div>
    </PageShell>
  );
}
