import Link from "next/link";
import { PageShell } from "@/components/layout/page-shell";
import { EmptyState } from "@/components/ui/empty-state";
import { NasStatusView } from "@/components/storage/nas-status-view";
import { NasManager } from "@/components/storage/nas-manager";
import { hasCap, requireCap } from "@/lib/actions/_session";
import { loadNasPageData } from "@/lib/nas/nas-page-data";
import { buildNasFreshnessView } from "@/lib/nas/freshness-view";
import { cn } from "@/lib/utils";
import { HardDrive } from "lucide-react";
import { Geist, Geist_Mono } from "next/font/google";

// ฟอนต์เฉพาะหน้านี้ (ตามแบบดาร์กมินิมอลที่เลือก) — Geist มีน้ำหนัก 200 ที่ทำให้ตัวเลขใหญ่บางจริง ฟอนต์ไทยของแอปที่เบาสุดคือ 300
const geist = Geist({ variable: "--font-geist", subsets: ["latin"], weight: ["200", "300", "400", "500", "600"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], weight: ["400", "500"] });

export const dynamic = "force-dynamic";

export default async function NasPage({ searchParams }: { searchParams: Promise<{ nas?: string }> }) {
  // ด่านตรวจสิทธิ์จริง (network/layout.tsx ครอบ RequireView อยู่แล้ว แต่ตัวโหลดข้อมูลไม่เช็คสิทธิ์เอง)
  await requireCap("network:view");
  const sp = await searchParams;
  const requested = Number(sp.nas);
  const [data, create, update, remove] = await Promise.all([
    loadNasPageData(Number.isInteger(requested) ? requested : undefined),
    hasCap("network:create"),
    hasCap("network:update"),
    hasCap("network:delete"),
  ]);
  const { devices, admin, view, nowMs } = data;
  // แถบความสดของข้อมูล — เฉพาะ NAS จริงที่มีข้อมูลแสดงแล้ว (ข้อมูลตัวอย่างในโหมดพัฒนาไม่มี admin)
  const freshness = admin && view
    ? buildNasFreshnessView({ collectedAt: admin.collectedAt, lastReportAt: admin.lastReportAt, lastCollectorError: admin.lastCollectorError, lastMapError: admin.lastMapError, diskCount: view.disks.length, volumeCount: view.volumes.length }, nowMs)
    : null;

  return (
    <PageShell title="NAS — สถานะที่เก็บข้อมูล" subtitle="ดิสก์ทุกช่อง RAID พื้นที่ใช้/เหลือ และเตือนเมื่อพื้นที่ใกล้เต็ม">
      <div className="space-y-4">
        {devices.length > 1 && (
          <nav aria-label="เลือก NAS" className="flex flex-wrap gap-2">
            {devices.map((d) => (
              <Link
                key={d.id}
                href={`/network/nas?nas=${d.id}`}
                aria-current={d.id === admin?.id ? "page" : undefined}
                className={cn("rounded-lg border px-3 py-1.5 text-xs font-medium transition-all", d.id === admin?.id ? "neb-pill-active" : "neb-pill")}
              >
                {d.name}
              </Link>
            ))}
          </nav>
        )}

        {(admin || create) && <NasManager key={admin?.id ?? "none"} admin={admin} caps={{ create, update, remove }} nowMs={nowMs} linkShownBelow={freshness != null} />}

        {view ? (
          <div className={`${geist.variable} ${geistMono.variable}`}>
            <NasStatusView key={`${admin?.id ?? "preview"}-${view.reportedAt ?? ""}-${view.lowSpaceThresholdGb}`} data={view} freshness={freshness} />
          </div>
        ) : admin ? (
          <EmptyState
            icon={<HardDrive className="h-8 w-8" />}
            title={`รอรายงานแรกจาก "${admin.name}"`}
            description="1) วางสคริปต์ scripts/nas-collector/nas-status.sh ใน Task Scheduler ของ DSM (ผู้ใช้ root ทุก 1 ชั่วโมง) แล้วกด Run  2) รัน scripts/nas-collector/setup.ps1 บนเครื่องที่เปิดตลอดในวง LAN ด้วย token ของ NAS นี้ — สถานะจะขึ้นที่นี่หลังตัวส่งทำงานรอบแรก"
          />
        ) : (
          <EmptyState icon={<HardDrive className="h-8 w-8" />} title="ยังไม่ได้เชื่อมต่อ NAS" description="กด “เพิ่ม NAS” เพื่อออก token แล้วติดตั้งตัวส่งข้อมูลสถานะ ดิสก์ RAID และพื้นที่ใช้งานจะแสดงที่นี่" />
        )}
      </div>
    </PageShell>
  );
}
