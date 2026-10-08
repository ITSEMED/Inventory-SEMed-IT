"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ChevronDown, PackagePlus, PackageCheck } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { DatePicker } from "@/components/ui/date-picker";
import { Combobox } from "@/components/ui/combobox";
import { cn } from "@/lib/utils";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { buildIssuePayload, emptyIssueExtras } from "@/components/procurement/issue-asset-extras";
import { IssueStockForm, EMPTY_ISSUE_FORM, validateIssueForm, type IssueFormValue } from "@/components/stock/issue-stock-form";
import { issueRequestItem, receiveItemToStock } from "@/lib/actions/procurement-requests";
import { nextAssetId } from "@/lib/actions/assets";
import { ISSUE_MODE_TH, suggestIssueMode, type IssueMode } from "@/lib/procurement";
import { sessionErrorToast } from "@/lib/session-error";

type Dept = { id: number; name: string };
type SiteOpt = { id: number; code: string; name: string };
type Cat = { code: string; nameTh: string };

export type IssueItem = {
  id: number; lineNo: number; itemDescription: string; quantity: number;
  /** จ่ายไปแล้วกี่ชิ้น — ฟอร์มนี้จ่ายได้ไม่เกินส่วนที่เหลือ */
  issuedQty: number;
  stockItemId: number | null; categoryId: number | null; categoryCode: string | null;
  /** สิ่งที่ผู้ขอระบุไว้ตอนยื่นคำร้อง — ต้องตั้งค่าตั้งต้นให้ฟอร์มจ่ายของ ไม่งั้นระบบ
   *  ปลดระวางเครื่องเก่าอัตโนมัติไม่ทำงาน (ฟอร์มส่ง oldDisposition: "none" ทับ item.oldAssetId เสมอ) */
  requestKind?: string; oldAssetId?: number | null; oldAssetLabel?: string | null;
  /** ผู้ขอของใบนี้ — ตั้งเป็นผู้รับตั้งต้น (เคสส่วนใหญ่คนขอคือคนรับ) แก้ได้เสมอ
   *  เดิมเปิดมาว่างทุกครั้ง ต้องค้นชื่อซ้ำทั้งที่ใบบอกอยู่แล้วว่าใครขอ */
  requester?: { employeeId: number | null; name: string; departmentId: number | null; departmentName: string | null };
};

// ของในคลัง จ่ายได้ 3 ทาง; ของนอกคลังใช้ 2 ทางเลือกแยก (รับเข้าคลัง / สร้างอุปกรณ์ตรง)
const STOCK_MODES: IssueMode[] = ["internal", "customer", "consumable"];

