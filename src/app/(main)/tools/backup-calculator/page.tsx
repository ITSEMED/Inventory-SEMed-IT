import { PageShell } from "@/components/layout/page-shell";
import { requireAuth } from "@/lib/actions/_session";
import { nxFontVars } from "@/styles/nx-fonts";
import { BackupCalculatorClient } from "./backup-calculator-client";

export const dynamic = "force-dynamic";

export default async function BackupCalculatorPage() {
  // เครื่องมือคำนวณล้วน ไม่แตะข้อมูลในระบบ — เปิดให้ทุกคนที่ล็อกอิน (ไม่ผูกสิทธิ์โมดูลใด)
  await requireAuth();
  return (
    <PageShell title="คำนวณพื้นที่ Backup" subtitle="ประเมินขนาดที่เก็บ backup จากขนาดข้อมูล อัตราเปลี่ยนแปลง และนโยบายเก็บย้อนหลัง">
      <div className={nxFontVars}>
        <div className="nasx">
          <BackupCalculatorClient />
        </div>
      </div>
    </PageShell>
  );
}
