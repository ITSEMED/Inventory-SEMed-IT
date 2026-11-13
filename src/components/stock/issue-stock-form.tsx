"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { todayISOInThailand } from "@/lib/utils";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { IssueAssetExtras, emptyIssueExtras, type IssueExtrasValue } from "@/components/procurement/issue-asset-extras";
import { searchItTechnicians } from "@/lib/actions/lookups";
import { QtyStepper } from "./stock-dialog-parts";
import { IssueSerialList } from "./issue-serial-list";
import { duplicateSerialIndexes, resizeSerials } from "@/lib/stock-serials";

type Dept = { id: number; name: string };
type SiteOpt = { id: number; code: string; name: string };

/** ค่าฟอร์มเบิก — controlled ทั้งก้อน ผู้เรียกเป็นคนถือ state และยิง action เอง */
export type IssueFormValue = {
  /** consumable = ตัดคลังอย่างเดียว ไม่ออกเลขครุภัณฑ์ (เฉพาะหน้าคลัง — คำขอเบิกจัดการโหมดนี้เองใน issue-item-dialog) */
  mode: "internal" | "customer" | "consumable";
  qty: string;
  emp: Emp | null;
  deptId: string;
  siteId: string;
  documentNo: string;
  /** วันที่จ่ายจริง (yyyy-mm-dd) — ว่าง = วันนี้ ใช้ย้อนบันทึกของที่จ่ายไปแล้วแต่เพิ่งมาลงระบบ */
  txnDate: string;
  /** ผู้อนุมัติ — เดิมเป็นข้อความอิสระเลือกจากรายชื่อ hardcode (IT_APPROVERS) ผูกกลับไปหาคนจริงไม่ได้
   *  (ดู A7 ใน vectorized-marinating-thimble.md) ตอนนี้เลือกจากทะเบียนพนักงาน IT จริงผ่าน searchItTechnicians */
  approverEmp: Emp | null;
  note: string;
  recipientOrg: string;
  dataCategory: string;
  receiveQty: string;
  extras: IssueExtrasValue;
  /** consumable/customer: S/N รายชิ้น (ไม่บังคับ) — ส่งด้วย resizeSerials(serialNos, จำนวนที่จ่าย) */
  serialNos: string[];
};

export const EMPTY_ISSUE_FORM: IssueFormValue = {
  mode: "internal", qty: "", emp: null, deptId: "", siteId: "", documentNo: "", txnDate: "",
  approverEmp: null, note: "", recipientOrg: "", dataCategory: "", receiveQty: "",
  extras: emptyIssueExtras(),
  serialNos: [],
};

/**
 * คืน per-field errors (คีย์ตรงกับ id="f-<key>" ที่ครอบ Field ไว้ในไฟล์นี้) — เดิมคืน string เดียว
 * แล้ว caller ยิง toast.error(bad) ผิดกติกา error-placement (validation ต้องขึ้นใต้ช่อง ไม่ใช่ toast)
 * caller ทั้ง 2 จุด (stock-row-actions.tsx, issue-item-dialog.tsx) ต้องส่ง errors ที่ได้กลับเข้า
 * <IssueStockForm errors> ด้วยเสมอ ไม่งั้นข้อความจะไม่โผล่ที่ไหนเลย
 */
export function validateIssueForm(v: IssueFormValue, serialCount?: number): Record<string, string> {
  const errs: Record<string, string> = {};
  if (v.mode === "customer" && !v.recipientOrg.trim()) errs.recipientOrg = "กรุณาระบุชื่อบริษัท/ลูกค้าที่รับ";
  if (v.mode === "internal" && !v.emp?.id) errs.emp = "กรุณาระบุผู้เบิก";
  if (v.mode === "internal" && v.extras.mode !== "new" && !v.extras.oldAsset) errs.oldAsset = "โหมดทดแทนต้องเลือกอุปกรณ์เดิมที่จะปลดระวาง — เลือกได้ที่ช่องด้านล่าง";
  // นับเฉพาะช่องที่มองเห็น (serialCount) — ลดจำนวนที่จ่ายลงแล้ว S/N ของช่องท้ายที่ถูกซ่อนไปไม่ถูกส่งและไม่ควรฟ้อง
  if (v.mode !== "internal" && duplicateSerialIndexes(resizeSerials(v.serialNos, serialCount ?? v.serialNos.length)).size > 0) errs.serialNos = "S/N ซ้ำกัน — แก้ช่องที่ขึ้นสีแดงก่อนยืนยัน";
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
  /** ให้เลือกโหมด ใช้ในองค์กร / ของสิ้นเปลือง / ให้ลูกค้า ได้ (หน้าคลัง = true) */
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
  /** แสดงช่อง "วันที่จ่าย" (ผู้เรียกต้องส่ง value.txnDate ต่อให้ action ด้วย) */
  showDate?: boolean;
  /** จำนวนช่อง S/N (consumable/customer) — ค่าตั้งต้น = value.qty · คำขอเบิกถือจำนวนเอง (showQty=false) จึงต้องส่งมา */
  serialCount?: number;
}

