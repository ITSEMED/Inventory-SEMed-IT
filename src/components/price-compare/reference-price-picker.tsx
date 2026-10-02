"use client";

import { useState, useTransition } from "react";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { searchReferencePrices, type RefPriceHit } from "@/lib/actions/price-compare";
import { formatMoney2 } from "@/lib/price-compare/price-compare.pure";
import { formatDate } from "@/lib/utils";

/**
 * ค้น "ราคาที่เคยซื้อ" จากประวัติจริง (รับเข้าคลัง + ทะเบียนอุปกรณ์) แล้วให้เลือกเติมลงรายการ — แผงขยายใต้แถวรายการ
 * (ไม่ใช้ popover/ไดอะล็อกซ้อน: ซ้อนในไดอะล็อกรายการแล้วเลื่อน/โฟกัสเพี้ยนบนมือถือ)
 * ค้นเมื่อกดปุ่มหรือ Enter เท่านั้น (ไม่ค้นระหว่างพิมพ์) · Enter ต้อง preventDefault ไม่งั้นส่งฟอร์มของไดอะล็อกรายการทั้งใบ
 */
export function ReferencePricePicker({ initialQuery, onPick, idPrefix }: {
  initialQuery: string;
  onPick: (hit: RefPriceHit) => void;
  /** ต้องไม่ซ้ำกันระหว่างแถว (ใช้ทำ id ของช่องค้น) */
  idPrefix: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(initialQuery);
  const [hits, setHits] = useState<RefPriceHit[] | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function search() {
    const t = q.trim();
    if (t.length < 2) { setError("พิมพ์ชื่อสินค้า/ยี่ห้ออย่างน้อย 2 ตัวอักษร"); return; }
    setError("");
    start(async () => {
      try { setHits(await searchReferencePrices(t)); }
      catch { setError("ค้นหาไม่สำเร็จ ลองใหม่อีกครั้ง"); }
    });
  }

  if (!open) {
    return (
      <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-xs" onClick={() => { setOpen(true); if (!q.trim()) setQ(initialQuery); }}>
        <Search className="h-3.5 w-3.5" aria-hidden="true" /> ค้นราคาที่เคยซื้อ
      </Button>
    );
  }

  return (
    <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Field id={`f-${idPrefix}-q`} label="ค้นราคาที่เคยซื้อ" error={error}>
            <Input
              value={q} placeholder="ชื่อสินค้า / ยี่ห้อ / รุ่น…"
              onChange={(e) => { setQ(e.target.value); setError(""); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); search(); } }}
            />
          </Field>
        </div>
        <Button type="button" variant="outline" size="sm" loading={pending} onClick={search}>ค้นหา</Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>ปิด</Button>
      </div>

      {hits && hits.length === 0 && <p className="text-xs text-muted-foreground">ไม่พบประวัติการซื้อที่ตรงกับ &quot;{q.trim()}&quot; — กรอกราคาเองได้</p>}
      {hits && hits.length > 0 && (
        <ul className="max-h-56 space-y-1.5 overflow-y-auto">
          {hits.map((h, i) => (
            <li key={`${h.source}-${i}`}>
              <button
                type="button"
                onClick={() => { onPick(h); setOpen(false); }}
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 text-left text-xs transition-colors hover:border-primary/40 hover:bg-primary/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium text-foreground">{h.label}</span>
                  <span className="block truncate text-muted-foreground">
                    {[h.dateKey ? formatDate(new Date(`${h.dateKey}T00:00:00.000Z`)) : null, h.vendorName ? `ร้าน ${h.vendorName}` : null].filter(Boolean).join(" · ") || "ไม่มีวันที่/ร้าน"}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className="tabular-nums text-sm font-semibold text-foreground">{formatMoney2(h.unitPrice)}</span>
                  <Badge variant="secondary">{h.source === "stock" ? "คลัง" : "ทะเบียนอุปกรณ์"}</Badge>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-2xs text-muted-foreground">ราคาจากประวัติไม่ระบุว่ารวม VAT หรือไม่ — ตรวจและแก้ก่อนใช้ ใบพิมพ์จะมีหมายเหตุกำกับ</p>
    </div>
  );
}
