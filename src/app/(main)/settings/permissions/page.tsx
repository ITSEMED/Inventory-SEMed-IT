export const dynamic = "force-dynamic";

import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { getOperator } from "@/lib/actions/_session";
import { listRolesWithCaps } from "@/lib/actions/permissions";
import { RoleManager } from "@/components/settings/role-manager";

export default async function PermissionsPage() {
  const op = await getOperator();
  if (!op.isSystemAdmin) {
    return (
      <div className="flex flex-col">
        <TopBar title="บทบาทและสิทธิ์" subtitle="กำหนดว่าแต่ละบทบาททำอะไรได้บ้าง" />
        <div className="px-6 pt-4"><BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" /></div>
        <div className="flex-1 p-6"><p className="text-sm text-muted-foreground">เฉพาะผู้ดูแลระบบเท่านั้น</p></div>
      </div>
    );
  }
  const roles = await listRolesWithCaps();

  return (
    <div className="flex flex-col">
      <TopBar title="บทบาทและสิทธิ์" subtitle="สร้างบทบาทเอง กำหนดสิทธิ์ ดู/เพิ่ม/แก้ไข/ลบ ต่อโมดูล — ผู้ใช้ 1 คนมีได้หลายบทบาท สิทธิ์เป็นผลรวม" />
      <div className="px-6 pt-4"><BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" /></div>
      <div className="flex-1 p-4 md:p-6">
        <p role="note" className="mb-4 rounded-lg border border-warm/30 bg-warm/10 px-3 py-2 text-xs text-foreground">
          สิทธิ์ใหม่ที่เพิ่มเข้าระบบภายหลัง<strong> จะไม่ติดให้บทบาทใดอัตโนมัติ</strong> ต้องกลับมาติ๊กเอง · ผู้ดูแลระบบได้ทุกสิทธิ์เสมอ
        </p>
        <RoleManager roles={roles} />
      </div>
    </div>
  );
}
