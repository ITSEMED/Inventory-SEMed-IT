import { prisma } from "@/lib/prisma";
import { formatDate, daysUntil, employeeDisplayName } from "@/lib/utils";
import { ShieldCheck, SearchX, Wrench } from "lucide-react";
import { NebulaAmbient } from "@/components/layout/nebula-ambient";
import { ASSET_STATUS_LABEL } from "@/lib/asset-status";
import { Fact, FactGrid, Section } from "./_components/asset-facts";
import { ServiceHistory } from "./_components/service-history";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ประวัติการตรวจเช็ค (PM) — SEMed IT",
  description: "ประวัติการตรวจเช็คประจำปีของอุปกรณ์เครื่องนี้",
};

const OS_LICENSE_LABEL: Record<string, string> = {
  OEM: "Windows OEM", FPP: "Windows FPP", HOME: "Windows Home", HOME_OEM: "Windows Home (OEM)",
  PRO: "Windows Pro", VOLUME: "Volume License", LINUX: "Linux", NONE: "ไม่มีลิขสิทธิ์",
};

function warrantyText(end: Date | null) {
  if (!end) return null;
  const left = daysUntil(end);
  if (left == null) return formatDate(end);
  return left < 0 ? `หมดประกันแล้ว · ${formatDate(end)}` : `เหลือ ${left} วัน · ถึง ${formatDate(end)}`;
}

function ageText(from: Date | null) {
  if (!from) return null;
  const months = Math.max(0, Math.floor((Date.now() - from.getTime()) / (1000 * 60 * 60 * 24 * 30.44)));
  const y = Math.floor(months / 12);
  return y > 0 ? `${y} ปี ${months % 12} เดือน` : `${months} เดือน`;
}

