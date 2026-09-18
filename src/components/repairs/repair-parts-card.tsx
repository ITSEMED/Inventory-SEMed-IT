"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Search, Plus, X, Boxes, ShieldCheck, Trash2, Layers } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useConfirm } from "@/components/ui/use-confirm";
import { cn, formatDateTime, formatDate, formatCurrency } from "@/lib/utils";
import { searchStockItems } from "@/lib/actions/lookups";
import { issueStock, deleteStockTransaction } from "@/lib/actions/stock";
import { BuyPartDialog } from "./buy-part-dialog";

type StockOption = { id: number; name: string; sku: string | null; onHand: number; unit: string; unitPrice: number | null; warrantyEnd: string | null };
export type PendingPart = { stockItemId: number; name: string; unit: string; quantity: number; note: string | null; warrantyEnd: string | null; unitPrice: number | null };
export type IssuedPart = { id: number; stockItemName: string; quantity: number; unit: string; note: string | null; createdAt: string; warrantyEnd: string | null; unitPrice: number | null };

/**
 * เลือกอะไหล่ — เปิดมาเห็นรายการหมวด "อะไหล่" (16) ทันทีไม่ต้องพิมพ์ก่อน (กันเบิกผิดของ ดู
 * searchStockItems) พิมพ์กรองต่อได้ในหมวดเดิม ถ้าหาไม่เจอมีปุ่ม "ค้นหาทุกหมวด" แยกให้กดเอง —
 * ไม่ขยายอัตโนมัติเงียบๆ เพราะจะทำให้เผลอเบิกของนอกหมวดโดยไม่รู้ตัว
 */
