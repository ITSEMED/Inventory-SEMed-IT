"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { Combobox } from "@/components/ui/combobox";
import { cn } from "@/lib/utils";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { buildIssuePayload } from "@/components/procurement/issue-asset-extras";
import { IssueStockForm, EMPTY_ISSUE_FORM, validateIssueForm, type IssueFormValue } from "@/components/stock/issue-stock-form";
import { issueRequestItem } from "@/lib/actions/procurement-requests";
import { nextAssetId } from "@/lib/actions/assets";
import { ISSUE_MODE_TH, suggestIssueMode, type IssueMode } from "@/lib/procurement";

type Dept = { id: number; name: string };
type SiteOpt = { id: number; code: string; name: string };
type Cat = { code: string; nameTh: string };

export type IssueItem = {
  id: number; lineNo: number; itemDescription: string; quantity: number;
  stockItemId: number | null; categoryId: number | null; categoryCode: string | null;
};

const MODES: IssueMode[] = ["internal", "customer", "consumable", "direct_asset"];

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
  const suggestion = useMemo(() => suggestIssueMode({ stockItemId: item.stockItemId }, stock), [item.stockItemId, stock]);
  const [mode, setMode] = useState<IssueMode>(suggestion);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pending, start] = useTransition();

  // internal / customer ใช้ฟอร์มเบิกร่วม (ล็อกโหมดตามที่เลือกด้านบน)
  const [form, setForm] = useState<IssueFormValue>({ ...EMPTY_ISSUE_FORM, mode: mode === "customer" ? "customer" : "internal" });
  useEffect(() => { setForm((f) => ({ ...f, mode: mode === "customer" ? "customer" : "internal" })); }, [mode]);

  // consumable
  const [conNote, setConNote] = useState("");
  const [conReceiveQty, setConReceiveQty] = useState("");

  // direct_asset — ฟอร์มสั้น
  const [catCode, setCatCode] = useState(item.categoryCode ?? categories[0]?.code ?? "");
  const [assetId, setAssetId] = useState("");
  const [brand, setBrand] = useState("");
  const [series, setSeries] = useState("");
  const [serialNo, setSerialNo] = useState("");
  const [warrantyEnd, setWarrantyEnd] = useState("");
  const [price, setPrice] = useState("");
  const [vendor, setVendor] = useState("");
  const [emp, setEmp] = useState<Emp | null>(null);

  // เลขครุภัณฑ์เติมอัตโนมัติ + คำนวณใหม่เมื่อเปลี่ยนหมวด
  useEffect(() => {
    if (mode !== "direct_asset" || !catCode) return;
    let active = true;
    nextAssetId(catCode).then((id) => { if (active && id) setAssetId(id); });
    return () => { active = false; };
  }, [mode, catCode]);

  const reasonNotSuggested = (m: IssueMode): string | null => {
    if (m === "internal" && stock && !stock.canConvertToAsset) return "ของนี้ไม่ได้ตั้งค่าให้ออกเลขครุภัณฑ์";
    if ((m === "internal" || m === "customer" || m === "consumable") && item.stockItemId == null) return "รายการนี้ไม่ได้ผูกกับคลัง";
    if (m === "direct_asset" && item.stockItemId != null) return "รายการนี้ผูกกับคลังอยู่ — ปกติจ่ายจากคลัง";
    return null;
  };

  const done = (createdAssetId?: string) => {
    if (createdAssetId) {
      toast.success(`สร้าง ${createdAssetId} แล้ว`, {
        action: { label: "กรอกสเปคเพิ่ม", onClick: () => window.open(`/assets/item/${createdAssetId}`, "_blank") },
      });
    } else {
      toast.success("จ่ายรายการแล้ว");
    }
    onDone();
  };

  const submit = () => {
    if (mode === "internal" || mode === "customer") {
      const bad = validateIssueForm(form);
      if (bad) { toast.error(bad); return; }
      const p = buildIssuePayload(form.extras);
      start(async () => {
        const r = await issueRequestItem(item.id, {
          mode,
          employeeId: form.emp?.id ?? null,
          departmentId: form.deptId ? Number(form.deptId) : null,
          siteId: form.siteId ? Number(form.siteId) : null,
          approverName: form.approverName || null,
          note: form.note || null,
          recipientOrg: form.recipientOrg || null,
          dataCategory: form.dataCategory || null,
          receiveQty: form.receiveQty ? Number(form.receiveQty) : null,
          serialNo: p.pieces ? null : undefined,
          vendorName: p.vendorName, warrantyEnd: p.warrantyEnd, pieces: p.pieces,
          oldAssetId: p.returnedOldAssetId,
          oldDisposition: p.returnedOldAssetId ? (p.returnedOldDisposition ?? "retired") : "none",
        });
        if (!r.success) { toast.error(r.error ?? "จ่ายไม่สำเร็จ"); return; }
        done(r.createdAssetId);
      });
    } else if (mode === "consumable") {
      start(async () => {
        const r = await issueRequestItem(item.id, { mode, note: conNote || null, receiveQty: conReceiveQty ? Number(conReceiveQty) : null });
        if (!r.success) { toast.error(r.error ?? "จ่ายไม่สำเร็จ"); return; }
        done();
      });
    } else {
      if (!assetId.trim() || !catCode) { toast.error("ต้องระบุหมวดและเลขครุภัณฑ์"); return; }
      start(async () => {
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
      });
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>จ่ายรายการ #{item.lineNo}</DialogTitle>
          <DialogDescription>{item.itemDescription} × {item.quantity}</DialogDescription>
        </DialogHeader>

        {/* วิธีจ่าย + ปุ่มเปลี่ยน */}
        <div className="flex items-center gap-2 rounded-xl border border-border bg-card/50 px-3 py-2">
          <span className="text-2xs text-muted-foreground">วิธีจ่าย</span>
          <span className="text-xs font-medium text-foreground">{ISSUE_MODE_TH[mode].label}</span>
          <button type="button" onClick={() => setPickerOpen((v) => !v)} aria-expanded={pickerOpen}
            className="ml-auto text-2xs text-primary hover:underline">
            {pickerOpen ? "ปิด" : "เปลี่ยน"}
          </button>
        </div>

        {pickerOpen && (
          <div className="space-y-1.5" role="radiogroup" aria-label="วิธีจ่าย">
            {MODES.map((m) => {
              const suggested = m === suggestion;
              const reason = reasonNotSuggested(m);
              return (
                <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => { setMode(m); setPickerOpen(false); }}
                  className={cn("w-full rounded-xl border p-2.5 text-left transition-colors",
                    mode === m ? "border-primary/45 bg-primary/10" : "border-border hover:border-primary/30",
                    !suggested && mode !== m && "opacity-70")}>
                  <p className="text-xs font-medium text-foreground">{ISSUE_MODE_TH[m].label}{suggested && <span className="ml-1.5 text-2xs text-primary">แนะนำ</span>}</p>
                  <p className="text-2xs text-muted-foreground">{ISSUE_MODE_TH[m].hint}</p>
                  {!suggested && reason && <p className="mt-0.5 text-2xs text-amber-600 dark:text-amber-400">{reason}</p>}
                </button>
              );
            })}
          </div>
        )}

        {/* ── เนื้อฟอร์มตามโหมด ── */}
        {(mode === "internal" || mode === "customer") && (
          <IssueStockForm value={form} onChange={setForm} departments={departments} sites={sites}
            vendorNames={vendorNames} onHand={stock?.onHand ?? 0} unit="ชิ้น" allowModeToggle={false} showQty={false} showReceiveQty />
        )}

        {mode === "consumable" && (
          <div className="grid gap-3">
            <p className="text-xs text-muted-foreground">คงเหลือ {stock?.onHand ?? 0} ชิ้น · จะตัดสต๊อก {item.quantity} ชิ้น</p>
            {(stock?.onHand ?? 0) <= 0 && (
              <Field label="รับเข้าก่อนจ่าย (ชิ้น)">
                <Input value={conReceiveQty} onChange={(e) => setConReceiveQty(e.target.value)} inputMode="numeric" />
              </Field>
            )}
            <Field label="หมายเหตุ"><Textarea value={conNote} onChange={(e) => setConNote(e.target.value)} /></Field>
          </div>
        )}

        {mode === "direct_asset" && (
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="หมวดอุปกรณ์">
                <Select value={catCode} onChange={(e) => setCatCode(e.target.value)}>
                  {categories.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.nameTh}</option>)}
                </Select>
              </Field>
              <Field label="Asset ID" hint="เติมเลขถัดไปของหมวดให้อัตโนมัติ">
                <Input value={assetId} onChange={(e) => setAssetId(e.target.value)} className="font-mono" />
              </Field>
              <Field label="ยี่ห้อ"><Combobox value={brand} onChange={setBrand} options={[]} /></Field>
              <Field label="รุ่น"><Input value={series} onChange={(e) => setSeries(e.target.value)} /></Field>
              <Field label="S/N"><Input value={serialNo} onChange={(e) => setSerialNo(e.target.value)} className="font-mono" /></Field>
              <Field label="วันหมดประกัน"><DatePicker value={warrantyEnd} onChange={setWarrantyEnd} /></Field>
              <Field label="ราคา"><Input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" /></Field>
              <Field label="ผู้ขาย"><Combobox value={vendor} onChange={setVendor} options={vendorNames} /></Field>
            </div>
            <Field label="ผู้ใช้งาน (เว้นว่างได้ — อุปกรณ์จะเป็นสถานะสำรอง)">
              <EmployeeCombobox value={emp} onChange={setEmp} allowCustom={false} />
            </Field>
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={pending}>ยกเลิก</Button>
          <Button variant="primary" loading={pending} onClick={submit}>ยืนยันจ่าย</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