export function IssueStockForm({ value, onChange, departments, sites = [], vendorNames = [], onHand, unit, allowModeToggle = true, showQty = true, showReceiveQty = false, canConvertToAsset = true, errors = {}, showDate = false, serialCount }: Props) {
  const snCount = serialCount ?? (Number.isInteger(Number(value.qty)) ? Math.max(0, Math.min(Number(value.qty), 500)) : 0);
  const set = <K extends keyof IssueFormValue>(k: K, val: IssueFormValue[K]) => onChange({ ...value, [k]: val });
  // เลือกพนักงานแล้วดึงแผนกมาเติมให้อัตโนมัติ (เหมือนฟอร์มสาธารณะ procurement-request/loan-request) —
  // เดิมช่อง emp กับ deptId เป็นอิสระต่อกันโดยสิ้นเชิง ต้องเลือกแผนกเองซ้ำทุกครั้ง (ผู้ใช้แจ้ง 2569-09-03)
  function pickEmp(e: Emp | null) {
    const dept = e?.department ? departments.find((d) => d.name === e.department) : undefined;
    onChange({ ...value, emp: e, deptId: dept ? String(dept.id) : value.deptId });
  }

  // ช่องที่เว้นว่างได้และใช้น้อย พับไว้ — เปิดเองเมื่อมีค่ากรอกอยู่แล้ว
  const [moreOpen, setMoreOpen] = useState(false);
  const showMore = moreOpen || !!value.note || !!value.documentNo || !!value.approverEmp || !!value.txnDate;
  const withDocNo = value.mode !== "customer" || showQty;
  const modeOption = (m: IssueFormValue["mode"], label: string, hint: string, warn?: string) => (
    <button type="button" className="nxqd-opt" role="radio" aria-checked={value.mode === m} onClick={() => set("mode", m)}>
      <b>{label}</b>
      <small>{hint}</small>
      {warn && <small className="w">{warn}</small>}
    </button>
  );
  const deptField = (label: string) => (
    <Field label={label}>
      <Select value={value.deptId} onChange={(e) => set("deptId", e.target.value)}>
        <option value="">— เลือกแผนก —</option>
        {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </Select>
    </Field>
  );
  const qtyField = showQty && (
    <Field label={`จ่ายกี่${unit}`} required error={errors.qty} id="f-qty">
      <div className="nxqd-qty">
        <QtyStepper value={value.qty} onChange={(v) => set("qty", v)} min={1} max={Math.max(1, onHand)} label="จำนวนที่จ่าย" />
        <span>มีในคลัง {onHand.toLocaleString()} {unit}</span>
      </div>
    </Field>
  );

  return (
    <>
      {allowModeToggle && (
        <section className="nxpw-sec">
          <div className="nxpw-sh"><h3>จ่ายให้ใคร</h3></div>
          <div className="nxqd-opts" role="radiogroup" aria-label="จ่ายให้ใคร">
            {modeOption("consumable", "ของสิ้นเปลือง", "ตัดจากคลังอย่างเดียว ไม่ออกเลขครุภัณฑ์")}
            {modeOption("internal", "ใช้ในองค์กร", `ออกเลขครุภัณฑ์ ผูกกับผู้เบิก · ครั้งละ 1 ${unit}`, canConvertToAsset ? undefined : "ของนี้ไม่ได้ตั้งค่าให้ออกเลขครุภัณฑ์")}
            {modeOption("customer", "ให้ลูกค้า", "ไม่ออกเลขครุภัณฑ์ · บันทึกชื่อลูกค้าและประเภทข้อมูล (PDPA)")}
          </div>
        </section>
      )}

      {showReceiveQty && onHand <= 0 && (
        <Field label={`รับเข้าก่อนจ่าย (${unit})`} hint={`คงเหลือ ${onHand} ${unit} ไม่พอจ่าย — ใส่จำนวนที่เพิ่งได้รับมาเพื่อรับเข้าแล้วจ่ายในครั้งเดียว`}>
          <Input value={value.receiveQty} onChange={(e) => set("receiveQty", e.target.value)} inputMode="numeric" className="max-w-40" />
        </Field>
      )}

      {value.mode === "consumable" && (
        <section className="nxpw-sec">
          {qtyField}
          <div className="nxpw-g2">
            <Field label="ผู้เบิก" hint="เว้นว่างได้">
              <EmployeeCombobox value={value.emp} onChange={pickEmp} allowCustom={false} />
            </Field>
            {deptField("แผนก")}
          </div>
        </section>
      )}
      {value.mode === "consumable" && (
        <IssueSerialList value={value.serialNos} count={snCount} onChange={(v) => set("serialNos", v)} foldable error={errors.serialNos} />
      )}

      {value.mode === "customer" && (
        <section className="nxpw-sec">
          {qtyField}
          <div className="nxpw-g2">
            <Field label="บริษัท/ลูกค้าที่รับ" required error={errors.recipientOrg} id="f-recipientOrg">
              <Input value={value.recipientOrg} onChange={(e) => set("recipientOrg", e.target.value)} placeholder="เช่น บริษัท เอบีซี จำกัด" />
            </Field>
            <Field label="ประเภทข้อมูลที่ส่ง (PDPA)">
              <Input value={value.dataCategory} onChange={(e) => set("dataCategory", e.target.value)} placeholder="เช่น ผลตรวจสุขภาพ, รูป X-ray" />
            </Field>
          </div>
          <div className="nxpw-g2">
            <Field label="ผู้ดำเนินการส่งมอบ">
              <EmployeeCombobox value={value.emp} onChange={pickEmp} allowCustom={false} />
            </Field>
            {deptField("แผนกผู้เบิก")}
          </div>
        </section>
      )}
      {value.mode === "customer" && (
        <IssueSerialList value={value.serialNos} count={snCount} onChange={(v) => set("serialNos", v)} error={errors.serialNos} />
      )}

      {value.mode === "internal" && (
        <>
          {(allowModeToggle || !canConvertToAsset) && (
            <p className={canConvertToAsset ? "nxqd-info" : "nxqd-info w"}>
              {canConvertToAsset
                ? "ระบบจะสร้างเลขครุภัณฑ์ให้อัตโนมัติ (ชุด = หลายชิ้นต่อการตัดคลัง 1 หน่วย) และลงทะเบียนเป็นทรัพย์สิน IT"
                : "รายการนี้ไม่ได้ตั้งค่าไว้ว่าเป็นของที่ควรมีเลขครุภัณฑ์ (เช่น ของสิ้นเปลืองทั่วไป) แต่การเบิกด้วยวิธีนี้จะสร้างเลขครุภัณฑ์ให้เสมอ — ตรวจให้แน่ใจว่าของชิ้นนี้ควรลงทะเบียนเป็นทรัพย์สิน IT จริงก่อนกดยืนยัน"}
            </p>
          )}
          <section className="nxpw-sec">
            <Field label="ผู้เบิก" required error={errors.emp} id="f-emp">
              <EmployeeCombobox value={value.emp} onChange={pickEmp} allowCustom={false} />
            </Field>
            <div className="nxpw-g2">
              {deptField("แผนก")}
              <Field label="สาขา">
                <Select value={value.siteId} onChange={(e) => set("siteId", e.target.value)}>
                  <option value="">— ไม่ระบุ —</option>
                  {sites.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
                </Select>
              </Field>
            </div>
          </section>
          <section className="nxpw-sec">
            <IssueAssetExtras value={value.extras} onChange={(e) => set("extras", e)} vendorNames={vendorNames} employeeId={value.emp?.id ?? null} oldAssetError={errors.oldAsset} />
          </section>
        </>
      )}

      {showMore ? (
        <section className="nxpw-sec">
          {showDate && (
            <Field label="วันที่จ่าย" hint="เว้นว่าง = วันนี้ — เลือกย้อนหลังได้ถ้าจ่ายไปก่อนแล้วเพิ่งมาบันทึก">
              <DatePicker value={value.txnDate} onChange={(d) => set("txnDate", d)} max={todayISOInThailand()} placeholder="วันนี้" />
            </Field>
          )}
          {value.mode !== "consumable" && (withDocNo ? (
            <div className="nxpw-g2">
              <Field label="ผู้อนุมัติ">
                <EmployeeCombobox value={value.approverEmp} onChange={(e) => set("approverEmp", e)} search={searchItTechnicians} allowCustom={false} placeholder="เลือกเจ้าหน้าที่ IT..." />
              </Field>
              <Field label="เลขที่เอกสาร">
                <Input value={value.documentNo} onChange={(e) => set("documentNo", e.target.value)} />
              </Field>
            </div>
          ) : (
            <Field label="ผู้อนุมัติ">
              <EmployeeCombobox value={value.approverEmp} onChange={(e) => set("approverEmp", e)} search={searchItTechnicians} allowCustom={false} placeholder="เลือกเจ้าหน้าที่ IT..." />
            </Field>
          ))}
          {value.mode === "consumable" && (
            <Field label="เลขที่เอกสาร">
              <Input value={value.documentNo} onChange={(e) => set("documentNo", e.target.value)} />
            </Field>
          )}
          <Field label="หมายเหตุ">
            <Textarea value={value.note} onChange={(e) => set("note", e.target.value)} rows={2} />
          </Field>
        </section>
      ) : (
        <button type="button" className="nxpw-dis slim" aria-expanded={false} onClick={() => setMoreOpen(true)}>
          <span className="a">
            <b>รายละเอียดเพิ่มเติม</b>
            <small>{showDate ? "วันที่จ่าย · " : ""}{value.mode === "consumable" ? "เลขที่เอกสาร · หมายเหตุ" : withDocNo ? "ผู้อนุมัติ · เลขที่เอกสาร · หมายเหตุ" : "ผู้อนุมัติ · หมายเหตุ"} — เว้นว่างได้</small>
          </span>
          <ChevronDown className="nxpw-ico" aria-hidden />
        </button>
      )}
    </>
  );
}
