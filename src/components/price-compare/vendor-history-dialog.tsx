"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { NX_DIALOG } from "@/components/design/design-actions";
import { VAT_MODE_LABEL, formatMoney2 } from "@/lib/price-compare/price-compare.pure";
import { filterHistory, type QuoteHistoryLine } from "@/lib/price-compare/price-compare-view.pure";
import { dateOfKey } from "./nx-pc-bits";

/** ข้อความเดียวกันทั้งใต้ช่องราคาและในหน้าต่างประวัติ — ราคาต้องกำกับแบบ VAT ของใบนั้นเสมอ */
export const historySource = (l: QuoteHistoryLine): string => `${VAT_MODE_LABEL[l.vatMode]} · ${l.compareNo} · ${dateOfKey(l.dateKey)}`;

/**
 * ทุกรายการที่ร้านนี้เคยเสนอในใบเปรียบเทียบอื่น (ไม่นับใบในถังขยะ) — เปิดซ้อนบนหน้าต่างใบเสนอราคา อ่านอย่างเดียว
 * ใช้เมื่อชื่อรายการในใบนี้พิมพ์ไม่ตรงกับใบเก่า จึงไม่มีราคาเดิมขึ้นใต้ช่องราคา
 */
export function VendorHistoryDialog({ vendorName, lines, onClose }: { vendorName: string; lines: QuoteHistoryLine[]; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => filterHistory(lines, query), [lines, query]);

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className={`${NX_DIALOG} sm:max-w-xl`}>
        <DialogHeader>
          <DialogTitle>ประวัติราคาของ {vendorName}</DialogTitle>
          <DialogDescription>ทุกรายการที่ร้านนี้เคยเสนอในใบเปรียบเทียบอื่น {lines.length} รายการ ไม่นับใบในถังขยะ</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field id="f-history-q" label="ค้นหารายการ">
            <Input type="search" value={query} autoComplete="off" placeholder="พิมพ์บางส่วนของชื่อรายการ" onChange={(e) => setQuery(e.target.value)} />
          </Field>
          {shown.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">ไม่พบรายการที่ตรงกับคำค้น</p>
          ) : (
            <ul className="divide-y divide-border">
              {shown.map((l, i) => (
                <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 py-2.5 text-sm">
                  <span className="min-w-0 break-words font-medium text-foreground">{l.description}</span>
                  <span className="whitespace-nowrap tabular-nums text-foreground">฿{formatMoney2(l.unitPrice)}{l.unit ? ` / ${l.unit}` : ""}</span>
                  <span className="col-span-2 text-xs text-muted-foreground">{historySource(l)}</span>
                </li>
              ))}
            </ul>
          )}
          <DialogFooter className="mt-1">
            <Button type="button" variant="ghost" onClick={onClose}>ปิด</Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
