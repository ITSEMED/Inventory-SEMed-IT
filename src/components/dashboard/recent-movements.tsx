import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-sm font-semibold text-foreground">
              การเคลื่อนไหวล่าสุด
            </CardTitle>
            <p className="text-xs text-muted-foreground">Transaction ล่าสุด 5 รายการ</p>
          </div>
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500/10">
            <ArrowRightLeft className="h-3.5 w-3.5 text-cyan-400" />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {movements.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">ยังไม่มีการเคลื่อนไหว</p>
        ) : (
          <>
            {movements.map((m) => {
              const cfg = typeConfig[m.movementType] ?? { label: m.movementType, variant: "spare" as const };
              return (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-3 py-2.5 transition-colors hover:bg-muted/50"
                >
                  <div className="flex items-center gap-3">
                    <Badge variant={cfg.variant} className="text-[10px]">
                      {cfg.label}
                    </Badge>
                    <div>
                      <p className="text-xs font-semibold text-foreground">
                        {m.asset?.deviceName ?? m.asset?.assetId ?? "-"}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {m.toEmployee?.fullName ? `${m.toEmployee.fullName} · ` : ""}
                        {m.toDepartment?.name ?? "-"}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] text-muted-foreground">
                    {formatDate(m.createdAt)}
                  </span>
                </div>
              );
            })}
            <button className="w-full pt-1 text-center text-xs text-cyan-400 transition-colors hover:text-cyan-300">
              ดูประวัติทั้งหมด →
            </button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
