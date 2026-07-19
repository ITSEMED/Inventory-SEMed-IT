export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { TicketFormClient } from "./ticket-form-client";

export default async function TicketFormSettingsPage() {
  const fields = await prisma.ticketField.findMany({ orderBy: { sortOrder: "asc" } });
  const publicUrl = `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/report-issue`;

  return (
    <div className="flex flex-col">
      <TopBar title="ตั้งค่าฟอร์มแจ้งปัญหา" subtitle="เพิ่ม/ลบ/จัดเรียงหัวข้อที่พนักงานต้องกรอก · Ticket Support" />
      <div className="flex-1 p-6">
        <TicketFormClient
          publicUrl={publicUrl}
          fields={fields.map((f) => ({
            id: f.id, key: f.key, label: f.label, type: f.type, placeholder: f.placeholder,
            options: f.options, source: f.source, mapsTo: f.mapsTo, required: f.required, active: f.active, system: f.system,
          }))}
        />
      </div>
    </div>
  );
}
