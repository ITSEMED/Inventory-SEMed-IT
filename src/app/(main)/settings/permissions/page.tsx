export const dynamic = "force-dynamic";

import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { getOperator } from "@/lib/actions/_session";
import { getRolePermissions } from "@/lib/actions/permissions";
import { PermissionMatrix } from "@/components/settings/permission-matrix";

export default async function PermissionsPage() {
  const op = await getOperator();
  if (op.role !== "admin") {
    return (
      <div className="flex flex-col">
        <TopBar title="สิทธิ์การใช้งาน (RBAC)" subtitle="กำหนดว่าแต่ละบทบาททำอะไรได้บ้าง" />
        <div className="px-6 pt-4"><BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" /></div>
        <div className="flex-1 p-6"><p className="text-sm text-muted-foreground">เฉพาะผู้ดูแลระบบเท่านั้น</p></div>
      </div>
    );
  }
  const initial = await getRolePermissions();

  return (
    <div className="flex flex-col">
      <TopBar title="สิทธิ์การใช้งาน (RBAC)" subtitle="กำหนดว่าแต่ละบทบาท (เจ้าหน้าที่/ผู้ดูอย่างเดียว) ทำอะไรได้บ้าง" />
      <div className="px-6 pt-4"><BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" /></div>
      <div className="flex-1 p-6">
        <p role="note" className="mb-4 rounded-lg border border-warm/30 bg-warm/10 px-3 py-2 text-xs text-foreground">
          เมื่อกดบันทึกสิทธิ์ของบทบาทใด ระบบจะจำรายการที่ติ๊กไว้ตายตัวสำหรับบทบาทนั้น — สิทธิ์ใหม่ที่เพิ่มเข้าระบบภายหลัง<strong> จะไม่ติดให้บทบาทนั้นอัตโนมัติ</strong> ต้องกลับมาติ๊กเอง
        </p>
        <PermissionMatrix initial={initial} />
      </div>
    </div>
  );
}
