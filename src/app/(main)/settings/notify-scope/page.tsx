export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAdmin } from "@/lib/actions/_session";
import { getNotifyScopeMatrix } from "@/lib/actions/notify-scope";
import { NotifyScopeEditor } from "@/components/settings/notify-scope-editor";

/** แจ้งเตือนรายคน — แอดมินกำหนดว่ากระดิ่ง/จุดแดงที่เมนู/ป๊อปอัปของแต่ละคนนับกลุ่มงานไหน (src/lib/notify-scope.ts) */
export default async function NotifyScopePage() {
  await requireAdmin();
  const rows = await getNotifyScopeMatrix();

  return (
    <PageShell title="แจ้งเตือนรายคน" subtitle="กำหนดว่ากระดิ่งของแต่ละคนนับงานหมวดไหน">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NotifyScopeEditor rows={rows} />
        </div>
      </div>
    </PageShell>
  );
}
