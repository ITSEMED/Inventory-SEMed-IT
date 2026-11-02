"use client";

import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileText, History, Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { FormPanel } from "@/components/ui/form-panel";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DIALOG } from "@/components/design/design-actions";
import { focusFirstError } from "@/lib/focus-first-error";
import { getPriceVendorHistory, savePriceQuote } from "@/lib/actions/price-compare";
import { findVendorSuggestion, latestHistoryFor, type QuoteHistoryLine, type VendorSuggestion } from "@/lib/price-compare/price-compare-view.pure";
import { VendorHistoryDialog, historySource } from "./vendor-history-dialog";
import { VendorNameField } from "./vendor-name-field";
import { removePriceQuoteAttachment, uploadPriceQuoteAttachment } from "@/lib/actions/media";
import {
  DEFAULT_VAT_RATE, DEFAULT_WEIGHTS, VAT_MODE_LABEL, computeComparison, formatMoney2, formatQty, validateQuoteDraft,
  type QuoteInput, type VatMode,
} from "@/lib/price-compare/price-compare.pure";
import { numberToInput, parseDecimalInput, parseIntInput } from "@/lib/price-compare/parse-input";
import type { PcItem, PcQuote } from "@/lib/price-compare-query";

type Draft = {
  vatMode: VatMode; vatRate: string;
  vendorName: string; quoteNo: string; quoteDateKey: string;
  prices: Record<number, { price: string; notOffered: boolean; model: string }>;
  discount: string; otherCharges: string; netOverride: string;
  deliveryDays: string; warrantyMonths: string; paymentTerms: string; validUntilKey: string; qualityScore: string;
  note: string;
};

