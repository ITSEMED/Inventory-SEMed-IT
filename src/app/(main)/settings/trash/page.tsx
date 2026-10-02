export const dynamic = "force-dynamic";

import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { getOperator, hasCap } from "@/lib/actions/_session";
import { listTrash } from "@/lib/actions/trash";
import { TrashView } from "@/components/settings/trash-view";

export default async function TrashPage() {
  const op = await getOperator();
  const isStaff = op.isSystemAdmin || (await hasCap("masterdata:update"));
  if (!isStaff) {
    return (
      <div className="flex flex-col">
        <TopBar title="ถังขยะ" subtitle="รายการที่ถูกลบ (กู้คืนได้)" />
        <div className="px-6 pt-4"><BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" /></div>
        <div className="flex-1 p-6"><p className="text-sm text-muted-foreground">เฉพาะเจ้าหน้าที่ขึ้นไปเท่านั้น</p></div>
      </div>
    );
  }
  const data = await listTrash();
  // เดิมนับแค่ employees/departments/software ขาด requests ไปแล้ว (ก่อนเพิ่ม procurements/assets รอบนี้)
  // แล้วรอบก่อนหน้านี้ที่ "แก้ให้นับครบ" ก็ยังลืม accessRequests อีกหมวด — ตัวเลขในหัวข้อเลยไม่ตรงกับ
  // ที่ TrashView โชว์จริงอยู่ดี (2569-08-28) รวมทุกหมวดให้ครบจริงๆ ตรงกับผลรวมใน TrashView
  const total = data.employees.length + data.departments.length + data.software.length + data.requests.length
    + data.procurements.length + data.assets.length + data.accessRequests.length + data.designRequests.length
    + data.ideas.length + data.budgetProjects.length + data.expenses.length + data.budgetLines.length
    + data.pmBatches.length + data.pmSchedules.length + data.contracts.length + data.rcaCases.length + data.priceComparisons.length;

  return (
    <div className="flex flex-col">
      <TopBar title="ถังขยะ" subtitle={`รายการที่ถูกลบ กู้คืนได้ · ${total} รายการ`} />
      <div className="px-6 pt-4"><BackButton fallback="/settings?tab=system" label="กลับหน้าตั้งค่า" /></div>
      <div className="flex-1 p-6">
        <TrashView data={data} isAdmin={op.isSystemAdmin} />
      </div>
    </div>
  );
}
