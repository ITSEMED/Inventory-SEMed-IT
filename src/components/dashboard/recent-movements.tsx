import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { AnimatedList } from "@/components/ui/animated-list";
import { EmptyState } from "@/components/ui/empty-state";
import { ArrowRightLeft } from "lucide-react";
import { formatDateTime, employeeDisplayName } from "@/lib/utils";
import { MOVEMENT_TYPE_LABEL_SHORT, MOVEMENT_TYPE_BADGE_VARIANT } from "@/lib/movement-type";
import type { AssetMovement, Asset, AssetCategory, Employee, Department } from "@prisma/client";

type MovementWithRels = AssetMovement & {
  asset: (Asset & {
    category: AssetCategory | null;
    networkDetails: { ipAddress: string | null } | null;
    assignedEmployee: { fullName: string; nickname: string | null } | null;
  }) | null;
  toEmployee: Employee | null;
  toDepartment: Department | null;
};

interface Props {
  movements: MovementWithRels[];
}

const typeConfig: Record<string, { label: string; variant: "active" | "spare" | "repair" | "retired" | "lost" }> = Object.fromEntries(
  (Object.keys(MOVEMENT_TYPE_LABEL_SHORT) as (keyof typeof MOVEMENT_TYPE_LABEL_SHORT)[])
    .map((k) => [k, { label: MOVEMENT_TYPE_LABEL_SHORT[k], variant: MOVEMENT_TYPE_BADGE_VARIANT[k] }])
);

export function RecentMovements({ movements }: Props) {
  return (
    <div className="surface hairline-top relative overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <div>
          <h2 className="font-manrope text-sm font-semibold tracking-tight text-foreground">การเคลื่อนไหวล่าสุด</h2>
          <p className="text-xs tracking-tight text-muted-foreground">Transaction ล่าสุด 5 รายการ</p>
        </div>
        <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-primary/20 bg-primary/10">
          <ArrowRightLeft className="h-3.5 w-3.5 text-primary" />
        </div>
      </div>

      {/* Content */}
      <div className="p-4">
        {movements.length === 0 ? (
          <EmptyState
            icon={<ArrowRightLeft className="h-6 w-6" />}
            title="ยังไม่มีการเคลื่อนไหว"
            description="รายการรับเข้า/จ่ายออก/ยืม-คืนจะแสดงที่นี่"
          />
        ) : (
          <>
            <AnimatedList className="space-y-2">
            {movements.map((m) => {
              const cfg = typeConfig[m.movementType] ?? { label: m.movementType, variant: "spare" as const };
              const title = m.asset?.deviceName || m.asset?.category?.nameTh || m.asset?.assetId || "-";
              const sn = m.asset?.serialNo;
              const ip = m.asset?.networkDetails?.ipAddress;
              const user = m.asset?.assignedEmployee ? employeeDisplayName(m.asset.assignedEmployee.fullName, m.asset.assignedEmployee.nickname) : null;
              // บรรทัดที่ 2: SN / IP / ผู้ใช้ (ถ้ามี) แล้วตามด้วยบริบท
              const meta = [sn && `SN: ${sn}`, ip && `IP: ${ip}`, user && `ผู้ใช้: ${user}`].filter(Boolean).join(" · ");
              const who = m.toEmployee?.fullName || m.toDepartment?.name || null;
              const context = m.movementType === "repair_out" ? (m.toLocation || m.notes || "ส่งซ่อม") : (who || m.toLocation || null);
              const href = m.asset ? `/assets/item/${m.asset.assetId}` : "#";
              return (
                <Link
                  key={m.id}
                  href={href}
                  className="flex items-start justify-between gap-2 rounded-xl border border-border bg-background/40 px-3 py-2.5 transition-colors duration-200 hover:border-primary/30 hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <Badge variant={cfg.variant} className="mt-0.5 shrink-0">{cfg.label}</Badge>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold tracking-tight text-foreground">
                        {title}
                        {m.asset?.assetId && (
                          <span className="ml-1.5 font-mono text-2xs font-normal text-primary/70">{m.asset.assetId}</span>
                        )}
                      </p>
                      {meta && <p className="truncate text-xs tracking-tight text-muted-foreground">{meta}</p>}
                      <p className="truncate text-xs tracking-tight text-muted-foreground">
                        {m.asset?.category?.nameTh ?? ""}{context ? ` · ${context}` : ""}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(m.createdAt)}</span>
                </Link>
              );
            })}
            </AnimatedList>
            <Link href="/reports/executive" className="block w-full rounded-lg pt-2 text-center text-xs font-medium tracking-tight text-primary transition-colors hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
              ดูประวัติทั้งหมด →
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
