"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { SignaturePad } from "@/components/repairs/signature-pad";
import { createMaintenanceVisit, signVisitRound } from "@/lib/actions/maintenance-visits";
import { listTechnicianNames } from "@/lib/actions/lookups";

/**
 * ฟิลด์ของ "ใบงานช่างเข้าหน้างาน (on-site)" — แหล่งเดียวของฟอร์มนี้ทั้งระบบ
 *
 * เดิมมีสองที่ที่สร้าง MaintenanceVisit ได้ (CreateVisitDialog กับ OpenRepairDialog โหมด visit)
 * แต่ตัวหลังกรอกแค่ 3 ช่อง ใบงานที่สร้างจากทางนั้นจึงไม่มีเวลานัด/ชื่อช่าง/ลายเซ็น และ
 * `vendorId` เป็น null ทั้งที่ร้านมีในระบบ — ทั้งสองที่ toast ข้อความเดียวกันเป๊ะ ผู้ใช้แยกไม่ออก
 * ว่าที่บันทึกไปข้อมูลไม่เท่ากัน ตอนนี้ทั้งสองที่ใช้ <VisitFields> + submitVisitForm() ตัวเดียวกัน
 * เหลือแค่ "วิธีเลือกอุปกรณ์" ที่ยังต่างกันโดยตั้งใจ (หน้า /maintenance มีรายการอยู่ในมือ
 * ส่วน /repairs ต้องค้นจาก server ทีละหมวด)
 */

export type VendorOption = { id: number; name: string };

export type VisitForm = {
  visitDate: string;
  visitTime: string;
  kind: "corrective" | "preventive";
  vendorName: string;
  technicianName: string;
  signature: string | null;
};

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function emptyVisitForm(): VisitForm {
  return { visitDate: todayISO(), visitTime: "", kind: "corrective", vendorName: "", technicianName: "", signature: null };
}

/** คืนข้อความ error ถ้ากรอกไม่ครบ (null = ผ่าน) — ใช้ร่วมกันทั้งสองที่ที่เปิดฟอร์มนี้ */
export function validateVisitForm(f: VisitForm): string | null {
  if (!f.visitDate) return "กรุณาเลือกวันที่เข้าซ่อม";
  if (f.signature && !f.technicianName.trim()) return "กรุณากรอกชื่อช่างผู้เซ็น";
  return null;
}

/**
 * สร้างใบงาน + ผูกลายเซ็นเข้ารอบที่ 1 ให้ครบในขั้นตอนเดียว
 * `vendorId` resolve จากชื่อร้านให้เสมอ ไม่งั้นใบงานจะไม่ผูกกับ Vendor จริงและหลุดจากรายงานค่าใช้จ่าย
 */
export async function submitVisitForm(
  assetId: number,
  f: VisitForm,
  vendors: VendorOption[]
): Promise<{ ok: boolean; error?: string; warn?: string }> {
  const matched = vendors.find((v) => v.name === f.vendorName);
  const r = await createMaintenanceVisit({
    assetId,
    visitDate: f.visitDate,
    visitTime: f.visitTime || null,
    technicianName: f.technicianName || null,
    kind: f.kind,
    vendorId: matched?.id ?? null,
    vendorName: f.vendorName || null,
  });
  if (!r.success || !r.id) return { ok: false, error: r.error ?? "บันทึกไม่สำเร็จ" };
  if (f.signature && f.technicianName.trim() && r.roundId) {
    // ลายเซ็นผูกกับ "รอบที่ 1" ที่ถูกสร้างพร้อมใบงาน ไม่ได้ลอยอยู่ที่ใบงาน
    const sig = await signVisitRound(r.roundId, f.signature, f.technicianName);
    if (!sig.success) return { ok: true, warn: "บันทึกการเข้าซ่อมแล้ว แต่บันทึกลายเซ็นไม่สำเร็จ" };
  }
  return { ok: true };
}

export function VisitFields({
  value,
  onChange,
  vendorNames,
}: {
  value: VisitForm;
  onChange: (v: VisitForm) => void;
  vendorNames: string[];
}) {
  const set = <K extends keyof VisitForm>(k: K, v: VisitForm[K]) => onChange({ ...value, [k]: v });
  // ดึงรายชื่อช่างที่เคยกรอกไว้จริงเอง — ฟอร์มนี้ถูกเรียกจาก 2 จุด ไม่ต้องร้อย prop ผ่านทั้งคู่
  const [technicianNames, setTechnicianNames] = useState<string[]>([]);
  useEffect(() => { listTechnicianNames().then(setTechnicianNames).catch(() => {}); }, []);

  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="วันที่เข้า"><DatePicker value={value.visitDate} onChange={(v) => set("visitDate", v)} /></Field>
        {/* เวลานัดของรอบแรก — เว้นได้ ร้านหลายเจ้าไม่บอกเวลาแน่นอน */}
        <Field label="เวลานัด" hint="เว้นได้">
          <Input type="time" value={value.visitTime} onChange={(e) => set("visitTime", e.target.value)} />
        </Field>
        <Field label="ประเภทงาน">
          <Select value={value.kind} onChange={(e) => set("kind", e.target.value as VisitForm["kind"])}>
            <option value="corrective">ซ่อมเสีย</option>
            <option value="preventive">บำรุงรักษา</option>
          </Select>
        </Field>
      </div>
      <Field label="ร้าน / บริษัท" hint="ไม่บังคับ">
        <Combobox value={value.vendorName} onChange={(v) => set("vendorName", v)} options={vendorNames} allowCreate />
      </Field>

      <div className="rounded-xl border border-border bg-foreground/[0.02] p-3">
        <p className="mb-2 text-xs font-semibold text-foreground">ลายเซ็นช่าง (ไม่บังคับ — เก็บภายหลังก็ได้)</p>
        <p className="mb-2 text-2xs text-muted-foreground">ถ้างานนี้ต้องเข้าหลายวัน/หลายช่าง เซ็นแค่คนแรกตอนนี้ก็พอ — เปิดใบงานภายหลังแล้วกด &ldquo;+ เพิ่มลายเซ็นช่าง&rdquo; ให้คนถัดไปเซ็นเพิ่มได้เรื่อยๆ</p>
        <Field label="ชื่อช่าง / ผู้เข้างาน" className="mb-2">
          <Combobox value={value.technicianName} onChange={(v) => set("technicianName", v)} options={technicianNames} placeholder="เลือก/พิมพ์ชื่อช่าง" />
        </Field>
        {value.signature ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={value.signature} alt="ลายเซ็น" className="h-12 w-28 rounded-lg border border-border bg-white object-contain" />
            <span className="min-w-0 flex-1 text-xs text-emerald-600 dark:text-emerald-400">เซ็นแล้ว — พร้อมบันทึก</span>
            <button type="button" onClick={() => set("signature", null)} className="text-xs text-muted-foreground hover:text-foreground">เซ็นใหม่</button>
          </div>
        ) : (
          <SignaturePad onSave={(dataUrl) => set("signature", dataUrl)} />
        )}
      </div>
    </>
  );
}
