"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, PackageOpen, PackageCheck, Ban, Truck, Hand, Pencil, XCircle } from "lucide-react";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { ProcIssueEvent } from "@/lib/queries/procurement-request-row";
import {
  PROC_ITEM_TH, ITEM_STATUS_CLASS, PENDING_REASON_TH,
  isPartiallyIssued, outstandingQty, pendingReason, outstandingSummary, isDropped,
  type ItemStatus, type PendingReason,
} from "@/lib/procurement";

export type PanelItem = {
  id: number; lineNo: number; itemDescription: string; quantity: number;
  /** จ่ายไปแล้วกี่ชิ้น — ขอ 2 จ่าย 1 เป็นเรื่องปกติ */
  issuedQty: number;
  status: ItemStatus; createdAssetLabel: string | null;
  /** ยี่ห้อ/รุ่น/ราคา/หน่วย จากรายการคลังที่ผูกไว้ (ถ้าเลือกจากคลัง — direct_asset ไม่ผ่านคลังจึงเป็น null ทั้งชุด) */
  brand: string | null; model: string | null; unitPrice: number | null; unit: string | null;
  /** "04 · อุปกรณ์เสริม" ฯลฯ — มีค่า = ครุภัณฑ์ (มีหมวด asset), ไม่มีค่า = สิ้นเปลืองจากคลังธรรมดา */
  categoryLabel: string | null;
  /** ชื่อบริษัทที่เบิกให้ — มีเฉพาะรายการที่จ่ายด้วยโหมด "เบิกให้บริษัท" */
  companyName: string | null;
  /** ประวัติการจ่ายรายครั้ง — ว่างถ้ายังไม่เคยจ่าย (ดู "Issue event" ใน CONTEXT.md) */
  issues: ProcIssueEvent[];
  /** เหตุผลที่ไม่อนุมัติ/ตัดออก */
  resolutionNote: string | null;
};

type Handlers = {
  requestClosed: boolean;
  onIssue: (it: PanelItem) => void;
  onAwaitStock: (it: PanelItem) => void;
  onCancelItem: (it: PanelItem) => void;
  /** ไม่อนุมัติ — การตัดสินของ IT (ผู้ขอเห็นเหตุผล) ต่างจาก "ตัดออก" ที่ใช้เอาส่วนที่เหลือออก */
  onRejectItem: (it: PanelItem) => void;
  onEdit: (it: PanelItem) => void;
};

/**
 * รายการในคำขอ — จัดกลุ่มตาม "ต้องทำอะไรต่อ" ไม่ใช่เรียงตามเลขบรรทัด
 *
 * ใบที่มี 10 รายการแล้วจ่ายไปครึ่งหนึ่ง เดิมต้องไล่อ่านทีละการ์ดเพื่อหาว่าเหลือตัวไหน
 * ตอนนี้ของค้างอยู่บนสุดและกางไว้เสมอ ส่วนที่จบแล้วยุบเก็บ — เลขบรรทัดยังอยู่บนการ์ดเพื่ออ้างอิงกับใบกระดาษ
 */
