import { PageShell } from "@/components/layout/page-shell";
import { requireAuth } from "@/lib/actions/_session";
import { nxFontVars } from "@/styles/nx-fonts";
import { RaidCalculatorClient } from "./raid-calculator-client";

export const dynamic = "force-dynamic";

export default async function RaidCalculatorPage() {
  // เครื่องมือคำนวณล้วน ไม่แตะข้อมูลในระบบ — เปิดให้ทุกคนที่ล็อกอิน (ไม่ผูกสิทธิ์โมดูลใด)
  await requireAuth();
  return (
    <PageShell title="คำนวณ RAID" subtitle="ลองจัดดิสก์กับ RAID แบบต่าง ๆ ดูความจุที่ใช้ได้จริง และจำลองว่าดิสก์พังกี่ลูกข้อมูลยังอยู่ไหม">
      <div className={nxFontVars}>
        <div className="nasx">
          <RaidCalculatorClient />
        </div>
      </div>
    </PageShell>
  );
}
