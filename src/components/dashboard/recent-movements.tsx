import { Badge } from "@/components/ui/badge";
import { ArrowRightLeft } from "lucide-react";
import { formatDate } from "@/lib/utils";
import type { AssetMovement, Asset, Employee, Department } from "@prisma/client";

type MovementWithRels = AssetMovement & {
  asset: Asset | null;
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
          <p className="font-manrope text-sm font-semibold tracking-tight text-foreground">การเคลื่อนไหวล่าสุด</p>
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
              return (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-xl border border-border bg-background/40 px-3 py-2.5 transition-all duration-200 hover:border-primary/20 hover:bg-foreground/[0.03]"
                >
                  <div className="flex items-center gap-3">
                    <Badge variant={cfg.variant} className="shrink-0">{cfg.label}</Badge>
                    <div>
                      <p className="text-xs font-semibold tracking-tight text-foreground">
                        {m.asset?.deviceName ?? m.asset?.assetId ?? "-"}
                      </p>
                      <p className="text-[10px] tracking-tight text-muted-foreground">
                        {m.toEmployee?.fullName ? `${m.toEmployee.fullName} · ` : ""}
                        {m.toDepartment?.name ?? "-"}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px] text-muted-foreground">{formatDate(m.createdAt)}</span>
                </div>
              );
            })}
            <button className="w-full pt-2 text-center text-xs font-medium tracking-tight text-primary transition-colors hover:text-primary/80">
              ดูประวัติทั้งหมด →
            </button>
          </>
        )}
      </div>
    </div>
  );
}
