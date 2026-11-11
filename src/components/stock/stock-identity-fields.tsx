"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { Field } from "@/components/ui/field";
import { Combobox } from "@/components/ui/combobox";
import { nameRepeats, stockSwatch, STOCK_QUICK_COLORS } from "@/lib/stock/stock-view.pure";
import "./stock-identity.css";

/**
 * ส่วน "ของชิ้นนี้คืออะไร" ของหน้าต่างเพิ่ม/แก้ไขรายการคลัง (ใช้ร่วมสองฟอร์ม — docs/mockups/stock-naming-color.html รอบ 2)
 * ยี่ห้อมาก่อน เพราะเป็นตัวที่แยกของชนิดเดียวกันออกจากกัน · ชื่อรายการ = ของนี้คืออะไร ไม่ต้องใส่ยี่ห้อ/รุ่น
 * ชื่อที่มีอยู่แล้วให้เลือกได้ — ของที่ชื่อตรงกันรวมเป็นกลุ่มเดียวในหน้าคลัง (groupStockRows) สะกดต่างกันจะแยกกลุ่ม
 */
export type StockIdentity = { brand: string; name: string; model: string; variantLabel: string };

export function StockIdentityFields({
  value, onChange, nameError, brands, names, models, variantLabels, categoryName,
}: {
  value: StockIdentity;
  onChange: (k: keyof StockIdentity, v: string) => void;
  nameError?: string;
  brands: string[];
  names: string[];
  models: string[];
  variantLabels: string[];
  categoryName?: string | null;
}) {
  const repeats = nameRepeats(value.name, value.brand, value.model);
  const sw = stockSwatch(value.variantLabel);
  const brand = value.brand.trim();
  return (
    <>
      <div className="nxqd-g3 nxsi-g3">
        <Field label="ยี่ห้อ" hint="ใช้แยกของชนิดเดียวกันออกจากกัน">
          <Combobox value={value.brand} onChange={(v) => onChange("brand", v)} options={brands} placeholder="เลือก/พิมพ์ยี่ห้อ" />
        </Field>
        <Field label="ชื่อรายการ" required error={nameError} id="f-name" hint="ของนี้คืออะไร ไม่ต้องใส่ยี่ห้อหรือรุ่น · เลือกชื่อเดิมได้ ของชื่อเดียวกันจะรวมกลุ่มให้">
          <Combobox value={value.name} onChange={(v) => onChange("name", v)} options={names} placeholder="เช่น แฟลชไดรฟ์ USB 2.0 32 GB" />
        </Field>
        <Field label="รุ่น">
          <Combobox value={value.model} onChange={(v) => onChange("model", v)} options={models} placeholder="เลือก/พิมพ์รุ่น" />
        </Field>
      </div>
      {repeats.length > 0 && (
        <p className="nxsi-warn" role="status">
          ชื่อมี {repeats.map((r) => `“${r}”`).join(" และ ")} ซ้ำกับช่องยี่ห้อ/รุ่น — ชื่อใส่แค่ว่าเป็นของอะไร (บันทึกได้ตามเดิม)
        </p>
      )}
      <Field label="สี / ตัวเลือก" hint="กดสีที่ใช้บ่อย หรือพิมพ์เอง (เช่น 1.5 m) · รุ่นเดียวกันคนละสีหรือขนาด ให้เพิ่มเป็นรายการแยก">
        <div className="nxsi-vrow">
          <div className="nxsi-sws" role="group" aria-label="สีที่ใช้บ่อย">
            {STOCK_QUICK_COLORS.map((c) => (
              <button key={c} type="button" aria-pressed={value.variantLabel === c} style={{ ["--sw" as string]: stockSwatch(c) }}
                onClick={() => onChange("variantLabel", value.variantLabel === c ? "" : c)}>{c}</button>
            ))}
          </div>
          <Combobox value={value.variantLabel} onChange={(v) => onChange("variantLabel", v)} options={variantLabels} placeholder="หรือพิมพ์เอง" />
        </div>
      </Field>
      <div className="nxsi-prev">
        <span>จะแสดงในคลังแบบนี้</span>
        <div className="nxsi-t">
          <b className={brand ? undefined : "none"}>{brand || "ไม่ระบุยี่ห้อ"}</b>
          <span>{value.name.trim() || "ชื่อรายการ"}</span>
          {value.variantLabel.trim() && <em className={sw ? "sw" : undefined} style={sw ? { ["--sw" as string]: sw } : undefined}>{value.variantLabel.trim()}</em>}
        </div>
        <div className="nxsi-meta">
          {value.model.trim() && <span className="md">{value.model.trim()}</span>}
          <span className="ct">{categoryName || "ไม่ระบุหมวด"}</span>
        </div>
      </div>
    </>
  );
}

/** ชนิดและขนาดเดียวกับที่ uploadStockItemImage รับ (lib/actions/stock.ts) — เช็กฝั่งนี้ก่อนให้รู้ทันที ฝั่ง server เช็กซ้ำ */
export const STOCK_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];
const MAX_BYTES = 2 * 1024 * 1024;

/** กล่องเลือกรูปของรายการใหม่ — ยังไม่อัปโหลด (รายการยังไม่มี id) ฟอร์มส่งไฟล์ไป uploadStockItemImage หลังสร้างรายการสำเร็จ */
export function StockImagePicker({ file, onChange }: { file: File | null; onChange: (f: File | null) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) { setUrl(null); return; }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  function take(f: File | undefined) {
    if (!f) return;
    if (!STOCK_IMAGE_TYPES.includes(f.type)) { setErr("รองรับเฉพาะรูปภาพ (PNG/JPG/WebP/GIF/SVG)"); return; }
    if (f.size > MAX_BYTES) { setErr("ไฟล์ต้องไม่เกิน 2MB"); return; }
    setErr(null);
    onChange(f);
  }

  return (
    <div
      className={`nxsi-img${over ? " over" : ""}`} role="button" tabIndex={0}
      aria-label="รูปอุปกรณ์ — ลากรูปมาวาง วางจากคลิปบอร์ด หรือกดเพื่อเลือกไฟล์"
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inputRef.current?.click(); } }}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]); }}
      onPaste={(e) => take(e.clipboardData.files?.[0])}
    >
      <input ref={inputRef} type="file" accept={STOCK_IMAGE_TYPES.join(",")} hidden
        onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
      <div className="nxsi-thumb">{url ? <img src={url} alt="รูปที่เลือก" /> : <ImagePlus aria-hidden="true" />}</div>
      <p>
        {file ? file.name : "เพิ่มรูปอุปกรณ์"}
        {err ? <small className="err" role="alert">{err}</small> : <small>{file ? "จะอัปโหลดหลังกดเพิ่มรายการ" : "ลากรูปมาวาง วางจากคลิปบอร์ด หรือกดเลือกไฟล์ · ไม่เกิน 2MB · ไม่บังคับ"}</small>}
      </p>
      {file && <button type="button" className="nxsi-imgx" onClick={(e) => { e.stopPropagation(); onChange(null); }}>เอาออก</button>}
    </div>
  );
}
