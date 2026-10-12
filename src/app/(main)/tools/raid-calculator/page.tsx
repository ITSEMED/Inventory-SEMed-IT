import { PageShell } from "@/components/layout/page-shell";
import { requireAuth } from "@/lib/actions/_session";
import { nxFontVars } from "@/styles/nx-fonts";
import { parseRaidShareQuery } from "@/lib/storage-calc/raid-share";
import { RaidCalculatorClient } from "./raid-calculator-client";

export const dynamic = "force-dynamic";

export default async function RaidCalculatorPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // เครื่องมือคำนวณล้วน ไม่แตะข้อมูลในระบบ — เปิดให้ทุกคนที่ล็อกอิน (ไม่ผูกสิทธิ์โมดูลใด)
  await requireAuth();
  // ชุดที่จัดไว้ส่งต่อกันเป็นลิงก์ได้ (ปุ่ม "คัดลอกลิงก์ของชุดนี้") และหน้าคำนวณ Backup ส่งพื้นที่ที่ต้องการมาทาง ?need=
  const initial = parseRaidShareQuery(await searchParams);
  return (
    <PageShell title="คำนวณ RAID" subtitle="ลองจัดดิสก์กับ RAID แบบต่าง ๆ ดูความจุที่ใช้ได้จริง และจำลองว่าดิสก์พังกี่ลูกข้อมูลยังอยู่ไหม">
      <div className={nxFontVars}>
        <div className="nasx">
          <RaidCalculatorClient initial={initial} />
        </div>
      </div>
    </PageShell>
  );
}
