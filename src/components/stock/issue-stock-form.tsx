"use client";

import { Users, Building2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { IssueAssetExtras, emptyIssueExtras, type IssueExtrasValue } from "@/components/procurement/issue-asset-extras";
import { searchItTechnicians } from "@/lib/actions/lookups";

type Dept = { id: number; name: string };
type SiteOpt = { id: number; code: string; name: string };

/** ค่าฟอร์มเบิก — controlled ทั้งก้อน ผู้เรียกเป็นคนถือ state และยิง action เอง */
export type IssueFormValue = {
  mode: "internal" | "customer";
  qty: string;
  emp: Emp | null;
  deptId: string;
  siteId: string;
  documentNo: string;
  /** ผู้อนุมัติ — เดิมเป็นข้อความอิสระเลือกจากรายชื่อ hardcode (IT_APPROVERS) ผูกกลับไปหาคนจริงไม่ได้
   *  (ดู A7 ใน vectorized-marinating-thimble.md) ตอนนี้เลือกจากทะเบียนพนักงาน IT จริงผ่าน searchItTechnicians */
  approverEmp: Emp | null;
  note: string;
  recipientOrg: string;
  dataCategory: string;
  receiveQty: string;
  extras: IssueExtrasValue;
};

export const EMPTY_ISSUE_FORM: IssueFormValue = {
  mode: "internal", qty: "", emp: null, deptId: "", siteId: "", documentNo: "",
  approverEmp: null, note: "", recipientOrg: "", dataCategory: "", receiveQty: "",
  extras: emptyIssueExtras(),
};

/**
 * คืน per-field errors (คีย์ตรงกับ id="f-<key>" ที่ครอบ Field ไว้ในไฟล์นี้) — เดิมคืน string เดียว
 * แล้ว caller ยิง toast.error(bad) ผิดกติกา error-placement (validation ต้องขึ้นใต้ช่อง ไม่ใช่ toast)
 * caller ทั้ง 2 จุด (stock-row-actions.tsx, issue-item-dialog.tsx) ต้องส่ง errors ที่ได้กลับเข้า
 * <IssueStockForm errors> ด้วยเสมอ ไม่งั้นข้อความจะไม่โผล่ที่ไหนเลย
 */
export function validateIssueForm(v: IssueFormValue): Record<string, string> {
  const errs: Record<string, string> = {};
  if (v.mode === "customer" && !v.recipientOrg.trim()) errs.recipientOrg = "กรุณาระบุชื่อบริษัท/ลูกค้าที่รับ";
  if (v.mode === "internal" && !v.emp?.id) errs.emp = "กรุณาระบุผู้เบิก";
  if (v.mode === "internal" && v.extras.mode !== "new" && !v.extras.oldAsset) errs.oldAsset = "โหมดทดแทนต้องเลือกอุปกรณ์เดิมที่จะปลดระวาง — เลือกได้ที่ช่องด้านล่าง";
  return errs;
}

interface Props {
  value: IssueFormValue;
  onChange: (v: IssueFormValue) => void;
  departments: Dept[];
  sites?: SiteOpt[];
  vendorNames?: string[];
  onHand: number;
  unit: string;
  /** ให้เลือกโหมด internal/customer ได้ (หน้าคลัง = true) */
  allowModeToggle?: boolean;
  /** แสดงช่องจำนวน (หน้าคลัง customer/consumable ต้องระบุ; procurement จ่ายเต็มจำนวนรายการ = ซ่อน) */
  showQty?: boolean;
  /** แสดงกล่อง "รับเข้าก่อนจ่าย" เมื่อของหมด */
  showReceiveQty?: boolean;
  /** ของนี้ตั้งค่าไว้ให้ "เบิกใช้ในองค์กร" แปลงเป็น Asset ID ได้จริงไหม — false = เตือนก่อนกด (ของสิ้นเปลืองทั่วไป
   *  เช่นสายไฟ/หมึกไม่ควรมี Asset ID) เดิมหน้าคลังไม่เช็คช่องนี้เลยต่างจาก procurement ที่เตือนอยู่แล้ว */
  canConvertToAsset?: boolean;
  /** จาก validateIssueForm(value) — ผู้เรียกต้อง setState แล้วส่งกลับเข้ามาตอน submit ไม่ผ่าน */
  errors?: Record<string, string>;
}

export function IssueStockForm({ value, onChange, departments, sites = [], vendorNames = [], onHand, unit, allowModeToggle = true, showQty = true, showReceiveQty = false, canConvertToAsset = true, errors = {} }: Props) {
  const set = <K extends keyof IssueFormValue>(k: K, val: IssueFormValue[K]) => onChange({ ...value, [k]: val });
  // เลือกพนักงานแล้วดึงแผนกมาเติมให้อัตโนมัติ (เหมือนฟอร์มสาธารณะ procurement-request/loan-request) —
  // เดิมช่อง emp กับ deptId เป็นอิสระต่อกันโดยสิ้นเชิง ต้องเลือกแผนกเองซ้ำทุกครั้ง (ผู้ใช้แจ้ง 2569-09-03)
  function pickEmp(e: Emp | null) {
    const dept = e?.department ? departments.find((d) => d.name === e.department) : undefined;
    onChange({ ...value, emp: e, deptId: dept ? String(dept.id) : value.deptId });
  }

  return (
    <div className="grid gap-3">
      {allowModeToggle && (
        <div className="mb-1 flex gap-2 rounded-lg border border-border bg-muted/20 p-1">
          <button type="button" onClick={() => set("mode", "internal")}
            className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              value.mode === "internal" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted/40")}>
            <Users className="h-3.5 w-3.5" /> ใช้ในองค์กร
          </button>
          <button type="button" onClick={() => set("mode", "customer")}
            className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              value.mode === "customer" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted/40")}>
            <Building2 className="h-3.5 w-3.5" /> ให้ลูกค้า
          </button>
        </div>
      )}

      {showReceiveQty && onHand <= 0 && (
        <div className="rounded-xl border border-warm/30 bg-warm/10 p-3 text-xs">
          <p className="font-medium text-warm">คงเหลือ {onHand} {unit} — ไม่พอจ่าย</p>
          <label className="mt-2 flex items-center gap-2">
            รับเข้าก่อน
            <Input value={value.receiveQty} onChange={(e) => set("receiveQty", e.target.value)} inputMode="numeric" className="h-8 w-24" aria-label="จำนวนที่รับเข้าก่อนจ่าย" />
            {unit}
          </label>
        </div>
      )}

      {value.mode === "customer" && (
        <>
          {showQty && (
            <div className="grid grid-cols-2 gap-3">
              <Field label={`จำนวน (${unit})`}>
                {/* min/max ของ <input type=number> ใช้ได้แค่ตอน submit ผ่าน <form> จริง ที่นี่ไม่ใช่ (onClick ปุ่มยืนยัน)
                    จึงไม่บังคับอะไรเลยจนกว่าจะส่งไปเซิร์ฟเวอร์แล้วโดนเด้งกลับ — clamp เองตรงนี้ให้รู้ผลทันที */}
                <Input type="number" min={1} max={onHand} value={value.qty}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    set("qty", e.target.value === "" ? "" : String(Number.isFinite(n) ? Math.min(Math.max(n, 0), onHand) : n));
                  }} />
              </Field>
              <Field label="เลขที่เอกสาร">
                <Input value={value.documentNo} onChange={(e) => set("documentNo", e.target.value)} />
              </Field>
            </div>
          )}
          <Field label="บริษัท/ลูกค้าที่รับ" required error={errors.recipientOrg} id="f-recipientOrg">
            <Input value={value.recipientOrg} onChange={(e) => set("recipientOrg", e.target.value)} placeholder="เช่น บริษัท เอบีซี จำกัด" />
          </Field>
          <Field label="ประเภทข้อมูลที่ส่ง (PDPA)">
            <Input value={value.dataCategory} onChange={(e) => set("dataCategory", e.target.value)} placeholder="เช่น ผลตรวจสุขภาพ, รูป X-ray" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="ผู้ดำเนินการส่งมอบ">
              <EmployeeCombobox value={value.emp} onChange={pickEmp} allowCustom={false} />
            </Field>
            <Field label="แผนกผู้เบิก">
              <Select value={value.deptId} onChange={(e) => set("deptId", e.target.value)}>
                <option value="">— เลือกแผนก —</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="ผู้อนุมัติ">
            <EmployeeCombobox value={value.approverEmp} onChange={(e) => set("approverEmp", e)} search={searchItTechnicians} allowCustom={false} placeholder="เลือกเจ้าหน้าที่ IT..." />
          </Field>
          <Field label="หมายเหตุ">
            <Textarea value={value.note} onChange={(e) => set("note", e.target.value)} />
          </Field>
        </>
      )}

      {value.mode === "internal" && (
        <>
          {canConvertToAsset ? (
            <p className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
              ระบบจะสร้าง Asset ID อัตโนมัติ (ชุด = หลายชิ้นต่อการหักสต๊อก 1 หน่วย) ลงทะเบียนเป็นทรัพย์สิน IT
            </p>
          ) : (
            <p className="rounded-lg border border-warm/30 bg-warm/10 px-3 py-2 text-xs text-warm">
              รายการนี้ไม่ได้ตั้งค่าไว้ว่าเป็นของที่ควรมี Asset ID (เช่น ของสิ้นเปลืองทั่วไป) แต่การเบิกด้วยวิธีนี้จะสร้าง Asset ID ให้เสมอ —
              ตรวจสอบให้แน่ใจว่าของชิ้นนี้ควรลงทะเบียนเป็นทรัพย์สิน IT จริงก่อนกดยืนยัน
            </p>
          )}
          <Field label="ผู้เบิก" required error={errors.emp} id="f-emp">
            <EmployeeCombobox value={value.emp} onChange={pickEmp} allowCustom={false} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="แผนก">
              <Select value={value.deptId} onChange={(e) => set("deptId", e.target.value)}>
                <option value="">— เลือกแผนก —</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </Field>
            <Field label="สาขา">
              <Select value={value.siteId} onChange={(e) => set("siteId", e.target.value)}>
                <option value="">— ไม่ระบุ —</option>
                {sites.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="เลขที่เอกสาร">
              <Input value={value.documentNo} onChange={(e) => set("documentNo", e.target.value)} />
            </Field>
            <Field label="ผู้อนุมัติ">
              <EmployeeCombobox value={value.approverEmp} onChange={(e) => set("approverEmp", e)} search={searchItTechnicians} allowCustom={false} placeholder="เลือกเจ้าหน้าที่ IT..." />
            </Field>
          </div>
          <IssueAssetExtras value={value.extras} onChange={(e) => set("extras", e)} vendorNames={vendorNames} employeeId={value.emp?.id ?? null} oldAssetError={errors.oldAsset} />
          <Field label="หมายเหตุ">
            <Textarea value={value.note} onChange={(e) => set("note", e.target.value)} />
          </Field>
        </>
      )}
    </div>
  );
}