function initialDraft(items: PcItem[], q?: PcQuote): Draft {
  const prices: Draft["prices"] = {};
  for (const it of items) {
    const l = q?.lines.find((x) => x.itemId === it.id);
    prices[it.id] = { price: numberToInput(l?.unitPrice), notOffered: l?.notOffered ?? false, model: l?.offeredModel ?? "" };
  }
  return {
    vatMode: q?.vatMode ?? "exclusive", vatRate: numberToInput(q?.vatRate ?? DEFAULT_VAT_RATE),
    vendorName: q?.vendorName ?? "", quoteNo: q?.quoteNo ?? "", quoteDateKey: q?.quoteDateKey ?? "",
    prices,
    discount: q && q.discount > 0 ? numberToInput(q.discount) : "", otherCharges: q && q.otherCharges > 0 ? numberToInput(q.otherCharges) : "",
    netOverride: numberToInput(q?.netOverride),
    deliveryDays: numberToInput(q?.deliveryDays), warrantyMonths: numberToInput(q?.warrantyMonths),
    paymentTerms: q?.paymentTerms ?? "", validUntilKey: q?.validUntilKey ?? "", qualityScore: numberToInput(q?.qualityScore),
    note: q?.note ?? "",
  };
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const FILE_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp"];
/** รอให้หยุดพิมพ์ชื่อร้านก่อนค้นประวัติราคา */
const HISTORY_DELAY_MS = 350;

/**
 * กรอก/แก้ใบเสนอราคาของ 1 ร้าน (ใบเสนอราคามาเป็นเอกสารเดียว — กรอกหัว + ราคาทุกรายการแล้วบันทึกครั้งเดียว)
 * ลำดับช่องตาม DESIGN.md §7: แบบ VAT (เปลี่ยนความหมายของราคาทุกช่อง) → ร้าน/เลขที่/วันที่ → ราคารายการ →
 * ส่วนลด/ค่าใช้จ่ายอื่น/ยอดตามใบ → เงื่อนไข → หมายเหตุ → ไฟล์แนบ
 * ยอดสุทธิคำนวณสดด้วย computeComparison ตัวเดียวกับหน้าตาราง/ใบพิมพ์ · ผู้เรียก mount เฉพาะตอนเปิด
 * - ชื่อร้าน: ช่องพิมพ์อิสระที่มีรายการแนะนำ (ทะเบียนผู้ขาย + ร้านที่เคยเสนอราคา) ไม่ผูกกับทะเบียน (ADR 0022)
 * - ประวัติราคา: ร้านที่เคยเสนอของชื่อเดียวกันในใบอื่น ขึ้นใต้ช่องราคา · ปุ่มประวัติเปิดดูทุกรายการของร้าน
 * - ไฟล์แนบ: ใบใหม่เลือกไฟล์ไว้ก่อนได้ อัปโหลดต่อจากบันทึกในกดเดียว · ใบเดิมอัปโหลด/ลบมีผลทันที
 */
export function QuoteFormDialog({ comparisonId, items, quote, suggestions, uploadRetry, onClose, onCreated }: {
  comparisonId: number;
  items: PcItem[];
  quote?: PcQuote;
  suggestions: VendorSuggestion[];
  /** เพิ่งสร้างใบนี้แต่แนบไฟล์ไม่ครบ — เปิดต่อในโหมดแก้ไขเพื่อให้แนบใหม่ */
  uploadRetry?: boolean;
  onClose: () => void;
  onCreated?: (quoteId: number) => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [baseline] = useState(() => JSON.stringify(initialDraft(items, quote)));
  const [d, setD] = useState<Draft>(() => initialDraft(items, quote));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [fetched, setFetched] = useState<{ name: string; lines: QuoteHistoryLine[] }>({ name: "", lines: [] });
  const [showHistory, setShowHistory] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(JSON.stringify(d) !== baseline || files.length > 0, confirm);

  const vendorKey = d.vendorName.trim();
  const blacklisted = findVendorSuggestion(suggestions, vendorKey)?.blacklisted ?? false;
  // ผลที่ค้างของชื่อเดิมไม่แสดงกับชื่อที่เพิ่งพิมพ์ใหม่
  const history = fetched.name === vendorKey ? fetched.lines : [];

  useEffect(() => {
    if (vendorKey.length < 2) return;
    let stale = false;
    const timer = setTimeout(() => {
      getPriceVendorHistory(vendorKey, comparisonId)
        .then((lines) => { if (!stale) setFetched({ name: vendorKey, lines }); })
        .catch(() => { /* ประวัติเป็นข้อมูลประกอบ โหลดไม่ได้ก็ยังกรอกต่อได้ */ });
    }, HISTORY_DELAY_MS);
    return () => { stale = true; clearTimeout(timer); };
  }, [vendorKey, comparisonId]);

  function addFiles(list: FileList | null) {
    const picked = [...(list ?? [])];
    if (fileRef.current) fileRef.current.value = "";
    const bad = picked.find((f) => !FILE_TYPES.includes(f.type) || f.size > MAX_FILE_BYTES);
    if (bad) { toast.error(`"${bad.name}" แนบไม่ได้ รองรับ PDF หรือรูปภาพ ไม่เกิน 10MB`); return; }
    setFiles((prev) => [...prev, ...picked]);
  }

  const set = <K extends keyof Draft>(k: K, v: Draft[K], clear?: string) => {
    setD((p) => ({ ...p, [k]: v }));
    setErrors((e) => ({ ...e, [clear ?? k]: "" }));
  };
  const setPrice = (itemId: number, patch: Partial<Draft["prices"][number]>) => {
    setD((p) => ({ ...p, prices: { ...p.prices, [itemId]: { ...p.prices[itemId], ...patch } } }));
    setErrors((e) => ({ ...e, [`price-${itemId}`]: "" }));
  };

  // ── แปลงข้อความ → ตัวเลข (ใช้ทั้งคำนวณสดและตอนส่ง) ──
  const num = useMemo(() => ({
    vatRate: parseDecimalInput(d.vatRate), discount: parseDecimalInput(d.discount), otherCharges: parseDecimalInput(d.otherCharges),
    netOverride: parseDecimalInput(d.netOverride), deliveryDays: parseIntInput(d.deliveryDays),
    warrantyMonths: parseIntInput(d.warrantyMonths), qualityScore: parseIntInput(d.qualityScore),
    prices: items.map((it) => ({ itemId: it.id, p: parseDecimalInput(d.prices[it.id]?.price) })),
  }), [d, items]);

  const live = useMemo(() => {
    const q: QuoteInput = {
      id: 0, vendorName: d.vendorName, vatMode: d.vatMode, vatRate: num.vatRate.value ?? DEFAULT_VAT_RATE,
      discount: num.discount.value ?? 0, otherCharges: num.otherCharges.value ?? 0, netOverride: num.netOverride.value,
      deliveryDays: null, warrantyMonths: null, qualityScore: null, sortOrder: 0,
      lines: num.prices.map(({ itemId, p }) => ({ itemId, unitPrice: d.prices[itemId]?.notOffered ? null : p.value, notOffered: d.prices[itemId]?.notOffered ?? false })),
    };
    return computeComparison(items.map((i) => ({ id: i.id, quantity: i.quantity })), [q], DEFAULT_WEIGHTS).quotes[0];
  }, [d, items, num]);

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const errs = validateQuoteDraft({
      vendorName: d.vendorName, vatRate: num.vatRate.value ?? DEFAULT_VAT_RATE, discount: num.discount.value ?? 0,
      otherCharges: num.otherCharges.value ?? 0, netOverride: num.netOverride.value, deliveryDays: num.deliveryDays.value,
      warrantyMonths: num.warrantyMonths.value, qualityScore: num.qualityScore.value,
      lines: num.prices.map(({ itemId, p }) => ({ itemId, unitPrice: p.value, notOffered: d.prices[itemId]?.notOffered ?? false })),
    });
    // ข้อความที่พิมพ์ผิด (แปลงเป็นเลขไม่ได้) validateQuoteDraft มองไม่เห็นเพราะได้ null — แจ้งเอง
    if (d.vatMode !== "none" && num.vatRate.invalid) errs.vatRate = "อัตรา VAT ต้องเป็นตัวเลข";
    if (num.discount.invalid) errs.discount = "ส่วนลดต้องเป็นตัวเลข";
    if (num.otherCharges.invalid) errs.otherCharges = "ค่าใช้จ่ายอื่นต้องเป็นตัวเลข";
    if (num.netOverride.invalid) errs.netOverride = "ยอดสุทธิตามใบเสนอราคาต้องเป็นตัวเลข";
    if (num.deliveryDays.invalid) errs.deliveryDays = "ระยะส่งมอบต้องเป็นจำนวนวันเต็ม";
    if (num.warrantyMonths.invalid) errs.warrantyMonths = "รับประกันต้องเป็นจำนวนเดือนเต็ม";
    if (num.qualityScore.invalid) errs.qualityScore = "คะแนนคุณภาพต้องเป็นจำนวนเต็ม 0–100";
    for (const { itemId, p } of num.prices) if (p.invalid && !d.prices[itemId]?.notOffered) errs[`price-${itemId}`] = "ราคาต่อหน่วยต้องเป็นตัวเลข";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }

    start(async () => {
      const r = await savePriceQuote(comparisonId, {
        vendorName: d.vendorName, quoteNo: d.quoteNo, quoteDateKey: d.quoteDateKey || null, vatMode: d.vatMode,
        vatRate: num.vatRate.value ?? DEFAULT_VAT_RATE, discount: num.discount.value ?? 0, otherCharges: num.otherCharges.value ?? 0,
        netOverride: num.netOverride.value, deliveryDays: num.deliveryDays.value, warrantyMonths: num.warrantyMonths.value,
        paymentTerms: d.paymentTerms, validUntilKey: d.validUntilKey || null, qualityScore: num.qualityScore.value, note: d.note,
        lines: num.prices.map(({ itemId, p }) => ({
          itemId, unitPrice: d.prices[itemId]?.notOffered ? null : p.value, notOffered: d.prices[itemId]?.notOffered ?? false, offeredModel: d.prices[itemId]?.model || null,
        })),
      }, quote?.id ?? null);
      if (!r.ok) { toast.error(r.error); return; }
      if (!quote) {
        // ใบเสนอราคาถูกบันทึกแล้ว — ไฟล์ที่แนบไม่ผ่านไม่ทำให้ราคาที่กรอกหาย เปิดต่อในโหมดแก้ไขให้แนบใหม่
        let failed = 0;
        for (const f of files) {
          const fd = new FormData();
          fd.set("file", f);
          const up = await uploadPriceQuoteAttachment(r.id, fd).catch(() => ({ ok: false as const }));
          if (!up.ok) failed += 1;
        }
        router.refresh();
        if (failed > 0 && onCreated) {
          toast.error(`เพิ่มใบเสนอราคาแล้ว แต่แนบไฟล์ไม่สำเร็จ ${failed} จาก ${files.length} ไฟล์`);
          onCreated(r.id);
          return;
        }
        toast.success(files.length ? `เพิ่มใบเสนอราคาแล้ว พร้อมไฟล์แนบ ${files.length} ไฟล์` : "เพิ่มใบเสนอราคาแล้ว");
        onClose();
        return;
      }
      toast.success("บันทึกใบเสนอราคาแล้ว");
      onClose();
      router.refresh();
    });
  }

  const showVat = d.vatMode !== "none";

  return (
    <>
      <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, (x) => { if (!x) onClose(); }); }}>
        <DialogContent className={`${NX_DIALOG} sm:max-w-3xl`}>
          <DialogHeader>
            <DialogTitle>{quote ? `แก้ไขใบเสนอราคา · ${quote.vendorName}` : "เพิ่มใบเสนอราคา"}</DialogTitle>
            <DialogDescription>
              {uploadRetry ? "ราคาถูกบันทึกแล้ว แนบไฟล์ใบเสนอราคาใหม่ได้ด้านล่าง หรือกดปิดได้เลย" : "กรอกตามใบเสนอราคาที่ร้านส่งมา ยอดสุทธิคำนวณให้ที่แถบล่าง"}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="grid min-w-0 gap-4">
            <FormErrorSummary ref={summaryRef} errors={errors} />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field id="f-vatMode" label="แบบ VAT ของราคาในใบเสนอราคา" required hint="เปลี่ยนความหมายของราคาทุกช่องด้านล่าง">
                <Select value={d.vatMode} onChange={(e) => set("vatMode", e.target.value as VatMode)}>
                  {(Object.keys(VAT_MODE_LABEL) as VatMode[]).map((m) => <option key={m} value={m}>{VAT_MODE_LABEL[m]}</option>)}
                </Select>
              </Field>
              {showVat && (
                <Field id="f-vatRate" label="อัตรา VAT (%)" error={errors.vatRate}>
                  <Input value={d.vatRate} inputMode="decimal" className="text-right tabular-nums" onChange={(e) => set("vatRate", e.target.value)} />
                </Field>
              )}
            </div>

            <Field id="f-vendorName" label="ชื่อร้าน" required error={errors.vendorName} hint="เลือกจากทะเบียนผู้ขายหรือร้านที่เคยเสนอราคา ร้านใหม่พิมพ์ชื่อได้เลย ไม่ถูกเพิ่มเข้าทะเบียน">
              <VendorNameField value={d.vendorName} suggestions={suggestions} onChange={(name) => set("vendorName", name)} />
            </Field>
            {blacklisted && (
              <p role="alert" className="rounded-xl border border-destructive/50 px-3 py-2 text-xs text-destructive">
                ร้านนี้ติดบัญชีดำในทะเบียนผู้ขาย ถ้าเลือกเป็นผู้ชนะต้องระบุเหตุผล
              </p>
            )}
            {history.length > 0 && (
              <Button type="button" variant="outline" size="sm" className="w-fit gap-1.5" onClick={() => setShowHistory(true)}>
                <History className="h-3.5 w-3.5" aria-hidden="true" /> ประวัติราคาของร้านนี้ ({history.length} รายการ)
              </Button>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field id="f-quoteNo" label="เลขที่ใบเสนอราคา" hint="ไม่บังคับ">
                <Input value={d.quoteNo} maxLength={60} spellCheck={false} autoCapitalize="off" onChange={(e) => set("quoteNo", e.target.value)} />
              </Field>
              <Field id="f-quoteDateKey" label="วันที่ใบเสนอราคา" hint="ไม่บังคับ">
                <DatePicker value={d.quoteDateKey} onChange={(v) => set("quoteDateKey", v)} />
              </Field>
            </div>

            <section aria-label="ราคาต่อหน่วยที่ร้านเสนอ" className="space-y-2">
              <h3 className="text-xs font-semibold text-foreground">ราคาต่อหน่วยที่ร้านเสนอ</h3>
              {items.length === 0 && <p className="text-xs text-warm">ยังไม่มีรายการที่จะซื้อ — เพิ่มรายการในหน้าใบก่อนจึงกรอกราคาได้</p>}
              {items.map((it, i) => {
                const row = d.prices[it.id];
                const err = errors[`price-${it.id}`];
                const past = latestHistoryFor(history, it.description);
                return (
                  <div key={it.id} className="space-y-2 rounded-xl border border-border p-3">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,11rem)_auto] sm:items-end">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground" title={it.description}>{i + 1}. {it.description}</p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {formatQty(it.quantity)} {it.unit ?? ""}
                          {it.refUnitPrice != null && ` · เคยซื้อ ${formatMoney2(it.refUnitPrice)}`}
                        </p>
                        {past && (
                          <p className="break-words text-xs text-foreground tabular-nums">
                            ร้านนี้เคยเสนอ ฿{formatMoney2(past.unitPrice)} ({historySource(past)})
                          </p>
                        )}
                      </div>
                      <Field id={`f-price-${it.id}`} label="ราคา / หน่วย" error={err}>
                        <Input
                          value={row?.price ?? ""} inputMode="decimal" className="text-right tabular-nums" placeholder="0.00"
                          disabled={row?.notOffered} aria-label={`ราคาต่อหน่วย ${it.description}`}
                          onChange={(e) => setPrice(it.id, { price: e.target.value })}
                        />
                      </Field>
                      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-muted-foreground sm:min-h-0 sm:pb-2.5">
                        <input
                          type="checkbox" checked={row?.notOffered ?? false} className="h-4 w-4 shrink-0 rounded border-border accent-primary"
                          onChange={(e) => setPrice(it.id, { notOffered: e.target.checked })}
                        />
                        <span>ร้านไม่เสนอรายการนี้</span>
                      </label>
                    </div>
                    {!row?.notOffered && (
                      <Field id={`f-model-${it.id}`} label="ยี่ห้อ/รุ่นที่ร้านเสนอ" hint="ไม่บังคับ — กรอกเมื่อไม่ตรงกับที่ขอ">
                        <Input value={row?.model ?? ""} maxLength={200} onChange={(e) => setPrice(it.id, { model: e.target.value })} />
                      </Field>
                    )}
                  </div>
                );
              })}
            </section>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field id="f-discount" label="ส่วนลด (บาท)" error={errors.discount} hint="หักก่อนคิด VAT">
                <Input value={d.discount} inputMode="decimal" className="text-right tabular-nums" placeholder="0.00" onChange={(e) => set("discount", e.target.value)} />
              </Field>
              <Field id="f-otherCharges" label="ค่าใช้จ่ายอื่น (บาท)" error={errors.otherCharges} hint="ค่าส่ง/ติดตั้ง">
                <Input value={d.otherCharges} inputMode="decimal" className="text-right tabular-nums" placeholder="0.00" onChange={(e) => set("otherCharges", e.target.value)} />
              </Field>
              <Field id="f-netOverride" label="ยอดสุทธิตามใบเสนอราคา" error={errors.netOverride} hint="ใส่เมื่อร้านปัดเศษไม่ตรงกับที่คำนวณ">
                <Input value={d.netOverride} inputMode="decimal" className="text-right tabular-nums" placeholder="ว่าง = ใช้ที่คำนวณ" onChange={(e) => set("netOverride", e.target.value)} />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field id="f-deliveryDays" label="ระยะส่งมอบ (วัน)" error={errors.deliveryDays} hint="ว่าง = ไม่ระบุ (ได้ 0 คะแนนเกณฑ์นี้)">
                <Input value={d.deliveryDays} inputMode="numeric" className="text-right tabular-nums" onChange={(e) => set("deliveryDays", e.target.value)} />
              </Field>
              <Field id="f-warrantyMonths" label="รับประกัน (เดือน)" error={errors.warrantyMonths} hint="ว่าง = ไม่ระบุ (ได้ 0 คะแนนเกณฑ์นี้)">
                <Input value={d.warrantyMonths} inputMode="numeric" className="text-right tabular-nums" onChange={(e) => set("warrantyMonths", e.target.value)} />
              </Field>
              <Field id="f-paymentTerms" label="เงื่อนไขชำระเงิน" hint="ไม่บังคับ เช่น เครดิต 30 วัน">
                <Input value={d.paymentTerms} maxLength={200} onChange={(e) => set("paymentTerms", e.target.value)} />
              </Field>
              <Field id="f-validUntilKey" label="ยืนราคาถึง" hint="ไม่บังคับ — เลยวันนี้แล้วระบบเตือน">
                <DatePicker value={d.validUntilKey} onChange={(v) => set("validUntilKey", v)} />
              </Field>
              <Field id="f-qualityScore" label="คะแนนคุณภาพ (0–100)" error={errors.qualityScore} hint="ให้เองตามดุลพินิจ ว่าง = 0">
                <Input value={d.qualityScore} inputMode="numeric" className="text-right tabular-nums" onChange={(e) => set("qualityScore", e.target.value)} />
              </Field>
            </div>
            <Field id="f-note" label="หมายเหตุ" hint="ไม่บังคับ">
              <Textarea value={d.note} rows={2} onChange={(e) => set("note", e.target.value)} />
            </Field>

            {quote ? (
              <QuoteAttachments quote={quote} />
            ) : (
              <FormPanel tone="primary" title="ไฟล์ใบเสนอราคา">
                <p className="text-xs text-muted-foreground">แนบ PDF หรือรูปถ่ายใบเสนอราคาของร้านนี้ (ไม่เกิน 10MB ต่อไฟล์) ไฟล์ถูกอัปโหลดเมื่อกดเพิ่มใบเสนอราคา</p>
                {files.length > 0 && (
                  <ul className="space-y-1.5">
                    {files.map((f, i) => (
                      <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-xs">
                        <span className="flex min-w-0 items-center gap-2 text-foreground">
                          <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="min-w-0 truncate">{f.name}</span>
                        </span>
                        <Button type="button" variant="ghost" size="sm" className="h-8 px-2" disabled={pending} aria-label={`เอาไฟล์ ${f.name} ออก`} onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}>
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                <input ref={fileRef} type="file" multiple accept={FILE_TYPES.join(",")} className="sr-only" tabIndex={-1} aria-label="เลือกไฟล์ใบเสนอราคา" onChange={(e) => addFiles(e.target.files)} />
                <Button type="button" variant="outline" size="sm" className="w-fit gap-1.5" disabled={pending} onClick={() => fileRef.current?.click()}>
                  <Paperclip className="h-3.5 w-3.5" aria-hidden="true" /> เลือกไฟล์
                </Button>
              </FormPanel>
            )}

            {/* ยอดสุทธิ + ปุ่มปักล่างสุดของหน้าต่าง — ฟอร์มยาวตามจำนวนรายการ ไม่ควรต้องเลื่อนหาปุ่มบันทึก
                -bottom-6 (ไม่ใช่ bottom-0): DialogContent มี p-6 และเป็นตัวเลื่อนเอง bottom-0 จะปักเหนือขอบ padding 24px
                ทำให้เนื้อหาที่เลื่อนผ่านโผล่ลอดแถบข้างล่างปุ่ม — เจอจริงตอนทดสอบเบราว์เซอร์ */}
            <div className="sticky -bottom-6 z-10 -mx-6 -mb-6 grid gap-2 border-t border-border bg-card px-6 py-2.5 sm:py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <span className="text-xs text-muted-foreground">
                  ยอดสุทธิ{live.money.overridden ? " (ตามใบเสนอราคา)" : " (คำนวณสด)"}
                  {live.missingCount > 0 && ` · ยังไม่ได้กรอกราคา ${live.missingCount} รายการ`}
                  {live.notOfferedCount > 0 && ` · ร้านไม่เสนอ ${live.notOfferedCount} รายการ`}
                </span>
                <span className="text-lg font-semibold tabular-nums text-foreground" aria-live="polite">
                  ฿{formatMoney2(live.money.net)}
                </span>
              </div>
              {live.invalidReason && <p role="alert" className="text-xs text-destructive">{live.invalidReason}</p>}
              {/* มือถือ: ปุ่มเรียงแถวเดียว (ค่าเริ่มต้นของ DialogFooter ซ้อนสองแถว แถบปักล่างเลยสูง ~200px กินจอ 686px ไปเกือบสามส่วน) */}
              <DialogFooter className="flex-row [&>button]:flex-1 sm:[&>button]:flex-none">
                <Button type="button" variant="ghost" disabled={pending} onClick={() => guardClose(false, (x) => { if (!x) onClose(); })}>
                  {uploadRetry ? "ปิด" : "ยกเลิก"}
                </Button>
                <Button type="submit" variant="primary" loading={pending}>{quote ? "บันทึก" : "เพิ่มใบเสนอราคา"}</Button>
              </DialogFooter>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {showHistory && <VendorHistoryDialog vendorName={vendorKey} lines={history} onClose={() => setShowHistory(false)} />}
      {confirmDialog}
    </>
  );
}

/** ไฟล์แนบของใบเสนอราคา — อัปโหลด/ลบมีผลทันที (แยกจากปุ่มบันทึกฟอร์ม) · ล็อกเมื่อเลือกผู้ชนะแล้วที่ server */
function QuoteAttachments({ quote }: { quote: PcQuote }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  function upload(file: File | undefined) {
    if (!file) return;
    start(async () => {
      const fd = new FormData();
      fd.set("file", file);
      const r = await uploadPriceQuoteAttachment(quote.id, fd);
      if (fileRef.current) fileRef.current.value = "";
      if (!r.ok) { toast.error(r.error ?? "แนบไฟล์ไม่สำเร็จ"); return; }
      toast.success("แนบไฟล์แล้ว");
      router.refresh();
    });
  }
  function remove(id: number) {
    start(async () => {
      const r = await removePriceQuoteAttachment(id);
      if (!r.ok) { toast.error(r.error ?? "ลบไฟล์ไม่สำเร็จ"); return; }
      toast.success("ลบไฟล์แล้ว");
      router.refresh();
    });
  }

  return (
    <FormPanel tone="primary" title="ไฟล์ใบเสนอราคา">
      {quote.attachments.length === 0 && <p className="text-xs text-muted-foreground">ยังไม่มีไฟล์แนบ — แนบ PDF หรือรูปถ่ายใบเสนอราคาของร้านนี้ (ไม่เกิน 10MB)</p>}
      <ul className="space-y-1.5">
        {quote.attachments.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-xs">
            <ImagePopupLink href={a.url} images={viewerImages(quote.attachments)} className="flex min-w-0 items-center gap-2 text-primary underline-offset-4 hover:underline">
              <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 truncate">{a.fileName ?? "ไฟล์แนบ"}</span>
            </ImagePopupLink>
            <Button type="button" variant="ghost" size="sm" className="h-8 px-2" disabled={busy} aria-label={`ลบไฟล์ ${a.fileName ?? "แนบ"} ของ ${quote.vendorName}`} onClick={() => remove(a.id)}>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
      <input ref={fileRef} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-label={`เลือกไฟล์ใบเสนอราคาของ ${quote.vendorName}`} onChange={(e) => upload(e.target.files?.[0])} />
      <Button type="button" variant="outline" size="sm" className="w-fit gap-1.5" loading={busy} onClick={() => fileRef.current?.click()}>
        <Paperclip className="h-3.5 w-3.5" aria-hidden="true" /> แนบไฟล์
      </Button>
    </FormPanel>
  );
}
