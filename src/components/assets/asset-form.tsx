"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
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

/** superset ของทุกช่องในฟอร์มอุปกรณ์ — ค่าทั้งหมดเก็บเป็น string (ตัวเลขแปลงตอน submit) ยกเว้น edrInstalled */
export type AssetFormState = {
  // base
  assetId: string; itemType: string; deviceName: string; brand: string; series: string; serialNo: string;
  manufacturerBarcode: string;
  location: string; departmentId: string; siteId: string; dateAdded: string; warrantyEnd: string; purchasePrice: string;
  /** ห้องบนผังอาคาร (FloorRoom.id) — คนละมิติกับ location/siteId เพราะอาคาร 111/115/123/PERFECT
   *  ไม่ใช่ "สาขา" อีกต่อไป (ดู listBuildingFloorRoomTree) ว่าง = ไม่ระบุห้อง */
  floorRoomId: string;
  vendorName: string; status: string; remark: string; screenSize: string; acquisitionSource: string;
  color: string; labelAttached: boolean;
  /** เลข Advice/เคลมประกันของร้าน (แยกจาก S/N) — บางร้านออกเลขอ้างอิงประกันของตัวเอง */
  warrantyAdvice: string;
  // network / credentials (top-level ที่ dialog ใช้)
  ipAddress: string; loginUser: string; loginPass: string; hikconnectPass: string;
  macAddress: string; firmwareVersion: string; port: string; deviceNumber: string;
  // ป้ายอุปกรณ์ควบคุมการเข้าออก (10) — เช่น "ประตูหน้าตึก A"
  label: string;
  // desk phone (06)
  deskPhone: string;
  // mobile (07/09)
  phoneNumber: string; imei: string; simPackage: string; simPackagePrice: string; simBillingCycle: string;
  numberLabel: string;
  // เครื่องพิมพ์ (14) — รุ่นตลับหมึกที่ใช้อยู่ (คนละอันกับประวัติเปลี่ยนหมึก)
  tonerCartridges: string;
  // computer spec — cpu/ram/vga/storage/motherboard/psu/caseChassis/cooler/otherSpec sync จาก BOM
  // อัตโนมัติทันทีที่มี AssetComponent active ของประเภทนั้น (ดู docs/adr/0007-bom-owns-spec-once-tracked.md)
  // — field()/readOnlyField ด้านล่างเช็ค existingComponentTypes ตัดสินว่าช่องไหนแก้เองได้
  cpu: string; ram: string; vga: string; storage: string; motherboard: string; psu: string;
  caseChassis: string; cooler: string; otherSpec: string;
  deviceType: string; monitorInfo: string; osLicenseType: string;
  anyDeskId: string; edrInstalled: boolean;
  // computer secrets (write-only)
  osProductKey: string; msProductKey: string; anyDeskPass: string; ubuntuPass: string; omId: string; omPass: string;
  // ISP (router)
  publicIp: string; dhcpRange: string; ispProvider: string; ispPackage: string; ispMonthlyPrice: string;
  ispContractMonths: string; ispContractEnd: string; ispSpeedDown: string; ispSpeedUp: string;
  // เบอร์ซิม (network/access-point/access-control ที่มีซิมในตัว)
  simNumber: string; simRenewalDate: string;
  // custom fields (per category, config ใน Settings)
  customData: Record<string, string>;
};

/** นิยาม custom field ต่อ category — โหลดจาก listCustomFields แล้ว map มาใช้ในฟอร์ม */
export type CustomFieldDef = {
  key: string;
  label: string;
  type: "text" | "number" | "date" | "select";
  options: string[];
  required: boolean;
};