export function RequestItemsPanel({ items, requestClosed, onIssue, onAwaitStock, onCancelItem, onRejectItem, onEdit }: {
  items: PanelItem[];
} & Handlers) {
  const h = { requestClosed, onIssue, onAwaitStock, onCancelItem, onRejectItem, onEdit };

  const outstanding = items.filter((i) => outstandingQty(i) > 0);
  const issued = items.filter((i) => !isDropped(i.status) && outstandingQty(i) === 0);
  const cancelled = items.filter((i) => isDropped(i.status));

  // ค้างเพราะ "ของมีแล้วรอ IT กด" กับ "รอร้านส่ง" เป็นคนละงานคนละคน จึงแยกหัวข้อย่อย
  const ready = outstanding.filter((i) => pendingReason(i) === "ready");
  const awaiting = outstanding.filter((i) => pendingReason(i) === "awaiting_stock");
  const sum = outstandingSummary(items);

  return (
    <div className="space-y-3">
      {outstanding.length > 0 && (
        <section className="rounded-xl border border-warm/30 bg-warm/[0.05] p-2.5">
          <h3 className="mb-2 flex flex-wrap items-center gap-2 px-0.5 text-xs font-semibold text-warm">
            <PackageOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
            ค้างจ่าย {sum.qty} ชิ้น
            <span className="font-normal text-muted-foreground">({outstanding.length} รายการ)</span>
          </h3>
          <div className="space-y-2.5">
            <SubGroup reason="ready" items={ready} icon={<Hand className="h-3.5 w-3.5" aria-hidden="true" />} {...h} />
            <SubGroup reason="awaiting_stock" items={awaiting} icon={<Truck className="h-3.5 w-3.5" aria-hidden="true" />} {...h} />
          </div>
        </section>
      )}

      {/* กางไว้ตั้งแต่แรก (2569-09-21) — ของที่จ่ายไปแล้วคือสิ่งที่คนเปิดใบนี้ย้อนมาดูบ่อยที่สุด
          (ใครได้อะไรไปบ้าง/เลขครุภัณฑ์ที่ออกให้) การต้องกดเปิดทุกครั้งทำให้ข้อมูลนี้เหมือนถูกซ่อน
          ส่วน "ไม่อนุมัติ/ตัดออก" ยังยุบไว้เหมือนเดิม — เป็นของที่ไม่ได้จ่ายและไม่มีใครต้องตามต่อ */}
      <Collapsible
        title="จ่ายแล้ว"
        count={issued.length}
        defaultOpen
        icon={<PackageCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
      >
        <div className="space-y-1.5">{issued.map((it) => <ItemCard key={it.id} it={it} {...h} />)}</div>
      </Collapsible>

      <Collapsible
        title="ไม่อนุมัติ / ตัดออก"
        count={cancelled.length}
        icon={<Ban className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
      >
        <div className="space-y-1.5">{cancelled.map((it) => <ItemCard key={it.id} it={it} {...h} />)}</div>
      </Collapsible>

      {items.length === 0 && <p className="px-1 text-xs text-muted-foreground">ใบนี้ยังไม่มีรายการ</p>}
    </div>
  );
}

/** หัวข้อย่อยในกลุ่มค้างจ่าย — ไม่แสดงถ้าไม่มีของในสาเหตุนั้น */
function SubGroup({ reason, items, icon, ...h }: { reason: PendingReason; items: PanelItem[]; icon: ReactNode } & Handlers) {
  if (items.length === 0) return null;
  const qty = items.reduce((n, i) => n + outstandingQty(i), 0);
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-1.5 px-0.5 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
        {icon}
        {PENDING_REASON_TH[reason]} · {qty} ชิ้น
        {reason === "awaiting_stock" && (
          <span className="font-normal normal-case tracking-normal opacity-80">
            — ของหมด รอรับเข้าคลัง · <Link href="/stock?tab=reorder" className="text-primary underline-offset-2 hover:underline">ดูยอดที่ต้องสั่ง (เขียน PR)</Link>
          </span>
        )}
      </p>
      <div className="space-y-1.5">{items.map((it) => <ItemCard key={it.id} it={it} {...h} />)}</div>
    </div>
  );
}

/** กล่องยุบได้ — กลุ่มที่จบแล้วไม่ควรกินพื้นที่ แต่ต้องยังเข้าถึงได้ */
function Collapsible({ title, count, icon, children, defaultOpen = false }: { title: string; count: number; icon: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  if (count === 0) return null;
  return (
    <section className="rounded-xl border border-border">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-foreground/[0.03]"
      >
        {icon}
        {title}
        <span className="rounded-full bg-muted px-1.5 text-2xs tabular-nums text-muted-foreground">{count}</span>
        <ChevronDown className={cn("ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && <div className="border-t border-border p-2.5">{children}</div>}
    </section>
  );
}

/**
 * ประวัติการจ่ายของรายการหนึ่ง — บรรทัดละครั้ง (ดู "Issue event" ใน CONTEXT.md)
 * ใบที่จ่ายรวดเดียว (ส่วนใหญ่) จึงเห็นบรรทัดเดียว ส่วนใบที่ทยอยจ่ายเห็นครบทุกรอบว่าใครจ่ายวันไหน
 */
function IssueLog({ issues, fallbackUnitPrice }: { issues: ProcIssueEvent[]; fallbackUnitPrice: number | null }) {
  if (issues.length === 0) return null;
  // ราคา ณ ครั้งที่จ่ายก่อนเสมอ ตกไปใช้ราคาปัจจุบันของคลังเฉพาะรายการเก่าที่ไม่ได้บันทึกไว้
  // (ดู CONTEXT.md "Price at issue vs current stock price") — คิดทีละครั้งแล้วบวกกัน ไม่ใช่
  // ราคาเดียว × จำนวนรวม เพราะของต่างล็อตราคาต่างกันได้
  const priced = issues.map((ev) => ({ ev, price: ev.unitPrice ?? fallbackUnitPrice }));
  const total = priced.reduce((sum, { ev, price }) => (price != null ? sum + price * ev.quantity : sum), 0);
  const hasTotal = priced.some(({ price }) => price != null);
  return (
    <div className="mt-1.5 space-y-0.5 border-t border-border/50 pt-1.5 pl-[2.75rem] text-2xs text-muted-foreground">
      {priced.map(({ ev }) => (
        <p key={ev.id} className="flex flex-wrap items-center gap-x-1.5">
          <span className="tabular-nums">จ่าย {formatDate(ev.txnDate)}</span>
          {issues.length > 1 && <span className="tabular-nums">· {ev.quantity} ชิ้น</span>}
          {ev.actorName && (
            // ⚠️ ป้ายกลับด้านตามโหมดจ่าย: customer = คนของเราที่เอาไปส่ง · ที่เหลือ = คนที่รับของไปใช้
            // (ดู "Issue actor" ใน CONTEXT.md) ใส่ป้ายตายตัวจะติดป้ายผิดทันทีกับอีกโหมดหนึ่ง
            <span>· {ev.issueType === "customer" ? "ส่งมอบโดย" : "ผู้เบิก"} <span className="text-foreground">{ev.actorName}</span>
              {ev.actorDepartment && ` (${ev.actorDepartment})`}
            </span>
          )}
          {ev.approverName && <span>· อนุมัติ <span className="text-foreground">{ev.approverName}</span></span>}
          {ev.performedByEmail && <span>· บันทึกโดย {ev.performedByEmail}</span>}
        </p>
      ))}
      {hasTotal && (
        <p className="pt-0.5">
          รวมที่จ่าย <span className="text-sm font-semibold tabular-nums text-foreground">{formatCurrency(total)}</span>
        </p>
      )}
    </div>
  );
}

function ItemCard({ it, requestClosed, onIssue, onAwaitStock, onCancelItem, onRejectItem, onEdit }: { it: PanelItem } & Handlers) {
  const remaining = outstandingQty(it);
  // เดิมปุ่มหายทันทีที่ status = issued — ตอนนี้ยึด "ยังเหลือให้จ่ายไหม" เป็นเกณฑ์แทน
  // ไม่งั้นบรรทัดที่จ่ายไป 1 จาก 2 จะจ่ายส่วนที่เหลือไม่ได้เลย
  const actionable = remaining > 0 && !isDropped(it.status) && !requestClosed;
  const partial = isPartiallyIssued(it);

  return (
    <div className="rounded-xl border border-border bg-card px-3 py-2">
      {/* แถวข้อมูล: คอลัมน์ตรงกันทุกแถว (ลำดับ · รายการ · จำนวน+สถานะ) */}
      <div className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-start gap-x-3">
        <span className="pt-0.5 text-2xs tabular-nums text-muted-foreground">#{it.lineNo}</span>
        <div className="min-w-0">
          <span className={cn("break-words text-xs font-medium text-foreground", isDropped(it.status) && "line-through opacity-70")}>
            {it.itemDescription}
          </span>
          {(it.brand || it.model) && (
            <span className="ml-1.5 text-2xs text-muted-foreground">{[it.brand, it.model].filter(Boolean).join(" ")}</span>
          )}
          {it.createdAssetLabel && (
            <a href={`/assets/item/${it.createdAssetLabel}`} className="ml-2 font-mono text-2xs text-primary hover:underline">{it.createdAssetLabel}</a>
          )}
          {/* บ่งชี้ว่าเบิกเป็นครุภัณฑ์ (มีเลขทะเบียน) / สิ้นเปลือง (ตัดออกจากคลังเฉยๆ) / ให้บริษัทไหน —
              เดิมหน้านี้มีแค่ชื่ออุปกรณ์ ดูไม่ออกเลยว่าชิ้นไหนเบิกให้ใคร/ประเภทไหน */}
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium",
              it.categoryLabel ? "bg-violet/10 text-violet" : "bg-muted text-muted-foreground")}>
              {it.categoryLabel ? `ครุภัณฑ์ · ${it.categoryLabel}` : "สิ้นเปลือง"}
            </span>
            {it.unitPrice != null && (
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-2xs text-muted-foreground">{formatCurrency(it.unitPrice)}{it.unit ? `/${it.unit}` : ""}</span>
            )}
            {it.companyName && (
              <span className="rounded-md bg-warm/10 px-1.5 py-0.5 text-2xs font-medium text-warm">เบิกให้บริษัท {it.companyName}</span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {/* จำนวนเป็นตัวเลขที่คนอ่านใบนี้ต้องเห็นก่อนอย่างอื่น — เดิมเป็นตัวเล็กสุดสีเทาจางเบียดข้าง
              badge สถานะที่เด่นกว่ามาก (ผู้ใช้แจ้ง 2569-09-21) · เด่นด้วยน้ำหนัก+ขอบ+คอนทราสต์
              **ไม่ใช้สีที่มีความหมายอยู่แล้วบนการ์ดนี้** (ม่วง=ประเภทของ ส้ม=เบิกให้บริษัท เขียว=สถานะ)
              ไม่งั้นจำนวนจะกลายเป็นสัญญาณว่า "ดี/ไม่ดี" ทั้งที่เป็นข้อมูลกลาง ๆ */}
          <span className="rounded-lg border border-border bg-foreground/[0.06] px-2 py-1 text-sm font-semibold tabular-nums text-foreground">
            {it.unit ? `${it.quantity} ${it.unit}` : `× ${it.quantity}`}
          </span>
          <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", ITEM_STATUS_CLASS[it.status])}>{PROC_ITEM_TH[it.status]}</span>
        </div>
      </div>

      <IssueLog issues={it.issues} fallbackUnitPrice={it.unitPrice} />

      {isDropped(it.status) && it.resolutionNote && (
        <p className="mt-1 pl-[2.75rem] text-2xs text-muted-foreground">เหตุผล: <span className="text-foreground">{it.resolutionNote}</span></p>
      )}

      {/* จ่ายไม่ครบต้องเห็นทันทีว่าค้างกี่ชิ้น — badge "รอของเข้า" อย่างเดียวไม่บอกจำนวน */}
      {partial && (
        <div className="mt-1.5 flex items-center gap-2 pl-[2.75rem]">
          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-foreground/10" role="img" aria-label={`จ่ายแล้ว ${it.issuedQty} จาก ${it.quantity} ชิ้น`}>
            <span className="block h-full rounded-full bg-primary" style={{ width: `${(it.issuedQty / it.quantity) * 100}%` }} />
          </div>
          <span className="text-2xs tabular-nums text-muted-foreground">
            จ่ายแล้ว {it.issuedQty}/{it.quantity} · ค้างอีก <span className="font-semibold text-warm">{remaining}</span>
          </span>
        </div>
      )}

      {actionable && (
        /* ตัดสินทีละรายการ: จ่าย (= อนุมัติ) / ของหมด รอของเข้า / ไม่อนุมัติ — ไม่มีขั้นอนุมัติแยก
           "ตัดออก" เหลือไว้สำหรับรายการที่จ่ายไปบางส่วนแล้วและไม่จ่ายส่วนที่เหลือ */
        <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5 border-t border-border/50 pt-2">
          <Button size="sm" variant="ghost" aria-label={`แก้รายการ #${it.lineNo} (${it.itemDescription})`} onClick={() => onEdit(it)}><Pencil className="h-3.5 w-3.5" /></Button>
          <Button size="sm" onClick={() => onIssue(it)}>{partial ? `จ่ายที่เหลือ (${remaining})` : "จ่าย"}</Button>
          {it.status === "pending" && (
            <Button size="sm" variant="ghost" className="gap-1" onClick={() => onAwaitStock(it)}><Truck className="h-3.5 w-3.5" aria-hidden="true" /> ของหมด รอของเข้า</Button>
          )}
          {it.issuedQty === 0 ? (
            <Button size="sm" variant="ghost" className="gap-1 text-destructive hover:text-destructive" onClick={() => onRejectItem(it)}>
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> ไม่อนุมัติ
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => onCancelItem(it)}>ตัดส่วนที่เหลือออก</Button>
          )}
        </div>
      )}
    </div>
  );
}
