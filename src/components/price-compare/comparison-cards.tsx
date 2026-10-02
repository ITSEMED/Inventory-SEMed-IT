"use client";

import { FileText, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { VAT_MODE_LABEL, formatMoney2, formatQty, formatScore } from "@/lib/price-compare/price-compare.pure";
import type { PcQuote, PriceComparisonDetail } from "@/lib/price-compare-query";
import { QuoteBadges, dateOfKey } from "./quote-bits";

/**
 * มุมมองมือถือ (< sm) — การ์ดต่อร้านเรียงตามอันดับ แทนตารางกว้างที่ต้องเลื่อนข้างบนจอ 360px
 * การ์ดต้องยังเทียบกันได้ (ไม่ใช่แค่ข้อมูลของร้านเดียว): อันดับ + ยอดสุทธิ + ส่วนต่างจากร้านที่ถูกสุด +
 * ป้าย "ถูกสุด" รายรายการ · สลับกับตารางด้วย CSS (sm:hidden / hidden sm:block) ไม่ใช้ useState(window) กัน hydration เพี้ยน
 */
export function ComparisonCards({ data, onEdit, onDelete }: {
  data: PriceComparisonDetail;
  onEdit: (quoteId: number) => void;
  onDelete: (q: PcQuote) => void;
}) {
  const { items, quotes, result, weights, locked, selectedQuoteId } = data;
  const rOf = (id: number) => result.quotes.find((r) => r.quoteId === id);
  const ranked = result.quotes.filter((r) => r.rankable);
  const minNet = ranked.length > 0 ? Math.min(...ranked.map((r) => r.money.net)) : null;

  // เรียงอันดับ 1 ขึ้นก่อน ร้านที่ไม่มีอันดับไว้ท้ายตามลำดับที่กรอก
  const ordered = [...quotes].sort((a, b) => (rOf(a.id)?.rank ?? 999) - (rOf(b.id)?.rank ?? 999) || a.sortOrder - b.sortOrder);

  return (
    <div className="space-y-3 sm:hidden">
      {ordered.map((q) => {
        const r = rOf(q.id);
        const selected = q.id === selectedQuoteId;
        const gap = r?.rankable && minNet != null ? r.money.net - minNet : null;
        return (
          <article key={q.id} className={cn("space-y-3 rounded-xl border p-3", selected ? "border-primary/50 bg-primary/[0.05]" : "border-border bg-card")} aria-label={`ใบเสนอราคา ${q.vendorName}`}>
            <header className="space-y-1.5">
              <h3 className="break-words text-sm font-semibold text-foreground">{q.vendorName}</h3>
              <div className="flex flex-wrap gap-1"><QuoteBadges q={q} r={r} selected={selected} /></div>
            </header>

            <div>
              {r?.rankable ? (
                <>
                  <p className="text-xl font-semibold tabular-nums text-foreground">฿{formatMoney2(r.money.net)}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {r.money.overridden ? "ยอดสุทธิตามใบเสนอราคา · " : "ยอดสุทธิรวม VAT · "}
                    {gap == null || ranked.length < 2 ? "" : gap === 0 ? "ยอดต่ำสุด" : `สูงกว่าร้านที่ถูกสุด ฿${formatMoney2(gap)} (+${((gap / (minNet as number)) * 100).toFixed(1)}%)`}
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">{r?.invalidReason ?? "ยังกรอกไม่ครบ จึงไม่รวมยอดและไม่จัดอันดับ"}</p>
              )}
            </div>

            {r?.scores && (
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs tabular-nums">
                {([["ราคา", weights.price, r.scores.price], ["ส่งมอบ", weights.delivery, r.scores.delivery], ["รับประกัน", weights.warranty, r.scores.warranty], ["คุณภาพ", weights.quality, r.scores.quality]] as const).map(([label, w, v]) => (
                  <div key={label} className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">{label} ({w}%)</dt>
                    <dd className="text-foreground">{formatScore(v)}</dd>
                  </div>
                ))}
                <div className="col-span-2 flex justify-between gap-2 border-t border-border pt-1 text-sm font-semibold">
                  <dt>คะแนนรวม</dt><dd>{formatScore(r.total)}</dd>
                </div>
              </dl>
            )}
            {r && r.flags.length > 0 && <p className="text-2xs text-warm">{r.flags.join(" · ")}</p>}

            <details className="group rounded-lg border border-border">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-xs font-medium text-foreground">
                ราคารายการ ({items.length}) <span className="text-muted-foreground group-open:hidden">ดู</span><span className="hidden text-muted-foreground group-open:inline">ซ่อน</span>
              </summary>
              <ul className="space-y-2 border-t border-border p-3">
                {items.map((it, i) => {
                  const l = r?.lines.find((x) => x.itemId === it.id);
                  const model = q.lines.find((x) => x.itemId === it.id)?.offeredModel;
                  return (
                    <li key={it.id} className="flex items-start justify-between gap-3 text-xs">
                      <span className="min-w-0">
                        <span className="block break-words text-foreground">{i + 1}. {it.description}</span>
                        <span className="block tabular-nums text-muted-foreground">{formatQty(it.quantity)} {it.unit ?? ""}</span>
                        {model && <span className="block break-words text-muted-foreground">{model}</span>}
                      </span>
                      <span className="shrink-0 text-right tabular-nums">
                        {l?.state === "priced" && (
                          <>
                            <span className={cn("block text-foreground", l.cheapest && "font-semibold")}>{formatMoney2(l.unitPrice)}</span>
                            {l.cheapest && <span className="block font-medium text-primary">ถูกสุด</span>}
                            <span className="block text-muted-foreground">รวม {formatMoney2(l.lineTotal)}</span>
                          </>
                        )}
                        {l?.state === "notOffered" && <span className="text-muted-foreground">ไม่เสนอ</span>}
                        {(!l || l.state === "missing") && <span className="text-warm">ยังไม่กรอก</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </details>

            <dl className="space-y-1 text-xs">
              {([
                ["ระยะส่งมอบ", q.deliveryDays != null ? `${q.deliveryDays} วัน` : "ไม่ระบุ"],
                ["รับประกัน", q.warrantyMonths != null ? `${q.warrantyMonths} เดือน` : "ไม่ระบุ"],
                ["เงื่อนไขชำระ", q.paymentTerms ?? "ไม่ระบุ"],
                ["แบบ VAT", VAT_MODE_LABEL[q.vatMode]],
                ["ยืนราคาถึง", q.validUntilKey ? `${dateOfKey(q.validUntilKey)}${q.expired ? " (หมดอายุ)" : ""}` : "ไม่ระบุ"],
              ] as const).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3"><dt className="shrink-0 text-muted-foreground">{k}</dt><dd className="min-w-0 break-words text-right text-foreground">{v}</dd></div>
              ))}
            </dl>

            {q.attachments.length > 0 && (
              <ul className="space-y-1">
                {q.attachments.map((a) => (
                  <li key={a.id}>
                    <a href={a.url ?? undefined} target="_blank" rel="noopener noreferrer" className="flex min-h-11 min-w-0 items-center gap-1.5 text-xs text-primary underline-offset-4 hover:underline">
                      <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 truncate">{a.fileName ?? "ไฟล์แนบ"}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}

            {!locked && (
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="flex-1" onClick={() => onEdit(q.id)}>แก้ไข</Button>
                <Button type="button" variant="ghost" className="text-destructive" aria-label={`ลบใบเสนอราคา ${q.vendorName}`} onClick={() => onDelete(q)}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