export function IssueItemDialog({ item, stock, departments, sites, categories, vendorNames, onClose, onDone }: {
  item: IssueItem;
  stock: { canConvertToAsset: boolean; onHand: number } | null;
  departments: Dept[];
  sites: SiteOpt[];
  categories: Cat[];
  vendorNames: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const linked = item.stockItemId != null;
  const suggestion = useMemo(() => {
    const s = suggestIssueMode({ stockItemId: item.stockItemId }, stock);
    return s === "direct_asset" ? "internal" : s; // clamp (direct จัดการแยกในสาขา !linked)
  }, [item.stockItemId, stock]);
  const [mode, setMode] = useState<IssueMode>(suggestion);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pending, start] = useTransition();

  // ตั้งค่าตั้งต้นจากสิ่งที่ผู้ขอกรอกไว้: ทดแทนของเสีย/ของหาย + เครื่องเก่าที่ระบุมา
  // (ฟอร์มบอกผู้ขอไว้ว่า "เว้นว่างได้ — IT เลือกตอนจ่ายได้" แต่ถ้า IT ไม่เห็นค่าที่กรอกมา
  //  ก็จะไม่ได้เลือก แล้วเครื่องเก่าไม่ถูกปลดระวางทั้งที่ผู้ขอระบุไว้แล้ว)
  const seededExtras = useMemo(() => {
    const kind = item.requestKind;
    const extrasMode = kind === "replace_broken" ? "broken" : kind === "replace_lost" ? "lost" : "new";
    const base = emptyIssueExtras(extrasMode);
    if (extrasMode === "new" || item.oldAssetId == null) return base;
    return {
      ...base,
      oldAsset: { id: item.oldAssetId, assetId: item.oldAssetLabel ?? "", label: item.oldAssetLabel ?? "", category: "", status: "", user: null, place: null, department: null, serialNo: null, needsDisposal: false },
    };
  }, [item.requestKind, item.oldAssetId, item.oldAssetLabel]);

  const requesterEmp: Emp | null = item.requester?.employeeId != null
    ? { id: item.requester.employeeId, fullName: item.requester.name, department: item.requester.departmentName }
    : null;
  const initialForm = useMemo<IssueFormValue>(() => ({
    ...EMPTY_ISSUE_FORM,
    mode: mode === "customer" ? "customer" : "internal",
    emp: requesterEmp,
    deptId: item.requester?.departmentId != null ? String(item.requester.departmentId) : "",
    extras: seededExtras,
  }), []); // eslint-disable-line react-hooks/exhaustive-deps -- ค่าตั้งต้นครั้งเดียวตอน mount เท่านั้น (ไม่ตามอัปเดตตาม mode/seededExtras ที่เปลี่ยนทีหลัง — ตรงกับพฤติกรรม state เดิม)
  const [form, setForm] = useState<IssueFormValue>(initialForm);
  const [issueErrors, setIssueErrors] = useState<Record<string, string>>({});
  const issueSummaryRef = useRef<HTMLDivElement>(null);
  const setMode2 = (m: IssueMode) => { setMode(m); setForm((f) => ({ ...f, mode: m === "customer" ? "customer" : "internal" })); setPickerOpen(false); };

  const [conNote, setConNote] = useState("");
  const [conReceiveQty, setConReceiveQty] = useState("");

  // ── จ่ายบางส่วน ──
  // ขอ 2 มีของ 1 เป็นเรื่องปกติ ตั้งต้นให้เท่ากับส่วนที่เหลือ (เคสส่วนใหญ่จ่ายครบในครั้งเดียว)
  const remaining = Math.max(0, item.quantity - item.issuedQty);
  const [qty, setQty] = useState(String(remaining));
  const qtyNum = Number(qty);
  const qtyInvalid = !Number.isInteger(qtyNum) || qtyNum < 1 || qtyNum > remaining;
  /** โหมดที่ออกเลขครุภัณฑ์สร้างเครื่องได้ทีละตัว — ช่องจำนวนจึงไม่มีความหมาย */
  const oneAtATime = mode === "internal";

  // สาขาของนอกคลัง: เลือกก่อนว่าจะ "รับเข้าคลัง" หรือ "สร้างอุปกรณ์ตรง"
  const [offChoice, setOffChoice] = useState<"none" | "direct">("none");
  const [catCode, setCatCode] = useState(item.categoryCode ?? categories[0]?.code ?? "");
  const [assetId, setAssetId] = useState("");
  const [brand, setBrand] = useState("");
  const [series, setSeries] = useState("");
  const [serialNo, setSerialNo] = useState("");
  const [warrantyEnd, setWarrantyEnd] = useState("");
  const [price, setPrice] = useState("");
  const [vendor, setVendor] = useState("");
  const [emp, setEmp] = useState<Emp | null>(requesterEmp);

  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty =
    JSON.stringify(form) !== JSON.stringify(initialForm) ||
    conNote !== "" || conReceiveQty !== "" ||
    offChoice !== "none" || assetId !== "" || brand !== "" || series !== "" ||
    serialNo !== "" || warrantyEnd !== "" || price !== "" || vendor !== "" ||
    // เทียบกับผู้ขอที่ตั้งไว้ตั้งต้น ไม่ใช่ null — ไม่งั้นเปิดแล้วกดยกเลิกเฉย ๆ ก็โดนถาม "ทิ้งการแก้ไข?"
    (emp?.id ?? null) !== (requesterEmp?.id ?? null) || (emp?.fullName ?? "") !== (requesterEmp?.fullName ?? "");
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  // เลข Asset ID เติมอัตโนมัติ + คำนวณใหม่เมื่อเปลี่ยนหมวด
  useEffect(() => {
    if (offChoice !== "direct" || !catCode) return;
    let active = true;
    nextAssetId(catCode).then((id) => { if (active && id) setAssetId(id); }).catch(() => {});
    return () => { active = false; };
  }, [offChoice, catCode]);

  const done = (createdAssetId?: string) => {
    if (createdAssetId) {
      toast.success(`จ่ายแล้ว · สร้าง ${createdAssetId}`, {
        action: { label: "เปิดอุปกรณ์", onClick: () => window.open(`/assets/item/${createdAssetId}`, "_blank") },
      });
    } else {
      toast.success("จ่ายรายการแล้ว");
    }
    onDone();
  };

  const submitStock = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "internal" || mode === "customer") {
      const errs = validateIssueForm(form);
      if (mode === "customer" && qtyInvalid) errs.qty = `จ่ายได้ 1–${remaining} ชิ้น`;
      setIssueErrors(errs);
      if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef: issueSummaryRef }); return; }
      const p = buildIssuePayload(form.extras);
      start(async () => {
        try {
          const r = await issueRequestItem(item.id, {
            mode,
            // internal สร้างเครื่องทีละตัว ปล่อยให้ฝั่ง server บีบเองตามจำนวน pieces ที่กรอกมา
            qty: mode === "customer" ? qtyNum : undefined,
            employeeId: form.emp?.id ?? null,
            departmentId: form.deptId ? Number(form.deptId) : null,
            siteId: form.siteId ? Number(form.siteId) : null,
            approvedById: form.approverEmp?.id ?? null,
            approverName: form.approverEmp?.fullName ?? null,
            note: form.note || null,
            recipientOrg: form.recipientOrg || null,
            dataCategory: form.dataCategory || null,
            receiveQty: form.receiveQty ? Number(form.receiveQty) : null,
            vendorName: p.vendorName, warrantyEnd: p.warrantyEnd, pieces: p.pieces,
            oldAssetId: p.returnedOldAssetId,
            oldDisposition: p.returnedOldAssetId ? (p.returnedOldDisposition ?? "retired") : "none",
          });
          if (!r.success) { toast.error(r.error ?? "จ่ายไม่สำเร็จ"); return; }
          done(r.createdAssetId);
        } catch { sessionErrorToast(); }
      });
    } else {
      if (qtyInvalid) {
        setIssueErrors({ qty: `จ่ายได้ 1–${remaining} ชิ้น` });
        focusFirstError({ qty: `จ่ายได้ 1–${remaining} ชิ้น` }, { summaryRef: issueSummaryRef });
        return;
      }
      setIssueErrors({});
      start(async () => {
        try {
          const r = await issueRequestItem(item.id, { mode: "consumable", qty: qtyNum, note: conNote || null, receiveQty: conReceiveQty ? Number(conReceiveQty) : null });
          if (!r.success) { toast.error(r.error ?? "จ่ายไม่สำเร็จ"); return; }
          done();
        } catch { sessionErrorToast(); }
      });
    }
  };

  const receiveIntoStock = () => {
    start(async () => {
      try {
        const r = await receiveItemToStock(item.id, {});
        if (!r.success) { toast.error(r.error ?? "รับเข้าคลังไม่สำเร็จ"); return; }
        toast.success("รับเข้าคลังแล้ว — เลือกวิธีจ่ายได้เลย");
        onDone();
      } catch { sessionErrorToast(); }
    });
  };

  const [directErrors, setDirectErrors] = useState<Record<string, string>>({});
  const directSummaryRef = useRef<HTMLDivElement>(null);

  const submitDirect = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!catCode) errs.catCode = "กรุณาเลือกหมวดอุปกรณ์";
    if (!assetId.trim()) errs.assetId = "กรุณาระบุ Asset ID";
    setDirectErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef: directSummaryRef, prefix: "fd-" }); return; }
    start(async () => {
      try {
        const r = await issueRequestItem(item.id, {
          mode: "direct_asset",
          employeeId: emp?.id ?? null,
          asset: {
            categoryCode: catCode, assetId: assetId.trim(),
            brand: brand || null, series: series || null, serialNo: serialNo || null,
            warrantyEnd: warrantyEnd || null, purchasePrice: price ? Number(price) : null,
            vendorName: vendor || null,
          },
        });
        if (!r.success) { toast.error(r.error ?? "สร้างอุปกรณ์ไม่สำเร็จ"); return; }
        done(r.createdAssetId);
      } catch { sessionErrorToast(); }
    });
  };

  return (
    <>
    <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, (v) => !v && onClose()); }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>จ่ายรายการ #{item.lineNo}</DialogTitle>
          <DialogDescription>
            {item.itemDescription} × {item.quantity}
            {/* จ่ายไปแล้วบางส่วน = ต้องเห็นตั้งแต่บรรทัดแรก ไม่งั้นจะจ่ายซ้ำจำนวนเดิม */}
            {item.issuedQty > 0 && (
              <span className="ml-1.5 font-medium text-warm">
                · จ่ายแล้ว {item.issuedQty} · เหลืออีก {remaining}
              </span>
            )}
          </DialogDescription>
        </DialogHeader>

        {/* ── ของนอกคลัง: 2 ทางเลือก ── */}
        {!linked ? (
          <div className="space-y-3">
            <p className="rounded-lg border border-warm/30 bg-warm/[0.08] px-3 py-2 text-xs text-warm">
              รายการนี้ยังไม่ได้อยู่ในคลัง (ผู้ขอพิมพ์ชื่อเอง) — เลือกวิธีดำเนินการ
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button type="button" onClick={receiveIntoStock} disabled={pending}
                className="flex flex-col items-start gap-1 rounded-xl border border-border p-3 text-left transition-colors hover:border-primary/40 disabled:opacity-50">
                <span className="flex items-center gap-1.5 text-xs font-medium text-foreground"><PackageCheck className="h-4 w-4" /> รับเข้าคลังก่อน</span>
                <span className="text-2xs text-muted-foreground">สร้างรายการคลังใหม่ แล้วค่อยจ่าย (ของที่เก็บเป็นสต๊อก)</span>
              </button>
              <button type="button" onClick={() => setOffChoice(offChoice === "direct" ? "none" : "direct")} aria-pressed={offChoice === "direct"}
                className={cn("flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors",
                  offChoice === "direct" ? "border-primary/45 bg-primary/10" : "border-border hover:border-primary/40")}>
                <span className="flex items-center gap-1.5 text-xs font-medium text-foreground"><PackagePlus className="h-4 w-4" /> สร้างเป็นอุปกรณ์ตรง</span>
                <span className="text-2xs text-muted-foreground">ออก Asset ID · ผูกคำขอ/PO อัตโนมัติ (ของซื้อตรง เช่น เราเตอร์)</span>
              </button>
            </div>

            {offChoice === "direct" && (
              <form onSubmit={submitDirect} className="contents">
              <div className="grid gap-3 rounded-xl border border-border bg-muted/10 p-3">
                <FormErrorSummary ref={directSummaryRef} errors={directErrors} idPrefix="fd-" />
                {/* 8 ช่องนี้บีบ 2 คอลัมน์บนจอ 375px แล้วเหลือช่องละ ~150px — พิมพ์ S/N ยาว ๆ ไม่เห็นทั้งค่า */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="หมวดอุปกรณ์" required error={directErrors.catCode} id="fd-catCode">
                    <Select value={catCode} onChange={(e) => setCatCode(e.target.value)}>
                      {categories.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.nameTh}</option>)}
                    </Select>
                  </Field>
                  <Field label="Asset ID" required error={directErrors.assetId} id="fd-assetId" hint="เติมเลขถัดไปของหมวดให้อัตโนมัติ">
                    <Input value={assetId} onChange={(e) => setAssetId(e.target.value)} className="font-mono" spellCheck={false} autoCapitalize="off" />
                  </Field>
                  <Field label="ยี่ห้อ"><Combobox value={brand} onChange={setBrand} options={[]} /></Field>
                  <Field label="รุ่น"><Input value={series} onChange={(e) => setSeries(e.target.value)} /></Field>
                  <Field label="S/N"><Input value={serialNo} onChange={(e) => setSerialNo(e.target.value)} className="font-mono" spellCheck={false} autoCapitalize="off" /></Field>
                  <Field label="วันหมดประกัน"><DatePicker value={warrantyEnd} onChange={setWarrantyEnd} /></Field>
                  <Field label="ราคา"><Input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" /></Field>
                  <Field label="ผู้ขาย"><Combobox value={vendor} onChange={setVendor} options={vendorNames} /></Field>
                </div>
                <Field label="ผู้ใช้งาน (เว้นว่างได้ — อุปกรณ์จะเป็นสถานะสำรอง)">
                  <EmployeeCombobox value={emp} onChange={setEmp} allowCustom={false} />
                </Field>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" onClick={() => setOffChoice("none")} disabled={pending}>ย้อนกลับ</Button>
                  <Button type="submit" variant="primary" loading={pending}>สร้างอุปกรณ์ + ผูกคำขอ</Button>
                </div>
              </div>
              </form>
            )}

            {offChoice === "none" && (
              <DialogFooter><Button variant="ghost" onClick={() => guardClose(false, (v) => !v && onClose())} disabled={pending}>ปิด</Button></DialogFooter>
            )}
          </div>
        ) : (
          /* ── ของในคลัง: 3 โหมดจ่าย ── */
          <form onSubmit={submitStock} className="contents">
            <FormErrorSummary ref={issueSummaryRef} errors={issueErrors} />
            <div className="flex items-center gap-2 rounded-xl border border-border bg-card/50 px-3 py-2">
              <span className="text-2xs text-muted-foreground">วิธีจ่าย</span>
              <span className="min-w-0 truncate text-xs font-medium text-foreground">{ISSUE_MODE_TH[mode].label}</span>
              <button type="button" onClick={() => setPickerOpen((v) => !v)} aria-expanded={pickerOpen}
                className="ml-auto flex shrink-0 items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-2xs font-medium text-foreground transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                เปลี่ยนวิธี <ChevronDown className={cn("h-3 w-3 transition-transform", pickerOpen && "rotate-180")} />
              </button>
            </div>

            {pickerOpen && (
              <div className="space-y-1.5" role="radiogroup" aria-label="วิธีจ่าย">
                {STOCK_MODES.map((m) => {
                  const suggested = m === suggestion;
                  const reason = m === "internal" && stock && !stock.canConvertToAsset ? "ของนี้ไม่ได้ตั้งค่าให้ออก Asset ID" : null;
                  return (
                    <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode2(m)}
                      className={cn("w-full rounded-xl border p-2.5 text-left transition-colors",
                        mode === m ? "border-primary/45 bg-primary/10" : "border-border hover:border-primary/30",
                        !suggested && mode !== m && "opacity-70")}>
                      <p className="text-xs font-medium text-foreground">{ISSUE_MODE_TH[m].label}{suggested && <span className="ml-1.5 text-2xs text-primary">แนะนำ</span>}</p>
                      <p className="text-2xs text-muted-foreground">{ISSUE_MODE_TH[m].hint}</p>
                      {reason && <p className="mt-0.5 text-2xs text-warm">{reason}</p>}
                    </button>
                  );
                })}
              </div>
            )}

            {/* ช่องจำนวน — หัวใจของการจ่ายบางส่วน วางไว้เหนือฟอร์มเพราะต้องตัดสินใจก่อนกรอกอย่างอื่น */}
            {remaining > 1 && !oneAtATime && (
              <Field label={`จ่ายกี่ชิ้น (เหลือ ${remaining})`} error={issueErrors.qty} id="f-qty"
                hint={`ขอ ${item.quantity} ชิ้น${item.issuedQty > 0 ? ` · จ่ายไปแล้ว ${item.issuedQty}` : ""} — จ่ายไม่ครบได้ ส่วนที่เหลือค้างไว้จ่ายต่อ (ของในคลังหมดจะขึ้นเป็น "รอของเข้า")`}>
                <Input
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  inputMode="numeric"
                  className="max-w-28"
                />
              </Field>
            )}
            {oneAtATime && remaining > 1 && (
              <p className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-2xs text-muted-foreground">
                วิธีนี้ออกเลขครุภัณฑ์ให้เครื่องละใบ จึงจ่ายได้ครั้งละ 1 ชิ้น — กดจ่ายซ้ำอีก {remaining - 1} ครั้งจนครบ
              </p>
            )}

            {(mode === "internal" || mode === "customer") && (
              <IssueStockForm value={form} onChange={setForm} departments={departments} sites={sites}
                vendorNames={vendorNames} onHand={stock?.onHand ?? 0} unit="ชิ้น" allowModeToggle={false} showQty={false} showReceiveQty
                errors={issueErrors} />
            )}

            {mode === "consumable" && (
              <div className="grid gap-3">
                <p className="text-xs text-muted-foreground">คงเหลือ {stock?.onHand ?? 0} ชิ้น · จะตัดสต๊อก {qtyInvalid ? "—" : qtyNum} ชิ้น</p>
                {(stock?.onHand ?? 0) <= 0 && (
                  <Field label="รับเข้าก่อนจ่าย (ชิ้น)">
                    <Input value={conReceiveQty} onChange={(e) => setConReceiveQty(e.target.value)} inputMode="numeric" />
                  </Field>
                )}
                <Field label="หมายเหตุ"><Textarea value={conNote} onChange={(e) => setConNote(e.target.value)} /></Field>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, (v) => !v && onClose())} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>ยืนยันจ่าย</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
