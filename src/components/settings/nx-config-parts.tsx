import type { ReactNode } from "react";
import Link from "@/components/ui/link";
import { Check, ChevronLeft, Loader2, Undo2 } from "lucide-react";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-settings-forms.css";

/**
 * ชิ้นส่วนกลางของหน้าค่าตั้ง 5 หน้า (ธีม nx, nxcfg-) — แบบที่อนุมัติ: docs/mockups/settings-forms-nx-minimal.html
 * กติกาเดียวกันทุกหน้า: ทุกแถวบอกค่าเริ่มต้น · แถวที่ต่างจากค่าเริ่มต้นมีป้าย "ตั้งเอง" + ปุ่มคืนค่า · แถบบันทึกเกาะขอบล่างนับช่องที่แก้
 */

/** โครงหน้า: หัวเรื่อง + ปุ่มกลับ · เนื้อหา · (แถบบันทึกวางเป็นลูกตัวสุดท้าย) — ต้องอยู่ใต้ .nasx ของ page.tsx */
export function ConfigPage({ title, sub, actions, children }: { title: string; sub: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="nxr nxrp nxcfg">
      <div className="nxr-wrap">
        <div className="nxrp-title">
          <div>
            <h1>{title}</h1>
            <p>{sub}</p>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {actions}
            <Link className="nxr-btn" href="/settings?tab=system"><ChevronLeft aria-hidden="true" />ตั้งค่า</Link>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

/** ปัดค่าที่พิมพ์ให้อยู่ในช่วง — ว่าง/ไม่ใช่ตัวเลข = ค่าต่ำสุด */
export function clampInt(raw: string | number, min: number, max: number): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

/** ช่องตัวเลขมีปุ่มลด/เพิ่ม — เก็บค่าเป็นข้อความระหว่างพิมพ์ ปัดเข้าช่วงเมื่อออกจากช่อง */
export function NumStepper({ value, onChange, min, max, label, disabled, step = 1, inputWidth }: {
  value: string; onChange: (v: string) => void; min: number; max: number; label: string; disabled?: boolean;
  /** ปุ่ม −/+ ขยับทีละเท่าไร (ช่องจำนวนเงินขยับทีละ 1 ไม่มีประโยชน์) — พิมพ์ค่าระหว่างขั้นได้ตามปกติ */
  step?: number;
  /** ความกว้างช่องตัวเลข (px) สำหรับค่าหลายหลัก — ค่าเริ่มต้น 68 ตาม CSS */
  inputWidth?: number;
}) {
  const cur = clampInt(value, min, max);
  return (
    <span className="nxcfg-num" style={inputWidth ? { gridTemplateColumns: `44px ${inputWidth}px 44px` } : undefined}>
      <button type="button" aria-label={`ลด ${label}`} disabled={disabled || cur <= min} onClick={() => onChange(String(Math.max(min, cur - step)))}>−</button>
      <input
        type="number" inputMode="numeric" min={min} max={max} value={value} aria-label={label} disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => { if (String(cur) !== value) onChange(String(cur)); }}
      />
      <button type="button" aria-label={`เพิ่ม ${label}`} disabled={disabled || cur >= max} onClick={() => onChange(String(Math.min(max, cur + step)))}>+</button>
    </span>
  );
}

export function OwnTag({ show }: { show: boolean }) {
  return show ? <span className="nxcfg-own"><i />ตั้งเอง</span> : null;
}

/** ปุ่มคืนค่าเริ่มต้นของแถว — ไม่แสดงก็ยังจองที่ไว้ ให้ช่องตัวเลขทุกแถวตรงแนวเดียวกัน */
export function ResetButton({ show, onClick, label }: { show: boolean; onClick: () => void; label: string }) {
  if (!show) return <span className="nxcfg-rst-gap" />;
  return (
    <button type="button" className="nxcfg-rst" aria-label={`คืนค่าเริ่มต้นของ ${label}`} title="คืนค่าเริ่มต้น" onClick={onClick}>
      <Undo2 aria-hidden="true" />
    </button>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" className="nxcfg-sw" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}>
      <i />{checked ? "เปิดใช้" : "ปิดอยู่"}
    </button>
  );
}

/** แถบบันทึกเกาะขอบล่าง — ปุ่มสีทึบปุ่มเดียวของหน้า */
export function SaveBar({ dirtyCount, saving, onSave, onUndo, saveLabel = "บันทึก" }: {
  dirtyCount: number; saving: boolean; onSave: () => void; onUndo: () => void; saveLabel?: string;
}) {
  return (
    <div className="nxcfg-save">
      <p className={dirtyCount ? undefined : "ok"} role="status">
        <i />{dirtyCount ? `แก้ไข ${dirtyCount} ช่อง ยังไม่ได้บันทึก` : "ค่าที่เห็นคือค่าที่บันทึกไว้"}
      </p>
      <div>
        <button type="button" className="nxr-btn" disabled={saving || dirtyCount === 0} onClick={onUndo}><Undo2 aria-hidden="true" />เลิกทำ</button>
        <button type="button" className="nxr-btn pri" disabled={saving || dirtyCount === 0} onClick={onSave}>
          {saving ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}{saving ? "กำลังบันทึก…" : saveLabel}
        </button>
      </div>
    </div>
  );
}
