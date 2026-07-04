import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Cpu, Monitor, Package, Zap, Link2 } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/assets/asset-table-shared";
import { AssetActions } from "@/components/assets/asset-actions";
import { LinkDeviceDialog } from "@/components/assets/link-device-dialog";
import { UnlinkButton } from "@/components/assets/unlink-button";
import { RevealField } from "@/components/assets/reveal-field";
import { MovementTimeline, type MovementItem } from "@/components/assets/movement-timeline";
import { formatDate, formatCurrency } from "@/lib/utils";

const CAT_ICON: Record<string, typeof Cpu> = {
  "01": Cpu, "02": Monitor, "05": Zap,
};

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="text-sm text-foreground">{value ?? "-"}</p>
    </div>
  );
}

export default async function AssetDetailPage({ params }: { params: Promise<{ assetId: string }> }) {
  const { assetId } = await params;

  const [asset, departments] = await Promise.all([
    prisma.asset.findUnique({
      where: { assetId },
      include: {
        category: true,
        department: true,
        site: true,
        assignedEmployee: true,
        vendor: true,
        computerSpecs: true,
        upsDetails: true,
        mobileDetails: true,
        networkDetails: true,
        printerDetails: true,
        tvDetails: true,
        phoneDetails: true,
        parentAsset: { include: { category: true } },
        linkedChildren: { include: { category: true }, orderBy: { assetId: "asc" } },
        movements: {
          include: { toEmployee: true, fromEmployee: true, toDepartment: true },
          orderBy: [{ movementDate: "desc" }, { id: "desc" }],
        },
      },
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  if (!asset) notFound();

  const isComputer = asset.category.code === "01";
  const spec = asset.computerSpecs;
  const revalidatePath = `/assets/item/${assetId}`;
  const Icon = CAT_ICON[asset.category.code] ?? Package;

  return (
    <div className="flex flex-col">
      <TopBar title={`${asset.assetId} · ${asset.category.nameTh}`} subtitle={asset.deviceName ?? asset.brand ?? undefined} />
      <div className="flex-1 space-y-5 p-6">
        <div className="flex items-center justify-between">
          <Link href="/dashboard" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> กลับ
          </Link>
          <div className="flex items-center gap-2">
            <StatusBadge status={asset.status} />
            <AssetActions
              assetId={asset.id}
              status={asset.status}
              departments={departments}
              revalidatePaths={[revalidatePath]}
            />
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-3">
          {/* Main info */}
          <Card className="space-y-4 p-5 lg:col-span-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-muted">
                <Icon className="h-4 w-4 text-muted-foreground" />
              </div>
              <h2 className="font-manrope text-sm font-semibold">ข้อมูลอุปกรณ์</h2>
            </div>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
              <Field label="Asset ID" value={<span className="font-mono text-primary">{asset.assetId}</span>} />
              {asset.itemType && <Field label="ประเภท" value={asset.itemType} />}
              <Field label="ยี่ห้อ" value={asset.brand} />
              <Field label="รุ่น / Series" value={asset.series} />
              <Field label="Serial No." value={asset.serialNo} />
              <Field label="ผู้ใช้งาน / ผู้เบิก" value={asset.assignedEmployee?.fullName} />
              <Field label="แผนก" value={asset.department?.name} />
              <Field label="สถานที่" value={asset.location} />
              <Field label="วันที่รับเข้า" value={asset.dateAdded ? formatDate(asset.dateAdded) : "-"} />
              <Field label="ประกันหมด" value={asset.warrantyEnd ? formatDate(asset.warrantyEnd) : "-"} />
              <Field label="ราคา" value={asset.purchasePrice ? formatCurrency(Number(asset.purchasePrice)) : "-"} />
              <Field label="ผู้ขาย" value={asset.vendor?.name} />
            </div>

            {/* Parent computer (for monitor/ups/etc.) */}
            {asset.parentAsset && (
              <div className="rounded-xl border border-border bg-foreground/[0.02] p-3">
                <p className="mb-1 flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                  <Link2 className="h-3 w-3" /> ผูกกับคอมพิวเตอร์
                </p>
                <Link href={`/assets/item/${asset.parentAsset.assetId}`} className="font-mono text-sm text-primary hover:underline">
                  {asset.parentAsset.assetId}
                </Link>
                <span className="ml-2 text-xs text-muted-foreground">{asset.parentAsset.deviceName ?? asset.parentAsset.brand ?? ""}</span>
              </div>
            )}

            {asset.remark && (
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">หมายเหตุ</p>
                <p className="text-sm text-foreground">{asset.remark}</p>
              </div>
            )}
          </Card>

          {/* Movement history */}
          <Card className="space-y-4 p-5">
            <h2 className="font-manrope text-sm font-semibold">ประวัติเบิก-จ่าย / เคลื่อนไหว</h2>
            <MovementTimeline movements={asset.movements as unknown as MovementItem[]} />
          </Card>
        </div>

        {/* Computer spec + secrets */}
        {isComputer && spec && (
          <Card className="space-y-4 p-5">
            <h2 className="font-manrope text-sm font-semibold">สเปคเครื่อง</h2>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <Field label="ประเภท" value={spec.deviceType} />
              <Field label="CPU" value={spec.cpu} />
              <Field label="RAM" value={spec.ram} />
              <Field label="VGA" value={spec.vga} />
              <Field label="จอ (ข้อความ)" value={spec.monitorInfo} />
              <Field label="OS License" value={spec.osLicenseType} />
              <Field label="EDR" value={spec.edrInstalled ? "ติดตั้งแล้ว" : "ยังไม่ติดตั้ง"} />
              <Field label="AnyDesk ID" value={spec.anyDeskId} />
            </div>
            <div className="rounded-xl border border-border bg-foreground/[0.02] p-4">
              <p className="mb-3 text-[10px] uppercase tracking-wider text-muted-foreground">ข้อมูลลับ (เข้ารหัส)</p>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                <Field label="Windows Key" value={<RevealField assetId={asset.id} field="osProductKey" hasValue={!!spec.osProductKey} />} />
                <Field label="MS Product Key" value={<RevealField assetId={asset.id} field="msProductKey" hasValue={!!spec.msProductKey} />} />
                <Field label="AnyDesk Pass" value={<RevealField assetId={asset.id} field="anyDeskPass" hasValue={!!spec.anyDeskPass} />} />
                <Field label="Ubuntu Pass" value={<RevealField assetId={asset.id} field="ubuntuPass" hasValue={!!spec.ubuntuPass} />} />
                <Field label="OM ID" value={<RevealField assetId={asset.id} field="omId" hasValue={!!spec.omId} />} />
                <Field label="OM Pass" value={<RevealField assetId={asset.id} field="omPass" hasValue={!!spec.omPass} />} />
              </div>
            </div>
          </Card>
        )}

        {/* Linked devices (computer only) */}
        {isComputer && (
          <Card className="space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-manrope text-sm font-semibold">อุปกรณ์ที่ผูกกับเครื่องนี้ ({asset.linkedChildren.length})</h2>
              <LinkDeviceDialog computerAssetId={asset.id} revalidatePath={revalidatePath} />
            </div>
            {asset.linkedChildren.length === 0 ? (
              <p className="text-xs text-muted-foreground">ยังไม่มีอุปกรณ์ที่ผูก — กด “ผูกอุปกรณ์” เพื่อเพิ่มจอ/UPS/อุปกรณ์เสริม</p>
            ) : (
              <div className="divide-y divide-border rounded-xl border border-border">
                {asset.linkedChildren.map((c) => (
                  <div key={c.id} className="flex items-center justify-between px-3 py-2">
                    <Link href={`/assets/item/${c.assetId}`} className="flex items-center gap-2">
                      <span className="font-mono text-xs text-primary">{c.assetId}</span>
                      <span className="text-[10px] text-muted-foreground">{c.category.nameTh}</span>
                      <span className="text-xs text-foreground">{[c.brand, c.series].filter(Boolean).join(" ") || c.deviceName || ""}</span>
                    </Link>
                    <UnlinkButton childAssetId={c.id} revalidatePath={revalidatePath} />
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