function PartPicker({ onPick }: { onPick: (item: StockOption) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [allCategories, setAllCategories] = useState(false);
  const [results, setResults] = useState<StockOption[]>([]);
  const [searching, setSearching] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  function runSearch(text: string, wide: boolean) {
    setSearching(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try { setResults(await searchStockItems(text, { allCategories: wide })); } catch { /* */ }
      setSearching(false);
    }, 250);
  }

  // เปิดกล่องครั้งแรก / เปลี่ยนขอบเขตหมวด → โหลดรายการทันที (ไม่ต้องรอพิมพ์)
  useEffect(() => {
    if (open) runSearch(q, allCategories);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, allCategories]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  return (
    <div ref={wrapRef} className="relative space-y-1.5">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q} onFocus={() => setOpen(true)}
          onChange={(e) => { setQ(e.target.value); setOpen(true); runSearch(e.target.value, allCategories); }}
          placeholder={allCategories ? "ค้นหาอะไหล่ทุกหมวด: ชื่อ/รหัส…" : "เลือกจากหมวดอะไหล่ หรือพิมพ์ค้นหา…"}
          aria-label="เลือกอะไหล่" className="pl-8"
        />
      </div>
      {open && (
        <div className="absolute z-20 max-h-52 w-full overflow-y-auto rounded-lg border border-border bg-card shadow-lg" role="listbox">
          {searching && <p className="px-2.5 py-1.5 text-xs text-muted-foreground">กำลังโหลด…</p>}
          {!searching && results.length === 0 && (
            <p className="px-2.5 py-1.5 text-xs text-muted-foreground">
              {allCategories ? "ไม่พบ" : "ไม่พบในหมวดอะไหล่"}
            </p>
          )}
          {results.map((r) => (
            <button
              key={r.id} type="button"
              onClick={() => { onPick(r); setQ(""); setOpen(false); }}
              className="flex w-full items-center justify-between gap-2 border-b border-border px-2.5 py-1.5 text-left text-xs last:border-0 hover:bg-foreground/[0.04]"
            >
              <span className="min-w-0 flex-1 truncate">{r.name} {r.sku && <span className="font-mono text-muted-foreground">({r.sku})</span>}</span>
              <span className="shrink-0 text-2xs tabular-nums text-primary">{formatCurrency(r.unitPrice)}</span>
              <span className="shrink-0 text-2xs text-muted-foreground">คงเหลือ {r.onHand} {r.unit}</span>
            </button>
          ))}
          {!allCategories && (
            <button
              type="button"
              onClick={() => { setAllCategories(true); runSearch(q, true); }}
              className="flex w-full items-center gap-1.5 border-t border-border bg-muted/20 px-2.5 py-1.5 text-left text-2xs font-medium text-primary hover:bg-muted/30"
            >
              <Layers className="h-3 w-3" /> หาไม่เจอ? ค้นหาทุกหมวด
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * เบิกอะไหล่เข้าใบซ่อม — 2 โหมด
 * - "ticket": เบิกตรงเข้าใบซ่อมที่เปิดอยู่แล้ว (เรียก issueStock ทันที)
 * - "pending": ยังไม่มีใบซ่อม (อยู่ในหน้าคำร้องที่ยังไม่แปลง) — สะสมรายการไว้ก่อน ส่งให้ parent ตอนกด "เปิดใบซ่อม"
 *
 * ปุ่ม "ซื้อมาใช้กับใบนี้" (อะไหล่สั่งเฉพาะงาน) มีเฉพาะโหมด "ticket" เพราะต้องมีใบซ่อมจริงให้ผูกก่อน
 */
export function RepairPartsCard(
  props:
    | { mode: "ticket"; ticketId: number; ticketNo: string; issued: IssuedPart[] }
    | { mode: "pending"; pending: PendingPart[]; onPendingChange: (parts: PendingPart[]) => void }
) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [busy, start] = useTransition();
  const [staged, setStaged] = useState<StockOption | null>(null);
  const [qty, setQty] = useState("1");
  const [note, setNote] = useState("");
  const [warrantyEnd, setWarrantyEnd] = useState("");

  // เติมวันหมดประกันล่าสุดที่รับเข้าให้อัตโนมัติ (ยังแก้ไขในช่องได้ตามปกติ) แทนบังคับพิมพ์มือใหม่ทุกครั้ง
  function pick(item: StockOption) { setStaged(item); setQty("1"); setNote(""); setWarrantyEnd(item.warrantyEnd ?? ""); }
  function cancelStaged() { setStaged(null); setQty("1"); setNote(""); setWarrantyEnd(""); }

  function confirmStaged() {
    if (!staged) return;
    const q = Math.max(1, parseInt(qty, 10) || 1);
    if (props.mode === "ticket") {
      start(async () => {
        const r = await issueStock({ stockItemId: staged.id, quantity: q, note: note || null, repairTicketId: props.ticketId, partWarrantyEnd: warrantyEnd || null });
        if (!r.ok) { toast.error(r.error ?? "เบิกอะไหล่ไม่สำเร็จ"); return; }
        toast.success("เบิกอะไหล่แล้ว");
        cancelStaged();
        router.refresh();
      });
    } else {
      props.onPendingChange([...props.pending, { stockItemId: staged.id, name: staged.name, unit: staged.unit, quantity: q, note: note || null, warrantyEnd: warrantyEnd || null, unitPrice: staged.unitPrice }]);
      cancelStaged();
    }
  }

  const partsTotal = props.mode === "ticket"
    ? props.issued.reduce((sum, p) => sum + (p.unitPrice ?? 0) * p.quantity, 0)
    : props.pending.reduce((sum, p) => sum + (p.unitPrice ?? 0) * p.quantity, 0);

  function removePending(idx: number) {
    if (props.mode !== "pending") return;
    props.onPendingChange(props.pending.filter((_, i) => i !== idx));
  }

  async function cancelIssued(p: IssuedPart) {
    const ok = await confirm({
      title: "ยกเลิกรายการเบิกนี้?",
      description: `จะลบรายการเบิก "${p.stockItemName}" ${p.quantity} ${p.unit} ออกจากใบซ่อม และคืนยอด ${p.quantity} ${p.unit} กลับเข้าสต็อก`,
      confirmLabel: "ยกเลิกรายการ",
    });
    if (!ok) return;
    start(async () => {
      const r = await deleteStockTransaction(p.id);
      if (!r.ok) { toast.error(r.error ?? "ยกเลิกไม่สำเร็จ"); return; }
      toast.success("ยกเลิกรายการเบิกแล้ว — คืนยอดเข้าสต็อกเรียบร้อย");
      router.refresh();
    });
  }

  return (
    <div className="space-y-2.5">
      <PartPicker onPick={pick} />

      {props.mode === "ticket" && (
        <div className="flex items-center gap-2 text-2xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          <span>หรือ ของที่เพิ่งสั่งซื้อมาเฉพาะงานนี้</span>
          <span className="h-px flex-1 bg-border" />
        </div>
      )}
      {props.mode === "ticket" && <BuyPartDialog ticketId={props.ticketId} ticketNo={props.ticketNo} />}

      {staged && (
        <div className="space-y-1.5 rounded-lg border border-primary/30 bg-primary/5 p-2.5">
          <div className="flex items-center gap-2 text-xs">
            <span className="min-w-0 flex-1 truncate">{staged.name}</span>
            <Input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} className="h-7 w-16" aria-label="จำนวน" />
            <span className="shrink-0 text-2xs text-muted-foreground">{staged.unit}</span>
            <button onClick={cancelStaged} className="shrink-0 text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
          </div>
          <p className="text-2xs text-muted-foreground">
            {formatCurrency(staged.unitPrice)}/{staged.unit} · รวม <span className="font-medium text-foreground">{formatCurrency((staged.unitPrice ?? 0) * Math.max(1, parseInt(qty, 10) || 1))}</span>
          </p>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="หมายเหตุ (ไม่บังคับ)" className="h-8 text-xs" />
          <div className="grid gap-1">
            <Label className="flex items-center gap-1 text-2xs font-normal text-muted-foreground">
              <ShieldCheck className="h-3 w-3" /> วันหมดประกันอะไหล่ (ไม่บังคับ)
            </Label>
            <Input type="date" value={warrantyEnd} onChange={(e) => setWarrantyEnd(e.target.value)} className="h-8 text-xs" />
          </div>
          <Button size="sm" className="w-full gap-1.5" loading={busy} onClick={confirmStaged}>
            <Plus className="h-3.5 w-3.5" /> {props.mode === "ticket" ? "เบิกอะไหล่" : "เพิ่มในรายการ"}
          </Button>
        </div>
      )}

      {props.mode === "pending" && !staged && (
        <p className="text-2xs text-muted-foreground">เลือกอะไหล่แล้วจะถูกเบิกให้อัตโนมัติตอนกด &ldquo;เปิดใบซ่อม&rdquo; ด้านล่าง</p>
      )}

      {props.mode === "ticket" && (
        props.issued.length === 0 ? (
          <p className="flex items-center gap-1.5 text-2xs text-muted-foreground"><Boxes className="h-3.5 w-3.5" /> ยังไม่มีการเบิกอะไหล่</p>
        ) : (
          <ul className="space-y-1.5">
            {props.issued.map((p) => (
              <li key={p.id} className="rounded-lg border border-border px-2.5 py-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-foreground">{p.stockItemName}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    <span className="tabular-nums text-muted-foreground">{p.quantity} {p.unit}</span>
                    <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-destructive"
                      aria-label={`ยกเลิกรายการเบิก ${p.stockItemName}`} title="ยกเลิกรายการเบิก (คืนยอดเข้าสต็อก)"
                      disabled={busy} onClick={() => cancelIssued(p)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </span>
                </div>
                <p className="mt-0.5 flex items-center justify-between text-2xs text-muted-foreground">
                  <span>{formatDateTime(p.createdAt)}{p.note ? ` · ${p.note}` : ""}</span>
                  <span className="shrink-0 tabular-nums">{formatCurrency(p.unitPrice)}/{p.unit} · <span className="font-medium text-foreground">{formatCurrency((p.unitPrice ?? 0) * p.quantity)}</span></span>
                </p>
                {p.warrantyEnd && (
                  <p className="mt-0.5 flex items-center gap-1 text-2xs text-primary">
                    <ShieldCheck className="h-3 w-3" /> รับประกันถึง {formatDate(p.warrantyEnd)}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )
      )}

      {props.mode === "pending" && props.pending.length > 0 && (
        <ul className="space-y-1.5">
          {props.pending.map((p, i) => (
            <li key={i} className={cn("flex items-center justify-between gap-2 rounded-lg border border-border px-2.5 py-1.5 text-xs")}>
              <span className="min-w-0 truncate">
                {p.name} × {p.quantity} {p.unit}
                <span className="ml-1.5 tabular-nums text-muted-foreground">{formatCurrency((p.unitPrice ?? 0) * p.quantity)}</span>
                {p.warrantyEnd && <span className="ml-1.5 text-2xs text-primary">รับประกันถึง {formatDate(p.warrantyEnd)}</span>}
              </span>
              <button onClick={() => removePending(i)} className="shrink-0 text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}

      {((props.mode === "ticket" && props.issued.length > 0) || (props.mode === "pending" && props.pending.length > 0)) && (
        <p className="flex items-center justify-between border-t border-border pt-2 text-xs font-medium text-foreground">
          <span>รวมค่าอะไหล่ทั้งหมด</span>
          <span className="tabular-nums">{formatCurrency(partsTotal)}</span>
        </p>
      )}
      {confirmDialog}
    </div>
  );
}
