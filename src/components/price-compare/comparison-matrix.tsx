"use client";

import { Fragment } from "react";
import { FileText, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { VAT_MODE_LABEL, formatMoney2, formatQty, formatScore, type LineResult } from "@/lib/price-compare/price-compare.pure";
import type { PcQuote, PriceComparisonDetail } from "@/lib/price-compare-query";
import { QuoteBadges, dateOfKey } from "./quote-bits";

/** ความกว้างคอลัมน์แรก (ปักซ้าย) — แคบลงบนจอเล็กเพื่อให้เห็นร้านได้มากขึ้น: 768px เห็น ~2 ร้าน, 1024px พอดี 4 ร้าน (วัดจากจอจริง) */
const FIRST = "w-[150px] min-w-[150px] max-w-[150px] lg:w-[168px] lg:min-w-[168px] lg:max-w-[168px] xl:w-[240px] xl:min-w-[240px] xl:max-w-[240px]";
/** คอลัมน์ร้าน — กว้างพอสำหรับ "฿999,999.00" ตัวหนา ไม่ตัดบรรทัด */
const COL = "min-w-[132px]";

/**
 * ตารางเทียบราคาสำหรับจอ ≥ sm — เขียน <table> เองโดยตั้งใจ (ไม่ใช้ DataTable): ต้องมีแถวสรุปยอดคนละชนิดกับแถวรายการ,
 * หัวคอลัมน์ต่อร้านที่มีปุ่ม, และปักคอลัมน์แรก (DESIGN.md §5 อนุญาตเมื่อมี tfoot/colSpan/sticky) อยู่ใน overflow-x-auto เสมอ
 * - ปักเฉพาะคอลัมน์แรก **พื้นทึบ** (ถ้าโปร่งแสง เนื้อหาที่เลื่อนมาจะทะลุให้เห็น) · ไม่ปักหัวแถวแนวตั้ง
 *   (หัวตารางปักบน viewport ไม่ได้เมื่ออยู่ใน overflow-x-auto — ดู projects-gantt-client.tsx)
 * - อันดับ/ถูกสุด/ไม่ครบ เป็นข้อความเสมอ ไม่สื่อด้วยสีอย่างเดียว · เลขเทียบกันใช้ tabular-nums ชิดขวา
 */
export function ComparisonMatrix({ data, onEdit, onDelete }: {
  data: PriceComparisonDetail;
  onEdit: (quoteId: number) => void;
  onDelete: (q: PcQuote) => void;
}) {
  const { items, quotes, result, weights, locked, selectedQuoteId } = data;
  const n = quotes.length;
  const rOf = (id: number) => result.quotes.find((r) => r.quoteId === id);
  const lineOf = (qid: number, itemId: number): LineResult | undefined => rOf(qid)?.lines.find((l) => l.itemId === itemId);

  const tone = (qid: number) => (qid === selectedQuoteId ? "bg-primary/[0.05]" : "");
  const th = FIRST + " sticky left-0 z-10 border-b border-r border-border bg-card px-3 py-2.5 text-left align-top text-xs font-medium text-muted-foreground";
  const td = "border-b border-border px-3 py-2.5 text-right align-top tabular-nums";

  /** แถวหัวกลุ่ม — เซลล์แรกปักซ้ายเพื่อให้ชื่อกลุ่มไม่หายตอนเลื่อน ที่เหลือเป็นพื้นเดียวกัน */
  const group = (label: string) => (
    <tr>
      <th scope="rowgroup" className={cn(FIRST, "sticky left-0 z-10 border-b border-r border-border bg-muted px-3 py-1.5 text-left text-2xs font-semibold uppercase tracking-wider text-muted-foreground")}>{label}</th>
      <td colSpan={n} className="border-b border-border bg-muted" />
    </tr>
  );

  const dash = <span className="text-muted-foreground">—</span>;

  return (
    <div className="hidden overflow-x-auto rounded-xl border border-border sm:block">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <caption className="sr-only">ตารางเปรียบเทียบราคา {data.compareNo} แถวคือรายการและเงื่อนไข คอลัมน์คือร้านที่เสนอราคา</caption>
        <thead>
          <tr>
            <th scope="col" className={cn(FIRST, "sticky left-0 z-20 border-b border-r border-border bg-card px-3 py-3 text-left align-bottom text-xs font-semibold text-muted-foreground")}>รายการ</th>
            {quotes.map((q) => (
              <th key={q.id} scope="col" className={cn(COL, "border-b border-border px-3 py-3 text-right align-top font-normal", tone(q.id))}>
                <div className="flex min-w-0 flex-col items-end gap-1.5">
                  {/* ชื่อร้านคือข้อมูลหลักของคอลัมน์ — ตัดบรรทัดได้ 2 บรรทัด ไม่ตัดท้ายเป็น … ในบรรทัดเดียว (เคยเห็นแค่ "ร้าน …" ทุกคอลัมน์) */}
                  <span className="line-clamp-2 break-words text-sm font-semibold text-foreground" title={q.vendorName}>{q.vendorName}</span>
                  <div className="flex flex-wrap justify-end gap-1"><QuoteBadges q={q} r={rOf(q.id)} selected={q.id === selectedQuoteId} /></div>
                  {!locked && (
                    <div className="flex items-center gap-1">
                      <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={() => onEdit(q.id)}>แก้ไข</Button>
                      <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-destructive" aria-label={`ลบใบเสนอราคา ${q.vendorName}`} onClick={() => onDelete(q)}>
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  )}
                </div>
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {group("รายการและราคาต่อหน่วย")}
          {items.map((it, i) => (
            <tr key={it.id}>
              <th scope="row" className={th}>
                <span className="block break-words text-sm font-medium text-foreground">{i + 1}. {it.description}</span>
                <span className="block text-xs font-normal tabular-nums text-muted-foreground">
                  {formatQty(it.quantity)} {it.unit ?? ""}
                  {it.refUnitPrice != null && ` · เคยซื้อ ${formatMoney2(it.refUnitPrice)}`}
                </span>
                {it.refNote && <span className="block break-words text-2xs font-normal text-muted-foreground">{it.refNote}</span>}
              </th>
              {quotes.map((q) => {
                const l = lineOf(q.id, it.id);
                const model = q.lines.find((x) => x.itemId === it.id)?.offeredModel;
                return (
                  <td key={q.id} className={cn(td, tone(q.id))}>
                    {l?.state === "priced" && (
                      <>
                        <span className={cn("block", l.cheapest && "font-semibold text-foreground")}>{formatMoney2(l.unitPrice)}</span>
                        {l.cheapest && <span className="block text-2xs font-medium text-primary">ถูกสุด</span>}
                        <span className="block text-2xs text-muted-foreground">รวม {formatMoney2(l.lineTotal)}</span>
                        {l.refDeltaPct != null && (
                          <span className="block text-2xs text-muted-foreground">{l.refDeltaPct >= 0 ? "+" : ""}{l.refDeltaPct.toFixed(1)}% จากราคาเดิม</span>
                        )}
                      </>
                    )}
                    {l?.state === "notOffered" && <span className="text-xs text-muted-foreground">ไม่เสนอ</span>}
                    {(!l || l.state === "missing") && <span className="text-xs text-warm">ยังไม่กรอก</span>}
                    {model && <span className="mt-0.5 block break-words text-2xs text-muted-foreground" title={model}>{model}</span>}
                  </td>
                );
              })}
            </tr>
          ))}

          {group("สรุปยอด")}
          {([
            ["ส่วนลด", (r: NonNullable<ReturnType<typeof rOf>>) => (r.money.discount > 0 ? `-${formatMoney2(r.money.discount)}` : null)],
            ["ค่าใช้จ่ายอื่น (ค่าส่ง/ติดตั้ง)", (r: NonNullable<ReturnType<typeof rOf>>) => (r.money.otherCharges > 0 ? formatMoney2(r.money.otherCharges) : null)],
          ] as const).map(([label, f]) => (
            <tr key={label}>
              <th scope="row" className={th}>{label}</th>
              {quotes.map((q) => { const r = rOf(q.id); const v = r ? f(r) : null; return <td key={q.id} className={cn(td, tone(q.id))}>{v ?? dash}</td>; })}
            </tr>
          ))}
          <tr>
            <th scope="row" className={th}>VAT</th>
            {quotes.map((q) => {
              const r = rOf(q.id);
              return (
                <td key={q.id} className={cn(td, tone(q.id))}>
                  {q.vatMode === "none" ? <span className="text-xs text-muted-foreground">ไม่จด VAT</span> : (
                    <>
                      {r ? formatMoney2(r.money.vat) : dash}
                      <span className="block text-2xs text-muted-foreground">{q.vatMode === "inclusive" ? `รวมในราคาแล้ว (${q.vatRate}%)` : `เพิ่ม ${q.vatRate}%`}</span>
                    </>
                  )}
                </td>
              );
            })}
          </tr>
          <tr>
            <th scope="row" className={cn(th, "font-semibold text-foreground")}>ยอดสุทธิ (รวม VAT)</th>
            {quotes.map((q) => {
              const r = rOf(q.id);
              return (
                <td key={q.id} className={cn(td, "font-semibold text-foreground", tone(q.id))}>
                  {r?.rankable ? (
                    <>
                      ฿{formatMoney2(r.money.net)}
                      {r.money.overridden && <span className="block text-2xs font-normal text-muted-foreground">ตามใบเสนอราคา</span>}
                    </>
                  ) : (
                    <span className="text-xs font-normal text-muted-foreground">{r?.invalidReason ?? "ยังไม่ครบ จึงไม่รวมยอด"}</span>
                  )}
                </td>
              );
            })}
          </tr>

          {group("เงื่อนไข")}
          {([
            ["ระยะส่งมอบ", (q: PcQuote) => (q.deliveryDays != null ? `${q.deliveryDays} วัน` : null)],
            ["รับประกัน", (q: PcQuote) => (q.warrantyMonths != null ? `${q.warrantyMonths} เดือน` : null)],
            ["เงื่อนไขชำระเงิน", (q: PcQuote) => q.paymentTerms],
            ["แบบ VAT ของใบเสนอราคา", (q: PcQuote) => VAT_MODE_LABEL[q.vatMode]],
            ["เลขที่/วันที่ใบเสนอราคา", (q: PcQuote) => [q.quoteNo, q.quoteDateKey ? dateOfKey(q.quoteDateKey) : null].filter(Boolean).join(" · ") || null],
            ["ยืนราคาถึง", (q: PcQuote) => (q.validUntilKey ? `${dateOfKey(q.validUntilKey)}${q.expired ? " (หมดอายุ)" : ""}` : null)],
          ] as const).map(([label, f]) => (
            <tr key={label}>
              <th scope="row" className={th}>{label}</th>
              {quotes.map((q) => { const v = f(q); return <td key={q.id} className={cn(td, "break-words tabular-nums", tone(q.id))}>{v ?? <span className="text-xs text-muted-foreground">ไม่ระบุ</span>}</td>; })}
            </tr>
          ))}
          <tr>
            <th scope="row" className={th}>ไฟล์ใบเสนอราคา</th>
            {quotes.map((q) => (
              <td key={q.id} className={cn(td, tone(q.id))}>
                {q.attachments.length === 0 ? dash : (
                  <ul className="space-y-1">
                    {q.attachments.map((a) => (
                      <li key={a.id}>
                        <a href={a.url ?? undefined} target="_blank" rel="noopener noreferrer" className="ml-auto flex min-w-0 max-w-full items-center justify-end gap-1 text-xs text-primary underline-offset-4 hover:underline">
                          <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="min-w-0 truncate">{a.fileName ?? "ไฟล์แนบ"}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </td>
            ))}
          </tr>

          {group("คะแนน (0–100 ต่อเกณฑ์ × น้ำหนัก)")}
          {([
            ["price", "ราคา", weights.price],
            ["delivery", "ส่งมอบ", weights.delivery],
            ["warranty", "รับประกัน", weights.warranty],
            ["quality", "คุณภาพ", weights.quality],
          ] as const).map(([k, label, w]) => (
            <tr key={k}>
              <th scope="row" className={th}>{label} ({w}%)</th>
              {quotes.map((q) => {
                const r = rOf(q.id);
                return <td key={q.id} className={cn(td, tone(q.id))}>{r?.scores ? formatScore(r.scores[k]) : dash}</td>;
              })}
            </tr>
          ))}
          <tr>
            <th scope="row" className={cn(th, "font-semibold text-foreground")}>คะแนนรวม</th>
            {quotes.map((q) => {
              const r = rOf(q.id);
              return (
                <td key={q.id} className={cn(td, "font-semibold text-foreground", tone(q.id))}>
                  {r?.total != null ? formatScore(r.total) : dash}
                  {r && r.flags.length > 0 && (
                    <Fragment>
                      {r.flags.map((f) => <span key={f} className="block text-2xs font-normal text-warm">{f}</span>)}
                    </Fragment>
                  )}
                </td>
              );
            })}
          </tr>
          <tr>
            <th scope="row" className={cn(th, "border-b-0 font-semibold text-foreground")}>อันดับ</th>
            {quotes.map((q) => {
              const r = rOf(q.id);
              return (
                <td key={q.id} className={cn(td, "border-b-0 font-semibold text-foreground", tone(q.id))}>
                  {r?.rank != null ? `อันดับ ${r.rank}` : <span className="text-xs font-normal text-muted-foreground">ไม่จัดอันดับ</span>}
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
