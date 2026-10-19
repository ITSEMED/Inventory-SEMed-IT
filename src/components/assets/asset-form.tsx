"use client";

import { VendorNameHint } from "@/components/vendors/vendor-name-hint";
import * as React from "react";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/ui/combobox";
import { BarcodeCaptureField } from "@/components/stock/barcode-capture-field";
import { assetFieldFlags } from "./asset-field-flags";
import { listBranchLocations } from "@/lib/actions/branch-locations";
import { listBuildingFloorRoomTree, type BuildingFloorTree } from "@/lib/actions/asset-room";
import { listActiveComponentSpecFields } from "@/lib/actions/asset-components";
import type { ResolvedFieldConfig } from "@/lib/actions/field-defs";
import { BLANK_ASSET_FORM, type AssetFormState } from "@/lib/assets/asset-form-types";
import { symmetrizeGrid } from "@/lib/symmetrize-grid";
import { usesDeptAssetId } from "@/lib/asset-id";

export { BLANK_ASSET_FORM, type AssetFormState };

/**
 * บล็อกฟิลด์เฉพาะหมวด (ซิม/เครือข่าย/สเปค ฯลฯ) — จำนวนช่องไม่คงที่ ผูกกับหมวด/โหมด/ธงหลายตัว
 * symmetrizeGrid() คำนวณให้ว่าช่องไหนต้องกินเต็มแถว ไม่งั้นช่องสุดท้ายของ "จำนวนคี่" จะค้างครึ่งคอลัมน์
 * เหลือช่องว่างข้าง ๆ (วัดจริงที่ฟอร์มหมวดมือถือ: "ลงทะเบียน MDM แล้ว" กับ "Hikconnect Password"
 * ค้างข้างละ ~330px — ผู้ใช้แจ้ง 2569-09-18)
 */
type SectionItem = { key: string; node: React.ReactNode; full?: boolean };
function SectionGrid({ title, items }: {
  title: React.ReactNode;
  items: (SectionItem | false | null | undefined)[];
}) {
  const visible = items.filter((i): i is SectionItem => !!i);
  return (
    <div className="mt-1 grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-border pt-3">
      <p className="col-span-full text-xs font-semibold text-muted-foreground">{title}</p>
      {symmetrizeGrid(visible).map((it) =>
        it.full
          ? <div key={it.key} className="sm:col-span-2">{it.node}</div>
          : <React.Fragment key={it.key}>{it.node}</React.Fragment>
      )}
    </div>
  );
}

export const DEVICE_TYPES = ["PC", "Notebook", "AIO", "Mini PC", "SERVER"];
export const OS_LICENSE: { v: string; l: string }[] = [
  { v: "", l: "— ไม่ระบุ —" }, { v: "OEM", l: "OEM (ติดมากับเครื่อง)" }, { v: "FPP", l: "FPP (กล่อง)" },
  { v: "HOME", l: "Home" }, { v: "HOME_OEM", l: "Home OEM" }, { v: "PRO", l: "Pro" },
  { v: "VOLUME", l: "Volume License" }, { v: "LINUX", l: "Linux" }, { v: "NONE", l: "ไม่มีลิขสิทธิ์" },
];
export const STATUS = [
  { v: "active", l: "ใช้งาน" }, { v: "spare", l: "สำรอง" }, { v: "repair", l: "ส่งซ่อม" },
  { v: "retired", l: "ยกเลิก" }, { v: "lost", l: "สูญหาย" },
];
export const ACQUISITION = [
  { v: "purchase", l: "ซื้อ (จัดซื้อ)" }, { v: "donation", l: "รับบริจาค" },
  { v: "transfer", l: "โอนย้ายภายใน" }, { v: "from_stock", l: "แปลงจากคลัง" },
];
/** สีที่พบบ่อยของอุปกรณ์ IT — เป็นแค่ตัวเลือกเริ่มต้นให้เลือกเร็ว พิมพ์สีอื่นเองได้เสมอ (Combobox allowCreate) */
export const COMMON_COLORS = ["ดำ", "ขาว", "เงิน (Silver)", "เทา", "ทอง", "ฟ้า", "น้ำเงิน", "แดง", "เขียว", "ชมพู", "ม่วง", "ส้ม", "หลากสี"];
const SCREEN_CATS = ["02", "08"];

export type FieldOptions = {
  types: string[]; brands: string[]; series: string[]; vendors: string[]; locations: string[]; ispProviders: string[];
  sites: { id: number; code: string; name: string }[];
  /** ยี่ห้อ/รุ่นที่เคยบันทึกไว้จริง แยกตามประเภท (คีย์ = itemType.trim().toLowerCase()) — ใช้กรอง
   * Combobox ยี่ห้อ/รุ่นให้เหลือเฉพาะของประเภทที่เลือก ไม่ปนกับประเภทอื่นในหมวดเดียวกัน */
  brandsByType?: Record<string, string[]>;
  seriesByType?: Record<string, string[]>;
};
export type SecretFlags = {
  hasOsProductKey?: boolean; hasMsProductKey?: boolean; hasAnyDeskPass?: boolean;
  hasUbuntuPass?: boolean; hasOmId?: boolean; hasOmPass?: boolean;
  hasLoginPass?: boolean; hasHikconnectPass?: boolean;
};

