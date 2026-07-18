import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ArrowRightLeft } from "lucide-react";
import { formatDateTime } from "@/lib/utils";
import type { AssetMovement, Asset, AssetCategory, Employee, Department } from "@prisma/client";

type MovementWithRels = AssetMovement & {
  asset: (Asset & {
    category: AssetCategory | null;
    networkDetails: { ipAddress: string | null } | null;
    assignedEmployee: { fullName: string } | null;
  }) | null;
  toEmployee: Employee | null;
  toDepartment: Department | null;
};

interface Props {
  movements: MovementWithRels[];
}

const typeConfig: Record<string, { label: string; variant: "active" | "spare" | "repair" | "retired" | "lost" }> = {
  assign:     { label: "จ่ายออก",    variant: "active" },
  repair_out: { label: "ส่งซ่อม",    variant: "repair" },
  repair_in:  { label: "รับซ่อมคืน", variant: "spare" },
  receive:    { label: "รับเข้า",    variant: "spare" },
  return:     { label: "รับคืน",     variant: "spare" },
  retire:     { label: "ตัดจำหน่าย", variant: "retired" },
  lost:       { label: "สูญหาย",     variant: "lost" },
};

export function RecentMovements({ movements }: Props) {
  return (
    <div className="surface hairline-top relative overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <div>
          <h2 className="font-manrope text-sm font-semibold tracking-tight text-foreground">การเคลื่อนไหวล่าสุด</h2>
          <p className="text-[11px] tracking-tight text-muted-foreground">Transaction ล่าสุด 5 รายการ</p>
        </div>
        <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-primary/20 bg-primary/10">
          <ArrowRightLeft className="h-3.5 w-3.5 text-primary" />
        </div>
      </div>

      {/* Content */}
      <div className="space-y-2 p-4">
        {movements.length === 0 ? (
          <p className="py-8 text-center text-xs text-muted-foreground">ยังไม่มีการเคลื่อนไหว</p>
        ) : (
          <>
            {movements.map((m) => {
              const cfg = typeConfig[m.movementType] ?? { label: m.movementType, variant: "spare" as const };
              const title = m.asset?.deviceName || m.asset?.category?.nameTh || m.asset?.assetId || "-";
              const sn = m.asset?.serialNo;
              const ip = m.asset?.networkDetails?.ipAddress;
              const user = m.asset?.assignedEmployee?.fullName;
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
                          <span className="ml-1.5 font-mono text-[10px] font-normal text-primary/70">{m.asset.assetId}</span>
                        )}
                      </p>
                      {meta && <p className="truncate text-[11px] tracking-tight text-muted-foreground">{meta}</p>}
                      <p className="truncate text-[11px] tracking-tight text-muted-foreground">
                        {m.asset?.category?.nameTh ?? ""}{context ? ` · ${context}` : ""}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 whitespace-nowrap text-[11px] text-muted-foreground">{formatDateTime(m.createdAt)}</span>
                </Link>
              );
            })}
            <Link href="/reports" className="block w-full rounded-lg pt-2 text-center text-xs font-medium tracking-tight text-primary transition-colors hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
              ดูประวัติทั้งหมด →
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
