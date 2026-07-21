export const dynamic = "force-dynamic";

import { TopBar } from "@/components/layout/topbar";
import { getTicketConfig } from "@/lib/ticket-config";
import { TicketSystemClient } from "./ticket-system-client";

export default async function TicketSystemSettingsPage() {
  const config = await getTicketConfig();

  return (
    <div className="flex flex-col">
      <TopBar title="ตั้งค่าระบบ Ticket" subtitle="SLA · ไฟล์แนบ · การเก็บข้อมูล · การแจ้งเตือน · ป้ายสถานะ · Ticket Support" />
      <div className="flex-1 p-6">
        <TicketSystemClient config={config} />
      </div>
    </div>
  );
}