export default async function PmPublicPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  // สาธารณะ ไม่ล็อกอิน — เข้าถึงได้เฉพาะคนที่สแกนสติ๊กเกอร์บนตัวเครื่อง (token สุ่ม 8 ตัว ไม่มีหน้า index)
  // จึงเปิดข้อมูลระดับ "คนที่ยืนอยู่หน้าเครื่องควรรู้" ได้ แต่ยังห้ามหลุดสิ่งที่รั่วแล้วเสียหายจริง:
  // ห้าม select product key/รหัสผ่านทุกตัว, ราคา/ค่าซ่อม/vendor, IP-port, อีเมลผู้ทำรายการ, notes ภายในของใบซ่อม
  // ใช้ select ระบุทีละฟิลด์เสมอ (ห้าม include) — ฟิลด์ใหม่ในอนาคตจะได้ไม่หลุดออกมาเอง
  const asset = token.length === 8
    ? await prisma.asset.findUnique({
        where: { pmPublicToken: token },
        select: {
          assetId: true, deviceName: true, status: true, itemType: true,
          brand: true, series: true, serialNo: true, screenSize: true,
          location: true, dateAdded: true, warrantyEnd: true, imageUrl: true,
          category: { select: { nameTh: true } },
          department: { select: { name: true } },
          site: { select: { name: true } },
          floorRoom: { select: { label: true, floorPlan: { select: { name: true } } } },
          assignedEmployee: { select: { fullName: true, nickname: true } },
          computerSpecs: {
            select: {
              deviceType: true, cpu: true, ram: true, vga: true,
              monitorInfo: true, osLicenseType: true, osGenuine: true, edrInstalled: true,
            },
          },
          inspections: {
            orderBy: { fiscalYear: "desc" },
            select: {
              fiscalYear: true, inspectionDate: true, result: true, notes: true,
              inspector: { select: { fullName: true } },
            },
          },
          pmSchedules: {
            where: { status: { not: "done" } },
            orderBy: { dueDate: "asc" },
            take: 1,
            select: { dueDate: true, status: true },
          },
          repairTickets: {
            where: { deletedAt: null },
            orderBy: { createdAt: "desc" },
            take: 10,
            select: { ticketNo: true, type: true, status: true, symptom: true, sentDate: true, returnedDate: true, createdAt: true },
          },
          maintenanceVisits: {
            where: { deletedAt: null },
            orderBy: { visitDate: "desc" },
            take: 10,
            select: { visitNo: true, kind: true, status: true, visitDate: true, completedDate: true, workSummary: true },
          },
        },
      })
    : null;

  const spec = asset?.computerSpecs;
  const nextPm = asset?.pmSchedules[0];
  const roomText = [asset?.floorRoom?.floorPlan.name, asset?.floorRoom?.label].filter(Boolean).join(" · ") || null;

  return (
    <div className="relative flex min-h-screen min-h-dvh justify-center overflow-hidden bg-background px-4 py-10">
      <NebulaAmbient />
      <div className="relative z-10 w-full max-w-2xl">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
            <ShieldCheck className="relative z-10 h-7 w-7 text-primary" />
          </div>
          <p className="text-xs tracking-wide text-muted-foreground">ประวัติการตรวจเช็ค (PM) · SEMed IT</p>
        </div>

        <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
          {asset ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  {asset.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={asset.imageUrl}
                      alt=""
                      width={56}
                      height={56}
                      className="h-14 w-14 shrink-0 rounded-xl border border-border object-cover"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-medium uppercase tracking-wide text-primary">{asset.category.nameTh}</p>
                    <h1 className="font-manrope text-xl font-bold tracking-tight text-foreground">{asset.deviceName ?? asset.assetId}</h1>
                    <p className="mt-0.5 font-mono text-xs text-muted-foreground" translate="no">{asset.assetId}</p>
                  </div>
                </div>
                {asset.status !== "active" && (
                  <span className="shrink-0 rounded-full border border-warm/30 bg-warm/10 px-2.5 py-1 text-2xs font-medium text-warm">
                    {ASSET_STATUS_LABEL[asset.status]}
                  </span>
                )}
              </div>

              <Section title="ประวัติการตรวจเช็คประจำปี">
                {nextPm && (
                  <p className="rounded-xl border border-primary/25 bg-primary/[0.06] px-3 py-2 text-xs text-foreground">
                    รอบตรวจถัดไป: <span className="font-semibold tabular-nums">{formatDate(nextPm.dueDate)}</span>
                    {nextPm.status === "in_progress" && " · กำลังดำเนินการ"}
                  </p>
                )}
                {asset.inspections.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border py-8 text-center">
                    <Wrench className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
                    <p className="text-sm text-muted-foreground">ยังไม่มีประวัติการตรวจเช็ค</p>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {asset.inspections.map((i) => (
                      <li key={i.fiscalYear} className="rounded-xl border border-border p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold tabular-nums text-foreground">ปีงบ {i.fiscalYear}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-2xs font-medium ${
                              i.result === "ผ่าน"
                                ? "bg-primary/10 text-primary"
                                : i.result === "ไม่ผ่าน"
                                  ? "bg-destructive/10 text-destructive"
                                  : "bg-foreground/10 text-muted-foreground"
                            }`}
                          >
                            {i.result ?? "ไม่ระบุผล"}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {i.inspectionDate ? formatDate(i.inspectionDate) : "ไม่ระบุวันที่"}
                          {i.inspector?.fullName ? ` · โดย ${i.inspector.fullName}` : ""}
                        </p>
                        {i.notes && <p className="mt-1 break-words text-xs text-foreground/80">{i.notes}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              <Section title="ข้อมูลอุปกรณ์">
                <FactGrid>
                  <Fact label="ยี่ห้อ" value={asset.brand} />
                  <Fact label="รุ่น" value={asset.series} />
                  <Fact label="Serial No." value={asset.serialNo} mono />
                  <Fact label="ประเภท" value={asset.itemType} />
                  <Fact label="ขนาดจอ" value={asset.screenSize} />
                  <Fact label="แผนก" value={asset.department?.name} />
                  <Fact label="สาขา" value={asset.site?.name} />
                  <Fact label="ห้อง" value={roomText} />
                  <Fact label="สถานที่" value={asset.location} />
                  <Fact label="ผู้ใช้งาน" value={asset.assignedEmployee ? employeeDisplayName(asset.assignedEmployee.fullName, asset.assignedEmployee.nickname) : null} />
                  <Fact label="วันที่รับเข้า" value={asset.dateAdded ? formatDate(asset.dateAdded) : null} />
                  <Fact label="อายุใช้งาน" value={ageText(asset.dateAdded)} />
                  <Fact label="ประกัน" value={warrantyText(asset.warrantyEnd)} />
                  <Fact label="สถานะ" value={ASSET_STATUS_LABEL[asset.status]} />
                </FactGrid>
              </Section>

              {spec && (
                <Section title="สเปคเครื่อง">
                  <FactGrid>
                    <Fact label="ชนิดเครื่อง" value={spec.deviceType} />
                    <Fact label="CPU" value={spec.cpu} />
                    <Fact label="RAM" value={spec.ram} />
                    <Fact label="การ์ดจอ" value={spec.vga} />
                    <Fact label="จอที่ใช้" value={spec.monitorInfo} />
                    <Fact
                      label="ระบบปฏิบัติการ"
                      value={spec.osLicenseType ? `${OS_LICENSE_LABEL[spec.osLicenseType]}${spec.osGenuine ? " · ลิขสิทธิ์แท้" : ""}` : null}
                    />
                    <Fact label="โปรแกรมป้องกันไวรัส (EDR)" value={spec.edrInstalled ? "ติดตั้งแล้ว" : "ยังไม่ติดตั้ง"} />
                  </FactGrid>
                </Section>
              )}

              {(asset.repairTickets.length > 0 || asset.maintenanceVisits.length > 0) && (
                <Section title="ประวัติการซ่อม / บำรุงรักษา">
                  <ServiceHistory repairs={asset.repairTickets} visits={asset.maintenanceVisits} />
                </Section>
              )}

              <div className="mt-6">
                <a
                  href="/report-issue"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary/15"
                >
                  <Wrench className="h-4 w-4" aria-hidden="true" /> แจ้งซ่อม
                </a>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center gap-4 py-10 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10">
                <SearchX className="h-8 w-8 text-destructive" />
              </div>
              <div>
                <h2 className="font-manrope text-lg font-semibold text-foreground">ไม่พบอุปกรณ์นี้</h2>
                <p className="mt-1 text-sm text-muted-foreground">ลิงก์อาจไม่ถูกต้อง หรืออุปกรณ์นี้ถูกลบออกจากระบบ</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
