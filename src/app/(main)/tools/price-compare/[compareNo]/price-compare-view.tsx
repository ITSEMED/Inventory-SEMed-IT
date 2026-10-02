"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileText, ListPlus, MoreHorizontal, Pencil, Plus, Printer, Scale, SlidersHorizontal, Trash2, Trophy, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { FormPanel } from "@/components/ui/form-panel";
import { useConfirm } from "@/components/ui/use-confirm";
import { ComparisonCards } from "@/components/price-compare/comparison-cards";
import { ComparisonMatrix } from "@/components/price-compare/comparison-matrix";
import { ItemsDialog } from "@/components/price-compare/items-dialog";
import { QuoteFormDialog } from "@/components/price-compare/quote-form-dialog";
import { SelectWinnerDialog } from "@/components/price-compare/select-winner-dialog";
import { SheetFormDialog } from "@/components/price-compare/sheet-form-dialog";
import { WeightsDialog } from "@/components/price-compare/weights-dialog";
import { deletePriceComparison, deletePriceQuote, unselectPriceWinner } from "@/lib/actions/price-compare";
import { MAX_QUOTES } from "@/lib/price-compare/price-compare.pure";
import { formatDateTime } from "@/lib/utils";
import type { PcQuote, PriceComparisonDetail } from "@/lib/price-compare-query";

type Dlg =
  | { k: "header" }
  | { k: "items" }
  | { k: "weights" }
  | { k: "winner" }
  /** quoteId = null → เพิ่มใหม่ · justCreated → เพิ่งสร้าง เปิดต่อเป็นโหมดแก้ไขเพื่อแนบไฟล์ (รอให้ข้อมูลใหม่มาถึงก่อนจึงแสดง) */
  | { k: "quote"; quoteId: number | null; justCreated?: boolean }
  | null;

/**
 * หน้ารายละเอียดใบเปรียบเทียบราคา — หัวใบ + แถบปุ่ม + ตาราง (≥ sm) / การ์ดต่อร้าน (< sm)
 * ล็อกเมื่อเลือกผู้ชนะแล้ว (selectedQuoteId): ซ่อนปุ่มแก้ทั้งหมดและแจ้งชัดเจน · server ตรวจล็อกซ้ำทุก action เสมอ
 */