/** ค่าเริ่มต้นว่าง — ใช้เป็นฐานทั้ง add (ทั้งก้อน) และ edit (map ทับด้วย init) */
export const BLANK_ASSET_FORM: AssetFormState = {
  assetId: "", itemType: "", deviceName: "", brand: "", series: "", serialNo: "",
  manufacturerBarcode: "",
  location: "", departmentId: "", siteId: "", dateAdded: "", warrantyEnd: "", purchasePrice: "",
  floorRoomId: "",
  vendorName: "", status: "spare", remark: "", screenSize: "", acquisitionSource: "purchase",
  warrantyAdvice: "",
  color: "", labelAttached: false,
  ipAddress: "", loginUser: "", loginPass: "", hikconnectPass: "",
  macAddress: "", firmwareVersion: "", port: "", deviceNumber: "",
  label: "",
  deskPhone: "",
  phoneNumber: "", imei: "", simPackage: "", simPackagePrice: "", simBillingCycle: "",
  numberLabel: "",
  tonerCartridges: "",
  cpu: "", ram: "", vga: "", storage: "", motherboard: "", psu: "", caseChassis: "", cooler: "", otherSpec: "",
  deviceType: "", monitorInfo: "", osLicenseType: "",
  anyDeskId: "", edrInstalled: false,
  osProductKey: "", msProductKey: "", anyDeskPass: "", ubuntuPass: "", omId: "", omPass: "",
  publicIp: "", dhcpRange: "", ispProvider: "", ispPackage: "", ispMonthlyPrice: "",
  ispContractMonths: "", ispContractEnd: "", ispSpeedDown: "", ispSpeedUp: "",
  simNumber: "", simRenewalDate: "",
  customData: {},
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

  const field = (label: string, k: keyof AssetFormState, type = "text") => (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <Input type={type} value={(value[k] as string) ?? ""} onChange={(e) => set(k, e.target.value as AssetFormState[typeof k])} />
    </div>
  );
  /** ช่องสเปคที่ sync จาก BOM ได้ (cpu/ram/vga/storage/...) — read-only ทันทีที่มี component active
   * ประเภทนั้นอยู่ (ดู docs/adr/0007-bom-owns-spec-once-tracked.md) ไม่งั้นพิมพ์ได้ตามปกติ */
  const specField = (label: string, k: keyof AssetFormState) => {
    const locked = bomLockedFields.has(k as string);
    return (
      <div className="grid gap-1.5">
        <Label>{label}</Label>
        <Input value={(value[k] as string) ?? ""} readOnly={locked}
          className={locked ? "cursor-not-allowed bg-muted/40 text-muted-foreground" : undefined}
          onChange={(e) => !locked && set(k, e.target.value as AssetFormState[typeof k])} />
        {locked && <p className="text-2xs text-muted-foreground">มาจากชิ้นส่วนใน BOM — แก้ที่การ์ด &quot;ชิ้นส่วนคอมพิวเตอร์&quot; แทน</p>}
      </div>
    );
  };
  const combo = (label: string, k: keyof AssetFormState, options: string[], placeholder?: string) => (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <Combobox value={(value[k] as string) ?? ""} onChange={(v) => set(k, v as AssetFormState[typeof k])} options={options} placeholder={placeholder} />
    </div>
  );
  const secretField = (label: string, k: keyof AssetFormState, has?: boolean) => (
    <div className="grid gap-1.5">
      <Label>{label}{mode === "edit" && has ? <span className="ml-1 text-2xs font-normal text-muted-foreground">· เว้นว่าง = ไม่เปลี่ยน</span> : ""}</Label>
      <Input type="text" value={(value[k] as string) ?? ""} placeholder={mode === "edit" && has ? "●●●●●● (มีค่าอยู่แล้ว)" : "กรอกค่า"} onChange={(e) => set(k, e.target.value as AssetFormState[typeof k])} />
    </div>
  );

  const descriptors: { key: string; defaultLabel: string; gate: boolean; node: (label: string) => React.ReactNode }[] = [
    { key: "deviceName", defaultLabel: "ชื่ออุปกรณ์", gate: true, node: (l) => field(l, "deviceName") },
    { key: "itemType", defaultLabel: "ประเภท", gate: true, node: (l) => combo(l, "itemType", opts.types) },
    { key: "brand", defaultLabel: "ยี่ห้อ", gate: true, node: (l) => combo(l, "brand", brandOptions) },
    { key: "series", defaultLabel: "รุ่น / Series", gate: true, node: (l) => combo(l, "series", seriesOptions) },
    // สแกนกล้องได้ — เลข S/N ที่พิมพ์บนกล่อง/ตัวเครื่องมักเป็นบาร์โค้ดอยู่แล้ว ไม่ต้องพิมพ์เอง
    { key: "serialNo", defaultLabel: "Serial No.", gate: true, node: (l) => (
      <div className="grid gap-1.5">
        <Label>{l}</Label>
        <BarcodeCaptureField value={value.serialNo} onChange={(v) => set("serialNo", v)} />
      </div>
    ) },
    // บาร์โค้ดผู้ผลิต (UPC/EAN บนกล่อง) — เก็บอ้างอิงเฉยๆ ไม่ใช่ตัวระบุตัวเครื่อง (คนละแบบกับ serialNo)
    // เครื่องรุ่นเดียวกันที่ซื้อมาพร้อมกันหลายเครื่องบาร์โค้ดกล่องซ้ำกันหมด — ดูคอมเมนต์เต็มที่
    // schema.prisma → Asset.manufacturerBarcode ก่อนเอาไปทำอย่างอื่นนอกจากบันทึกอ้างอิง
    { key: "manufacturerBarcode", defaultLabel: "บาร์โค้ดผู้ผลิต (บนกล่อง)", gate: true, node: (l) => (
      <div className="grid gap-1.5">
        <Label>{l}</Label>
        <BarcodeCaptureField value={value.manufacturerBarcode} onChange={(v) => set("manufacturerBarcode", v)} />
      </div>
    ) },
    { key: "location", defaultLabel: "สถานที่", gate: true, node: (l) => (
      <div className="grid gap-1.5">
        <Label>{l}</Label>
        <Select value={value.location} onChange={(e) => set("location", e.target.value)} disabled={!value.siteId}>
          <option value="">— เลือกสถานที่ —</option>
          {isLegacyLocation && <option value={value.location}>{value.location} (ค่าเดิม — ไม่อยู่ในลิสต์ปัจจุบัน)</option>}
          {branchLocations.map((bl) => <option key={bl.id} value={bl.label}>{bl.label}</option>)}
        </Select>
        {/* [overflow-wrap:anywhere] — ข้อความไทยไม่มีช่องว่างระหว่างคำ จึงไม่มีจุดตัดบรรทัดตามธรรมชาติ
            min-content ของมันคือความยาวทั้งประโยค ล้นออกนอกคอลัมน์ในกริดแคบ ๆ ได้ (ผู้ใช้แจ้ง 2569-08-30) */}
        {!value.siteId && <p className="text-2xs text-muted-foreground [overflow-wrap:anywhere]">เลือกสาขาก่อนถึงจะเลือกสถานที่ได้</p>}
      </div>
    ) },
    // ห้อง (ผังอาคาร) — คนละมิติกับ "สถานที่" ด้านบน (ไม่ผูกกับสาขาที่เลือกไว้เลย) ไม่บังคับกรอก เพราะ
    // อุปกรณ์จำนวนมาก (access point/กล้อง/software license ฯลฯ) ไม่จำเป็นต้องมีห้อง
    { key: "floorRoomId", defaultLabel: "ห้อง (ผังอาคาร)", gate: true, node: (l) => (
      // sm:col-span-2 — กินเต็มแถวตั้งแต่ sm+ แทนที่จะแบ่งครึ่งคอลัมน์เหมือนช่องเดี่ยวอื่น ๆ เพราะข้างในมี
      // 3 dropdown ซ้อนกัน ถ้าไปอยู่ในคอลัมน์ครึ่งเดียวจะแคบเกินไปจนตัวเลือก/ชื่อห้องภาษาไทยถูกตัด
      <div className="grid gap-1.5 sm:col-span-2">
        <Label>{l}</Label>
        <p className="text-2xs text-muted-foreground [overflow-wrap:anywhere]">
          คนละช่องกับ &quot;สถานที่&quot; ด้านบน — ใช้ระบุตำแหน่งในผังอาคารถ้ามี ไม่บังคับกรอก
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="grid gap-1">
            <Label className="text-2xs font-normal text-muted-foreground">อาคาร</Label>
            <Select aria-label="อาคาร" value={buildingSiteId} onChange={(e) => { setBuildingSiteId(e.target.value); setFloorId(""); set("floorRoomId", ""); }}>
              <option value="">— เลือกอาคาร —</option>
              {buildingTree.map((b) => <option key={b.siteId} value={b.siteId}>{b.name}</option>)}
            </Select>
          </div>
          <div className="grid gap-1">
            <Label className="text-2xs font-normal text-muted-foreground">ชั้น</Label>
            <Select aria-label="ชั้น" value={floorId} onChange={(e) => { setFloorId(e.target.value); set("floorRoomId", ""); }} disabled={!selectedBuilding}>
              <option value="">{selectedBuilding ? "— เลือกชั้น —" : "เลือกอาคารก่อน"}</option>
              {selectedBuilding?.floors.map((f) => <option key={f.id} value={f.id}>ชั้น {f.floorNo} · {f.name}</option>)}
            </Select>
          </div>
          <div className="grid gap-1">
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
      </div>
    ) },
    { key: "dateAdded", defaultLabel: "วันที่เพิ่ม", gate: true, node: (l) => field(l, "dateAdded", "date") },
    { key: "warrantyEnd", defaultLabel: "ประกันหมด", gate: true, node: (l) => field(l, "warrantyEnd", "date") },
    { key: "warrantyAdvice", defaultLabel: "เลข Advice / เลขรับประกัน (ร้าน)", gate: true, node: (l) => field(l, "warrantyAdvice") },
    { key: "purchasePrice", defaultLabel: "ราคา", gate: true, node: (l) => field(l, "purchasePrice", "number") },
    { key: "vendorName", defaultLabel: "ผู้ขาย/Vendor", gate: true, node: (l) => combo(l, "vendorName", opts.vendors) },
    { key: "acquisitionSource", defaultLabel: "วิธีได้มา", gate: true, node: (l) => (
      <div className="grid gap-1.5"><Label>{l}</Label>
        <Select value={value.acquisitionSource || "purchase"} onChange={(e) => set("acquisitionSource", e.target.value)}>{ACQUISITION.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}</Select>
      </div>
    ) },
    { key: "screenSize", defaultLabel: "ขนาดหน้าจอ (นิ้ว)", gate: showScreen, node: (l) => field(l, "screenSize") },
    { key: "color", defaultLabel: "สี", gate: true, node: (l) => combo(l, "color", COMMON_COLORS) },
    { key: "labelAttached", defaultLabel: "ติด Label แล้ว", gate: true, node: (l) => (
      <div className="flex items-center gap-2 pt-6">
        <input id="labelAttached" type="checkbox" checked={!!value.labelAttached} onChange={(e) => set("labelAttached", e.target.checked)} />
        <Label htmlFor="labelAttached">{l}</Label>
      </div>
    ) },
    { key: "deskPhone", defaultLabel: "เบอร์โต๊ะ", gate: categoryCode === "06", node: (l) => (
      <div className="grid gap-1.5"><Label>{l}</Label><Input value={value.deskPhone ?? ""} onChange={(e) => set("deskPhone", e.target.value)} /></div>
    ) },
    { key: "status", defaultLabel: "สถานะ", gate: true, node: (l) => (
      <div className="grid gap-1.5"><Label>{l}</Label>
        <Select value={value.status} onChange={(e) => set("status", e.target.value)}>{STATUS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}</Select>
      </div>
    ) },
  ];
  const cfg = fieldConfig;
  const orderedBase = descriptors
    .filter((d) => d.gate && (cfg?.[d.key]?.visible !== false))
    .map((d, i) => { const c = cfg?.[d.key]; return { d, order: c?.sortOrder ?? i, label: (c?.label || d.defaultLabel) + (c?.required ? " *" : "") }; })
    .sort((a, b) => a.order - b.order);

  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {mode === "add" && (
          <div className="grid gap-1.5">
            <Label>Asset ID *</Label>
            <Input value={value.assetId} onChange={(e) => set("assetId", e.target.value)} placeholder="เช่น 11001234" />
          </div>
        )}
        <div className="grid gap-1.5">
          {/* เดิม siteId ถอดจากเลข 2 ตัวหน้าของ assetId อัตโนมัติ รองรับได้แค่ 3 อาคาร (111/115/123)
              ตอนนี้มี 8 สาขาแล้ว เดาจาก assetId ไม่ได้อีกต่อไป — ต้องเลือกตรงๆ (ดู getAssetFieldOptions)
              แก้ไขได้ทั้งตอนเพิ่มและตอนแก้ไข — เดิมแก้ทีหลังไม่ได้เลย ถ้าเลือกผิดหรือย้ายสาขาต้องแก้ตรงๆ ในฐานข้อมูล */}
          <Label>สาขา{mode === "add" ? " *" : ""}</Label>
          <Select value={value.siteId} onChange={(e) => set("siteId", e.target.value)}>
            <option value="">— เลือกสาขา —</option>
            {(opts.sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </div>
        {mode === "add" && (
          <div className="grid gap-1.5">
            <Label>แผนก</Label>
            <Select value={value.departmentId} onChange={(e) => set("departmentId", e.target.value)}>
              <option value="">— เลือกแผนก —</option>
              {(departments ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </div>
        )}
        {orderedBase.map(({ d, label }) => <React.Fragment key={d.key}>{d.node(label)}</React.Fragment>)}
      </div>

      {isComputer && (
        <>
          <div className="mt-1 grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-border pt-3">
            <p className="col-span-full text-xs font-semibold text-muted-foreground">สเปคเครื่อง</p>
            <div className="grid gap-1.5">
              <Label>ชนิด (PC/Notebook/...)</Label>
              <Select value={value.deviceType ?? ""} onChange={(e) => set("deviceType", e.target.value)}>
                <option value="">— เลือกชนิด —</option>
                {DEVICE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                {/* เผื่อค่าที่มีอยู่ไม่ตรงลิสต์ */}
                {value.deviceType && !DEVICE_TYPES.includes(value.deviceType) && <option value={value.deviceType}>{value.deviceType}</option>}
              </Select>
            </div>
            {specField("CPU", "cpu")}
            {specField("RAM", "ram")}
            {specField("VGA", "vga")}
            {specField("Storage/SSD", "storage")}
            {specField("เมนบอร์ด", "motherboard")}
            {specField("Power Supply", "psu")}
            {specField("เคส", "caseChassis")}
            {specField("ชุดระบายความร้อน", "cooler")}
            {specField("ชิ้นส่วนอื่น", "otherSpec")}
            {field("จอ / ข้อความ", "monitorInfo")}
            <div className="grid gap-1.5">
              <Label>OS License</Label>
              <Select value={value.osLicenseType ?? ""} onChange={(e) => set("osLicenseType", e.target.value)}>
                {OS_LICENSE.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
                {value.osLicenseType && !OS_LICENSE.some((o) => o.v === value.osLicenseType) && <option value={value.osLicenseType}>{value.osLicenseType}</option>}
              </Select>
            </div>
            <div className="col-span-full flex items-center gap-2">
              <input id="edr" type="checkbox" checked={!!value.edrInstalled} onChange={(e) => set("edrInstalled", e.target.checked)} />
              <Label>ติดตั้ง EDR แล้ว</Label>
            </div>
          </div>

          <div className="mt-1 grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-border pt-3">
            <p className="col-span-full text-xs font-semibold text-muted-foreground">
              ลิขสิทธิ์ / รหัสเข้าถึง <span className="font-normal text-muted-foreground">(เข้ารหัสในฐานข้อมูล)</span>
            </p>
            {secretField("Windows Product Key", "osProductKey", secretFlags?.hasOsProductKey)}
            {secretField("MS Product Key", "msProductKey", secretFlags?.hasMsProductKey)}
            {field("AnyDesk ID", "anyDeskId")}
            {secretField("AnyDesk Password", "anyDeskPass", secretFlags?.hasAnyDeskPass)}
            {secretField("Ubuntu Password", "ubuntuPass", secretFlags?.hasUbuntuPass)}
            {secretField("OM ID", "omId", secretFlags?.hasOmId)}
            {secretField("OM Password", "omPass", secretFlags?.hasOmPass)}
          </div>
        </>
      )}

      {isMobile && (
        <div className="mt-1 grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-border pt-3">
          <p className="col-span-full text-xs font-semibold text-muted-foreground">ซิม / เบอร์</p>
          {field("หมายเลข (NO)", "numberLabel")}
          {field("เบอร์โทรศัพท์", "phoneNumber")}
          {field("IMEI", "imei")}
          {field("แพ็คเกจซิม", "simPackage")}
          {field("ราคาแพ็คเกจ", "simPackagePrice", "number")}
          <div className="grid gap-1.5">
            <Label>รอบบิล</Label>
            <Select value={value.simBillingCycle ?? ""} onChange={(e) => set("simBillingCycle", e.target.value)}>
              <option value="">-</option>
              <option value="monthly">รายเดือน</option>
              <option value="yearly">รายปี</option>
            </Select>
          </div>
        </div>
      )}

      {hasNetSection && (
        <div className="mt-1 grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-border pt-3">
          <p className="col-span-full text-xs font-semibold text-muted-foreground">เครือข่าย</p>
          {categoryCode === "10" && field("Label (เช่น ประตูที่ติดตั้ง)", "label")}
          {showIp && field("IP Address", "ipAddress")}
          {showIp && field("MAC Address", "macAddress")}
          {isRouter && field("Firmware", "firmwareVersion")}
          {isRouter && field("Port", "port", "number")}
          {isRouter && field("Device No.", "deviceNumber", "number")}
          {field("เบอร์ซิม", "simNumber")}
          {field("วันต่ออายุซิม", "simRenewalDate", "date")}
          {showLogin && field("Username", "loginUser")}
          {showLogin && (
            <div className="grid gap-1.5">
              <Label>Password {mode === "edit" && secretFlags?.hasLoginPass ? "(เว้นว่าง = ไม่เปลี่ยน)" : ""}</Label>
              <Input type="text" value={value.loginPass} placeholder={mode === "edit" && secretFlags?.hasLoginPass ? "●●●●●● (มีรหัสอยู่แล้ว)" : "กรอกรหัส"} onChange={(e) => set("loginPass", e.target.value)} />
            </div>
          )}
          {showHik && (
            <div className="grid gap-1.5">
              <Label>Hikconnect Password {mode === "edit" && secretFlags?.hasHikconnectPass ? "(เว้นว่าง = ไม่เปลี่ยน)" : ""}</Label>
              <Input type="text" value={value.hikconnectPass} placeholder={mode === "edit" && secretFlags?.hasHikconnectPass ? "●●●●●● (มีรหัสอยู่แล้ว)" : "กรอกรหัส"} onChange={(e) => set("hikconnectPass", e.target.value)} />
            </div>
          )}
        </div>
      )}

      {isRouter && (
        <div className="mt-1 grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-border pt-3">
          <p className="col-span-full text-xs font-semibold text-muted-foreground">อินเทอร์เน็ต / ISP (สำหรับ Router)</p>
          {field("Public IP", "publicIp")}
          {field("DHCP Range", "dhcpRange")}
          {combo("ผู้ให้บริการ (ค่าย)", "ispProvider", opts.ispProviders)}
          {field("แพ็คเกจ", "ispPackage")}
          {field("ราคา/เดือน (บาท)", "ispMonthlyPrice", "number")}
          {field("ระยะสัญญา (เดือน)", "ispContractMonths", "number")}
          {field("วันหมดสัญญา", "ispContractEnd", "date")}
          {field("ความเร็ว Download", "ispSpeedDown")}
          {field("ความเร็ว Upload", "ispSpeedUp")}
        </div>
      )}

      {categoryCode === "14" && (
        <div className="mt-1 grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-border pt-3">
          <p className="col-span-full text-xs font-semibold text-muted-foreground">เครื่องพิมพ์</p>
          {field("รุ่นตลับหมึกที่ใช้อยู่", "tonerCartridges")}
        </div>
      )}

      <div className="grid gap-1.5">
        <Label>หมายเหตุ</Label>
        <Textarea value={value.remark ?? ""} onChange={(e) => set("remark", e.target.value)} />
      </div>

      {customFields && customFields.length > 0 && (
        <div className="mt-1 grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-border pt-3">
          <p className="col-span-full text-xs font-semibold text-muted-foreground">ข้อมูลเพิ่มเติม</p>
          {customFields.map((cf) => {
            const v = value.customData?.[cf.key] ?? "";
            const setV = (nv: string) => set("customData", { ...value.customData, [cf.key]: nv });
            return (
              <div key={cf.key} className="grid gap-1.5">
                <Label>{cf.label}{cf.required ? " *" : ""}</Label>
                {cf.type === "select" ? (
                  <Select value={v} onChange={(e) => setV(e.target.value)}>
                    <option value="">-</option>
                    {cf.options.map((o) => <option key={o} value={o}>{o}</option>)}
                  </Select>
                ) : (
                  <Input type={cf.type === "number" ? "number" : cf.type === "date" ? "date" : "text"} value={v} onChange={(e) => setV(e.target.value)} />
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
