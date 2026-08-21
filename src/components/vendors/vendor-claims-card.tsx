import Link from "next/link";
import { ShieldQuestion } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";

export type VendorClaim = {
  id: number; ticketNo: string; assetCode: string; assetLabel: string | null;
  claimRef: string | null; claimOutcome: string | null; replacementSerial: string | null; createdAt: string;
};

/** ค่าที่ RepairTicket.claimOutcome ตั้งใจให้เป็น (ดูคอมเมนต์ในสคีมา) */
const CLAIM_OUTCOME: Record<string, { label: string; variant: "active" | "repair" | "lost" | "spare" | "retired" }> = {
  pending: { label: "รอผล", variant: "spare" },
  approved: { label: "อนุมัติ", variant: "active" },
  rejected: { label: "ไม่อนุมัติ", variant: "lost" },
  replaced: { label: "เปลี่ยนเครื่องใหม่", variant: "active" },
  repaired: { label: "ซ่อมให้", variant: "active" },
};

/**
 * ประวัติเคลมประกันกับร้านนี้ — ไม่ใช่โมเดลใหม่ แต่คือ RepairTicket ที่ type = "claim"
 * (ระบบมีฟิลด์ claimRef / claimOutcome / replacementSerial รองรับอยู่แล้ว แค่ไม่เคยรวมมาดูต่อร้าน)
 */
export function VendorClaimsCard({ claims }: { claims: VendorClaim[] }) {
  return (
    <SectionCard
      title="ประวัติเคลมประกัน"
      icon={<ShieldQuestion className="h-4 w-4 text-muted-foreground" />}
      actions={
        <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-2xs font-semibold tabular-nums text-muted-foreground">
          {claims.length} ครั้ง
        </span>
      }
      contentClassName="space-y-2"
    >
      {claims.length === 0 && (
        <p className="py-4 text-center text-xs text-muted-foreground">ยังไม่เคยเคลมประกันกับร้านนี้</p>
      )}

      {claims.map((c) => {
        const outcome = c.claimOutcome ? CLAIM_OUTCOME[c.claimOutcome] : null;
        return (
          <Link
            key={c.id}
            href={`/repairs/${c.ticketNo}`}
            className="flex items-start justify-between gap-3 rounded-xl border border-border bg-card/60 px-3.5 py-3 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <div className="min-w-0">
              <p className="font-mono text-2xs text-primary">{c.ticketNo}</p>
              <p className="truncate text-xs text-foreground">
                {c.assetCode}{c.assetLabel ? ` · ${c.assetLabel}` : ""}
              </p>
              <p className="mt-0.5 truncate text-2xs text-muted-foreground">
                {formatDate(c.createdAt)}
                {c.claimRef && ` · เลขเคลม ${c.claimRef}`}
                {c.replacementSerial && ` · ได้ S/N ${c.replacementSerial}`}
              </p>
            </div>
            {outcome
              ? <Badge variant={outcome.variant} className="shrink-0">{outcome.label}</Badge>
              : <Badge variant="retired" className="shrink-0">ยังไม่ระบุผล</Badge>}
          </Link>
        );
      })}
    </SectionCard>
  );
}