export function PriceCompareView({ data }: { data: PriceComparisonDetail }) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [dlg, setDlg] = useState<Dlg>(null);
  const [pending, start] = useTransition();
  const { items, quotes, result, weights, locked } = data;
  const selected = quotes.find((q) => q.id === data.selectedQuoteId);
  const selectedRank = result.quotes.find((r) => r.quoteId === data.selectedQuoteId)?.rank ?? null;
  const close = () => setDlg(null);

  async function removeQuote(q: PcQuote) {
    const ok = await confirm({
      title: "ลบใบเสนอราคานี้?",
      description: `ใบเสนอราคาของ "${q.vendorName}" รวมราคาและไฟล์แนบจะถูกลบถาวร (กู้คืนไม่ได้)`,
      confirmLabel: "ลบใบเสนอราคา", tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const r = await deletePriceQuote(q.id);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("ลบใบเสนอราคาแล้ว");
      router.refresh();
    });
  }

  async function unselect() {
    const ok = await confirm({
      title: "ยกเลิกการเลือกผู้ชนะ?",
      description: "ใบจะปลดล็อกให้แก้ราคา น้ำหนัก และไฟล์แนบได้อีกครั้ง คะแนนที่บันทึกไว้ตอนเลือกจะถูกล้าง — ต้องเลือกผู้ชนะใหม่อีกครั้งก่อนพิมพ์ฉบับสรุป",
      confirmLabel: "ยกเลิกการเลือก", tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const r = await unselectPriceWinner(data.id);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("ยกเลิกการเลือกแล้ว — ใบปลดล็อก");
      router.refresh();
    });
  }

  async function removeSheet() {
    const ok = await confirm({
      title: "ลบใบเปรียบเทียบราคานี้?",
      description: `"${data.title}" (${data.compareNo}) จะถูกย้ายไปถังขยะ — กู้คืนได้จาก /settings/trash`,
      confirmLabel: "ลบใบ", tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const r = await deletePriceComparison(data.id);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("ลบใบแล้ว");
      router.push("/tools/price-compare");
    });
  }

  const canAddQuote = items.length > 0 && quotes.length < MAX_QUOTES;
  const printHref = `/tools/price-compare/${data.compareNo}/print`;

  return (
    <>
      {/* ── แถบปุ่ม: ปุ่มหลักโชว์เสมอ · ที่เหลือเป็นปุ่มเรียง (≥ sm) หรือเมนู ⋯ (มือถือ) ── */}
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        {!locked && (
          <Button type="button" variant="primary" className="gap-1.5 max-sm:px-3" disabled={!canAddQuote || pending} onClick={() => setDlg({ k: "quote", quoteId: null })}>
            <Plus className="h-4 w-4" aria-hidden="true" /> เพิ่มใบเสนอราคา
          </Button>
        )}
        {!locked ? (
          <Button type="button" variant="outline" className="gap-1.5 max-sm:px-3" disabled={quotes.length === 0 || pending} onClick={() => setDlg({ k: "winner" })}>
            <Trophy className="h-4 w-4" aria-hidden="true" /> เลือกผู้ชนะ
          </Button>
        ) : (
          <Button type="button" variant="outline" className="gap-1.5" loading={pending} onClick={unselect}>
            <Undo2 className="h-4 w-4" aria-hidden="true" /> ยกเลิกการเลือก
          </Button>
        )}

        <div className="hidden flex-wrap items-center gap-2 sm:flex">
          {!locked && (
            <>
              <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => setDlg({ k: "items" })}><ListPlus className="h-3.5 w-3.5" aria-hidden="true" /> แก้รายการ</Button>
              <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => setDlg({ k: "weights" })}><SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" /> น้ำหนักคะแนน</Button>
              <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => setDlg({ k: "header" })}><Pencil className="h-3.5 w-3.5" aria-hidden="true" /> แก้หัวใบ</Button>
            </>
          )}
          <Button asChild variant="outline" size="sm"><Link href={printHref}><Printer className="h-3.5 w-3.5" aria-hidden="true" /> {locked ? "ใบเปรียบเทียบ PDF" : "ตัวอย่าง PDF (ฉบับร่าง)"}</Link></Button>
          <Button type="button" variant="ghost" size="sm" className="gap-1.5 text-destructive" disabled={pending} onClick={removeSheet}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> ลบใบ</Button>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" size="icon" aria-label="ตัวเลือกของใบเปรียบเทียบนี้" disabled={pending} className="shrink-0 sm:hidden">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {!locked && (
              <>
                <DropdownMenuItem className="min-h-11 text-sm" onSelect={() => setDlg({ k: "items" })}><ListPlus className="h-4 w-4 text-muted-foreground" /> แก้รายการ</DropdownMenuItem>
                <DropdownMenuItem className="min-h-11 text-sm" onSelect={() => setDlg({ k: "weights" })}><SlidersHorizontal className="h-4 w-4 text-muted-foreground" /> น้ำหนักคะแนน</DropdownMenuItem>
                <DropdownMenuItem className="min-h-11 text-sm" onSelect={() => setDlg({ k: "header" })}><Pencil className="h-4 w-4 text-muted-foreground" /> แก้หัวใบ</DropdownMenuItem>
              </>
            )}
            <DropdownMenuItem asChild className="min-h-11 text-sm">
              <Link href={printHref}><Printer className="h-4 w-4 text-muted-foreground" /> {locked ? "ใบเปรียบเทียบ PDF" : "ตัวอย่าง PDF (ฉบับร่าง)"}</Link>
            </DropdownMenuItem>
            <DropdownMenuItem className="min-h-11 text-sm text-destructive focus:bg-destructive/10 focus:text-destructive" onSelect={removeSheet}><Trash2 className="h-4 w-4" /> ลบใบ</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* ── สรุป + ล็อก ── */}
      {locked && selected ? (
        <FormPanel tone="primary">
          <div className="space-y-1">
            <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-foreground">
              <Trophy className="h-4 w-4 text-primary" aria-hidden="true" />
              เลือกผู้ชนะแล้ว: {selected.vendorName}{selectedRank != null ? ` (อันดับ ${selectedRank})` : " (ไม่มีอันดับ)"}
            </p>
            <p className="text-xs text-muted-foreground">
              เลือกโดย {data.selectedByName ?? "-"}{data.selectedAt ? ` · ${formatDateTime(data.selectedAt)}` : ""}
            </p>
            {data.selectionReason && <p className="break-words text-xs text-foreground">เหตุผล: {data.selectionReason}</p>}
            <p className="text-xs text-muted-foreground">เลือกผู้ชนะแล้ว — ยกเลิกการเลือกก่อนจึงแก้ราคา น้ำหนัก หรือไฟล์แนบได้</p>
          </div>
        </FormPanel>
      ) : (
        <p className="text-xs text-muted-foreground tabular-nums">
          {items.length} รายการ · {quotes.length} ร้าน · น้ำหนักคะแนน ราคา/ส่งมอบ/รับประกัน/คุณภาพ = {weights.price}/{weights.delivery}/{weights.warranty}/{weights.quality}
          {data.note ? ` · ${data.note}` : ""}
        </p>
      )}
      {locked && data.note && <p className="break-words text-xs text-muted-foreground">หมายเหตุ: {data.note}</p>}

      {/* ── เนื้อหา ── */}
      {items.length === 0 ? (
        <EmptyState
          icon={<ListPlus className="h-8 w-8" />}
          title="ยังไม่มีรายการที่จะซื้อ"
          description="เริ่มจากเพิ่มรายการที่จะขอใบเสนอราคา (ชื่อ จำนวน หน่วย) — ค้นราคาที่เคยซื้อจากประวัติในระบบมาเทียบได้ จากนั้นค่อยเพิ่มใบเสนอราคาของแต่ละร้าน"
          action={!locked ? <Button type="button" variant="primary" onClick={() => setDlg({ k: "items" })}>เพิ่มรายการ</Button> : undefined}
        />
      ) : quotes.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-8 w-8" />}
          title="ยังไม่มีใบเสนอราคา"
          description={`มี ${items.length} รายการแล้ว — เพิ่มใบเสนอราคาของแต่ละร้านเพื่อดูตารางเทียบและอันดับ (ได้สูงสุด ${MAX_QUOTES} ร้านต่อใบ)`}
          action={!locked ? <Button type="button" variant="primary" onClick={() => setDlg({ k: "quote", quoteId: null })}>เพิ่มใบเสนอราคา</Button> : undefined}
        />
      ) : (
        <>
          <ComparisonMatrix data={data} onEdit={(id) => setDlg({ k: "quote", quoteId: id })} onDelete={removeQuote} />
          <ComparisonCards data={data} onEdit={(id) => setDlg({ k: "quote", quoteId: id })} onDelete={removeQuote} />
          <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2 text-2xs text-muted-foreground">
            <Scale className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <p>
              จัดอันดับจากคะแนนรวมถ่วงน้ำหนัก โดยราคาใช้ยอดสุทธิรวม VAT (ร้านที่เสนอราคาไม่รวม VAT ถูกบวก VAT ก่อนเทียบ)
              ร้านที่เสนอไม่ครบทุกรายการหรือยอดไม่ถูกต้องจะไม่ถูกจัดอันดับ — อันดับเป็นข้อมูลประกอบ ผู้พิจารณาเป็นผู้เลือกผู้ชนะเอง
              ราคาที่เคยซื้อ (ถ้ามี) ไม่ระบุว่ารวม VAT หรือไม่
            </p>
          </div>
        </>
      )}

      {/* ── ไดอะล็อก (mount เฉพาะตอนเปิด — เปิดใหม่ = state เริ่มใหม่เสมอ) ── */}
      {dlg?.k === "header" && <SheetFormDialog initial={{ id: data.id, title: data.title, note: data.note }} onClose={close} />}
      {dlg?.k === "items" && <ItemsDialog comparisonId={data.id} items={items} onClose={close} />}
      {dlg?.k === "weights" && <WeightsDialog comparisonId={data.id} weights={weights} onClose={close} />}
      {dlg?.k === "winner" && <SelectWinnerDialog data={data} onClose={close} />}
      {dlg?.k === "quote" && (dlg.quoteId == null || quotes.some((q) => q.id === dlg.quoteId)) && (
        <QuoteFormDialog
          key={dlg.quoteId ?? "new"}
          comparisonId={data.id}
          items={items}
          quote={dlg.quoteId != null ? quotes.find((q) => q.id === dlg.quoteId) : undefined}
          justCreated={dlg.justCreated}
          onClose={close}
          onCreated={(id) => setDlg({ k: "quote", quoteId: id, justCreated: true })}
        />
      )}
      {confirmDialog}
    </>
  );
}
