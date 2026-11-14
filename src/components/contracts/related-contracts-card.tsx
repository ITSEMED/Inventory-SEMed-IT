import Link from "@/components/ui/link";
import { FileSignature, Phone, Mail } from "lucide-react";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/utils";
import { usePolicy } from "@/components/policy-provider";
import { CONTRACT_KIND_LABEL, type ContractKind } from "@/lib/contract-kind";

export type RelatedContractItem = {
  id: number;
  contractNo: string;
  title: string;
  kind: ContractKind;
  vendorId: number | null;
  vendorLabel: string;
  endDate: string;
  daysLeft: number;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
};

/** การ์ดสัญญาที่ผูกกับเครื่องนี้โดยตรง (ContractAsset) — ไม่รวมสัญญาที่แค่อยู่สาขาเดียวกัน */
export function RelatedContractsCard({ contracts }: { contracts: RelatedContractItem[] }) {
  const CONTRACT_EXPIRY_WINDOW_DAYS = usePolicy().alertWindows.contract;
  if (contracts.length === 0) return null;
  return (
    <Card className="space-y-3 p-5">
      <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold">
        <FileSignature className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> สัญญาที่เกี่ยวข้อง
      </h2>
      <ol className="space-y-2">
        {contracts.map((c) => {
          const expired = c.daysLeft < 0;
          const urgent = !expired && c.daysLeft <= CONTRACT_EXPIRY_WINDOW_DAYS;
          return (
            <li key={c.id} className="rounded-lg border border-border px-3 py-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <Link href={`/contracts/${c.contractNo}`} className="font-mono text-2xs text-primary hover:underline">{c.contractNo}</Link>
                  <p className="font-medium text-foreground">{c.title}</p>
                  <p className="text-muted-foreground">{CONTRACT_KIND_LABEL[c.kind]}{c.vendorLabel ? ` · ${c.vendorLabel}` : ""}</p>
                </div>
                <span className={`shrink-0 whitespace-nowrap text-right tabular-nums ${expired ? "font-semibold text-destructive" : urgent ? "font-semibold text-warm" : "text-muted-foreground"}`}>
                  {expired ? `หมดแล้ว ${Math.abs(c.daysLeft)} วัน` : `หมด ${formatDate(c.endDate)}`}
                </span>
              </div>
              {(c.contactPhone || c.contactEmail) && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {c.contactName && <span className="text-2xs text-muted-foreground">{c.contactName}</span>}
                  {c.contactPhone && (
                    <a href={`tel:${c.contactPhone}`} className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-2xs font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary">
                      <Phone className="h-3 w-3" aria-hidden="true" /> {c.contactPhone}
                    </a>
                  )}
                  {c.contactEmail && (
                    <a href={`mailto:${c.contactEmail}`} className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-2xs font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary">
                      <Mail className="h-3 w-3" aria-hidden="true" /> {c.contactEmail}
                    </a>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
