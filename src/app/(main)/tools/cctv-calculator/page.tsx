import { PageShell } from "@/components/layout/page-shell";
import { requireAuth } from "@/lib/actions/_session";
import { nxFontVars } from "@/styles/nx-fonts";
import { parseCctvShareQuery } from "@/lib/storage-calc/cctv-share";
import { todayISOInThailand } from "@/lib/utils";
import { CctvCalculatorClient } from "./cctv-calculator-client";

export const dynamic = "force-dynamic";

export default async function CctvCalculatorPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // เครื่องคำนวณ เปิดให้ทุกคนที่ล็อกอิน — ปุ่มดึงจำนวนกล้องจากทะเบียนตรวจสิทธิ์ asset:view ใน action ของมันเอง
  await requireAuth();
  // ชุดค่าที่ส่งต่อกันเป็นลิงก์ได้ (ปุ่ม "คัดลอกลิงก์ของชุดนี้")
  const initial = parseCctvShareQuery(await searchParams);
  return (
    <PageShell title="คำนวณพื้นที่ CCTV" subtitle="กล้องชุดนี้กับดิสก์เท่านี้ ย้อนดูภาพได้กี่วัน ต้องใช้ดิสก์เท่าไร และกินแบนด์วิดท์เท่าไร — สูตรเดียวกับ Hikvision">
      <div className={nxFontVars}>
        <div className="nasx">
          <CctvCalculatorClient initial={initial} todayIso={todayISOInThailand()} />
        </div>
      </div>
    </PageShell>
  );
}
