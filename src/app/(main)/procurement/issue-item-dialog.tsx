"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Minus, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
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
import { IssueSerialList } from "@/components/stock/issue-serial-list";
import { duplicateSerialIndexes, resizeSerials } from "@/lib/stock-serials";
import { ISSUE_MODE_TH, suggestIssueMode, type IssueMode } from "@/lib/procurement";
import { sessionErrorToast } from "@/lib/session-error";
import { NX_DIALOG } from "@/components/design/design-actions";
import "@/components/pm/nx-pm-dialogs.css";
import "@/components/procurement/nx-procurement-dialogs.css";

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
  /** เลขที่คำขอ — แสดงที่หัวหน้าต่าง */
  requestNo?: string;
};

/** ป้ายสั้นของวิธีจ่ายสำหรับการ์ดตัวเลือก (คำอธิบายเต็มอยู่ที่ ISSUE_MODE_TH) */
const MODE_SHORT: Record<IssueMode, string> = { consumable: "ของสิ้นเปลือง", internal: "จ่ายให้พนักงาน", customer: "ส่งมอบให้ลูกค้า", direct_asset: "สร้างเป็นอุปกรณ์เลย" };

// ของในคลัง จ่ายได้ 3 ทาง; ของนอกคลังใช้ 2 ทางเลือกแยก (รับเข้าคลัง / สร้างอุปกรณ์ตรง)
const STOCK_MODES: IssueMode[] = ["consumable", "internal", "customer"];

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
  const setMode2 = (m: IssueMode) => { setMode(m); setForm((f) => ({ ...f, mode: m === "customer" ? "customer" : "internal" })); };

  const [conNote, setConNote] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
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
    // หมวด 01/02 รหัสผูกแผนก — คิดใหม่เมื่อเปลี่ยนแผนกด้วย ("" = แผนกนี้เดาไม่ได้ ล้างค่าเดิมที่เป็นของแผนกก่อน)
    nextAssetId(catCode, form.deptId ? Number(form.deptId) : null).then((id) => { if (active) setAssetId(id); }).catch(() => {});
    return () => { active = false; };
  }, [offChoice, catCode, form.deptId]);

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
      const errs = validateIssueForm(form, mode === "customer" && !qtyInvalid ? qtyNum : 0);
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
            serialNos: mode === "customer" ? resizeSerials(form.serialNos, qtyNum) : undefined,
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
      const conSerials = resizeSerials(form.serialNos, qtyNum);
      if (duplicateSerialIndexes(conSerials).size > 0) {
        const errs = { serialNos: "S/N ซ้ำกัน — แก้ช่องที่ขึ้นสีแดงก่อนยืนยัน" };
        setIssueErrors(errs);
        focusFirstError(errs, { summaryRef: issueSummaryRef });
        return;
      }
      setIssueErrors({});
      start(async () => {
        try {
          const r = await issueRequestItem(item.id, { mode: "consumable", qty: qtyNum, note: conNote || null, receiveQty: conReceiveQty ? Number(conReceiveQty) : null, serialNos: conSerials });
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

  // ── แถบล่าง: กดแล้วได้อะไร ──
  const onHand = stock?.onHand ?? 0;
  const receiveNum = Number(mode === "consumable" ? conReceiveQty : form.receiveQty) || 0;
  const giveQty = oneAtATime ? Math.min(1, remaining) : qtyInvalid ? 0 : qtyNum;
  const stockLeft = onHand + receiveNum - giveQty;
  const leftAfter = remaining - giveQty;
  const snFilled = resizeSerials(form.serialNos, giveQty).filter((x) => x.trim() !== "").length;
  const setQtyNum = (n: number) => setQty(String(Math.min(remaining, Math.max(1, n))));
  const close = () => guardClose(false, (v) => !v && onClose());

  return (
    <>
    <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, (v) => !v && onClose()); }}>
      <DialogContent className={cn(NX_DIALOG, "nxpw nxqd max-w-[680px]")}>
        <DialogHeader>
          <DialogTitle>จ่ายรายการ #{item.lineNo}</DialogTitle>
          <DialogDescription>
            {[item.requestNo ? `คำขอ ${item.requestNo}` : null, item.requester?.name ? `ผู้ขอ ${item.requester.name}` : null].filter(Boolean).join(" · ") || "จ่ายของตามคำขอเบิก"}
          </DialogDescription>
        </DialogHeader>

        {/* ป้ายของรายการ: จ่ายไปแล้วบางส่วนต้องเห็นตั้งแต่บรรทัดแรก ไม่งั้นจะจ่ายซ้ำจำนวนเดิม */}
        <div className="nxqd-item">
          <div>
            <b>{item.itemDescription}</b><br />
            <span>ขอ <i>{item.quantity.toLocaleString()}</i> · จ่ายแล้ว <i>{item.issuedQty.toLocaleString()}</i> · เหลือ <i>{remaining.toLocaleString()}</i></span>
          </div>
          {linked
            ? <div className={onHand > 0 ? "stk" : "stk out"}><b>{onHand.toLocaleString()}</b><span>ชิ้นในคลัง</span></div>
            : <div className="stk"><span>ผู้ขอพิมพ์ชื่อเอง<br />ยังไม่ได้อยู่ในคลัง</span></div>}
        </div>

        {/* ── ของนอกคลัง: 2 ทางเลือก ── */}
        {!linked ? (
          <>
            <section className="nxpw-sec">
              <div className="nxpw-sh"><h3>ของชิ้นนี้จะทำอย่างไร</h3></div>
              <div className="nxqd-opts" style={{ "--n": 2 } as React.CSSProperties}>
                <button type="button" className="nxqd-opt" onClick={receiveIntoStock} disabled={pending}>
                  <b>รับเข้าคลังก่อน</b>
                  <small>สร้างรายการคลังใหม่ แล้วกลับมาเลือกวิธีจ่าย — ของที่เก็บเป็นสต็อก</small>
                </button>
                <button type="button" className="nxqd-opt" aria-pressed={offChoice === "direct"} onClick={() => setOffChoice(offChoice === "direct" ? "none" : "direct")}>
                  <b>สร้างเป็นอุปกรณ์เลย</b>
                  <small>ออกเลขครุภัณฑ์ ผูกกับคำขอนี้ — ของซื้อตรง เช่น เราเตอร์</small>
                </button>
              </div>
            </section>

            {offChoice === "direct" ? (
              <form onSubmit={submitDirect} className="contents">
                <FormErrorSummary ref={directSummaryRef} errors={directErrors} idPrefix="fd-" />
                <section className="nxpw-sec">
                  <div className="nxpw-g2">
                    <Field label="หมวดอุปกรณ์" required error={directErrors.catCode} id="fd-catCode">
                      <Select value={catCode} onChange={(e) => setCatCode(e.target.value)}>
                        {categories.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.nameTh}</option>)}
                      </Select>
                    </Field>
                    <Field label="Asset ID" required error={directErrors.assetId} id="fd-assetId" hint="เติมเลขถัดไปของหมวดให้อัตโนมัติ">
                      <Input value={assetId} onChange={(e) => setAssetId(e.target.value)} className="font-mono" spellCheck={false} autoCapitalize="off" />
                    </Field>
                  </div>
                  <div className="nxqd-g3">
                    <Field label="ยี่ห้อ"><Combobox value={brand} onChange={setBrand} options={[]} /></Field>
                    <Field label="รุ่น"><Input value={series} onChange={(e) => setSeries(e.target.value)} /></Field>
                    <Field label="S/N"><Input value={serialNo} onChange={(e) => setSerialNo(e.target.value)} className="font-mono" spellCheck={false} autoCapitalize="off" /></Field>
                  </div>
                  <div className="nxqd-g3">
                    <Field label="วันหมดประกัน"><DatePicker value={warrantyEnd} onChange={setWarrantyEnd} /></Field>
                    <Field label="ราคา"><Input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" /></Field>
                    <Field label="ผู้ขาย"><Combobox value={vendor} onChange={setVendor} options={vendorNames} /></Field>
                  </div>
                  <Field label="ผู้ใช้งาน" hint="เว้นว่างได้ — อุปกรณ์จะเป็นสถานะสำรอง">
                    <EmployeeCombobox value={emp} onChange={setEmp} allowCustom={false} />
                  </Field>
                </section>
                <div className="nxpw-foot">
                  <div className="nxpw-out">
                    <span>สร้างอุปกรณ์ <b className={assetId.trim() ? undefined : "no"}>{assetId.trim() || "ยังไม่มีเลข"}</b></span>
                    <span>{emp ? <>ผูกกับ <b>{emp.fullName}</b></> : "ไม่ผูกผู้ใช้ (สถานะสำรอง)"}</span>
                    <span>{remaining > 1 ? <>ค้างจ่ายอีก <b>{remaining - 1}</b></> : <><b>จ่ายครบ</b> รายการนี้ปิด</>}</span>
                  </div>
                  <div className="nxpw-acts">
                    {/* ล้างเลขที่ระบบเติมให้ด้วย — ไม่งั้นย้อนกลับแล้วกดปิดจะถูกถาม "ทิ้งการแก้ไข?" ทั้งที่ยังไม่ได้กรอกอะไร */}
                    <Button type="button" variant="outline" onClick={() => { setOffChoice("none"); setAssetId(""); }} disabled={pending}>ย้อนกลับ</Button>
                    <Button type="submit" variant="primary" loading={pending}>สร้างอุปกรณ์และจ่าย</Button>
                  </div>
                </div>
              </form>
            ) : (
              <div className="nxpw-foot">
                <div className="nxpw-out"><span>เลือกทางใดทางหนึ่งด้านบน</span></div>
                <div className="nxpw-acts"><Button type="button" variant="outline" onClick={close} disabled={pending}>ปิด</Button></div>
              </div>
            )}
          </>
        ) : (
          /* ── ของในคลัง: 3 วิธีจ่าย เห็นพร้อมกัน ── */
          <form onSubmit={submitStock} className="contents">
            <FormErrorSummary ref={issueSummaryRef} errors={issueErrors} />
            <section className="nxpw-sec">
              <div className="nxpw-sh"><h3>วิธีจ่าย</h3></div>
              <div className="nxqd-opts" role="radiogroup" aria-label="วิธีจ่าย">
                {STOCK_MODES.map((m) => (
                  <button key={m} type="button" className="nxqd-opt" role="radio" aria-checked={mode === m} onClick={() => setMode2(m)}>
                    <b>{MODE_SHORT[m]}{m === suggestion && <em>แนะนำ</em>}</b>
                    <small>{ISSUE_MODE_TH[m].hint}</small>
                    {m === "internal" && stock && !stock.canConvertToAsset && <small className="w">ของนี้ไม่ได้ตั้งค่าให้ออกเลขครุภัณฑ์</small>}
                  </button>
                ))}
              </div>
            </section>

            {/* จำนวน — หัวใจของการจ่ายบางส่วน อยู่เหนือฟอร์มเพราะต้องตัดสินใจก่อนกรอกอย่างอื่น */}
            {remaining > 1 && !oneAtATime && (
              <Field label="จ่ายกี่ชิ้น" error={issueErrors.qty} id="f-qty">
                <div className="nxqd-qty">
                  <div className="nxqd-step">
                    <button type="button" aria-label="ลดจำนวน" disabled={qtyInvalid || qtyNum <= 1} onClick={() => setQtyNum(qtyNum - 1)}><Minus className="nxpw-ico mx-auto" aria-hidden /></button>
                    <input id="f-qty" value={qty} onChange={(e) => setQty(e.target.value)} inputMode="numeric" aria-invalid={qtyInvalid || undefined} />
                    <button type="button" aria-label="เพิ่มจำนวน" disabled={!qtyInvalid && qtyNum >= remaining} onClick={() => setQtyNum(qtyInvalid ? 1 : qtyNum + 1)}><Plus className="nxpw-ico mx-auto" aria-hidden /></button>
                  </div>
                  {qtyNum === remaining
                    ? <span>จ่ายครบส่วนที่เหลือ</span>
                    : <Button type="button" variant="outline" onClick={() => setQty(String(remaining))}>จ่ายทั้งหมด {remaining.toLocaleString()}</Button>}
                </div>
              </Field>
            )}
            {oneAtATime && remaining > 1 && (
              <p className="nxqd-info">วิธีนี้ออกเลขครุภัณฑ์ให้เครื่องละใบ จึง<b>จ่ายครั้งละ 1 ชิ้น</b> — กดจ่ายซ้ำอีก {remaining - 1} ครั้งจนครบ</p>
            )}

            {(mode === "internal" || mode === "customer") && (
              <IssueStockForm value={form} onChange={(v) => { setForm(v); if (Object.keys(issueErrors).length > 0) setIssueErrors({}); }} departments={departments} sites={sites}
                vendorNames={vendorNames} onHand={onHand} unit="ชิ้น" allowModeToggle={false} showQty={false} showReceiveQty
                errors={issueErrors} serialCount={qtyInvalid ? 0 : qtyNum} />
            )}

            {mode === "consumable" && (
              <>
                <IssueSerialList value={form.serialNos} count={qtyInvalid ? 0 : qtyNum} foldable error={issueErrors.serialNos}
                  onChange={(v) => { setForm((f) => ({ ...f, serialNos: v })); if (issueErrors.serialNos) setIssueErrors({}); }} />
                {onHand <= 0 && (
                  <Field label="รับเข้าก่อนจ่าย (ชิ้น)" hint="ของในคลังหมด — ใส่จำนวนที่เพิ่งได้รับมาเพื่อรับเข้าแล้วจ่ายในครั้งเดียว">
                    <Input value={conReceiveQty} onChange={(e) => setConReceiveQty(e.target.value)} inputMode="numeric" className="max-w-40" />
                  </Field>
                )}
                {noteOpen || conNote ? (
                  <Field label="หมายเหตุ"><Textarea value={conNote} onChange={(e) => setConNote(e.target.value)} rows={2} autoFocus={noteOpen && !conNote} /></Field>
                ) : (
                  <button type="button" className="nxpw-more" onClick={() => setNoteOpen(true)}><Plus className="nxpw-ico" aria-hidden /> เพิ่มหมายเหตุ</button>
                )}
              </>
            )}

            <div className="nxpw-foot">
              <div className="nxpw-out">
                <span>ตัดคลัง <b className={giveQty > 0 ? undefined : "no"}>{giveQty > 0 ? `${giveQty.toLocaleString()} ชิ้น` : "จำนวนไม่ถูกต้อง"}</b></span>
                <span>คลังเหลือ <b className={stockLeft >= 0 ? undefined : "no"}>{stockLeft.toLocaleString()}</b></span>
                {mode !== "internal" && giveQty > 0 && snFilled > 0 && <span>S/N <b>{snFilled} จาก {giveQty}</b></span>}
                <span>
                  {leftAfter > 0
                    ? <>ค้างจ่ายอีก <b>{leftAfter.toLocaleString()}</b> · {stockLeft > 0 ? "ของยังมี จ่ายต่อได้" : <span className="no">ของหมด จะขึ้นเป็นรอของเข้า</span>}</>
                    : <><b>จ่ายครบ</b> รายการนี้ปิด</>}
                </span>
              </div>
              <div className="nxpw-acts">
                <Button type="button" variant="outline" onClick={close} disabled={pending}>ยกเลิก</Button>
                <Button type="submit" variant="primary" loading={pending}>ยืนยันจ่าย{giveQty > 0 ? ` ${giveQty.toLocaleString()} ชิ้น` : ""}</Button>
              </div>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
