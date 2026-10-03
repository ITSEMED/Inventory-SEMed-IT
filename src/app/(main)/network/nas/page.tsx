import { PageShell } from "@/components/layout/page-shell";
import { EmptyState } from "@/components/ui/empty-state";
import { NasStatusView } from "@/components/storage/nas-status-view";
import { requireCap } from "@/lib/actions/_session";
import { loadNasViewData } from "@/lib/nas/nas-page-data";
import { HardDrive } from "lucide-react";
import { nxFontVars } from "@/styles/nx-fonts";


export const dynamic = "force-dynamic";

export default async function NasPage() {
  // ด่านตรวจสิทธิ์จริง (network/layout.tsx ครอบ RequireView อยู่แล้ว แต่ตัวโหลดข้อมูลไม่เช็คสิทธิ์เอง)
  await requireCap("network:view");
  const data = await loadNasViewData();

  return (
    <PageShell title="NAS — สถานะที่เก็บข้อมูล" subtitle="ดิสก์ทุกช่อง RAID พื้นที่ใช้/เหลือ และเตือนเมื่อพื้นที่ใกล้เต็ม">
      {data ? (
        <div className={nxFontVars}>
          <NasStatusView data={data} />
        </div>
      ) : (
        <EmptyState icon={<HardDrive className="h-8 w-8" />} title="ยังไม่ได้เชื่อมต่อ NAS" description="เมื่อติดตั้งตัวส่งข้อมูลสถานะจาก NAS แล้ว ดิสก์ RAID และพื้นที่ใช้งานจะแสดงที่นี่" />
      )}
    </PageShell>
  );
}