/** นิยาม custom field ต่อ category — โหลดจาก listCustomFields แล้ว map มาใช้ในฟอร์ม */
export type CustomFieldDef = {
  key: string;
  label: string;
  type: "text" | "number" | "date" | "select";
  options: string[];
  required: boolean;
};

export function AssetForm({
  mode,
  categoryCode,
  value,
  set,
  opts,
  departments,
  secretFlags,
  customFields,
  fieldConfig,
  assetDbId,
  errors,
}: {
  mode: "add" | "edit";
  categoryCode: string;
  value: AssetFormState;
  set: <K extends keyof AssetFormState>(k: K, v: AssetFormState[K]) => void;
  opts: FieldOptions;
  departments?: { id: number; name: string }[];
  secretFlags?: SecretFlags;
  customFields?: CustomFieldDef[];
  fieldConfig?: ResolvedFieldConfig;
  /** Asset.id (numeric PK) — เฉพาะโหมดแก้ไข ใช้เช็คว่าช่องสเปคไหนควร read-only เพราะมี BOM
   * active อยู่แล้ว (ดู docs/adr/0007-bom-owns-spec-once-tracked.md) โหมดเพิ่มไม่มี BOM มาก่อนอยู่แล้ว */
  assetDbId?: number;
  /** คีย์ตรงกับ AssetFormState + "siteId" — ใช้คู่กับ <FormErrorSummary>/focusFirstError ของผู้เรียก
   * (ต้องมี id={`f-${key}`} ตรงกันเสมอ ดู helper field/specField/combo/secretField ด้านล่าง) */
  errors?: Record<string, string | undefined>;
}) {
  const { isComputer, isMobile, showIp, showLogin, showHik } = assetFieldFlags(categoryCode);
  const isRouter = ["10", "11", "13"].includes(categoryCode);
  const showScreen = SCREEN_CATS.includes(categoryCode);
  const hasNetSection = showIp || showLogin || showHik;

  const [bomLockedFields, setBomLockedFields] = React.useState<Set<string>>(new Set());
  React.useEffect(() => {
    if (assetDbId == null) return;
    let active = true;
    listActiveComponentSpecFields(assetDbId).then((fields) => { if (active) setBomLockedFields(new Set(fields)); });
    return () => { active = false; };
  }, [assetDbId]);

  // "สถานที่" เป็นดรอปดาวน์ปิดต่อสาขา (ดู docs/adr/0005-branch-location-closed-list.md) — โหลดใหม่ทุกครั้ง
  // ที่เปลี่ยนสาขา ค่าเดิม (legacy ที่ไม่อยู่ในลิสต์ เช่นกรอกไว้ก่อนมีฟีเจอร์นี้) ยังโชว์ได้แต่เลือกซ้ำไม่ได้
  const [branchLocations, setBranchLocations] = React.useState<{ id: number; label: string }[]>([]);
  React.useEffect(() => {
    const siteIdNum = value.siteId ? Number(value.siteId) : null;
    if (siteIdNum == null) { setBranchLocations([]); return; }
    let active = true;
    listBranchLocations(siteIdNum).then((rows) => { if (active) setBranchLocations(rows); });
    return () => { active = false; };
  }, [value.siteId]);

  // "ห้อง (ผังอาคาร)" — คนละมิติกับ "สถานที่"/สาขาด้านบน (ดู floorRoomId ใน AssetFormState) โหลดครั้งเดียว
  // ตอนเปิดฟอร์ม ไม่ผูกกับ siteId เพราะอาคาร 111/115/123/PERFECT ไม่ใช่สาขาที่เลือกได้อีกต่อไป
  const [buildingTree, setBuildingTree] = React.useState<BuildingFloorTree>([]);
  React.useEffect(() => { listBuildingFloorRoomTree().then(setBuildingTree).catch(() => {}); }, []);
  const [buildingSiteId, setBuildingSiteId] = React.useState("");
  const [floorId, setFloorId] = React.useState("");
  // โหมดแก้ไข: มี floorRoomId ติดมาจาก init อยู่แล้ว — หา building/floor ที่ห้องนั้นสังกัดจาก tree
  // มา pre-select ให้ 2 ช่องแรกอัตโนมัติ (ทำครั้งเดียวตอน tree โหลดเสร็จ ไม่ใช่ทุกครั้งที่ value เปลี่ยน
  // ไม่งั้นผู้ใช้เปลี่ยนอาคาร/ชั้นเองไม่ได้เพราะโดน effect นี้ดึงกลับไปที่ห้องเดิมตลอด)
  const didInitRoomPick = React.useRef(false);
  React.useEffect(() => {
    if (didInitRoomPick.current || !value.floorRoomId || buildingTree.length === 0) return;
    didInitRoomPick.current = true;
    for (const b of buildingTree) {
      for (const f of b.floors) {
        if (f.rooms.some((r) => String(r.id) === value.floorRoomId)) {
          setBuildingSiteId(String(b.siteId)); setFloorId(String(f.id));
          return;
        }
      }
    }
  }, [buildingTree, value.floorRoomId]);
  const selectedBuilding = buildingTree.find((b) => String(b.siteId) === buildingSiteId);
  const selectedFloor = selectedBuilding?.floors.find((f) => String(f.id) === floorId);
  // ห้องปัจจุบันของ asset อาจถูกปิด "เก็บอุปกรณ์ได้" ไปทีหลัง จนไม่อยู่ใน tree ที่โหลดมาแล้ว —
  // เติมเป็นตัวเลือกพิเศษกันช่องโชว์ว่างทั้งที่จริงมีค่าอยู่ (ไม่ทำอะไรถ้าห้องนั้นยังอยู่ในลิสต์ปกติ)
  const currentRoomMissing = value.floorRoomId && !selectedFloor?.rooms.some((r) => String(r.id) === value.floorRoomId);
  const isLegacyLocation = value.location && !branchLocations.some((l) => l.label === value.location);

  // ยี่ห้อ/รุ่น กรองตาม "ประเภท" ที่เลือกไว้ — เอาเฉพาะยี่ห้อ/รุ่นที่เคยบันทึกไว้จริงกับประเภทนี้ในหมวด
  // เดียวกัน ไม่ปนกับประเภทอื่น (เช่นเลือก "Adapter to LAN" ไม่เอายี่ห้อของ "EXT.HDD" มาให้เลือก)
  // ยังพิมพ์ยี่ห้อ/รุ่นใหม่เองได้เสมอ (Combobox allowCreate=true) เผื่อประเภทที่เพิ่งเริ่มบันทึกยังไม่มีข้อมูล
  const typeKey = value.itemType.trim().toLowerCase();
  const brandOptions = typeKey ? (opts.brandsByType?.[typeKey] ?? []) : opts.brands;
  const seriesOptions = typeKey ? (opts.seriesByType?.[typeKey] ?? []) : opts.series;

  const field = (label: string, k: keyof AssetFormState, type = "text", required?: boolean) => (
    <Field id={`f-${k}`} label={label} required={required} error={errors?.[k as string]}>
      <Input type={type} value={(value[k] as string) ?? ""} onChange={(e) => set(k, e.target.value as AssetFormState[typeof k])} />
    </Field>
  );
  /** ช่องสเปคที่ sync จาก BOM ได้ (cpu/ram/vga/storage/...) — read-only ทันทีที่มี component active
   * ประเภทนั้นอยู่ (ดู docs/adr/0007-bom-owns-spec-once-tracked.md) ไม่งั้นพิมพ์ได้ตามปกติ */
  const specField = (label: string, k: keyof AssetFormState) => {
    const locked = bomLockedFields.has(k as string);
    return (
      <Field id={`f-${k}`} label={label} hint={locked ? 'มาจากชิ้นส่วนใน BOM — แก้ที่การ์ด "ชิ้นส่วนคอมพิวเตอร์" แทน' : undefined}>
        <Input value={(value[k] as string) ?? ""} readOnly={locked}
          className={locked ? "cursor-not-allowed bg-muted/40 text-muted-foreground" : undefined}
          onChange={(e) => !locked && set(k, e.target.value as AssetFormState[typeof k])} />
      </Field>
    );
  };
  const combo = (label: string, k: keyof AssetFormState, options: string[], placeholder?: string, required?: boolean) => (
    <Field id={`f-${k}`} label={label} required={required} error={errors?.[k as string]}>
      <Combobox value={(value[k] as string) ?? ""} onChange={(v) => set(k, v as AssetFormState[typeof k])} options={options} placeholder={placeholder} />
      {k === "vendorName" && (
        <VendorNameHint value={(value[k] as string) ?? ""} options={options} onPick={(v) => set(k, v as AssetFormState[typeof k])} />
      )}
    </Field>
  );
  const secretField = (label: string, k: keyof AssetFormState, has?: boolean) => (
    <Field id={`f-${k}`} label={label} hint={mode === "edit" && has ? "เว้นว่าง = ไม่เปลี่ยน" : undefined}>
      <Input type="text" value={(value[k] as string) ?? ""} placeholder={mode === "edit" && has ? "●●●●●● (มีค่าอยู่แล้ว)" : "กรอกค่า"} onChange={(e) => set(k, e.target.value as AssetFormState[typeof k])} />
    </Field>
  );

  const descriptors: { key: string; defaultLabel: string; gate: boolean; node: (label: string, required: boolean) => React.ReactNode }[] = [
    { key: "deviceName", defaultLabel: "ชื่ออุปกรณ์", gate: true, node: (l, req) => field(l, "deviceName", "text", req) },
    { key: "itemType", defaultLabel: "ประเภท", gate: true, node: (l, req) => combo(l, "itemType", opts.types, undefined, req) },
    { key: "brand", defaultLabel: "ยี่ห้อ", gate: true, node: (l, req) => combo(l, "brand", brandOptions, undefined, req) },
    { key: "series", defaultLabel: "รุ่น / Series", gate: true, node: (l, req) => combo(l, "series", seriesOptions, undefined, req) },
    // สแกนกล้องได้ — เลข S/N ที่พิมพ์บนกล่อง/ตัวเครื่องมักเป็นบาร์โค้ดอยู่แล้ว ไม่ต้องพิมพ์เอง
    { key: "serialNo", defaultLabel: "Serial No.", gate: true, node: (l, req) => (
      <Field id="f-serialNo" label={l} required={req} error={errors?.serialNo}>
        <BarcodeCaptureField value={value.serialNo} onChange={(v) => set("serialNo", v)} />
      </Field>
    ) },
    // บาร์โค้ดผู้ผลิต (UPC/EAN บนกล่อง) — เก็บอ้างอิงเฉยๆ ไม่ใช่ตัวระบุตัวเครื่อง (คนละแบบกับ serialNo)
    // เครื่องรุ่นเดียวกันที่ซื้อมาพร้อมกันหลายเครื่องบาร์โค้ดกล่องซ้ำกันหมด — ดูคอมเมนต์เต็มที่
    // schema.prisma → Asset.manufacturerBarcode ก่อนเอาไปทำอย่างอื่นนอกจากบันทึกอ้างอิง
    { key: "manufacturerBarcode", defaultLabel: "บาร์โค้ดผู้ผลิต (บนกล่อง)", gate: true, node: (l) => (
      <Field label={l}>
        <BarcodeCaptureField value={value.manufacturerBarcode} onChange={(v) => set("manufacturerBarcode", v)} />
      </Field>
    ) },
    // [overflow-wrap:anywhere] ในกฎเดิมของ hint — ข้อความไทยไม่มีช่องว่างระหว่างคำ จึงไม่มีจุดตัดบรรทัด
    // ตามธรรมชาติ min-content ของมันคือความยาวทั้งประโยค ล้นออกนอกคอลัมน์ในกริดแคบ ๆ ได้ (ผู้ใช้แจ้ง 2569-08-30)
    { key: "location", defaultLabel: "สถานที่", gate: true, node: (l, req) => (
      <Field id="f-location" label={l} required={req} error={errors?.location} hint={!value.siteId ? "เลือกสาขาก่อนถึงจะเลือกสถานที่ได้" : undefined} className="[&_p]:[overflow-wrap:anywhere]">
        <Select value={value.location} onChange={(e) => set("location", e.target.value)} disabled={!value.siteId}>
          <option value="">— เลือกสถานที่ —</option>
          {isLegacyLocation && <option value={value.location}>{value.location} (ค่าเดิม — ไม่อยู่ในลิสต์ปัจจุบัน)</option>}
          {branchLocations.map((bl) => <option key={bl.id} value={bl.label}>{bl.label}</option>)}
        </Select>
      </Field>
    ) },
    // ห้อง (ผังอาคาร) — คนละมิติกับ "สถานที่" ด้านบน (ไม่ผูกกับสาขาที่เลือกไว้เลย) ไม่บังคับกรอก เพราะ
    // อุปกรณ์จำนวนมาก (access point/กล้อง/software license ฯลฯ) ไม่จำเป็นต้องมีห้อง
    { key: "floorRoomId", defaultLabel: "ห้อง (ผังอาคาร)", gate: true, node: (l) => (
      // sm:col-span-2 — กินเต็มแถวตั้งแต่ sm+ แทนที่จะแบ่งครึ่งคอลัมน์เหมือนช่องเดี่ยวอื่น ๆ เพราะข้างในมี
      // 3 dropdown ซ้อนกัน ถ้าไปอยู่ในคอลัมน์ครึ่งเดียวจะแคบเกินไปจนตัวเลือก/ชื่อห้องภาษาไทยถูกตัด
      // group — ไม่มี control เดี่ยวตัวเดียวให้ label[for] ชี้ (ข้างในเป็น 3 dropdown ย่อยที่มี label ของตัวเอง)
      <Field
        label={l}
        group
        hint={<span className="[overflow-wrap:anywhere]">คนละช่องกับ &quot;สถานที่&quot; ด้านบน — ใช้ระบุตำแหน่งในผังอาคารถ้ามี ไม่บังคับกรอก</span>}
        className="sm:col-span-2"
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="grid content-start gap-1">
            <Label className="text-2xs font-normal text-muted-foreground">อาคาร</Label>
            <Select aria-label="อาคาร" value={buildingSiteId} onChange={(e) => { setBuildingSiteId(e.target.value); setFloorId(""); set("floorRoomId", ""); }}>
              <option value="">— เลือกอาคาร —</option>
              {buildingTree.map((b) => <option key={b.siteId} value={b.siteId}>{b.name}</option>)}
            </Select>
          </div>
          <div className="grid content-start gap-1">
            <Label className="text-2xs font-normal text-muted-foreground">ชั้น</Label>
            <Select aria-label="ชั้น" value={floorId} onChange={(e) => { setFloorId(e.target.value); set("floorRoomId", ""); }} disabled={!selectedBuilding}>
              <option value="">{selectedBuilding ? "— เลือกชั้น —" : "เลือกอาคารก่อน"}</option>
              {selectedBuilding?.floors.map((f) => <option key={f.id} value={f.id}>ชั้น {f.floorNo} · {f.name}</option>)}
            </Select>
          </div>
          <div className="grid content-start gap-1">
            <Label className="text-2xs font-normal text-muted-foreground">ห้อง</Label>
            {/* ห้ามมี <option value=""> ซ้ำสองอัน — Select (Radix) map ค่าว่างเข้า sentinel เดียวกันเสมอ
                (ดู EMPTY ใน components/ui/select.tsx) สอง Item ค่าเดียวกันทำให้ Radix พังตอนเลือก (บั๊กจริง
                2569-09-03: เลือกชั้นที่ยังไม่มีห้องแล้วหน้าเด้ง error) ข้อความ "ยังไม่มีห้อง" ต้องอยู่นอก <Select> */}
            <Select aria-label="ห้อง" value={value.floorRoomId} onChange={(e) => set("floorRoomId", e.target.value)} disabled={!selectedFloor}>
              <option value="">— ไม่ระบุห้อง —</option>
              {currentRoomMissing && <option value={value.floorRoomId}>ห้องเดิม (ปิดใช้งานแล้ว)</option>}
              {selectedFloor?.rooms.map((r) => <option key={r.id} value={r.id}>{r.label ?? "(ไม่ตั้งชื่อ)"}</option>)}
            </Select>
            {selectedFloor && selectedFloor.rooms.length === 0 && !currentRoomMissing && (
              <p className="text-2xs text-muted-foreground [overflow-wrap:anywhere]">ชั้นนี้ยังไม่มีห้อง — เพิ่มได้ที่ตั้งค่า &gt; สถานที่</p>
            )}
          </div>
        </div>
      </Field>
    ) },
    { key: "dateAdded", defaultLabel: "วันที่เพิ่ม", gate: true, node: (l, req) => field(l, "dateAdded", "date", req) },
    { key: "warrantyEnd", defaultLabel: "ประกันหมด", gate: true, node: (l, req) => field(l, "warrantyEnd", "date", req) },
    { key: "warrantyAdvice", defaultLabel: "เลข Advice / เลขรับประกัน (ร้าน)", gate: true, node: (l) => field(l, "warrantyAdvice") },
    { key: "purchasePrice", defaultLabel: "ราคา", gate: true, node: (l, req) => field(l, "purchasePrice", "number", req) },
    { key: "vendorName", defaultLabel: "ผู้ขาย/Vendor", gate: true, node: (l, req) => combo(l, "vendorName", opts.vendors, undefined, req) },
    { key: "acquisitionSource", defaultLabel: "วิธีได้มา", gate: true, node: (l) => (
      <Field label={l}>
        <Select value={value.acquisitionSource || "purchase"} onChange={(e) => set("acquisitionSource", e.target.value)}>{ACQUISITION.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}</Select>
      </Field>
    ) },
    { key: "screenSize", defaultLabel: "ขนาดหน้าจอ (นิ้ว)", gate: showScreen, node: (l, req) => field(l, "screenSize", "text", req) },
    { key: "color", defaultLabel: "สี", gate: true, node: (l) => combo(l, "color", COMMON_COLORS) },
    { key: "labelAttached", defaultLabel: "ติด Label แล้ว", gate: true, node: (l) => (
      <div className="flex items-center gap-2 pt-6">
        <input id="labelAttached" type="checkbox" checked={!!value.labelAttached} onChange={(e) => set("labelAttached", e.target.checked)} />
        <Label htmlFor="labelAttached">{l}</Label>
      </div>
    ) },
    // เฉพาะฟอร์มแก้ไข — ตอนเพิ่มใหม่ server ตั้งค่าเริ่มต้นให้เองตามหมวด (defaultPmRequired ใน
    // pm-types.ts) ไม่ต้องให้เลือกตอนกรอกฟอร์มเพิ่ม กันความสับสนว่าติ๊กแล้วมีผลจริงไหม
    { key: "pmRequired", defaultLabel: "อยู่ในแผน PM ประจำปี", gate: mode === "edit", node: (l) => (
      <div className="flex items-center gap-2 pt-6">
        <input id="pmRequired" type="checkbox" checked={!!value.pmRequired} onChange={(e) => set("pmRequired", e.target.checked)} />
        <Label htmlFor="pmRequired">{l}</Label>
      </div>
    ) },
    { key: "deskPhone", defaultLabel: "เบอร์โต๊ะ", gate: categoryCode === "06", node: (l, req) => (
      <Field id="f-deskPhone" label={l} required={req} error={errors?.deskPhone}><Input value={value.deskPhone ?? ""} onChange={(e) => set("deskPhone", e.target.value)} /></Field>
    ) },
    { key: "status", defaultLabel: "สถานะ", gate: true, node: (l, req) => (
      <Field id="f-status" label={l} required={req} error={errors?.status}>
        <Select value={value.status} onChange={(e) => set("status", e.target.value)}>{STATUS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}{/* "โอนออก" ตั้งได้จากปุ่มโอนออกเท่านั้น (ต้องมีผู้รับและหลักฐาน) — แสดงเป็นตัวเลือกเฉพาะเครื่องที่เป็นสถานะนี้อยู่ */}{value.status === "transferred" && <option value="transferred">โอนออก</option>}</Select>
      </Field>
    ) },
  ];
  const cfg = fieldConfig;
  const orderedBase = descriptors
    .filter((d) => d.gate && (cfg?.[d.key]?.visible !== false))
    .map((d, i) => { const c = cfg?.[d.key]; return { d, order: c?.sortOrder ?? i, label: c?.label || d.defaultLabel, required: !!c?.required }; })
    .sort((a, b) => a.order - b.order);

  // จำนวน/เงื่อนไขของช่องในกริดนี้ไม่คงที่ (ผูกกับ mode/หมวด/ค่า field-defs ที่แอดมินตั้งได้) — เก็บเป็น
  // อาเรย์แล้วให้ symmetrizeGrid() คำนวณว่าช่องไหนต้องกินเต็มแถวแทน ไม่งั้นจำนวนคี่ (เช่นโหมดเพิ่ม/หมวด
  // ทั่วไปที่ไม่ใช่จอ/โทรศัพท์ ลงท้ายด้วย "สถานะ" ตัวเดียวค้างคนเดียว) จะเหลือช่องว่างข้าง ๆ ไม่สมมาตร
  // (ผู้ใช้แจ้ง 2569-09-18) — floorRoomId มี sm:col-span-2 ของตัวเองอยู่แล้วเสมอ ทำเครื่องหมาย full ไว้
  // ให้อัลกอริทึมรู้ตำแหน่งคอลัมน์ที่ถูกต้อง โดยไม่ต้องห่อ div ซ้ำ
  const mainGridItems: { key: string; node: React.ReactNode; full?: boolean; wrapped?: boolean }[] = [];
  if (mode === "add") {
    mainGridItems.push({
      key: "assetId",
      node: (
        <Field id="f-assetId" label="Asset ID" required error={errors?.assetId}
          // หมวด 01/02 รหัสผูกแผนก — ระบบเติมให้หลังเลือกแผนก (add-asset-dialog.tsx)
          hint={usesDeptAssetId(categoryCode) ? "เติมให้อัตโนมัติตามแผนกที่เลือก" : undefined}>
          <Input value={value.assetId} onChange={(e) => set("assetId", e.target.value)} placeholder={usesDeptAssetId(categoryCode) ? "เลือกแผนกก่อน" : "เช่น 11001234"} />
        </Field>
      ),
    });
  }
  mainGridItems.push({
    key: "siteId",
    // เดิม siteId ถอดจากเลข 2 ตัวหน้าของ assetId อัตโนมัติ รองรับได้แค่ 3 อาคาร (111/115/123)
    // ตอนนี้มี 8 สาขาแล้ว เดาจาก assetId ไม่ได้อีกต่อไป — ต้องเลือกตรงๆ (ดู getAssetFieldOptions)
    // แก้ไขได้ทั้งตอนเพิ่มและตอนแก้ไข — เดิมแก้ทีหลังไม่ได้เลย ถ้าเลือกผิดหรือย้ายสาขาต้องแก้ตรงๆ ในฐานข้อมูล
    node: (
      <Field id="f-siteId" label="สาขา" required={mode === "add"} error={errors?.siteId}>
        <Select value={value.siteId} onChange={(e) => set("siteId", e.target.value)}>
          <option value="">— เลือกสาขา —</option>
          {(opts.sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      </Field>
    ),
  });
  if (mode === "add") {
    mainGridItems.push({
      key: "departmentId",
      node: (
        <Field label="แผนก">
          <Select value={value.departmentId} onChange={(e) => set("departmentId", e.target.value)}>
            <option value="">— เลือกแผนก —</option>
            {(departments ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        </Field>
      ),
    });
  }
  for (const { d, label, required } of orderedBase) {
    mainGridItems.push({ key: d.key, node: d.node(label, required), full: d.key === "floorRoomId" });
  }
  const symmetrizedMainGrid = symmetrizeGrid(mainGridItems);

  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {symmetrizedMainGrid.map((it) =>
          it.full && it.key !== "floorRoomId" ? (
            <div key={it.key} className="sm:col-span-2">{it.node}</div>
          ) : (
            <React.Fragment key={it.key}>{it.node}</React.Fragment>
          )
        )}
      </div>

      {isComputer && (
        <>
          <SectionGrid title="สเปคเครื่อง" items={[
            { key: "deviceType", node: (
              <Field label="ชนิด (PC/Notebook/...)">
                <Select value={value.deviceType ?? ""} onChange={(e) => set("deviceType", e.target.value)}>
                  <option value="">— เลือกชนิด —</option>
                  {DEVICE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  {/* เผื่อค่าที่มีอยู่ไม่ตรงลิสต์ */}
                  {value.deviceType && !DEVICE_TYPES.includes(value.deviceType) && <option value={value.deviceType}>{value.deviceType}</option>}
                </Select>
              </Field>
            ) },
            { key: "cpu", node: specField("CPU", "cpu") },
            { key: "ram", node: specField("RAM", "ram") },
            { key: "vga", node: specField("VGA", "vga") },
            { key: "storage", node: specField("Storage/SSD", "storage") },
            { key: "motherboard", node: specField("เมนบอร์ด", "motherboard") },
            { key: "psu", node: specField("Power Supply", "psu") },
            { key: "caseChassis", node: specField("เคส", "caseChassis") },
            { key: "cooler", node: specField("ชุดระบายความร้อน", "cooler") },
            { key: "otherSpec", node: specField("ชิ้นส่วนอื่น", "otherSpec") },
            { key: "monitorInfo", node: field("จอ / ข้อความ", "monitorInfo") },
            // ผลตรวจสอบรายปีงบบันทึกที่ InspectionPanel ในหน้ารายละเอียด (ตาราง AssetInspection) — ช่อง inspection2567/2568
            // แบบเดิมจาก Excel เอาออกจากฟอร์มแล้ว (2569-10-19: ว่างทุกแถว ซ้ำกับของใหม่ กรอกแล้วรายงานไม่เห็น)
            { key: "etcNote", node: field("หมายเหตุอื่น ๆ", "etcNote") },
            { key: "osLicenseType", node: (
              <Field label="OS License">
                <Select value={value.osLicenseType ?? ""} onChange={(e) => set("osLicenseType", e.target.value)}>
                  {OS_LICENSE.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
                  {value.osLicenseType && !OS_LICENSE.some((o) => o.v === value.osLicenseType) && <option value={value.osLicenseType}>{value.osLicenseType}</option>}
                </Select>
              </Field>
            ) },
            { key: "edrInstalled", full: true, node: (
              <div className="flex items-center gap-2">
                <input id="edr" type="checkbox" checked={!!value.edrInstalled} onChange={(e) => set("edrInstalled", e.target.checked)} />
                <Label htmlFor="edr">ติดตั้ง EDR แล้ว</Label>
              </div>
            ) },
          ]} />

          <SectionGrid
            title={<>ลิขสิทธิ์ / รหัสเข้าถึง <span className="font-normal text-muted-foreground">(เข้ารหัสในฐานข้อมูล)</span></>}
            items={[
              { key: "osProductKey", node: secretField("Windows Product Key", "osProductKey", secretFlags?.hasOsProductKey) },
              { key: "msProductKey", node: secretField("MS Product Key", "msProductKey", secretFlags?.hasMsProductKey) },
              { key: "anyDeskId", node: field("AnyDesk ID", "anyDeskId") },
              { key: "anyDeskPass", node: secretField("AnyDesk Password", "anyDeskPass", secretFlags?.hasAnyDeskPass) },
              { key: "ubuntuId", node: field("Ubuntu ID", "ubuntuId") },
              { key: "ubuntuPass", node: secretField("Ubuntu Password", "ubuntuPass", secretFlags?.hasUbuntuPass) },
              { key: "omId", node: secretField("OM ID", "omId", secretFlags?.hasOmId) },
              { key: "omPass", node: secretField("OM Password", "omPass", secretFlags?.hasOmPass) },
            ]}
          />
        </>
      )}

      {isMobile && (
        <SectionGrid title="ซิม / เบอร์" items={[
          { key: "numberLabel", node: field("หมายเลข (NO)", "numberLabel") },
          { key: "phoneNumber", node: field("เบอร์โทรศัพท์", "phoneNumber") },
          { key: "imei", node: field("IMEI", "imei") },
          { key: "simPackage", node: field("แพ็คเกจซิม", "simPackage") },
          { key: "simPackagePrice", node: field("ราคาแพ็คเกจ", "simPackagePrice", "number") },
          { key: "simBillingCycle", node: (
            <Field label="รอบบิล">
              <Select value={value.simBillingCycle ?? ""} onChange={(e) => set("simBillingCycle", e.target.value)}>
                <option value="">-</option>
                <option value="monthly">รายเดือน</option>
                <option value="yearly">รายปี</option>
              </Select>
            </Field>
          ) },
          { key: "registerOrg", node: field("หน่วยงานที่จดทะเบียนซิม", "registerOrg") },
          { key: "softwareVersion", node: field("เวอร์ชันซอฟต์แวร์/OS", "softwareVersion") },
          { key: "mdmEnrolled", node: (
            <div className="flex items-center gap-2">
              <input id="mdm" type="checkbox" checked={!!value.mdmEnrolled} onChange={(e) => set("mdmEnrolled", e.target.checked)} />
              <Label htmlFor="mdm">ลงทะเบียน MDM แล้ว</Label>
            </div>
          ) },
        ]} />
      )}

      {hasNetSection && (
        <SectionGrid title="เครือข่าย" items={[
          categoryCode === "10" && { key: "label", node: field("Label (เช่น ประตูที่ติดตั้ง)", "label") },
          showIp && { key: "ipAddress", node: field("IP Address", "ipAddress") },
          showIp && { key: "macAddress", node: field("MAC Address", "macAddress") },
          isRouter && { key: "firmwareVersion", node: field("Firmware", "firmwareVersion") },
          isRouter && { key: "port", node: field("Port", "port", "number") },
          isRouter && { key: "deviceNumber", node: field("Device No.", "deviceNumber", "number") },
          { key: "simNumber", node: field("เบอร์ซิม", "simNumber") },
          { key: "simRenewalDate", node: field("วันต่ออายุซิม", "simRenewalDate", "date") },
          showLogin && { key: "loginUser", node: field("Username", "loginUser") },
          showLogin && { key: "loginPass", node: (
            <Field label="Password" hint={mode === "edit" && secretFlags?.hasLoginPass ? "เว้นว่าง = ไม่เปลี่ยน" : undefined}>
              <Input type="text" value={value.loginPass} placeholder={mode === "edit" && secretFlags?.hasLoginPass ? "●●●●●● (มีรหัสอยู่แล้ว)" : "กรอกรหัส"} onChange={(e) => set("loginPass", e.target.value)} />
            </Field>
          ) },
          showHik && { key: "hikconnectPass", node: (
            <Field label="Hikconnect Password" hint={mode === "edit" && secretFlags?.hasHikconnectPass ? "เว้นว่าง = ไม่เปลี่ยน" : undefined}>
              <Input type="text" value={value.hikconnectPass} placeholder={mode === "edit" && secretFlags?.hasHikconnectPass ? "●●●●●● (มีรหัสอยู่แล้ว)" : "กรอกรหัส"} onChange={(e) => set("hikconnectPass", e.target.value)} />
            </Field>
          ) },
        ]} />
      )}

      {isRouter && (
        <SectionGrid title="อินเทอร์เน็ต / ISP (สำหรับ Router)" items={[
          { key: "publicIp", node: field("Public IP", "publicIp") },
          { key: "dhcpRange", node: field("DHCP Range", "dhcpRange") },
          { key: "ispProvider", node: combo("ผู้ให้บริการ (ค่าย)", "ispProvider", opts.ispProviders) },
          { key: "ispPackage", node: field("แพ็คเกจ", "ispPackage") },
          { key: "ispMonthlyPrice", node: field("ราคา/เดือน (บาท)", "ispMonthlyPrice", "number") },
          { key: "ispContractMonths", node: field("ระยะสัญญา (เดือน)", "ispContractMonths", "number") },
          { key: "ispContractEnd", node: field("วันหมดสัญญา", "ispContractEnd", "date") },
          { key: "ispSpeedDown", node: field("ความเร็ว Download", "ispSpeedDown") },
          { key: "ispSpeedUp", node: field("ความเร็ว Upload", "ispSpeedUp") },
        ]} />
      )}

      {categoryCode === "14" && (
        <SectionGrid title="เครื่องพิมพ์" items={[
          { key: "printerType", node: field("ชนิด/รุ่นเครื่องพิมพ์", "printerType") },
          { key: "tonerCartridges", node: field("รุ่นตลับหมึกที่ใช้อยู่", "tonerCartridges") },
        ]} />
      )}

      {categoryCode === "08" && (
        // คนละช่องจาก "สถานที่" ด้านบน — ทีวีตามหาตัวได้จากช่องนี้เท่านั้น (AssetTvDetail.locationDesc)
        // ดู business rule ใน CLAUDE.md + src/lib/untraceable-asset.ts
        <SectionGrid title="ทีวี" items={[
          { key: "locationDesc", node: field("สถานที่ติดตั้ง (ใช้ตามหาทีวีเครื่องนี้)", "locationDesc") },
        ]} />
      )}

      <Field label="หมายเหตุ">
        <Textarea value={value.remark ?? ""} onChange={(e) => set("remark", e.target.value)} />
      </Field>

      {customFields && customFields.length > 0 && (
        // จำนวนช่องมาจากที่แอดมินตั้งเอง (คี่/คู่ไม่แน่นอน) — ต้องผ่าน SectionGrid เหมือนบล็อกอื่น
        <SectionGrid title="ข้อมูลเพิ่มเติม" items={customFields.map((cf) => {
          const v = value.customData?.[cf.key] ?? "";
          const setV = (nv: string) => set("customData", { ...value.customData, [cf.key]: nv });
          return {
            key: cf.key,
            node: (
              <Field label={cf.label} required={cf.required}>
                {cf.type === "select" ? (
                  <Select value={v} onChange={(e) => setV(e.target.value)}>
                    <option value="">-</option>
                    {cf.options.map((o) => <option key={o} value={o}>{o}</option>)}
                  </Select>
                ) : (
                  <Input type={cf.type === "number" ? "number" : cf.type === "date" ? "date" : "text"} value={v} onChange={(e) => setV(e.target.value)} />
                )}
              </Field>
            ),
          };
        })} />
      )}
    </>
  );
}
