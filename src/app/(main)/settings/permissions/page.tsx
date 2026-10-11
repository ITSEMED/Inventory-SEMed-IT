export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { getOperator } from "@/lib/actions/_session";
import { listRolesWithCaps } from "@/lib/actions/permissions";
import { RoleManager } from "@/components/settings/role-manager";

export default async function PermissionsPage() {
  const op = await getOperator();
  if (!op.isSystemAdmin) {
    return (
      <PageShell title="บทบาทและสิทธิ์" subtitle="กำหนดว่าแต่ละบทบาททำอะไรได้บ้าง">
        <p className="text-sm text-muted-foreground">เฉพาะผู้ดูแลระบบเท่านั้น</p>
      </PageShell>
    );
  }
  const roles = await listRolesWithCaps();

  return (
    <PageShell title="บทบาทและสิทธิ์" subtitle="สร้างบทบาทเอง กำหนดสิทธิ์ ดู/เพิ่ม/แก้ไข/ลบ ต่อโมดูล — ผู้ใช้ 1 คนมีได้หลายบทบาท สิทธิ์เป็นผลรวม">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <RoleManager roles={roles} />
        </div>
      </div>
    </PageShell>
  );
}
