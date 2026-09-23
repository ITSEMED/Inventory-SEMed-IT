import Link from "next/link";
import { Phone, Mail, Paperclip, Boxes, ExternalLink, Store, CalendarRange, Wallet, Building2, FileSignature, RefreshCw, UserRound, ClipboardCheck, StickyNote } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { FactGrid, Fact, LongTextCard } from "@/components/repairs/repair-timeline";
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

/** "เหลือ N วัน" / "หมดแล้ว N วัน" เป็นข้อความ (ไม่ใช่ badge) — เป็น <span className="block"> ไม่ใช่ <p>/<div>
 *  เพราะถูกวางใน <p> ของ Fact ได้ (<div>/<p> ซ้อนใน <p> = hydration error — เคยพังแบบนี้กับ Badge ที่นี่) — ใช้ใต้ช่วงวันที่ในตาราง คู่กับ badge สถานะ
 *  ในคอลัมน์สถานะ เดิมตารางแสดง badge ตัวเดียวกันซ้ำ 2 คอลัมน์ในแถวเดียว ("ใช้งานปกติ" สองครั้ง) */
export function DaysLeftText({ daysLeft }: { daysLeft: number }) {
  const expired = daysLeft < 0;
  const urgent = !expired && daysLeft <= CONTRACT_EXPIRY_WINDOW_DAYS;
  return (
    <span className={cn("block text-xs tabular-nums", expired ? "font-medium text-destructive" : urgent ? "font-medium text-warm" : "text-muted-foreground")}>
      {expired ? `หมดแล้ว ${Math.abs(daysLeft)} วัน` : `เหลือ ${daysLeft.toLocaleString("th-TH")} วัน`}
    </span>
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
          <Fact Icon={CalendarRange} label="ช่วงสัญญา" value={<>{formatDate(c.startDate)} – {formatDate(c.endDate)}<DaysLeftText daysLeft={c.daysLeft} /></>} />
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

  // ช่องล่าง 3 ช่อง (ผู้ติดต่อ / SLA / หมายเหตุ) โชว์ครบเสมอแม้ว่าง — เดิมโผล่เฉพาะที่มีค่า ทำให้หน้าแต่ละสัญญา
  // หน้าตาไม่เหมือนกัน (บางฉบับมี 3 กล่อง บางฉบับไม่มีเลย) และวางเรียงลงทีละกล่องเต็มความกว้าง ตอนนี้เป็นกริด
  // 2 คอลัมน์เท่ากัน ผู้ติดต่อ | SLA แล้วหมายเหตุเต็มแถว (2569-09-23)
  return (
    <div className={cn("space-y-2.5", className)}>
      <FactGrid cols={3}>
        <Fact Icon={Store} label="ผู้ให้บริการ" value={c.vendorLabel ?? "ไม่ระบุผู้ขาย"} />
        <Fact Icon={FileSignature} label="ประเภทสัญญา" value={CONTRACT_KIND_LABEL[c.kind]} />
        <Fact Icon={Building2} label="สาขา" value={c.siteLabel ?? "ทุกสาขา"} />
        <Fact Icon={CalendarRange} label="ช่วงสัญญา" value={`${formatDate(c.startDate)} – ${formatDate(c.endDate)}`} />
        <Fact Icon={Wallet} label="มูลค่า" value={formatCurrency(c.value)} />
        <Fact Icon={RefreshCw} label="รอบบิล" value={billingLabel ?? "ไม่ระบุ"} />
      </FactGrid>
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-foreground/[0.02] p-3.5">
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-foreground"><UserRound className="h-3.5 w-3.5 text-muted-foreground" aria-hidden /> ผู้ติดต่อของสัญญา</p>
          {c.contactName || c.contactPhone || c.contactEmail ? (
            <div className="space-y-1.5 text-sm">
              {c.contactName && <p className="text-foreground">{c.contactName}</p>}
              <div className="flex flex-wrap gap-2">
                {c.contactPhone && (
                  <a href={`tel:${c.contactPhone}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border px-2.5 text-primary hover:border-primary/40 md:min-h-8">
                    <Phone className="h-3.5 w-3.5" aria-hidden="true" /> {c.contactPhone}
                  </a>
                )}
                {c.contactEmail && (
                  <a href={`mailto:${c.contactEmail}`} className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-lg border border-border px-2.5 text-primary hover:border-primary/40 md:min-h-8">
                    <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> <span className="truncate">{c.contactEmail}</span>
                  </a>
                )}
              </div>
              {c.contactNote && <p className="text-xs text-muted-foreground">{c.contactNote}</p>}
            </div>
          ) : (
            <p className="text-sm italic text-muted-foreground">ไม่ได้ระบุ — ใช้ผู้ติดต่อของร้าน{c.vendorId != null ? " (ดูหน้าผู้ให้บริการ)" : ""}</p>
          )}
        </div>
        <LongTextCard Icon={ClipboardCheck} title="เงื่อนไข SLA" body={c.slaTerms} emptyText="ไม่ได้ระบุเงื่อนไข SLA" />
        <div className="lg:col-span-2">
          <LongTextCard Icon={StickyNote} title="หมายเหตุ" body={c.notes} emptyText="ไม่มีหมายเหตุ" />
        </div>
      </div>
    </div>
  );
}

/** ป้ายสถานะ + การต่ออายุ — ใช้ในแถวหัวของหน้าเต็ม (เดิมลอยอยู่เดี่ยว ๆ ระหว่างกริดกับแถบอายุสัญญา) */
export function ContractStatusBadges({ daysLeft, autoRenew }: { daysLeft: number; autoRenew: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <ContractStatusBadge daysLeft={daysLeft} />
      <Badge variant={autoRenew ? "active" : "secondary"}>{autoRenew ? "ต่ออายุอัตโนมัติ" : "ต้องต่อเอง"}</Badge>
    </div>
  );
}
