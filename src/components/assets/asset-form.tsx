"use client";

import { DatePicker } from "@/components/ui/date-picker";
import { VendorNameHint } from "@/components/vendors/vendor-name-hint";
import * as React from "react";
import { ChevronRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/ui/combobox";
import { BarcodeCaptureField } from "@/components/stock/barcode-capture-field";
import { cn } from "@/lib/utils";
import { assetFieldFlags } from "./asset-field-flags";
import { listBranchLocations } from "@/lib/actions/branch-locations";
import { listBuildingFloorRoomTree, type BuildingFloorTree } from "@/lib/actions/asset-room";
import { listActiveComponentSpecFields } from "@/lib/actions/asset-components";
import type { ResolvedFieldConfig } from "@/lib/actions/field-defs";
import { BLANK_ASSET_FORM, type AssetFormState } from "@/lib/assets/asset-form-types";
import {
  NET_FIELDS, TYPE_CHIP_LABEL, TYPE_PRESETS, categoryGroupTitle, nameLabel, namePrimary, netFieldsFor,
  portLabel, showIsp, typeLabel, typeMode, upsNextDue, type NetField,
} from "@/lib/assets/asset-form-profile";
import { symmetrizeGrid } from "@/lib/symmetrize-grid";
import { usePolicy } from "@/components/policy-provider";
import { monthsLabel } from "@/lib/policy/policy.pure";

import { usesDeptAssetId } from "@/lib/asset-id";

export { BLANK_ASSET_FORM, type AssetFormState };

/**
 * หน้าต่างเพิ่ม/แก้ไขอุปกรณ์ — ทุกหมวดใช้ฟอร์มนี้ แต่ละหมวดจัดช่องของตัวเองตาม asset-form-profile.ts
 * แบบที่ผู้ใช้เลือก: docs/mockups/asset-form-dialog-nx.html (แบบ A, 2569-10-26)
 *
 * ลำดับกลุ่ม: ตัวเครื่อง → เฉพาะหมวด → อยู่ที่ไหน → สถานะ → ซื้อ & ประกัน (พับ) → อื่น ๆ (พับ)
 * - ช่องที่ตั้งเป็น "บังคับ" ในหน้าตั้งค่า (fieldConfig) ไม่ถูกพับเด็ดขาด
 * - กลุ่มที่พับเปิดเองในโหมดแก้ไขถ้าเครื่องมีข้อมูลในกลุ่มนั้น และเปิดเองเมื่อมี error อยู่ข้างใน
 * - ช่องที่ไม่ใช้กับหมวดนี้ไม่ถูกล้าง (ค่าเดิมอยู่ในฟอร์มและบันทึกกลับเหมือนเดิม) ถ้ามีค่าอยู่จะขึ้นใน "อื่น ๆ"
 *
 * จำนวนช่องในแต่ละกลุ่มไม่คงที่ — symmetrizeGrid() คำนวณว่าช่องไหนต้องกินเต็มแถว กันช่องสุดท้ายค้างครึ่งคอลัมน์
 * (ผู้ใช้แจ้ง 2569-09-18)
 */
type SectionItem = { key: string; node: React.ReactNode; full?: boolean };
type MaybeItem = SectionItem | false | null | undefined;
const only = (items: MaybeItem[]): SectionItem[] => items.filter((i): i is SectionItem => !!i);

function ItemGrid({ items }: { items: SectionItem[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {symmetrizeGrid(items).map((it) =>
        it.full
          ? <div key={it.key} className="sm:col-span-2">{it.node}</div>
          : <React.Fragment key={it.key}>{it.node}</React.Fragment>
      )}
    </div>
  );
}

function Group({ title, sub, highlight, first, children }: {
  title: React.ReactNode; sub?: React.ReactNode; highlight?: boolean; first?: boolean; children: React.ReactNode;
}) {
  return (
    <section className={cn(
      "grid gap-3",
      highlight ? "my-1 rounded-xl border border-border bg-muted/30 p-3 sm:p-4" : !first && "border-t border-border pt-4",
    )}>
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
        <h3 className="text-sm font-medium text-foreground">{title}</h3>
        {sub && <p className="text-[13px] text-muted-foreground">{sub}</p>}
      </div>
      {children}
    </section>
  );
}

/** กลุ่มที่พับได้ — ไม่ใช้ <details> เพราะต้องบังคับเปิดเองตอนมี error อยู่ข้างใน (focusFirstError หา id ไม่เจอถ้าพับอยู่) */
function Fold({ title, sub, count, defaultOpen, forceOpen, nested, children }: {
  title: string; sub?: string; count: number; defaultOpen: boolean; forceOpen: boolean; nested?: boolean; children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  const isOpen = open || forceOpen;
  const bodyId = React.useId();
  return (
    <div className={cn(nested ? "rounded-lg border border-border px-3" : "border-t border-border")}>
      <button type="button" aria-expanded={isOpen} aria-controls={bodyId} onClick={() => setOpen(!isOpen)}
        className="flex min-h-[52px] w-full min-w-0 items-center gap-2 text-left">
        <ChevronRight className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-90")} aria-hidden="true" />
        <span className="shrink-0 text-sm font-medium text-foreground">{title}</span>
        {sub && <span className="min-w-0 truncate text-[13px] text-muted-foreground">{sub}</span>}
        <span className="ml-auto shrink-0 text-[13px] text-muted-foreground">{count} ช่อง</span>
      </button>
      {isOpen && <div id={bodyId} className="pb-4">{children}</div>}
    </div>
  );
}

/** ปุ่มเลือกค่าเดียวจากไม่กี่ตัว (ประเภท สถานะ วิธีได้มา) — other = มีปุ่ม "อื่น ๆ" ให้พิมพ์ค่าที่ไม่อยู่ในรายการ */
function ChoiceChips({ id, label, required, error, hint, value, options, onChange, other }: {
  id?: string; label: string; required?: boolean; error?: string; hint?: React.ReactNode;
  value: string; options: { v: string; l: string }[]; onChange: (v: string) => void;
  other?: { options: string[] };
}) {
  const known = options.some((o) => o.v === value);
  const [otherOpen, setOtherOpen] = React.useState(!!value && !known);
  const otherActive = !!other && (otherOpen || (!!value && !known));
  const chip = (active: boolean) => cn(
    "inline-flex min-h-11 items-center rounded-full border px-4 text-sm transition-colors",
    active ? "border-transparent bg-foreground text-background" : "border-border-strong text-muted-foreground hover:text-foreground",
  );
  return (
    <Field id={id} label={label} required={required} error={error} hint={hint} group>
      <div role="radiogroup" className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = !otherActive && value === o.v;
          return (
            <button key={o.v} type="button" role="radio" aria-checked={on} className={chip(on)}
              onClick={() => { setOtherOpen(false); onChange(on && !required ? "" : o.v); }}>
              {o.l}
            </button>
          );
        })}
        {other && (
          <button type="button" role="radio" aria-checked={otherActive} className={chip(otherActive)}
            onClick={() => { setOtherOpen(true); if (known) onChange(""); }}>
            อื่น ๆ
          </button>
        )}
      </div>
      {otherActive && other && (
        <Combobox value={known ? "" : value} onChange={onChange} options={other.options.filter((o) => !options.some((p) => p.v === o))}
          placeholder="พิมพ์หรือเลือก…" aria-label={`${label} (อื่น ๆ)`} />
      )}
    </Field>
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

/** ป้ายเริ่มต้นของช่องฐาน (ตรงกับ BASE_FIELD_KEYS ใน field-defs.ts) — ใช้แยกว่าแอดมินตั้งชื่อเองหรือยัง */
const BASE_DEFAULT_LABEL: Record<string, string> = { deviceName: "ชื่ออุปกรณ์", itemType: "ประเภท", dateAdded: "วันที่เพิ่ม" };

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
  deptNoScheme = false,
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
  /** เพิ่มอุปกรณ์หมวด 01/02: แผนกที่เลือกยังไม่เคยมีรหัส 8 หลัก ระบบออกเลขให้ไม่ได้ (nextAssetId คืน "") */
  deptNoScheme?: boolean;
}) {
  const policy = usePolicy();
  const code = categoryCode;
  const { isComputer, isMobile, showIp, showLogin, showHik } = assetFieldFlags(code);
  const savesNetwork = showIp || showLogin || showHik;
  const showScreen = SCREEN_CATS.includes(code);
  const edit = mode === "edit";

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

  // เครื่องพิมพ์: USB หรือต่อเครือข่าย — ไม่มีคอลัมน์เก็บ ตัดสินจากว่ามีข้อมูลเครือข่ายอยู่แล้วไหม
  const [printerOnNetwork, setPrinterOnNetwork] = React.useState(
    () => !!(value.ipAddress || value.macAddress || value.loginUser || secretFlags?.hasLoginPass),
  );

  // ── ตั้งค่าช่องจากหน้าตั้งค่า (fieldConfig): ซ่อน / บังคับ / ชื่อที่แอดมินตั้งเอง ──
  const cfg = fieldConfig;
  const vis = (k: string) => cfg?.[k]?.visible !== false;
  const req = (k: string) => !!cfg?.[k]?.required && vis(k);
  const lbl = (k: string, fallback: string) => cfg?.[k]?.label || fallback;
  /** ป้ายของหมวดนี้ (เช่น "ชื่อเครื่อง (Hostname)") — ใช้ชื่อที่แอดมินตั้งแทนถ้าตั้งไว้ไม่ตรงกับค่าเริ่มต้น */
  const ownLbl = (k: string, mine: string) => {
    const c = cfg?.[k]?.label;
    return c && c !== BASE_DEFAULT_LABEL[k] ? c : mine;
  };
  const err = (k: string) => errors?.[k];
  const filled = (v: unknown) => v != null && v !== false && String(v).trim() !== "";

  const field = (label: string, k: keyof AssetFormState, type = "text", required?: boolean, extra?: { hint?: React.ReactNode; mono?: boolean }) => (
    <Field id={`f-${k}`} label={label} required={required} error={err(k as string)} hint={extra?.hint}>
      <Input type={type} value={(value[k] as string) ?? ""} className={extra?.mono ? "font-mono" : undefined}
        onChange={(e) => set(k, e.target.value as AssetFormState[typeof k])} />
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
    <Field id={`f-${k}`} label={label} required={required} error={err(k as string)}>
      <Combobox value={(value[k] as string) ?? ""} onChange={(v) => set(k, v as AssetFormState[typeof k])} options={options} placeholder={placeholder} />
      {k === "vendorName" && (
        <VendorNameHint value={(value[k] as string) ?? ""} options={options} onPick={(v) => set(k, v as AssetFormState[typeof k])} />
      )}
    </Field>
  );
  const secretField = (label: string, k: keyof AssetFormState, has?: boolean, hint?: string) => (
    <Field id={`f-${k}`} label={label} hint={edit && has ? "เว้นว่าง = ไม่เปลี่ยน" : hint}>
      <Input type="text" value={(value[k] as string) ?? ""} placeholder={edit && has ? "●●●●●● (มีค่าอยู่แล้ว)" : "กรอกค่า"} onChange={(e) => set(k, e.target.value as AssetFormState[typeof k])} />
    </Field>
  );
  const check = (k: keyof AssetFormState, label: string, full = false): SectionItem => ({
    key: k as string, full, node: (
      <div className="flex min-h-11 items-center gap-2">
        <input id={`f-${k}`} type="checkbox" checked={!!value[k]} onChange={(e) => set(k, e.target.checked as AssetFormState[typeof k])} />
        <Label htmlFor={`f-${k}`}>{label}</Label>
      </div>
    ),
  });

  // ── ประเภท ──
  const tMode = typeMode(code);
  const typeValue = isComputer ? (value.deviceType || value.itemType) : value.itemType;
  // คอม: "ประเภท" กับ "ชนิด (PC/Notebook)" เคยเป็นสองช่องที่กรอกค่าเดียวกัน — รวมเป็นปุ่มเดียว เขียนทั้งสองคอลัมน์
  const setType = (v: string) => { set("itemType", v); if (isComputer) set("deviceType", v); };
  const typeItem: SectionItem | null = !vis("itemType") ? null : tMode === "chips"
    ? { key: "itemType", full: true, node: (
        <ChoiceChips id="f-itemType" label={ownLbl("itemType", typeLabel(code))} required={req("itemType")} error={err("itemType")}
          value={typeValue} onChange={setType}
          options={(TYPE_PRESETS[code] ?? []).map((v) => ({ v, l: TYPE_CHIP_LABEL[v] ?? v }))}
          other={{ options: opts.types }} />
      ) }
    : { key: "itemType", node: combo(lbl("itemType", "ประเภท"), "itemType", opts.types, undefined, req("itemType")) };

  const nameItem: SectionItem | null = vis("deviceName")
    ? { key: "deviceName", node: field(ownLbl("deviceName", nameLabel(code) ?? "ชื่ออุปกรณ์"), "deviceName", "text", req("deviceName"), { mono: namePrimary(code) }) }
    : null;

  /**
   * หมวด 01/02 รหัสผูกแผนก — ระบบออกเลขให้หลังเลือกแผนก (add-asset-dialog.tsx) ช่องแผนกจึงขึ้นมาอยู่ก่อน Asset ID
   * ในกลุ่ม "ตัวเครื่อง" (ผู้ใช้ขอ 2569-11-06: เดิมแผนกอยู่ล่างสุด คนพิมพ์รหัสเองก่อนแล้วระบบไม่เติมทับ) · หมวดอื่นอยู่ "อยู่ที่ไหน" เหมือนเดิม
   */
  const deptFirst = mode === "add" && usesDeptAssetId(code);
  const deptItem: SectionItem = { key: "departmentId", node: (
    <Field id="f-departmentId" label="แผนก" hint={deptFirst ? "ใช้ออกเลข Asset ID" : undefined}>
      <Select value={value.departmentId} onChange={(e) => set("departmentId", e.target.value)}>
        <option value="">— เลือกแผนก —</option>
        {(departments ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </Select>
    </Field>
  ) };
  const assetIdHint = !deptFirst ? undefined
    : !value.departmentId ? "เลือกแผนกก่อน ระบบจะออกเลขให้"
    : deptNoScheme ? "แผนกนี้ยังไม่มีชุดรหัส พิมพ์รหัสเอง"
    : "ออกเลขตามแผนกแล้ว แก้เองได้";

  // ── กลุ่ม 1: ตัวเครื่อง ──
  const identity = only([
    deptFirst && deptItem,
    mode === "add" && { key: "assetId", node: (
      <Field id="f-assetId" label="Asset ID" required error={err("assetId")} hint={assetIdHint}>
        <Input value={value.assetId} className="font-mono" onChange={(e) => set("assetId", e.target.value)} placeholder={deptFirst ? (deptNoScheme ? "เช่น 16002014" : "เลือกแผนกก่อน") : "เช่น 11001234"} />
      </Field>
    ) },
    tMode !== "fold" && typeItem,
    vis("brand") && { key: "brand", node: combo(lbl("brand", "ยี่ห้อ"), "brand", brandOptions, undefined, req("brand")) },
    vis("series") && { key: "series", node: combo(lbl("series", "รุ่น / Series"), "series", seriesOptions, undefined, req("series")) },
    // สแกนกล้องได้ — เลข S/N ที่พิมพ์บนกล่อง/ตัวเครื่องมักเป็นบาร์โค้ดอยู่แล้ว ไม่ต้องพิมพ์เอง
    vis("serialNo") && { key: "serialNo", node: (
      <Field id="f-serialNo" label={lbl("serialNo", "Serial No.")} required={req("serialNo")} error={err("serialNo")}>
        <BarcodeCaptureField value={value.serialNo} onChange={(v) => set("serialNo", v)} />
      </Field>
    ) },
    namePrimary(code) && nameItem,
    showScreen && vis("screenSize") && { key: "screenSize", node: field(lbl("screenSize", "ขนาดหน้าจอ (นิ้ว)"), "screenSize", "text", req("screenSize")) },
  ]);

  // ── ช่องเครือข่าย (กลุ่มเฉพาะหมวด) ──
  const netShown = savesNetwork ? netFieldsFor(code, value.itemType, printerOnNetwork) : [];
  const simApplies = netShown.includes("simNumber");
  const netNode = (k: NetField): React.ReactNode => {
    switch (k) {
      case "label": return field("ป้ายจุดติดตั้ง (เช่น ประตูหน้าตึก A)", "label");
      case "ipAddress": return field("IP Address", "ipAddress", "text", false, {
        mono: true, hint: isComputer ? "ปกติ Agent รายงานให้เอง" : "เช่น 192.168.1.10 · เช็กรูปแบบและ IP ซ้ำก่อนบันทึก",
      });
      case "port": return field(portLabel(code), "port", "number", false, code === "10" ? undefined : { hint: "ว่าง = 80/443" });
      case "deviceNumber": return field("Device No.", "deviceNumber", "number");
      case "macAddress": return field("MAC Address", "macAddress", "text", false, { mono: true });
      case "loginUser": return field(code === "14" ? "Username หน้าจัดการ" : "Username", "loginUser", "text", false, { mono: true });
      case "loginPass": return secretField(code === "14" ? "Password หน้าจัดการ" : "Password", "loginPass", secretFlags?.hasLoginPass, "เข้ารหัสในฐานข้อมูล");
      case "hikconnectPass": return secretField("รหัส Hik-Connect", "hikconnectPass", secretFlags?.hasHikconnectPass, "แยกจากรหัสหน้าเว็บ");
      case "firmwareVersion": return field("Firmware", "firmwareVersion");
      case "simNumber": return field("เบอร์ซิม", "simNumber");
      case "simRenewalDate": return field(lbl("simRenewalDate", "วันต่ออายุซิม"), "simRenewalDate", "date", simApplies && req("simRenewalDate"));
    }
  };
  const netItems = netShown.map((k): SectionItem => ({ key: k, node: netNode(k) }));
  // ช่องที่ไม่ใช้กับหมวดนี้แต่เครื่องมีค่าอยู่แล้ว (ข้อมูลเก่า) — ขึ้นใน "อื่น ๆ" ให้เห็น/ล้างได้ ไม่ซ่อนข้อมูลจริง
  const netLeftover = savesNetwork ? NET_FIELDS.filter((k) => !netShown.includes(k) && (
    k === "loginPass" ? (filled(value.loginPass) || !!secretFlags?.hasLoginPass)
      : k === "hikconnectPass" ? (filled(value.hikconnectPass) || !!secretFlags?.hasHikconnectPass)
      : filled(value[k])
  )) : [];

  const ispVisible = showIsp(code, value.itemType, [value.publicIp, value.dhcpRange, value.ispProvider, value.ispPackage, value.ispMonthlyPrice, value.ispContractEnd].some(filled));
  const ispFields: SectionItem[] = [
    { key: "publicIp", node: field("Public IP", "publicIp", "text", false, { mono: true }) },
    { key: "dhcpRange", node: field("DHCP Range", "dhcpRange") },
    { key: "ispProvider", node: combo("ผู้ให้บริการ (ค่าย)", "ispProvider", opts.ispProviders) },
    { key: "ispPackage", node: field("แพ็คเกจ", "ispPackage") },
    { key: "ispMonthlyPrice", node: field("ราคา/เดือน (บาท)", "ispMonthlyPrice", "number") },
    { key: "ispContractMonths", node: field("ระยะสัญญา (เดือน)", "ispContractMonths", "number") },
    { key: "ispContractEnd", node: field("วันหมดสัญญา", "ispContractEnd", "date") },
    { key: "ispSpeedDown", node: field("ความเร็ว Download", "ispSpeedDown") },
    { key: "ispSpeedUp", node: field("ความเร็ว Upload", "ispSpeedUp") },
  ];

  // ── กลุ่ม 2: เฉพาะหมวด ──
  const catItems: SectionItem[] = [];
  let catFold: React.ReactNode = null;
  let catNote: React.ReactNode = null;
  if (isComputer) {
    catItems.push(
      { key: "cpu", node: specField("CPU", "cpu") },
      { key: "ram", node: specField("RAM", "ram") },
      { key: "storage", node: specField("Storage / SSD", "storage") },
      { key: "vga", node: specField("การ์ดจอ", "vga") },
      { key: "osLicenseType", node: (
        <Field id="f-osLicenseType" label="OS License">
          <Select value={value.osLicenseType ?? ""} onChange={(e) => set("osLicenseType", e.target.value)}>
            {OS_LICENSE.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
            {value.osLicenseType && !OS_LICENSE.some((o) => o.v === value.osLicenseType) && <option value={value.osLicenseType}>{value.osLicenseType}</option>}
          </Select>
        </Field>
      ) },
      { key: "anyDeskId", node: field("AnyDesk ID", "anyDeskId", "text", false, { mono: true }) },
      check("edrInstalled", "ติดตั้ง EDR แล้ว", true),
      ...netItems,
    );
    const extraSpec: SectionItem[] = [
      { key: "motherboard", node: specField("เมนบอร์ด", "motherboard") },
      { key: "psu", node: specField("Power Supply", "psu") },
      { key: "caseChassis", node: specField("เคส", "caseChassis") },
      { key: "cooler", node: specField("ชุดระบายความร้อน", "cooler") },
      { key: "otherSpec", node: specField("ชิ้นส่วนอื่น", "otherSpec") },
      { key: "monitorInfo", node: field("จอ / ข้อความ", "monitorInfo") },
      // ผลตรวจสอบรายปีงบบันทึกที่ InspectionPanel ในหน้ารายละเอียด (ตาราง AssetInspection) — ช่อง inspection2567/2568
      // แบบเดิมจาก Excel เอาออกจากฟอร์มแล้ว (2569-10-19: ว่างทุกแถว ซ้ำกับของใหม่ กรอกแล้วรายงานไม่เห็น)
      { key: "etcNote", node: field("หมายเหตุอื่น ๆ", "etcNote") },
      { key: "ubuntuId", node: field("Ubuntu ID", "ubuntuId") },
      { key: "osProductKey", node: secretField("Windows Product Key", "osProductKey", secretFlags?.hasOsProductKey) },
      { key: "msProductKey", node: secretField("MS Product Key", "msProductKey", secretFlags?.hasMsProductKey) },
      { key: "anyDeskPass", node: secretField("AnyDesk Password", "anyDeskPass", secretFlags?.hasAnyDeskPass) },
      { key: "ubuntuPass", node: secretField("Ubuntu Password", "ubuntuPass", secretFlags?.hasUbuntuPass) },
      { key: "omId", node: secretField("OM ID", "omId", secretFlags?.hasOmId) },
      { key: "omPass", node: secretField("OM Password", "omPass", secretFlags?.hasOmPass) },
    ];
    const specHasData = (["motherboard", "psu", "caseChassis", "cooler", "otherSpec", "monitorInfo", "etcNote", "ubuntuId"] as const).some((k) => filled(value[k]))
      || !!(secretFlags?.hasOsProductKey || secretFlags?.hasMsProductKey || secretFlags?.hasAnyDeskPass || secretFlags?.hasUbuntuPass || secretFlags?.hasOmId || secretFlags?.hasOmPass);
    catFold = (
      <Fold nested title="ชิ้นส่วนอื่น & รหัสลับ" sub="รหัสลับเข้ารหัสในฐานข้อมูล" count={extraSpec.length}
        defaultOpen={edit && specHasData} forceOpen={false}>
        <ItemGrid items={extraSpec} />
      </Fold>
    );
  } else if (code === "05") {
    if (mode === "add") {
      catItems.push(
        { key: "upsBatterySerial", node: field("S/N แบตเตอรี่", "upsBatterySerial", "text", false, { mono: true }) },
        { key: "upsBatteryDate", node: (
          <Field id="f-upsBatteryDate" label="วันที่ติดตั้ง / เปลี่ยนแบตล่าสุด" error={err("upsBatteryDate")}>
            <DatePicker value={value.upsBatteryDate} onChange={(nv: string) => {
              const d = nv;
              set("upsBatteryDate", d);
              // ครบกำหนดยังว่างหรือยังเป็นค่าที่คิดให้จากวันเดิม → คิดใหม่ (+รอบเปลี่ยนแบต) · ถ้าผู้ใช้แก้เองแล้วไม่ทับ
              if (!value.upsBatteryNext || value.upsBatteryNext === upsNextDue(value.upsBatteryDate, policy.upsBatteryMonths)) set("upsBatteryNext", upsNextDue(d, policy.upsBatteryMonths));
            }} quick="past" />
          </Field>
        ) },
        { key: "upsBatteryNext", node: field(lbl("nextBatteryChangeDate", "ครบกำหนดเปลี่ยนแบตถัดไป"), "upsBatteryNext", "date", req("nextBatteryChangeDate"),
          { hint: `คิดให้ +${monthsLabel(policy.upsBatteryMonths)}จากวันติดตั้ง แก้ได้ · ใช้แจ้งเตือนล่วงหน้า ${policy.alertWindows.ups} วัน` }) },
      );
    } else {
      catNote = <p className="text-[13px] text-muted-foreground">แบตเตอรี่และวันครบกำหนดเปลี่ยน จัดการที่การ์ด &quot;ประวัติเปลี่ยนแบต&quot; ในหน้าเครื่อง</p>;
    }
  } else if (code === "06") {
    if (vis("deskPhone")) catItems.push({ key: "deskPhone", node: field(lbl("deskPhone", "เบอร์โต๊ะ"), "deskPhone", "text", req("deskPhone")) });
    catItems.push(...netItems);
  } else if (isMobile) {
    const hasSim = filled(value.phoneNumber);
    catItems.push(
      { key: "numberLabel", node: field("หมายเลข (NO)", "numberLabel") },
      { key: "phoneNumber", node: field("เบอร์โทรศัพท์", "phoneNumber", "text", false, { mono: true }) },
      { key: "imei", node: field("IMEI", "imei", "text", false, { mono: true }) },
      { key: "simPackage", node: field("แพ็คเกจซิม", "simPackage") },
      { key: "simPackagePrice", node: field("ราคาแพ็คเกจ", "simPackagePrice", "number") },
      vis("simExpiry")
        ? { key: "simExpiry", node: field(lbl("simExpiry", "วันหมดอายุซิม"), "simExpiry", "date", hasSim && req("simExpiry"), { hint: "ใช้แจ้งเตือนล่วงหน้า 30 วัน" }) }
        : { key: "simExpiry", node: null },
      { key: "simBillingCycle", full: true, node: (
        <ChoiceChips id="f-simBillingCycle" label="รอบบิล" value={value.simBillingCycle} onChange={(v) => set("simBillingCycle", v)}
          options={[{ v: "monthly", l: "รายเดือน" }, { v: "yearly", l: "รายปี" }]} />
      ) },
      { key: "companyOwned", full: true, node: (
        <ChoiceChips id="f-companyOwned" label="เครื่องของ" required value={value.companyOwned ? "company" : "personal"}
          onChange={(v) => set("companyOwned", v !== "personal")}
          options={[{ v: "company", l: "บริษัท" }, { v: "personal", l: "ส่วนตัว" }]} />
      ) },
      { key: "registerOrg", node: field("หน่วยงานที่จดทะเบียนซิม", "registerOrg") },
      { key: "softwareVersion", node: field("เวอร์ชันซอฟต์แวร์/OS", "softwareVersion") },
      check("mdmEnrolled", "ลงทะเบียน MDM แล้ว", true),
    );
  } else if (code === "14") {
    catItems.push(
      { key: "tonerCartridges", full: true, node: field("รุ่นตลับหมึกที่ใช้", "tonerCartridges") },
      { key: "connection", full: true, node: (
        <ChoiceChips label="การเชื่อมต่อ" required value={printerOnNetwork ? "net" : "usb"}
          hint="ต่อเครือข่ายแล้วใส่ IP ไว้ จะขึ้นในผัง IPAM"
          onChange={(v) => {
            const net = v === "net";
            setPrinterOnNetwork(net);
            // เลือก USB = เครื่องนี้ไม่มี IP — ล้างช่องเครือข่ายที่ซ่อนไป ไม่งั้นค่าเดิมถูกบันทึกกลับทั้งที่ผู้ใช้บอกว่าไม่มีแล้ว
            if (!net) { set("ipAddress", ""); set("macAddress", ""); set("loginUser", ""); }
          }}
          options={[{ v: "usb", l: "USB" }, { v: "net", l: "เครือข่าย (LAN / Wi-Fi)" }]} />
      ) },
      ...netItems,
    );
  } else {
    catItems.push(...netItems);
  }
  if (ispVisible) {
    const ispHasData = ispFields.some((i) => filled(value[i.key as keyof AssetFormState]));
    catFold = (
      <Fold nested title="อินเทอร์เน็ต / ISP" sub="ค่าย แพ็กเกจ สัญญา Public IP" count={ispFields.length} defaultOpen={edit && ispHasData} forceOpen={false}>
        <ItemGrid items={ispFields} />
      </Fold>
    );
  }
  // ช่องที่ผู้ดูแลเพิ่มเองของหมวด (หน้าตั้งค่า) — เช่น จำนวนช่องของ NVR · อยู่ในกลุ่มเฉพาะหมวด
  const customItems: SectionItem[] = (customFields ?? []).map((cf) => {
    const v = value.customData?.[cf.key] ?? "";
    const setV = (nv: string) => set("customData", { ...value.customData, [cf.key]: nv });
    return {
      key: `cf-${cf.key}`,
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
  });
  const catTitle = categoryGroupTitle(code);
  const catSub = code === "13" ? "ซิมและ ISP ขึ้นเฉพาะประเภท Router" : ["10", "11", "12"].includes(code) ? "ใช้เข้าหน้าจัดการผ่าน IP" : undefined;
  const catGrid = only([...catItems.filter((i) => i.node != null), ...customItems]);

  // ── กลุ่ม 3: อยู่ที่ไหน ──
  const where = only([
    { key: "siteId", node: (
      // แก้ได้ทั้งตอนเพิ่มและตอนแก้ไข — เดาจาก assetId ไม่ได้แล้ว (ดู getAssetFieldOptions)
      <Field id="f-siteId" label="สาขา" required={mode === "add"} error={err("siteId")}>
        <Select value={value.siteId} onChange={(e) => set("siteId", e.target.value)}>
          <option value="">— เลือกสาขา —</option>
          {(opts.sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      </Field>
    ) },
    mode === "add" && !deptFirst && deptItem,
    // [overflow-wrap:anywhere] ในกฎเดิมของ hint — ข้อความไทยไม่มีช่องว่างระหว่างคำ ล้นคอลัมน์แคบได้ (ผู้ใช้แจ้ง 2569-08-30)
    vis("location") && { key: "location", node: (
      <Field id="f-location" label={lbl("location", "สถานที่")} required={req("location")} error={err("location")}
        hint={!value.siteId ? "เลือกสาขาก่อนถึงจะเลือกสถานที่ได้" : undefined} className="[&_p]:[overflow-wrap:anywhere]">
        <Select value={value.location} onChange={(e) => set("location", e.target.value)} disabled={!value.siteId}>
          <option value="">— เลือกสถานที่ —</option>
          {isLegacyLocation && <option value={value.location}>{value.location} (ค่าเดิม — ไม่อยู่ในลิสต์ปัจจุบัน)</option>}
          {branchLocations.map((bl) => <option key={bl.id} value={bl.label}>{bl.label}</option>)}
        </Select>
      </Field>
    ) },
    // ทีวีตามหาตัวจากช่องนี้ (AssetTvDetail.locationDesc — business rule ข้อ 2) เดิมอยู่ล่างสุดในกลุ่ม "ทีวี"
    code === "08" && { key: "locationDesc", node: field("จุดติดตั้ง (ใช้ตามหาทีวีเครื่องนี้)", "locationDesc", "text", false, { hint: "เช่น ห้องรอตรวจ ชั้น 1 ผนังซ้าย" }) },
    // ห้อง (ผังอาคาร) — คนละมิติกับ "สถานที่" (ไม่ผูกกับสาขาที่เลือก) ไม่บังคับกรอก
    vis("floorRoomId") && { key: "floorRoomId", full: true, node: (
      <Field label="ห้อง (ผังอาคาร)" group
        hint={<span className="[overflow-wrap:anywhere]">คนละช่องกับ &quot;สถานที่&quot; — ใช้ระบุตำแหน่งในผังอาคารถ้ามี ไม่บังคับกรอก</span>}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="grid content-start gap-1">
            <Label className="text-[13px] font-normal text-muted-foreground">อาคาร</Label>
            <Select aria-label="อาคาร" value={buildingSiteId} onChange={(e) => { setBuildingSiteId(e.target.value); setFloorId(""); set("floorRoomId", ""); }}>
              <option value="">— เลือกอาคาร —</option>
              {buildingTree.map((b) => <option key={b.siteId} value={b.siteId}>{b.name}</option>)}
            </Select>
          </div>
          <div className="grid content-start gap-1">
            <Label className="text-[13px] font-normal text-muted-foreground">ชั้น</Label>
            <Select aria-label="ชั้น" value={floorId} onChange={(e) => { setFloorId(e.target.value); set("floorRoomId", ""); }} disabled={!selectedBuilding}>
              <option value="">{selectedBuilding ? "— เลือกชั้น —" : "เลือกอาคารก่อน"}</option>
              {selectedBuilding?.floors.map((f) => <option key={f.id} value={f.id}>ชั้น {f.floorNo} · {f.name}</option>)}
            </Select>
          </div>
          <div className="grid content-start gap-1">
            <Label className="text-[13px] font-normal text-muted-foreground">ห้อง</Label>
            {/* ห้ามมี <option value=""> ซ้ำสองอัน — Select (Radix) map ค่าว่างเข้า sentinel เดียวกันเสมอ
                (ดู EMPTY ใน components/ui/select.tsx) บั๊กจริง 2569-09-03 · ข้อความ "ยังไม่มีห้อง" ต้องอยู่นอก <Select> */}
            <Select aria-label="ห้อง" value={value.floorRoomId} onChange={(e) => set("floorRoomId", e.target.value)} disabled={!selectedFloor}>
              <option value="">— ไม่ระบุห้อง —</option>
              {currentRoomMissing && <option value={value.floorRoomId}>ห้องเดิม (ปิดใช้งานแล้ว)</option>}
              {selectedFloor?.rooms.map((r) => <option key={r.id} value={r.id}>{r.label ?? "(ไม่ตั้งชื่อ)"}</option>)}
            </Select>
            {selectedFloor && selectedFloor.rooms.length === 0 && !currentRoomMissing && (
              <p className="text-[13px] text-muted-foreground [overflow-wrap:anywhere]">ชั้นนี้ยังไม่มีห้อง — เพิ่มได้ที่ตั้งค่า &gt; สถานที่</p>
            )}
          </div>
        </div>
      </Field>
    ) },
  ]);

  // ── กลุ่ม 4: สถานะ ──
  const statusOptions = [...STATUS, ...(value.status === "transferred" ? [{ v: "transferred", l: "โอนออก" }] : [])];
  const statusItems = only([
    // "โอนออก" ตั้งได้จากปุ่มโอนออกเท่านั้น (ต้องมีผู้รับและหลักฐาน) — แสดงเฉพาะเครื่องที่เป็นสถานะนี้อยู่
    vis("status") && { key: "status", full: true, node: (
      <ChoiceChips id="f-status" label={lbl("status", "สถานะ")} required value={value.status} onChange={(v) => v && set("status", v)} error={err("status")}
        options={statusOptions} />
    ) },
    { key: "remark", full: true, node: (
      <Field id="f-remark" label="หมายเหตุ">
        <Textarea value={value.remark ?? ""} onChange={(e) => set("remark", e.target.value)} />
      </Field>
    ) },
  ]);

  // ── กลุ่ม 5: ซื้อ & ประกัน · กลุ่ม 6: อื่น ๆ (พับ) — ช่องบังคับดึงออกมานอกส่วนที่พับเสมอ ──
  const buyAll = only([
    vis("warrantyEnd") && { key: "warrantyEnd", node: field(lbl("warrantyEnd", "ประกันหมด"), "warrantyEnd", "date", req("warrantyEnd")) },
    vis("dateAdded") && { key: "dateAdded", node: field(ownLbl("dateAdded", "วันที่ได้มา"), "dateAdded", "date", req("dateAdded")) },
    vis("purchasePrice") && { key: "purchasePrice", node: field(lbl("purchasePrice", "ราคา (บาท)"), "purchasePrice", "number", req("purchasePrice")) },
    // ปีที่ซื้อจริง (พ.ศ.) — แหล่งอายุลำดับแรกของหน้าวางแผนเปลี่ยนเครื่อง/รายงาน lifecycle (วันที่ได้มาของข้อมูลเก่าเป็นวันลงทะเบียน)
    vis("purchaseYear") && { key: "purchaseYear", node: field(lbl("purchaseYear", "ปีที่ซื้อ (พ.ศ.)"), "purchaseYear", "text", false, { hint: "ใช้ประมาณอายุเครื่องตอนวางแผนเปลี่ยนเครื่อง" }) },
    vis("vendorName") && { key: "vendorName", node: combo(lbl("vendorName", "ผู้ขาย/Vendor"), "vendorName", opts.vendors, undefined, req("vendorName")) },
    vis("warrantyAdvice") && { key: "warrantyAdvice", node: field(lbl("warrantyAdvice", "เลข Advice / เลขรับประกัน (ร้าน)"), "warrantyAdvice") },
    vis("acquisitionSource") && { key: "acquisitionSource", full: true, node: (
      <ChoiceChips id="f-acquisitionSource" label={lbl("acquisitionSource", "วิธีได้มา")} required value={value.acquisitionSource || "purchase"}
        onChange={(v) => set("acquisitionSource", v || "purchase")} options={ACQUISITION} />
    ) },
  ]);
  const otherAll = only([
    !namePrimary(code) && nameItem,
    tMode === "fold" && typeItem,
    // บาร์โค้ดผู้ผลิต (UPC/EAN บนกล่อง) — เก็บอ้างอิงเฉยๆ ไม่ใช่ตัวระบุตัวเครื่อง (ดู schema.prisma → Asset.manufacturerBarcode)
    vis("manufacturerBarcode") && { key: "manufacturerBarcode", node: (
      <Field id="f-manufacturerBarcode" label={lbl("manufacturerBarcode", "บาร์โค้ดผู้ผลิต (บนกล่อง)")}>
        <BarcodeCaptureField value={value.manufacturerBarcode} onChange={(v) => set("manufacturerBarcode", v)} />
      </Field>
    ) },
    vis("color") && { key: "color", node: combo(lbl("color", "สี"), "color", COMMON_COLORS, undefined, req("color")) },
    vis("labelAttached") && check("labelAttached", lbl("labelAttached", "ติด Label แล้ว")),
    // เฉพาะฟอร์มแก้ไข — ตอนเพิ่มใหม่ server ตั้งค่าเริ่มต้นให้เองตามหมวด (defaultPmRequired ใน pm-types.ts)
    edit && check("pmRequired", "อยู่ในแผน PM ประจำปี"),
    ...netLeftover.map((k): SectionItem => ({ key: k, node: netNode(k) })),
  ]);
  const isReq = (it: SectionItem) => req(it.key);
  const buyShown = buyAll.filter(isReq);
  const buyFolded = buyAll.filter((i) => !isReq(i));
  // ช่องใน "อื่น ๆ" ที่ถูกตั้งบังคับ ย้ายขึ้นไปกลุ่มตัวเครื่อง
  identity.push(...otherAll.filter(isReq));
  const otherFolded = otherAll.filter((i) => !isReq(i));
  const anyFilled = (items: SectionItem[]) => items.some((i) => {
    const v = value[i.key as keyof AssetFormState];
    return typeof v === "boolean" ? v && i.key !== "labelAttached" : filled(v);
  }) || items.some((i) => (i.key === "loginPass" && secretFlags?.hasLoginPass) || (i.key === "hikconnectPass" && secretFlags?.hasHikconnectPass));
  const hasErrIn = (items: SectionItem[]) => items.some((i) => !!err(i.key));

  return (
    <div className="grid gap-4">
      <Group first title="ตัวเครื่อง">
        <ItemGrid items={identity} />
      </Group>

      {catTitle && (catGrid.length > 0 || catFold || catNote) && (
        <Group highlight title={catTitle} sub={catSub}>
          {catGrid.length > 0 && <ItemGrid items={catGrid} />}
          {catNote}
          {catFold}
        </Group>
      )}
      {!catTitle && customItems.length > 0 && (
        <Group title="ข้อมูลเพิ่มเติม"><ItemGrid items={customItems} /></Group>
      )}

      <Group title="อยู่ที่ไหน"><ItemGrid items={where} /></Group>

      {statusItems.length > 0 && <Group title="สถานะ"><ItemGrid items={statusItems} /></Group>}

      <div>
        {buyShown.length > 0 && (
          <Group title="ซื้อ & ประกัน" sub="ช่องบังคับอยู่นอกส่วนที่พับ">
            <ItemGrid items={buyShown} />
          </Group>
        )}
        {buyFolded.length > 0 && (
          <div className={buyShown.length > 0 ? "mt-3" : "mt-0"}>
            <Fold title={buyShown.length > 0 ? "ข้อมูลการซื้ออื่น ๆ" : "ซื้อ & ประกัน"} sub="วันที่ได้มา ราคา ผู้ขาย เลข Advice วิธีได้มา"
              count={buyFolded.length} defaultOpen={edit && anyFilled(buyFolded.filter((i) => i.key !== "acquisitionSource"))} forceOpen={hasErrIn(buyFolded)}>
              <ItemGrid items={buyFolded} />
            </Fold>
          </div>
        )}
        {otherFolded.length > 0 && (
          <Fold title="อื่น ๆ" sub="ช่องที่ใช้ไม่บ่อย" count={otherFolded.length}
            defaultOpen={edit && anyFilled(otherFolded)} forceOpen={hasErrIn(otherFolded)}>
            <ItemGrid items={otherFolded} />
          </Fold>
        )}
      </div>
    </div>
  );
}
