import type { ReactNode } from "react";
import Link from "next/link";
import { Phone, Mail, Paperclip, Boxes, ExternalLink, Store, CalendarRange, Wallet, Building2, FileSignature, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { FactGrid, Fact } from "@/components/repairs/repair-timeline";
import { formatDate, formatCurrency, cn } from "@/lib/utils";
import { CONTRACT_EXPIRY_WINDOW_DAYS } from "@/lib/utils/alert-throttle";
import { CONTRACT_KIND_LABEL, type ContractKind } from "@/lib/contract-kind";

/**
 * ข้อมูลสัญญาชุดเดียวใช้ทั้ง 2 ที่ — แถวกางได้ของตาราง (compact) และหน้าเต็ม /contracts/[contractNo]
 * (full) — ยกเครื่องโมดูล vendor/contract 2569-09-23 (ก่อนหน้านี้เนื้อในสัญญา 10/17 ฟิลด์อ่านได้แต่
 * ต้องเปิดโหมดแก้ไขเท่านั้น) **ไฟล์เดียว 2 โหมด กันตารางฟิลด์สองชุดหลุด sync กัน**
 */
export type ContractFactsData = {
  contractNo: string; title: string; kind: ContractKind;
  vendorId: number | null; vendorLabel: string | null;
  siteLabel: string | null;
  slaTerms: string | null;
  contactName: string | null; contactPhone: string | null; contactEmail: string | null; contactNote: string | null;
  value: number | null; billingCycle: string | null;
  startDate: string; endDate: string; autoRenew: boolean;
  notes: string | null;
  assetCount: number;
  attachmentCount: number;
  daysLeft: number;
};

const BILLING_LABEL: Record<string, string> = { monthly: "รายเดือน", yearly: "รายปี", "one-time": "จ่ายครั้งเดียว" };

export function ContractStatusBadge({ daysLeft }: { daysLeft: number }) {
  const expired = daysLeft < 0;
  const urgent = !expired && daysLeft <= CONTRACT_EXPIRY_WINDOW_DAYS;
  return (
    <Badge variant={expired ? "lost" : urgent ? "repair" : "active"} className="whitespace-nowrap">
      {expired ? `หมดแล้ว ${Math.abs(daysLeft)} วัน` : urgent ? `เหลือ ${daysLeft} วัน` : "ใช้งานปกติ"}
    </Badge>
  );
}

export function ContractFacts({
  contract, variant, className,
}: {
  contract: ContractFactsData;
  variant: "compact" | "full";
  className?: string;
}) {
  const c = contract;
  const billingLabel = c.billingCycle ? (BILLING_LABEL[c.billingCycle] ?? `${c.billingCycle} (ค่าเดิม)`) : null;

  if (variant === "compact") {
    return (
      <div className={cn("space-y-3 text-sm", className)}>
        <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
          <Fact Icon={Store} label="ผู้ให้บริการ" value={c.vendorLabel ?? "ไม่ระบุผู้ขาย"} />
          <Fact Icon={CalendarRange} label="ช่วงสัญญา" value={<>{formatDate(c.startDate)} – {formatDate(c.endDate)} <ContractStatusBadge daysLeft={c.daysLeft} /></>} />
          <Fact Icon={Wallet} label="มูลค่า / รอบบิล" value={`${formatCurrency(c.value)}${billingLabel ? ` · ${billingLabel}` : ""}`} />
          <Fact
            Icon={Boxes}
            label="เครื่องที่คุ้มครอง / ไฟล์แนบ"
            value={
              <span className="inline-flex items-center gap-3">
                <span className="inline-flex items-center gap-1"><Boxes className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />{c.assetCount} เครื่อง</span>
                <span className="inline-flex items-center gap-1"><Paperclip className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />{c.attachmentCount} ไฟล์</span>
              </span>
            }
          />
        </div>
        {c.slaTerms && (
          <p className="line-clamp-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">SLA: </span>{c.slaTerms}
          </p>
        )}
        <Link
          href={`/contracts/${c.contractNo}`}
          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          เปิดหน้าเต็ม <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  return (
    <div className={cn("space-y-4", className)}>
      <FactGrid cols={3}>
        <Fact Icon={Store} label="ผู้ให้บริการ" value={c.vendorLabel ?? "ไม่ระบุผู้ขาย"} />
        <Fact Icon={FileSignature} label="ประเภทสัญญา" value={CONTRACT_KIND_LABEL[c.kind]} />
        <Fact Icon={Building2} label="สาขา" value={c.siteLabel ?? "ทุกสาขา"} />
        <Fact Icon={CalendarRange} label="ช่วงสัญญา" value={`${formatDate(c.startDate)} – ${formatDate(c.endDate)}`} />
        <Fact Icon={Wallet} label="มูลค่า" value={formatCurrency(c.value)} />
        <Fact Icon={RefreshCw} label="รอบบิล" value={billingLabel ?? "ไม่ระบุ"} />
      </FactGrid>
      <div className="flex flex-wrap items-center gap-2">
        <ContractStatusBadge daysLeft={c.daysLeft} />
        <Badge variant={c.autoRenew ? "active" : "secondary"}>{c.autoRenew ? "ต่ออายุอัตโนมัติ" : "ต้องต่อเอง"}</Badge>
      </div>
      {(c.contactName || c.contactPhone || c.contactEmail) && (
        <div className="rounded-xl border border-border p-3">
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">ผู้ติดต่อของสัญญา</p>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {c.contactName && <span className="text-foreground">{c.contactName}</span>}
            {c.contactPhone && (
              <a href={`tel:${c.contactPhone}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                <Phone className="h-3.5 w-3.5" aria-hidden="true" /> {c.contactPhone}
              </a>
            )}
            {c.contactEmail && (
              <a href={`mailto:${c.contactEmail}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                <Mail className="h-3.5 w-3.5" aria-hidden="true" /> {c.contactEmail}
              </a>
            )}
          </div>
          {c.contactNote && <p className="mt-1 text-xs text-muted-foreground">{c.contactNote}</p>}
        </div>
      )}
      {c.slaTerms && (
        <div className="rounded-xl border border-border p-3">
          <p className="mb-1 text-xs font-medium text-muted-foreground">เงื่อนไข SLA</p>
          <p className="text-sm text-foreground">{c.slaTerms}</p>
        </div>
      )}
      {c.notes && (
        <div className="rounded-xl border border-border p-3">
          <p className="mb-1 text-xs font-medium text-muted-foreground">หมายเหตุ</p>
          <p className="whitespace-pre-wrap text-sm text-foreground">{c.notes}</p>
        </div>
      )}
    </div>
  );
}

/** ใช้ห่อส่วนขยายของหน้าเต็ม (แถบอายุสัญญา/ตารางเครื่อง/ไฟล์แนบ/ประวัติ) ที่ ContractFacts เองไม่ถือ
 *  ข้อมูลพวกนี้ (ต้องมี signed URL / สถานะเครื่องรายตัว ที่ query แยกจาก ContractFactsData) */
export function ContractFactsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-border p-3">
      <h3 className="mb-2 text-xs font-medium text-muted-foreground">{title}</h3>
      {children}
    </div>
  );
}
