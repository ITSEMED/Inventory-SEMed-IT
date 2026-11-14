"use client";

import { ONLINE_THRESHOLD_MINUTES } from "@/lib/agent-computers/thresholds.pure";
import { Select } from "@/components/ui/select";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import Link from "@/components/ui/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast, Toaster } from "sonner";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, Copy, Lock, LockOpen, Maximize, Move, Presentation, RotateCcw, RotateCw, Search, Trash2, X } from "lucide-react";
import "@/styles/nx-theme.css";
import "./nx-floorplan.css";
import { addPlacement, updateBuildingShape, createCampusProp, createDesk, createProp, deleteCampusProp, deleteDesk, deleteProp, linkPropAsset, movePlacement, saveCheckSequence, saveHiddenParts, saveRoomOpenings, setRoomFinish, removePlacement, renameRoom, updateCampusProp, updateDesk, updateProp, updateRoom } from "@/lib/actions/floorplan";
import { CAT, FALLBACK, STATUS_TH, nameOf, subOf } from "@/app/(main)/network/floorplan/floor-shared";
import { BUILDING } from "@/app/(main)/network/floorplan/floor-config";
import type { BuildingDTO, DeskDTO, DeskEmployeeOption, PlaceAsset, PlacementDTO, PropDTO, PropLinkAsset } from "@/app/(main)/network/floorplan/page";
import { buildWalkGrid, corridorY, deskSeat, deskWalk, doorFront, findPath, roomAt, roomOpenings, roomRects, roomWallRuns, PLATE_D, PLATE_W, type Pt, type WalkRoom } from "@/lib/floorplan/floor-walk.pure";
import { bucketPlaced } from "@/lib/floorplan/prop-list.pure";
import { CHECK_STATION_TYPES, clampPropScale, DEVICE_PROP_BY_CATEGORY, PROP_BY_TYPE, PROP_CATALOG, PROP_GROUPS, PROP_ROT_STEP, PROP_SCALE_MAX, PROP_SCALE_MIN, PROP_COLORS, PROP_SNAP, propFootprint, propStaffSeats, propTone, propVisitSpot, type PropGroup } from "@/lib/floorplan/props.pure";
import { clampOpeningPos, OPENING_BY_TYPE, OPENING_CATALOG, OPENING_MAX_W, OPENING_MIN_W, type EdOpening } from "@/lib/floorplan/editor.pure";
import { BUILTIN_PARTS, CAMPUS_GROUPS, CAMPUS_PROP_BY_TYPE, CAMPUS_PROP_CATALOG, CAMPUS_ROT_STEP, CAMPUS_SNAP, normalizeCampusProp, FOREST_FILL_DEFAULT, PARKING_FILL_DEFAULT, BANGCHAK_FILL_DEFAULT, PARKING_FILL_STEP, parkingBays, isBangchakFill, type CampusGroup, type CampusProp } from "@/lib/floorplan/campus-props.pure";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { DeskAssignDialog } from "./desk-assign-dialog";
import { FLOOR_FINISHES, WALL_FINISHES } from "@/lib/floorplan/finishes.pure";
import { CAMPUS_LABELS, PIN_CATEGORIES, campusPositions, campusRotation, campusSkin, coverage, duplicateAssetIds, registryFloor, roomFloorKindOf, roomNoVisitOf } from "@/lib/floorplan/floor-view.pure";
// ค่าจากไฟล์ pure เท่านั้น — import ค่าจาก floor-scene ตรง ๆ จะลาก three.js (~1 MB) มาโหลดทันที (floor-stage import() ทีหลังเอง)
import { ATMOS_DEFAULT, DESK_LABEL_H, PIN_H, WALL_H, toLocal, type SceneAtmos } from "@/lib/floorplan/scene/scene-consts.pure";
import type { SceneAccent, SceneBuilding, SceneCat, SceneDesk, ScenePin, SceneProp, SceneStaff, SceneTour, SceneView } from "@/lib/floorplan/scene/floor-scene";
import { FloorStage, type FloorStageHandle } from "./floor-stage";
import { FloorBench, type BenchConfig } from "./floor-bench";
import { NxFloorEditor } from "./nx-floor-editor";
import { UltraDialog } from "./ultra-dialog";

/**
 * แผนผังอาคาร 3 มิติ /network/floorplan — แบบ C "ตึกจำลอง" (docs/mockups/floorplan-nx-minimal-c.html)
 * โต๊ะทำงาน (FloorDesk) ผูกพนักงานโต๊ะละ 1 คน อุปกรณ์ของโต๊ะ = อุปกรณ์ที่คนนั้นถือครอง · ชื่อพนักงานและอุปกรณ์มากับข้อมูลเฉพาะเมื่อ seePeople (แผนกไอที)
 * เส้นทาง แคมปัส › อาคาร › ชั้น · แถบความครอบคลุม (กดกรองทั้งฉากและรายการ) · เวที three.js (floor-stage.tsx) · รายการอุปกรณ์ บนผัง / ยังไม่ปัก
 * ของวาง (FloorProp): แท็บ "ของวาง" = คลังจาก src/lib/floorplan/props.pure.ts เลือกแล้วกดบนพื้นชั้น (วางซ้ำได้) · กดของในฉากเพื่อย้าย หมุน ย่อ/ขยาย เลื่อนทีละช่อง ผูกทะเบียน
 *   อุปกรณ์ที่ผูกกับของวางนับเป็น "ปักหมุดแล้ว" ในแถบความครอบคลุม · คนเดินอ้อมของทุกชิ้น
 * ของวางระดับแคมปัส (CampusProp): ที่ระดับแคมปัส แท็บ "ของวาง" = คลังจาก src/lib/floorplan/campus-props.pure.ts (กำแพง รั้ว ลานจอด ต้นไม้ ฯลฯ) เลือกแล้วกดบนพื้นแคมปัส · กดของในฉากเพื่อย้าย หมุน 15° ปรับขนาด เลื่อนทีละ 0.5 ม.
 * ตรรกะนับและจับคู่อยู่ที่ src/lib/floorplan/floor-view.pure.ts · โหมดแก้ไขผัง (กระดาน 2 มิติ) อยู่ที่ nx-floor-editor.tsx
 * โหมดแก้ไข (ผู้ใช้สั่ง 2569-10-13 แบบเกมสร้างบ้าน): นอกโหมด = ดูอย่างเดียว · ในโหมด (ปุ่ม "โหมดแก้ไข") แก้ได้ทุกอย่างแล้วกด "บันทึก" ทีเดียว การกดในฉากไม่พาเปลี่ยนระดับ
 *   แบ่งเป็น นอกอาคาร (ระดับแคมปัส: ของวางรอบแคมปัส ตำแหน่งอาคาร) กับ ในอาคาร (ระดับชั้น: หมุด โต๊ะ ของวาง ประตู/หน้าต่าง) · คลังของอยู่ในแถบใต้ฉาก (.nxfp-build) แบ่งหมวด
 *   ทุกปุ่มที่แก้ข้อมูลใช้ canAct (= canEdit && edit) ไม่ใช่ canEdit · ตัววาดผัง 2 มิติ (nx-floor-editor.tsx) เข้าจากแถบเดียวกัน ชื่อ "วาดผังห้อง (2 มิติ)"
 * จำอาคาร/ชั้นไว้ใน URL (?building=<Site.id|topology>&floor=<เลขชั้น>) ด้วย history.replaceState — ข้อมูลทุกอาคารมากับ props แล้ว ไม่ต้องโหลดหน้าใหม่
 */
const KEY: Record<string, SceneCat> = { "11": "ap", "13": "sw", "12": "cam", "10": "acc", "06": "tel" };
const ACCENT_KEY: Record<string, SceneAccent> = { server: "sw", net: "sw", it: "ap", cctv: "cam", control: "ctl", meeting: "tel" };
/** รายการในแผงขวาเลื่อนในกรอบของตัวเอง (.nxfp-rows) — หน้าหนึ่งจึงยาวได้ */
const PER_PAGE = 30;
/** สวิตช์ "แสดงในฉาก" ของเมนูมุมมอง: [ชนิด (HideKind ใน campus-env.ts), ป้าย, คำอธิบาย] — ของที่ซ่อนยังคำนวณการเคลื่อนต่อ แค่ไม่วาด */
/** คุณภาพภาพในเมนู "มุมมอง" (ผู้ใช้เลือกแบบปุ่ม 4 ช่อง 2569-10-14 · "ประหยัด" เปลี่ยนเป็น "ต่ำ") */
type Quality = "0.75" | "1.25" | "2" | "ultra" | "extreme";
const QUALITY_ROWS: [Quality, string][] = [["0.75", "ต่ำ"], ["1.25", "สมดุล"], ["2", "สูง"], ["ultra", "Ultra"], ["extreme", "Extreme"]];
/** ระดับของ Ultra ที่แต่ละปุ่มเปิด (ultra.ts UltraTier) — Extreme = 4 · ช้าแล้วลดทีละขั้น Extreme → Ultra C → B → A */
const MODE_TIER = { ultra: 3, extreme: 4 } as const;
const tierName = (t: number) => (t === 4 ? "Extreme" : `Ultra ${"ABC"[t - 1]}`);
const QUALITY_NOTE: Record<Quality, string> = {
  "0.75": "ต่ำ = รถ ร้าน และของตกแต่งเป็นรูปทรงเรียบง่าย (ไม่โหลดโมเดลละเอียด) ความละเอียดต่ำลง เครื่องช้าลื่นขึ้น", "1.25": "สมดุล = ความละเอียดกลาง", "2": "สูง = ภาพปกติ ความละเอียดเต็มจอ",
  ultra: "Ultra = ลายผิวจริง แสงท้องฟ้า เงาในซอก ไฟเรือง และพื้นเปียกสะท้อนตอนฝน (โหมดโชว์)",
  extreme: "Extreme = Ultra + เงาและเงาในซอกละเอียดเต็ม ภาพสะท้อนรอบทิศ ลายผิว 2K ต้นไม้จริงใกล้กล้อง ลำแสงโคมไฟกลางคืน (การ์ดจอแรง)",
};
const HIDE_ROWS: [kind: string, label: string, tip: string][] = [
  ["tree", "ต้นไม้และป่า", "ต้นไม้ ป่า และพื้นที่รกที่วางรอบแคมปัส"],
  ["house", "บ้านรอบ ๆ", "หมู่บ้านข้างเคียงและร้านค้าหน้าบ้าน (ไม่รวมอาคารของเรา)"],
  ["car", "รถที่วิ่ง", "รถ มอเตอร์ไซค์ จักรยานที่วิ่งบนถนนและขับเข้าออกลาน (รถที่จอดนิ่งในลานยังอยู่)"],
  ["people", "คน", "คนเดินนอกอาคารและคนในชั้น"],
];
type Pin = PlacementDTO & { b: number; f: number };
type Desk = DeskDTO & { b: number; f: number };
type Prop = PropDTO & { b: number; f: number };
type PropPatch = { x?: number; y?: number; scale?: number; rotation?: number; locked?: boolean };
/** การแก้ที่ค้างของของชนิดหนึ่ง: up = ค่าที่เปลี่ยนของชิ้นที่บันทึกแล้ว · add = ชิ้นใหม่ (id ติดลบ) · del = ชิ้นที่จะลบ */
type Stage<T> = { up: Map<number, Partial<T>>; add: Map<number, { floorId: number; item: T }>; del: Set<number> };
const mkStage = <T,>(): Stage<T> => ({ up: new Map(), add: new Map(), del: new Set() });
/** ทิศบนพื้นแคมปัสของการเลื่อน "ตามที่เห็นบนจอ" (dx ขวา · dy ลง) ปัดเข้าแกนที่ใกล้ที่สุด ชิ้นจึงยังอยู่บนตาราง · yaw = มุมกล้องของฉาก (กล้องอยู่ทาง +z เมื่อ yaw = 0) */
const screenDir = (yaw: number, dx: number, dy: number): [x: number, z: number] => {
  const c = Math.cos(yaw), sn = Math.sin(yaw), x = dx * c + dy * sn, z = -dx * sn + dy * c;
  return Math.abs(x) >= Math.abs(z) ? [Math.sign(x), 0] : [0, Math.sign(z)];
};
/** ช่องตัวเลขของแผงปรับชิ้น: ใช้ค่าเมื่อกด Enter หรือออกจากช่อง — ระหว่างพิมพ์ค่าที่ค้างไม่ถูกทับด้วยค่าจากผัง */
function NumField({ label, unit, value, step = 0.5, disabled, onCommit }: { label: string; unit: string; value: number; step?: number; disabled?: boolean; onCommit: (v: number) => void }) {
  const [txt, setTxt] = useState<string | null>(null);
  const commit = () => { const n = txt === null ? NaN : parseFloat(txt); setTxt(null); if (Number.isFinite(n) && n !== value) onCommit(n); };
  return (
    <label className="nxfp-num"><span>{label}</span>
      <div><input type="number" inputMode="decimal" step={step} disabled={disabled} value={txt ?? String(Math.round(value * 100) / 100)} onChange={(e) => setTxt(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); else if (e.key === "Escape") { e.stopPropagation(); setTxt(null); } }} /><em>{unit}</em></div>
    </label>
  );
}
const stageSize = (st: Stage<unknown>) => st.up.size + st.add.size + st.del.size;
type RoomFinish = { floorFinish?: string | null; wallFinish?: string | null };
/** คิวการแก้ว่าง — rename ใช้คีย์ "<floorId>:<ลำดับห้อง>" เพราะห้องของผังเดิมที่ฝังในระบบไม่มี roomId */
const newPend = () => ({ cam: mkStage<CampusProp>(), prop: mkStage<PropDTO>(), desk: mkStage<DeskDTO>(), pin: mkStage<PlacementDTO>(), open: new Map<number, EdOpening[]>(), site: new Map<number, { x: number; z: number }>(), finish: new Map<number, RoomFinish>(), rename: new Map<string, { floorId: number; index: number; roomId?: number; label: string }>(), link: new Map<number, number | null>() });
const cloneStage = <T,>(st: Stage<T>): Stage<T> => ({ up: new Map([...st.up].map(([k, v]) => [k, { ...v }])), add: new Map([...st.add].map(([k, v]) => [k, { ...v }])), del: new Set(st.del) });
/** รายการจาก server + การแก้ที่ค้าง (floorId 0 = ของรอบแคมปัส) */
const stageMerge = <T extends { id: number }>(st: Stage<T>, list: T[], floorId: number): T[] => (stageSize(st as Stage<unknown>) === 0 ? list : [
  ...list.filter((x) => !st.del.has(x.id)).map((x) => (st.up.has(x.id) ? { ...x, ...st.up.get(x.id) } : x)),
  ...[...st.add.values()].filter((a) => a.floorId === floorId).map((a) => a.item),
]);
type PropArm = { type: string; rotation: number; scale: number; /** id ของชิ้นที่กำลังย้าย (ไม่มี = วางชิ้นใหม่ วางซ้ำได้) */ move?: number };
/** กำลังวางประตู/หน้าต่าง: move = ย้ายบานเดิม (ลำดับห้องของชั้น + ลำดับช่องของห้อง) · ไม่มี = วางบานใหม่ วางซ้ำได้ */
type OpenArm = { type: string; width: number; move?: { ri: number; i: number } };
const SIDE_TH: Record<string, string> = { n: "ผนังด้านบน", s: "ผนังด้านล่าง", w: "ผนังด้านซ้าย", e: "ผนังด้านขวา" };
/** สัญลักษณ์แบบแปลนของประตู/หน้าต่างแต่ละชนิด (ผนังเป็นเส้นหนา ช่องเปิดอยู่กลาง) — สีอยู่ใน nx-floorplan.css (.nxfp-oi) */
const OPENING_ICON: Record<string, [cls: string, d: string][]> = {
  door: [["d", "M18 40V14M18 14A26 26 0 0 1 44 40"]],
  door_double: [["d", "M18 40V26M18 26A14 14 0 0 1 32 40M46 40V26M46 26A14 14 0 0 0 32 40"]],
  slide: [["g", "M18 40H46"], ["d", "M22 30H40M36 26L40 30L36 34"]],
  slide_double: [["g", "M18 40H46"], ["d", "M30 30H20M24 26L20 30L24 34M34 30H44M40 26L44 30L40 34"]],
  window_s: [["w", "M18 40H26M38 40H46"], ["g", "M26 37H38M26 43H38"]],
  window_l: [["g", "M18 37H46M18 43H46"]],
  glass: [["g", "M18 40H46M22 32L28 26M30 32L36 26"]],
  gap: [["dash", "M18 40H46"]],
  fire: [["f", "M18 40V14M18 14A26 26 0 0 1 44 40M26 30H38M34 26L38 30L34 34"]],
  cold: [["c", "M18 40H46"], ["g", "M32 16V30M26 19L38 27M38 19L26 27"]],
};
const OpeningIcon = ({ type }: { type: string }) => (
  <svg className="nxfp-oi" viewBox="0 0 64 64" aria-hidden="true"><path className="w" d="M6 40H18M46 40H58" />{(OPENING_ICON[type] ?? []).map(([c, d], i) => <path key={i} className={c} d={d} />)}</svg>
);
const deskName = (d: { id: number; code: string | null }) => d.code?.trim() || (d.id < 0 ? "โต๊ะใหม่" : `D-${String(d.id).padStart(3, "0")}`);
const CampusGlyph = () => <i className="nxfp-g nxfb-dk" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 20V8l2-2 2 2v12M15 20V8l2-2 2 2v12M3 12h18M3 16h18" /></svg></i>;
const campusLabel = (p: { type: string }) => CAMPUS_PROP_BY_TYPE[p.type]?.label ?? p.type;
const campusSize = (p: CampusProp) => { const s = CAMPUS_PROP_BY_TYPE[p.type]?.size; return s === "area" ? `${p.w} × ${p.d} ม.` : s === "len" ? `ยาว ${p.w} ม.` : s === "dep" ? `หน้ากว้าง ${p.d} ม.` : "ขนาดตายตัว"; };
type CampusArm = { type: string; w: number; d: number; rotation: number; /** ความสูงที่ตั้งไว้ก่อนวาง (ไม่ใส่ = ความสูงของคลัง) */ h?: number | null; /** id ของชิ้นที่กำลังย้าย (ไม่มี = วางชิ้นใหม่ วางซ้ำได้) */ move?: number };
const DeskGlyph = () => <i className="nxfp-g nxfb-dk" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 9h18M5 9v9M19 9v9M9 9v5h6V9" /></svg></i>;
const styleOf = (code: string) => CAT[code] ?? FALLBACK;
const assetName = (a: PlaceAsset) => nameOf({ id: 0, assetId: a.id, x: 0, y: 0, label: null, asset: a });
const statusTone = (s: string) => (s === "active" ? "" : s === "spare" || s === "repair" ? "warn" : "crit");
const line2 = (a: PlaceAsset, preferLocation = false) =>
  [assetName(a) === a.assetId ? styleOf(a.categoryCode).label : a.assetId, (preferLocation && a.location) || subOf(a) || [a.brand, a.itemType].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
const shortFloor = (name: string) => name.split(" · ")[0];
const shortBuilding = (b: BuildingDTO) => (b.code === "HOSPITAL" ? "รพ." : b.code);

function Glyph({ code }: { code: string }) {
  const s = styleOf(code), Icon = s.Icon;
  return <i className={`nxfp-g k-${KEY[code] ?? "sw"}`} aria-hidden="true"><Icon /></i>;
}

export function NxFloorplan({ buildings: propBuildings, pickable, canEdit, seePeople, employees, linkable, checkSequence, campusProps, hiddenParts, benchAllowed = false }: {
  /** แอดมินระบบ = เปิดโหมดวัดความเร็วได้ด้วย ?bench=1 */ benchAllowed?: boolean; buildings: BuildingDTO[]; pickable: PlaceAsset[]; canEdit: boolean; seePeople: boolean; employees: DeskEmployeeOption[]; linkable: PropLinkAsset[]; checkSequence: string[]; campusProps: CampusProp[]; /** ชิ้นส่วนติดอาคารที่เอาออกจากผังแล้ว (รหัสใน BUILTIN_PARTS) */ hiddenParts: string[];
}) {
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { prompt, dialog: promptDialog } = usePrompt();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();
  /**
   * การแก้ที่ยังไม่ได้บันทึก — ผู้ใช้สั่ง 2569-10-13: ห้ามบันทึกเองทุกครั้งที่ขยับหรือวาง ให้เก็บไว้จนกดปุ่ม "บันทึก" ทีเดียว
   * ครอบคลุม หมุด โต๊ะ ของวางในชั้น ประตู/หน้าต่าง และของรอบแคมปัส ทั้ง วางใหม่ (add) แก้ชิ้นที่บันทึกแล้ว (up) และเอาออก (del)
   * รวม วัสดุพื้นและผนังของห้อง (finish) ชื่อห้อง (rename) และการผูกทะเบียนของวางที่บันทึกแล้ว (link) — ผลตรวจ UX 2569-10-14: เดิมบันทึกทันที "ทิ้งการแก้" จึงย้อนไม่ได้
   * ที่ยังบันทึกทันที: เลขโต๊ะ ผูกพนักงาน ลำดับจุดตรวจ ชิ้นส่วนติดอาคารที่เอาออก
   */
  const pend = useRef(newPend());
  const [dirty, setDirty] = useState(0);
  const [saving, setSaving] = useState(false);
  type Pend = typeof pend.current;
  const pendSize = (p: Pend) => stageSize(p.cam) + stageSize(p.prop) + stageSize(p.desk) + stageSize(p.pin) + p.open.size + p.site.size + p.finish.size + p.rename.size + p.link.size;
  /** rev นับจำนวนครั้งที่แก้ — ทุกครั้งที่เพิ่ม ระบบเก็บสภาพไว้ให้ "เลิกทำ" ย้อนกลับได้ */
  const [rev, setRev] = useState(0);
  const touch = () => { setDirty(pendSize(pend.current)); setRev((v) => v + 1); };
  /** แก้ชิ้นหนึ่ง: ชิ้นใหม่ที่ยังไม่บันทึก (id ติดลบ) แก้ที่ตัวมันเอง · ชิ้นที่บันทึกแล้วสะสมเฉพาะค่าที่เปลี่ยน */
  function stageUp<T>(st: Stage<T>, id: number, patch: Partial<T>) { const a = st.add.get(id); if (a) a.item = { ...a.item, ...patch }; else st.up.set(id, { ...st.up.get(id), ...patch }); touch(); }
  function stageAdd<T>(st: Stage<T>, id: number, floorId: number, item: T) { st.add.set(id, { floorId, item }); touch(); }
  /** เอาออก: ชิ้นใหม่ที่ยังไม่บันทึกแค่ทิ้งไป · ชิ้นที่บันทึกแล้วรอลบตอนกดบันทึก */
  function stageDel<T>(st: Stage<T>, id: number) { if (!st.add.delete(id)) { st.del.add(id); st.up.delete(id); } touch(); }
  /** ข้อมูลจาก server (หลัง router.refresh) ทับด้วยการแก้ที่ยังค้างอยู่ — ไม่งั้นบันทึกอย่างอื่นแล้วของที่ขยับหรือวางไว้หายไป */
  const withPend = (bs: typeof propBuildings): typeof propBuildings => {
    const { prop, desk, pin, open, site, finish, rename, link } = pend.current;
    if (!stageSize(prop) && !stageSize(desk) && !stageSize(pin) && !open.size && !site.size && !finish.size && !rename.size && !link.size) return bs;
    return bs.map((bd) => ({ ...bd, ...(site.has(bd.siteId) ? { campusX: site.get(bd.siteId)!.x, campusZ: site.get(bd.siteId)!.z } : {}), floors: bd.floors.map((fl) => ({
      ...fl,
      placements: stageMerge(pin, fl.placements, fl.id), props: stageMerge(prop, fl.props, fl.id).map((p) => (link.has(p.id) ? { ...p, assetId: link.get(p.id)! } : p)), desks: stageMerge(desk, fl.desks, fl.id),
      rooms: fl.rooms.map((r, i) => {
        const rn = rename.get(`${fl.id}:${i}`), fin = r.roomId !== undefined ? finish.get(r.roomId) : undefined;
        return { ...r, ...(r.roomId !== undefined && open.has(r.roomId) ? { openings: open.get(r.roomId)! } : {}), ...(fin ?? {}), ...(rn ? { label: rn.label } : {}) };
      }),
      roomsRaw: fl.roomsRaw.map((r) => { const rn = [...rename.values()].find((v) => v.roomId === r.id); return { ...r, ...(open.has(r.id) ? { openings: open.get(r.id)! } : {}), ...(rn ? { label: rn.label } : {}) }; }),
    })) }));
  };
  const [buildings, setBuildings] = useState(propBuildings);
  useEffect(() => setBuildings(withPend(propBuildings)), [propBuildings]); // eslint-disable-line react-hooks/exhaustive-deps

  /** ?asset=<รหัสเครื่อง> (ลิงก์ "ดูตำแหน่งบนผัง" จากหน้าอุปกรณ์และหน้าใบซ่อม): ชั้นและของวางที่ผูกกับเครื่องนั้น — null = ไม่ได้มาจากลิงก์หรือเครื่องไม่ได้วางบนผัง */
  const [fromAsset] = useState<{ b: number; f: number; prop: number } | null>(() => {
    const code = searchParams.get("asset"), id = code ? linkable.find((x) => x.assetId === code)?.id : undefined; if (id === undefined) return null;
    for (let bi = 0; bi < propBuildings.length; bi++) for (let fi = 0; fi < propBuildings[bi].floors.length; fi++) { const p = propBuildings[bi].floors[fi].props.find((x) => x.assetId === id); if (p) return { b: bi, f: fi, prop: p.id }; }
    return null;
  });
  const [at, setAt] = useState<{ b: number | null; f: number | null }>(() => {
    if (fromAsset) return { b: fromAsset.b, f: fromAsset.f };
    const bp = searchParams.get("building"), b = bp ? propBuildings.findIndex((x) => String(x.siteId) === bp) : -1;
    if (b < 0) return { b: null, f: null };
    const fp = searchParams.get("floor"), f = fp ? propBuildings[b].floors.findIndex((x) => String(x.floorNo) === fp) : -1;
    return { b, f: f < 0 ? null : f };
  });
  /** การจัดชั้นที่ระดับอาคาร: กางชั้น · ซ้อนชั้น · เรียงระนาบเดียว (ทุกชั้นวางข้างกัน) · ทั้งอาคาร (ผิวนอก) */
  const [arr, setArr] = useState<"open" | "stack" | "flat" | "shell">("open");
  const stacked = arr === "stack";
  /** ผนังของชั้นที่เปิดอยู่: พื้นอย่างเดียว · ผนังครึ่ง · ผนังเต็ม · ทั้งอาคาร (ผิวนอก) */
  const [walls, setWalls] = useState<"none" | "half" | "full" | "shell">("half");
  /** โหมดแก้ไข — นอกโหมดนี้กดในฉากแล้วไม่ย้าย ไม่วาง ไม่ลบ */
  const [edit, setEdit] = useState(false);
  const canAct = canEdit && edit;
  /** อาคารที่กดเลือกในโหมดแก้ไขนอกอาคาร (เน้นแถวในการ์ดตำแหน่งอาคาร) */
  const [bldSel, setBldSel] = useState<number | null>(null);
  /** ชิ้นส่วนติดอาคาร: hidden = ที่เอาออกจากผังแล้ว (บันทึกทันที) · partSel = ชิ้นที่กดเลือกในฉาก */
  const [hidden, setHidden] = useState(hiddenParts);
  useEffect(() => setHidden(hiddenParts), [hiddenParts]);
  const [partSel, setPartSel] = useState<string | null>(null);
  function changeHidden(next: string[]) {
    setHidden(next); setPartSel(null);
    startTransition(async () => { const res = await saveHiddenParts(next); if (!res.success) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); setHidden(hiddenParts); } router.refresh(); });
  }
  /** ชั้นล่าสุดที่เปิดดู — ปุ่ม "ในอาคาร" ของโหมดแก้ไขพากลับมาที่นี่ */
  const lastIn = useRef<{ b: number; f: number } | null>(null);
  const [top, setTop] = useState(false);
  const [labels, setLabels] = useState(true);
  // ไม่หมุนกล้องเองตอนเปิดหน้า (ผู้ใช้สั่ง 2569-10-16) — เปิดได้ที่เมนูมุมมอง → หมุนอัตโนมัติ
  const [spin, setSpin] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [layer, setLayer] = useState<string | null>(null);
  const [dupOnly, setDupOnly] = useState(false);
  const [tab, setTab] = useState<"on" | "off" | "desk" | "prop">("on");
  const [prop, setProp] = useState<number | null>(() => fromAsset?.prop ?? null);
  /** ปุ่มกรอง "มีปัญหา": ฉากและแท็บ "บนผัง" เหลือเฉพาะอุปกรณ์บนผังที่มีใบซ่อมเปิดอยู่ ส่งซ่อม ประกันใกล้หมด หรือเลิกใช้แล้ว (สีเหลือง/แดง) */
  const [problemOnly, setProblemOnly] = useState(false);
  /** แถบคลังย่อเหลือแถวหมวด (ผู้ใช้ตกลง 2569-10-14) — จำไว้ในเครื่อง */
  const [bmin, setBmin] = useState(false);
  useEffect(() => { try { setBmin(localStorage.getItem("nxfp-bmin") === "1"); } catch { /* เก็บค่าในเครื่องไม่ได้ = เริ่มแบบกาง */ } }, []);
  const toggleBmin = () => setBmin((v) => { try { localStorage.setItem("nxfp-bmin", v ? "0" : "1"); } catch { /* ไม่จำก็ได้ */ } return !v; });
  const [propArm, setPropArm] = useState<PropArm | null>(null);
  const [propGroup, setPropGroup] = useState<PropGroup | "opening" | "desk" | "recent">("office");
  /** ช่องค้นหาของแถบคลัง · recent = ของที่เพิ่งหยิบ (ขึ้นต้น c: = ระดับแคมปัส · p: = ในชั้น) จำไว้ในเบราว์เซอร์นี้ */
  const [catQ, setCatQ] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { try { const v: unknown = JSON.parse(localStorage.getItem("nxfp-recent") ?? "[]"); if (Array.isArray(v)) setRecent(v.filter((x): x is string => typeof x === "string").slice(0, 24)); } catch { /* ไม่มีที่เก็บ */ } }, []);
  const noteRecent = (key: string) => setRecent((r) => { const n = [key, ...r.filter((x) => x !== key)].slice(0, 24); try { localStorage.setItem("nxfp-recent", JSON.stringify(n)); } catch { /* ไม่มีที่เก็บ */ } return n; });
  const [openArm, setOpenArm] = useState<OpenArm | null>(null);
  const [openSel, setOpenSel] = useState<{ ri: number; i: number } | null>(null);
  /** มุมมองเต็มจอ (Fullscreen API บนกล่องที่ครอบ .nasx — หน้าต่างของ Radix ย้ายเข้ามาในกล่องนี้เอง ดู ui/dialog.tsx) · hudShow = แผงที่เปิดอยู่ */
  const [hud, setHud] = useState(false);
  const [fsEl, setFsEl] = useState<HTMLElement | null>(null);
  const [hudShow, setHudShow] = useState({ stats: false, tools: true, list: false });
  /**
   * โหมดนำเสนอ (แบบ C ที่ผู้ใช้เลือก 2569-10-15 — docs/mockups/floorplan-showcase-nx): เต็มจอ ซ่อนทุกแผง ป้ายลอย รถและคน · กล้องหมุนช้ารอบอาคารทีละหลัง วนทุก 20 วิ
   * present = ดัชนีอาคารใน buildings ที่กำลังโชว์ · ออกจากเต็มจอ (Esc, F, ปุ่มออก) = จบโหมดเอง
   */
  const [present, setPresent] = useState<number | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [linking, setLinking] = useState(false);
  const [linkQ, setLinkQ] = useState("");
  const [pan, setPan] = useState(false);
  /** ของวางระดับแคมปัส · camSel = ชิ้นที่เลือก · camArm = กำลังวางหรือย้าย */
  const [campus, setCampus] = useState(campusProps);
  useEffect(() => setCampus(stageMerge(pend.current.cam, campusProps, 0)), [campusProps]);
  // เลิกทำ / ทำซ้ำ: hist = สภาพหลังการแก้แต่ละครั้ง (คิวที่ค้าง + ผังที่เห็น) · hist[0] = จุดที่ย้อนได้ไกลสุด (สภาพที่บันทึกไว้ล่าสุด หรือสภาพตอนข้อมูลจาก server เปลี่ยน)
  type Snap = { pend: Pend; buildings: typeof propBuildings; campus: CampusProp[] };
  const hist = useRef<Snap[]>([]), redoStack = useRef<Snap[]>([]), histStale = useRef(false), restoring = useRef(false);
  const [histN, setHistN] = useState({ undo: 0, redo: 0 });
  const clonePend = (q: Pend): Pend => ({ cam: cloneStage(q.cam), prop: cloneStage(q.prop), desk: cloneStage(q.desk), pin: cloneStage(q.pin), open: new Map([...q.open].map(([k, v]) => [k, v.map((o) => ({ ...o }))])), site: new Map(q.site), finish: new Map([...q.finish].map(([k, v]) => [k, { ...v }])), rename: new Map([...q.rename].map(([k, v]) => [k, { ...v }])), link: new Map(q.link) });
  const snap = (): Snap => ({ pend: clonePend(pend.current), buildings, campus });
  const syncHistN = () => setHistN((h) => (h.undo === hist.current.length - 1 && h.redo === redoStack.current.length ? h : { undo: hist.current.length - 1, redo: redoStack.current.length }));
  // ต้องอยู่เหนือ effect ถัดไป: ธงถูกตั้งในรอบที่ข้อมูลจาก server มาถึง แล้วถูกใช้ในรอบถัดไปเมื่อ buildings/campus เปลี่ยนตาม (ประวัติเลิกทำเริ่มนับใหม่จากตรงนั้น)
  useEffect(() => { histStale.current = true; }, [propBuildings, campusProps]);
  useEffect(() => {
    if (dirty === 0 || histStale.current) { hist.current = [snap()]; if (!restoring.current) redoStack.current = []; histStale.current = false; }
    restoring.current = false; syncHistN();
  }, [dirty, buildings, campus]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!rev || dirty === 0) return;
    hist.current.push(snap()); if (hist.current.length > 80) hist.current.splice(1, 1);
    redoStack.current = []; syncHistN();
  }, [rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const [camSel, setCamSel] = useState<number | null>(null);
  /** แท็บ "ของวาง": หมวดที่กรองอยู่ (null = ทุกหมวด) และชนิดที่กางรายการชิ้นอยู่ (คีย์ c:<ชนิด> / f:<ชนิด>) */
  const [propGrp, setPropGrp] = useState<string | null>(null);
  const [openTypes, setOpenTypes] = useState<Set<string>>(() => new Set());
  const [camArm, setCamArm] = useState<CampusArm | null>(null);
  /** Shift ค้างอยู่ตอนคลิกวาง = วางต่อได้อีก · ไม่กด = วางชิ้นเดียวแล้วเลิกวางเอง และเลือกชิ้นที่เพิ่งวาง (ผู้ใช้แจ้ง 2569-10-16: วางเสร็จแล้วเมาส์ยังเป็นโหมดวาง หาปุ่มยกเลิกไม่เจอ) */
  const shiftHeld = useRef(false);
  useEffect(() => { const k = (e: KeyboardEvent) => { shiftHeld.current = e.shiftKey; }; const off = () => { shiftHeld.current = false; }; window.addEventListener("keydown", k); window.addEventListener("keyup", k); window.addEventListener("blur", off); return () => { window.removeEventListener("keydown", k); window.removeEventListener("keyup", k); window.removeEventListener("blur", off); }; }, []);
  /** หมวดของแถบคลังที่ระดับแคมปัส: ของนอกอาคาร หรือหมวดเฟอร์นิเจอร์ (วางนอกอาคารได้ ชนิด f:<ชนิด>) · camThumbs = ภาพย่อของของนอกอาคาร */
  const [camGroup, setCamGroup] = useState<CampusGroup | PropGroup | "recent">("wall");
  const [camThumbs, setCamThumbs] = useState<Record<string, string>>({});
  /** ลำดับจุดตรวจสุขภาพที่ลูกค้าในฉากเดินไล่ (ชนิดของวาง) — แก้ที่แท็บของวาง › จุดตรวจสุขภาพ */
  const [checkSeq, setCheckSeq] = useState(checkSequence);
  useEffect(() => setCheckSeq(checkSequence), [checkSequence]);
  function changeSeq(next: string[]) {
    setCheckSeq(next);
    startTransition(async () => { const res = await saveCheckSequence(next); if (res.success) toast.success("บันทึกลำดับจุดตรวจแล้ว"); else { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); setCheckSeq(checkSequence); } });
  }
  const [wifi, setWifi] = useState(false);
  /** แสงและอากาศของฉาก — จำค่าไว้ในเครื่อง · atmOpen = แผงปรับเปิดอยู่ */
  const [atmos, setAtmosState] = useState<SceneAtmos>(ATMOS_DEFAULT);
  /** แท็บของแผงขวา: sel = รายละเอียดของสิ่งที่เลือก · list = รายการ · atm = แสงและอากาศ */
  const [dock, setDock] = useState<"sel" | "list" | "atm">("list");
  /** เมนู "มุมมอง" ของแถบเครื่องมือ · quality = คุณภาพภาพที่เลือกไว้ (เมนูถูกถอดออกจากหน้าเมื่อปิด จึงต้องจำค่าเอง) */
  const [viewMenu, setViewMenu] = useState(false);
  /**
   * คุณภาพภาพ (ไม่จำในเครื่อง — เริ่ม "สมดุล" ทุกครั้ง): ตัวเลข = เพดาน devicePixelRatio · ultra = โหมดโชว์ (scene/ultra.ts — docs/handoff-floorplan-ultra.md)
   * ultraTier = ระดับที่ใช้อยู่ (3 = C เต็ม · ลดลงเองเมื่อเครื่องช้า ไม่จำ) · ultraState = สถานะการโหลด · ultraAsk = ป๊อปอัปก่อนเปิด
   * โหมดแก้ไข = ภาพปกติชั่วคราว (ผู้ใช้ตัดสิน 2569-10-14) ออกแล้วกลับเป็น Ultra · ในอาคาร/ในชั้น = ภาพปกติ (Ultra ทำเฉพาะระดับแคมปัส —
   * วัดแล้วระดับอาคารที่สภาพแวดล้อมจางโปร่งแสงทั้งฉากได้แค่ ~30 fps)
   */
  // เปิดหน้าเริ่มที่ "สมดุล" ทุกครั้ง ไม่จำค่าที่เลือกครั้งก่อน (ผู้ใช้สั่ง 2569-10-16 — เดิมจำ Ultra/Extreme ไว้ แล้วเปิดเมนูมาค้างไปพักหนึ่งเพราะต้องคอมไพล์ภาพหนักตั้งแต่โหลด)
  const [quality, setQualityState] = useState<Quality>("1.25");
  const [ultraTier, setUltraTier] = useState<1 | 2 | 3 | 4>(3);
  const [ultraState, setUltraState] = useState<"loading" | "on" | "fail" | null>(null);
  const [ultraAsk, setUltraAsk] = useState<"ultra" | "extreme" | null>(null);
  const pickQuality = (q: Quality) => { setQualityState(q); if (q === "ultra" || q === "extreme") setUltraTier(MODE_TIER[q]); };
  const askUltra = (m: "ultra" | "extreme") => { let skip = false; try { skip = localStorage.getItem(`nxfp-${m}-noask`) === "1"; } catch { /* ถามทุกครั้ง */ } if (skip) pickQuality(m); else { setUltraAsk(m); setViewMenu(false); } };
  const ultraSlow = () => {
    if (ultraTier > 1) { const t = (ultraTier - 1) as 1 | 2 | 3; setUltraTier(t); toast.message(`ลดคุณภาพภาพเป็น ${tierName(t)} แล้ว`, { description: "เครื่องวาดได้ต่ำกว่า 45 fps ต่อเนื่อง 5 วินาที · กลับไปเลือกเองได้ที่ มุมมอง → คุณภาพภาพ" }); }
    else { pickQuality("2"); toast.message("ปิด Ultra แล้ว — ใช้คุณภาพสูงแทน", { description: "เครื่องนี้วาด Ultra ระดับต่ำสุดได้ไม่ถึง 45 fps" }); }
  };
  const onUltra = (st: "loading" | "on" | "fail") => { setUltraState(st); if (st === "fail") { pickQuality("2"); toast.error("โหลดไฟล์ของโหมด Ultra ไม่สำเร็จ — ใช้ภาพปกติไปก่อน"); } };
  useEffect(() => {
    if (!viewMenu) return;
    const out = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest(".nxfp-vmenu, .nxfp-vbtn")) setViewMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setViewMenu(false); };
    document.addEventListener("pointerdown", out); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", esc); };
  }, [viewMenu]);
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem("nxfp-atmos") ?? "null") as Partial<SceneAtmos> | null; if (v && typeof v.az === "number" && typeof v.el === "number") setAtmosState({ ...ATMOS_DEFAULT, ...v }); } catch { /* ไม่มีที่เก็บหรือค่าเสีย = ค่ามาตรฐาน */ } }, []);
  const setAtmos = (patch: Partial<SceneAtmos>) => setAtmosState((a) => { const n = { ...a, ...patch }; try { localStorage.setItem("nxfp-atmos", JSON.stringify(n)); } catch { /* ไม่มีที่เก็บ */ } return n; });
  /** ไฟในอาคาร: อัตโนมัติ = เปิดในเวลาทำการ 08:00–18:00 (เวลาไทย) · มีผลกับภายในชั้นตอนฉากเป็นกลางคืน และวงแสงของดาวน์ไลท์ */
  const [lightMode, setLightMode] = useState<"auto" | "on" | "off">("auto");
  const [workHours, setWorkHours] = useState(true);
  useEffect(() => {
    const tick = () => { const [h, m] = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Bangkok" }).format(new Date()).split(":").map(Number), mins = h * 60 + m; setWorkHours(mins >= 8 * 60 && mins < 18 * 60); };
    tick(); const id = setInterval(tick, 5 * 60_000); return () => clearInterval(id);
  }, []);
  const lightsOn = lightMode === "on" || (lightMode === "auto" && workHours);
  /** โหมดเลือกวัสดุห้อง (แถบคลัง › พื้นและผนัง): เลือกลายพื้น/สีผนังแล้วกดชื่อห้อง · undefined = ไม่เปลี่ยนส่วนนั้น · null = กลับไปค่าเดิมของระบบ */
  const [paint, setPaint] = useState(false);
  const [paintFloor, setPaintFloor] = useState<string | null | undefined>(undefined);
  const [paintWall, setPaintWall] = useState<string | null | undefined>(undefined);
  /** จุดที่ให้กล้องบินเข้าไปใกล้ (ตั้งตอนเลือกจากรายการ) */
  const [fly, setFly] = useState<{ x: number; y: number } | null>(null);
  /** ฉากเป็นกลางวัน/กลางคืนตามเวลาจริงของไทย (ปิด = ตามโหมดสีของแอป) — จำค่าไว้ในเครื่อง */
  const [clock, setClock] = useState(true);
  const [night, setNight] = useState<boolean | null>(null);
  useEffect(() => { try { if (localStorage.getItem("nxfp-clock") === "0") setClock(false); } catch { /* ไม่มีที่เก็บ = ใช้ค่าเริ่มต้น */ } }, []);
  /** ของในฉากที่ผู้ใช้ซ่อน (ชนิดใน HIDE_ROWS) และป้าย FPS — จำค่าไว้ในเครื่อง ใช้ดูว่าอะไรหนักบนเครื่องจริง */
  const [hideKinds, setHideKinds] = useState<string[]>([]);
  /** โหมดนำเสนอซ่อนรถที่วิ่งและคนเพิ่มจากที่ผู้ใช้ซ่อนไว้ (ไม่จำลงเครื่อง — ออกจากโหมดแล้วกลับเป็นค่าเดิม) */
  const presentHide = useMemo(() => [...new Set([...hideKinds, "car", "people"])], [hideKinds]);
  const [showFps, setShowFps] = useState(false);
  useEffect(() => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem("nxfp-hide") ?? "[]");
      if (Array.isArray(v)) setHideKinds(v.filter((x): x is string => typeof x === "string" && HIDE_ROWS.some(([k]) => k === x)));
      if (localStorage.getItem("nxfp-fps") === "1") setShowFps(true);
    } catch { /* ไม่มีที่เก็บ = แสดงครบ ไม่มีป้าย */ }
  }, []);
  const toggleHide = (k: string) => setHideKinds((h) => { const n = h.includes(k) ? h.filter((x) => x !== k) : [...h, k]; try { localStorage.setItem("nxfp-hide", JSON.stringify(n)); } catch { /* ไม่จำก็ได้ */ } return n; });
  const toggleFps = () => setShowFps((v) => { try { localStorage.setItem("nxfp-fps", v ? "0" : "1"); } catch { /* ไม่จำก็ได้ */ } return !v; });
  useEffect(() => {
    if (!clock) { setNight(null); return; }
    const tick = () => { const [h, m] = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Bangkok" }).format(new Date()).split(":").map(Number), mins = h * 60 + m; setNight(mins >= 18 * 60 + 30 || mins < 6 * 60); };
    tick(); const id = setInterval(tick, 5 * 60_000); return () => clearInterval(id);
  }, [clock]);
  async function saveImage() {
    const blob = await stageRef.current?.snapshot();
    if (!blob) { toast.error("บันทึกภาพไม่สำเร็จ"); return; }
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = `floorplan-${building ? building.code : "campus"}${floor ? `-f${floor.floorNo}` : ""}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast.success("บันทึกภาพแล้ว (ไม่รวมป้ายชื่อ)");
  }
  /** ถ่ายภาพสวย (ขั้นที่ 5 ของ Ultra): ภาพนิ่งคุณภาพสูงสุด ขนาดจอหรือ 4K ไม่มีป้ายชื่อ · shooting = กำลังถ่าย (ปุ่มกดซ้ำไม่ได้) */
  const [shooting, setShooting] = useState(false);
  async function savePhoto(kind: "screen" | "4k") {
    if (shooting) return;
    setShooting(true); setViewMenu(false);
    const id = toast.loading(kind === "4k" ? "กำลังถ่ายภาพ 4K…" : "กำลังถ่ายภาพ…");
    try {
      const blob = await stageRef.current?.photo(kind);
      if (!blob) { toast.error("ถ่ายภาพไม่สำเร็จ — ลองขนาดจอ หรือปิดแท็บอื่นที่ใช้การ์ดจอ", { id }); return; }
      const url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = `floorplan-${building ? building.code : "campus"}${floor ? `-f${floor.floorNo}` : ""}-${kind === "4k" ? "4k" : "hq"}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast.success("บันทึกภาพแล้ว", { id, description: "ภาพคุณภาพสูงสุด ไม่รวมป้ายชื่อ" });
    } finally { setShooting(false); }
  }
  /** การแก้ที่รอส่ง (เลื่อนทีละช่อง / ลากแถบขนาด) — รวมเป็นครั้งเดียวหลังหยุดมือ */
  const [desk, setDesk] = useState<number | null>(null);
  /** กำลังวางโต๊ะ: "new" = โต๊ะใหม่ · ตัวเลข = ย้ายโต๊ะ id นั้น */
  const [deskArm, setDeskArm] = useState<"new" | number | null>(null);
  const [assignFor, setAssignFor] = useState<number | null>(null);
  const [arm, setArm] = useState<number | null>(null);
  /**
   * วางต่อเนื่อง (mockup docs/mockups/floorplan-batch-place-nx — ผู้ใช้เลือก 2569-10-14): picked = เครื่องที่ติ๊กในแท็บ "ยังไม่วาง" ตามลำดับที่ติ๊ก
   * queue = คิวที่กำลังวาง (i = เครื่องที่กำลังวาง · placed = วางไปแล้วกี่เครื่อง) — กดพื้นหนึ่งครั้งวางแล้วเลื่อนไปเครื่องถัดไปเอง · i ถึงท้ายคิว = การ์ด "วางครบ"
   */
  const [picked, setPicked] = useState<number[]>([]);
  const [queue, setQueue] = useState<{ ids: number[]; i: number; placed: number } | null>(null);
  const [rename, setRename] = useState(false);
  const [renaming, setRenaming] = useState<{ index: number; value: string } | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null), stageRef = useRef<FloorStageHandle>(null), stageBox = useRef<HTMLElement>(null), sideBox = useRef<HTMLElement>(null);
  const tempId = useRef(-1);

  const b = at.b !== null && buildings[at.b] ? at.b : null, f = b !== null && at.f !== null && buildings[b].floors[at.f] ? at.f : null;
  const level = b === null ? "campus" : f === null ? "building" : "floor";
  /** โหมดวัดความเร็ว (?bench=1 เฉพาะแอดมิน — floor-bench.tsx): ค่านี้ทับระดับคุณภาพ กลางวัน/คืน ฝน และการหมุนกล้อง ระหว่างวัดเท่านั้น */
  const benchOn = benchAllowed && searchParams.get("bench") === "1";
  const [bench, setBench] = useState<BenchConfig | null>(null);
  const ultraMode = quality === "ultra" || quality === "extreme", ultraOn = (bench ? bench.tier > 0 : ultraMode) && !canAct && level === "campus";
  /** ระดับที่ส่งให้ฉาก: โหมดวัดทับ · Extreme ใช้ความละเอียดได้ถึง 2 เท่าของจอ ระดับอื่น 1.5 */
  const sceneTier = (bench?.tier || ultraTier) as 1 | 2 | 3 | 4;
  const qualityNote = !ultraMode ? QUALITY_NOTE[quality]
    : canAct ? "อยู่ในโหมดแก้ไข — แสดงภาพปกติชั่วคราว"
    : level !== "campus" ? "ในอาคารแสดงภาพปกติ — Ultra ใช้ที่ภาพรวมแคมปัส"
    : ultraState === "loading" ? "กำลังโหลดไฟล์ของ Ultra…"
    : ultraTier < MODE_TIER[quality as "ultra" | "extreme"] ? `${tierName(ultraTier)} — ลดระดับเองเพราะเครื่องวาดไม่ทัน` : QUALITY_NOTE[quality];
  const building = b !== null ? buildings[b] : null, floor = building && f !== null ? building.floors[f] : null;

  function go(nb: number | null, nf: number | null) {
    if (nb !== null && nf !== null) lastIn.current = { b: nb, f: nf };
    setBldSel(null); setPartSel(null); setAt({ b: nb, f: nf }); setFly(null); setCamSel(null); setCamArm(null); setSel(null); setDesk(null); setDeskArm(null); setArm(null); setProp(null); setPropArm(null); setOpenArm(null); setOpenSel(null); setRename(false); setRenaming(null); setPage(1);
    const params = new URLSearchParams(window.location.search);
    params.set("building", nb === null ? "topology" : String(buildings[nb].siteId));
    if (nb !== null && nf !== null) params.set("floor", String(buildings[nb].floors[nf].floorNo)); else params.delete("floor");
    window.history.replaceState(null, "", `?${params.toString()}`);
  }

  useEffect(() => {
    const el = rootRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setNarrow(el.clientWidth < 620));
    ro.observe(el); return () => ro.disconnect();
  }, [editing]);
  useEffect(() => {
    if (!arm && !rename && deskArm === null && !propArm && !openArm && !camArm) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setArm(null); setDeskArm(null); setPropArm(null); setOpenArm(null); setCamArm(null); setRename(false); setRenaming(null); } };
    document.addEventListener("keydown", esc); return () => document.removeEventListener("keydown", esc);
  }, [arm, rename, deskArm, propArm, openArm, camArm]);
  useEffect(() => {
    // เต็มจอ: ขอ Keyboard Lock (Chrome/Edge) ให้หน้ารับ Ctrl+W/A/S/D และ Space แทนเบราว์เซอร์ — ปุ่มบินขึ้นลงของ floor-scene (Ctrl+W เดิมปิดแท็บ) · ไม่ล็อก Esc = ออกเต็มจอได้ตามปกติ
    type KbLock = { lock?(codes: string[]): Promise<void>; unlock?(): void };
    const kb = (navigator as Navigator & { keyboard?: KbLock }).keyboard;
    const ch = () => {
      if (document.fullscreenElement) { kb?.lock?.(["KeyW", "KeyA", "KeyS", "KeyD", "Space", "ControlLeft", "ControlRight", "ShiftLeft", "ShiftRight"]).catch(() => {}); return; }
      kb?.unlock?.(); setHud(false); setFsEl(null); setPresent(null);
    };
    document.addEventListener("fullscreenchange", ch); return () => document.removeEventListener("fullscreenchange", ch);
  }, []);
  function toggleHud() {
    if (document.fullscreenElement) { void document.exitFullscreen(); return; }
    const el = rootRef.current?.closest(".nasx")?.parentElement ?? null;
    if (!el || !el.requestFullscreen) { toast.error("เบราว์เซอร์นี้เปิดมุมมองเต็มจอไม่ได้"); return; }
    el.requestFullscreen().then(() => { setFsEl(el); setHud(true); }).catch(() => toast.error("เปิดมุมมองเต็มจอไม่สำเร็จ"));
  }
  /** อาคารที่โชว์ได้ (มีชั้นในระบบ) ตามลำดับของรายการ — เริ่มที่ 115 (อาคารหลัก) */
  const presentOrder = useMemo(() => buildings.map((x, i) => (x.floors.length > 0 ? i : -1)).filter((i) => i >= 0), [buildings]);
  function startPresent() {
    if (!presentOrder.length) return;
    const el = rootRef.current?.closest(".nasx")?.parentElement ?? null;
    if (level !== "campus") go(null, null);
    setViewMenu(false);
    const first = presentOrder.find((i) => buildings[i].code === "115") ?? presentOrder[0];
    // เบราว์เซอร์ไม่ให้เต็มจอ (iframe แท็บที่ไม่ได้โฟกัส นโยบายองค์กร) = นำเสนอเต็มหน้าต่างแทน — แบบ hud วางด้วย position: fixed อยู่แล้ว
    const begin = (fs: boolean) => { setFsEl(fs ? el : null); setHud(true); setHudShow({ stats: false, tools: false, list: false }); setPresent(first); };
    if (el && document.fullscreenElement === el) begin(true);
    else if (el?.requestFullscreen) el.requestFullscreen().then(() => begin(true)).catch(() => begin(false));
    else begin(false);
  }
  /** จบโหมดนำเสนอ: ถ้าเต็มจออยู่ ออกจากเต็มจอ (fullscreenchange ล้างสถานะเอง) · ถ้าเต็มหน้าต่าง ล้างเอง */
  function endPresent() {
    if (document.fullscreenElement) { void document.exitFullscreen(); return; }
    setPresent(null); setHud(false); setFsEl(null);
  }
  // นำเสนอเต็มหน้าต่าง: ซ่อนแถบเมนูซ้ายของแอป (คลาสบน <html> — nx-floorplan.css) จนจบโหมด
  const presentInWindow = present !== null && !fsEl;
  useEffect(() => {
    if (!presentInWindow) return;
    document.documentElement.classList.add("nxfp-presenting");
    return () => document.documentElement.classList.remove("nxfp-presenting");
  }, [presentInWindow]);
  // Esc ตอนนำเสนอเต็มหน้าต่าง (เต็มจอจริง เบราว์เซอร์จัดการ Esc เอง)
  useEffect(() => {
    if (present === null) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.fullscreenElement) endPresent(); };
    document.addEventListener("keydown", esc); return () => document.removeEventListener("keydown", esc);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  // โหมดนำเสนอ: อาคารถัดไปทุก 20 วินาที
  useEffect(() => {
    if (present === null || presentOrder.length < 2) return;
    const t = setTimeout(() => { const k = presentOrder.indexOf(present); setPresent(presentOrder[(k + 1) % presentOrder.length]); }, 20000);
    return () => clearTimeout(t);
  }, [present, presentOrder]);
  // เต็มจอ: F เข้า-ออก · H ซ่อน/แสดงแผงทั้งหมด (ไม่ทำงานตอนพิมพ์ในช่องกรอก)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest("input, textarea, select, [role='dialog']")) return;
      if (e.key === "f" || e.key === "F") toggleHud();
      else if (hud && present === null && (e.key === "h" || e.key === "H")) setHudShow((s) => (s.stats || s.tools || s.list ? { stats: false, tools: false, list: false } : { stats: false, tools: true, list: true }));
    };
    document.addEventListener("keydown", key); return () => document.removeEventListener("keydown", key);
  });
  // เลือกของในฉากตอนเต็มจอ = เปิดแผงรายการให้เห็นรายละเอียด
  useEffect(() => { if (hud && (sel !== null || desk !== null || prop !== null || openSel !== null || camSel !== null)) setHudShow((s) => (s.list ? s : { ...s, list: true })); }, [hud, sel, desk, prop, openSel, camSel]);
  // ภาพย่อของคลัง: วาดครั้งเดียวตอนเปิดแท็บ "ของวาง" หรือเลือกของชิ้นแรก (โหลด three พร้อมฉาก ไม่เพิ่ม bundle ของหน้าอื่น)
  const wantThumbs = tab === "prop" || prop !== null || edit;
  useEffect(() => {
    if (!wantThumbs) return;
    let dead = false;
    import("@/lib/floorplan/scene/prop-mesh").then((m) => { if (!dead) setThumbs((t) => (Object.keys(t).length ? t : m.renderPropThumbs(PROP_CATALOG.map((p) => p.type), 144))); }).catch(() => {});
    return () => { dead = true; };
  }, [wantThumbs]);
  useEffect(() => { setLinking(false); setLinkQ(""); }, [prop]);
  // ภาพย่อของของวางรอบแคมปัส: แถบคลังของโหมดแก้ไข และไอคอนในแท็บ "ของวาง" ที่ระดับแคมปัส
  const wantCamThumbs = (edit && at.b === null) || (tab === "prop" && at.b === null);
  useEffect(() => {
    if (!wantCamThumbs) return;
    let dead = false;
    // ภาพย่อใช้รถแบบรวมสี (withoutHQ) — รถแบบคมชัดทำให้วาดภาพย่อนาน 5 วิ หน้าค้างตอนกดโหมดแก้ไข
    Promise.all([import("@/lib/floorplan/scene/campus-env"), import("@/lib/floorplan/scene/campus-models").then(async (x) => { await x.loadCampusModels(); return x; })]).then(([m, cm]) => { if (!dead) setCamThumbs((t) => (Object.keys(t).length ? t : cm.withoutHQ(() => m.renderCampusThumbs(CAMPUS_PROP_CATALOG.map((p) => p.type))))); }).catch(() => {});
    return () => { dead = true; };
  }, [wantCamThumbs]);

  const pins = useMemo<Pin[]>(() => buildings.flatMap((bd, bi) => bd.floors.flatMap((fl, fi) => fl.placements.map((p) => ({ ...p, b: bi, f: fi })))), [buildings]);
  const allProps = useMemo<Prop[]>(() => buildings.flatMap((bd, bi) => bd.floors.flatMap((fl, fi) => fl.props.filter((p) => PROP_BY_TYPE[p.type]).map((p) => ({ ...p, b: bi, f: fi })))), [buildings]);
  // เลือกชิ้นในฉาก = กางชนิดของชิ้นนั้นในแท็บ "ของวาง" ให้เห็นแถวที่ถูกเลือก (ชนิดที่กางอยู่แล้วไม่สร้างชุดใหม่ จึงไม่วนเรนเดอร์)
  useEffect(() => {
    const ct = camSel !== null ? campus.find((c) => c.id === camSel)?.type : undefined, ft = prop !== null ? allProps.find((p) => p.id === prop)?.type : undefined;
    const k = ct ? `c:${ct}` : ft ? `f:${ft}` : null; if (!k) return;
    setOpenTypes((s) => (s.has(k) ? s : new Set(s).add(k)));
  }, [camSel, prop, campus, allProps]);
  const linkById = useMemo(() => new Map(linkable.map((a) => [a.id, a])), [linkable]);
  // อุปกรณ์ที่ผูกกับของวางแล้วนับว่าอยู่บนผังแล้ว (ไม่ต้องปักหมุดซ้ำ)
  const placedIds = useMemo(() => new Set([...pins.map((p) => p.assetId), ...allProps.flatMap((p) => p.assetId ?? [])]), [pins, allProps]);
  const dups = useMemo(() => duplicateAssetIds(pins), [pins]);
  const cov = useMemo(() => coverage(pickable, placedIds), [pickable, placedIds]);
  const allDesks = useMemo<Desk[]>(() => buildings.flatMap((bd, bi) => bd.floors.flatMap((fl, fi) => fl.desks.map((d) => ({ ...d, b: bi, f: fi })))), [buildings]);
  /** ห้องของแต่ละชั้นเป็นสัดส่วน 0..1 (ใช้ทั้งวาดฉาก หาประตู และหาเส้นทางเดิน) */
  const walkRooms = useMemo<WalkRoom[][][]>(() => buildings.map((bd) => bd.floors.map((fl) => fl.rooms.map((r) => ({ x: r.x / BUILDING.w, y: r.y / BUILDING.h, w: r.w / BUILDING.w, h: r.h / BUILDING.h, kind: r.kind ?? "room", noVisit: roomNoVisitOf(r.label ?? "", r.usage), openings: r.openings, cut: r.cut })))), [buildings]);
  const sceneBuildings = useMemo<SceneBuilding[]>(() => {
    const pos = campusPositions(buildings.map((x) => x.code), buildings.map((x) => [x.buildingW, x.buildingH] as const)), core = Math.max(0, buildings.findIndex((x) => x.code === "115"));
    return buildings.map((bd, bi) => ({
      pos: bd.campusX != null && bd.campusZ != null ? [bd.campusX, bd.campusZ] : pos[bi], cut: bd.code === "115", core: bi === core,
      // อาคารที่ผู้ใช้ย้ายเอง (campusX/Z) ยังใช้มุมหมุนและผิวนอกเดิม — ผู้ใช้ขยับอาคารจากหน้านี้ได้ตั้งแต่ 2569-10-13 (ถนนและสิ่งรอบข้างไม่ขยับตาม)
      rot: campusRotation(bd.code), skin: campusSkin(bd.code, [bd.buildingW, bd.buildingH]),
      size: [bd.buildingW, bd.buildingH],
      floors: bd.floors.map((fl, fi) => { const wr = walkRooms[bi][fi], opens = roomOpenings(wr); return fl.rooms.map((r, i) => ({ x: wr[i].x, y: wr[i].y, w: wr[i].w, h: wr[i].h, kind: wr[i].kind, accent: r.accent ? ACCENT_KEY[r.accent] ?? null : null, runs: roomWallRuns(wr[i], opens[i], [bd.buildingW, bd.buildingH]), rects: roomRects(wr[i]), floor: roomFloorKindOf(r.label ?? "", r.usage), floorFinish: r.floorFinish ?? null, wallFinish: r.wallFinish ?? null })); }),
      outlines: bd.floors.map((fl) => fl.outline), partitions: bd.floors.map((fl) => fl.partitions),
    }));
  }, [buildings, walkRooms]);
  const sceneLive = useMemo(() => { const tours: SceneTour[] = [], staff = new Map<number, SceneStaff[]>(); const desks = buildings.flatMap((bd, bi) => {
    const size: [number, number] = [bd.buildingW, bd.buildingH];
    // จุดยืนหน้าลิฟต์ (ไม่มีลิฟต์ใช้บันได) ของแต่ละชั้น — คนบางโต๊ะเดินมาที่นี่แล้วไปโผล่ชั้นติดกัน
    const lift = (rooms: WalkRoom[]): Pt | null => {
      const li = rooms.findIndex((r) => r.kind === "lift"), d = li >= 0 ? doorFront(rooms, li, 0.8) : null;
      if (d) return d;
      const st = rooms.find((r) => r.kind === "stair"), cy = corridorY(rooms);
      return st ? [st.x + st.w / 2, st.y + st.h / 2 < cy ? st.y + st.h + 0.8 / PLATE_D : st.y - 0.8 / PLATE_D] : null;
    };
    // คู่สนทนา: คนที่ไม่ได้ข้ามชั้น จับคู่ตามลำดับ คู่เว้นคู่ให้คนที่สองเดินไปหยุดข้างปลายทางของคนแรก
    const pairUp = (me: { grid: ReturnType<typeof buildWalkGrid> }, list: SceneDesk[]): SceneDesk[] => {
      const free = list.filter((d) => d.occupied && d.walk && d.walk.length > 1 && !d.trip);
      for (let i = 0; i + 1 < free.length; i += 4) {
        const a = free[i], c = free[i + 1], end = a.walk![a.walk!.length - 1];
        const path = findPath(me.grid, deskSeat(c.x, c.y, c.rotation), [Math.min(0.98, end[0] + 1.1 / PLATE_W), end[1]]);
        if (path && path.length > 1) { c.walk = path; a.chatWith = c.id; c.chatWith = a.id; }
      }
      return list;
    };
    const per = bd.floors.map((fl, fi) => {
      const rooms = walkRooms[bi][fi];
      return { rooms, grid: buildWalkGrid(rooms, fl.desks.map((d) => [d.x, d.y]), fl.props.flatMap((p) => propFootprint(p, size) ?? []), fl.partitions, size), spots: fl.props.flatMap((p) => { const s = propVisitSpot(p, size); return s ? [s] : []; }), lift: lift(rooms) };
    });
    // ลูกค้ามาตรวจสุขภาพ: ชั้นที่วางจุดตรวจตามลำดับไว้ตั้งแต่ 2 จุด มีลูกค้า 3 คนเดินไล่ตามลำดับ (เข้า-ออกทางลิฟต์/บันได หรือกลางทางเดิน)
    bd.floors.forEach((fl, fi) => {
      const me = per[fi], stops = checkSeq.flatMap((type) => { const p = fl.props.find((x) => x.type === type), s = p ? propVisitSpot(p, size) : null; return s ? [s] : []; });
      if (stops.length < 2) return;
      const gate: Pt = me.lift ?? [0.5, corridorY(me.rooms)], pts = [gate, ...stops, gate], legs: Pt[][] = [];
      for (let i = 1; i < pts.length; i++) { const leg = findPath(me.grid, pts[i - 1], pts[i]); if (leg && leg.length > 1) legs.push(leg); }
      if (legs.length >= 2) for (let n = 0; n < 3; n++) tours.push({ b: bi, f: fi, legs, wait: 8 + n * 5, ph: n * 31 + fi * 7, look: 101 + n * 7 + fi });
    });
    // เจ้าหน้าที่ประจำจุด (ของวางที่มีที่นั่งเจ้าหน้าที่): สลับไปแวะตู้น้ำ/เครื่องถ่ายเอกสาร เดินไปคุยกับเจ้าหน้าที่จุดถัดไป และเดินไปลิฟต์ (ไปส่งเอกสาร หายไปช่วงหนึ่ง) — ไม่ลุกตอนมีลูกค้าอยู่หน้าจุด
    bd.floors.forEach((fl, fi) => {
      const me = per[fi], seats = fl.props.flatMap((pr) => propStaffSeats(pr, size).map((st) => ({ pr, st })));
      seats.forEach(({ pr, st }, k) => {
        const from: Pt = st.side, seed = Math.abs(pr.id) + k, routes: SceneStaff["routes"] = [];
        const go = (to: Pt, extra?: { hide?: boolean; face?: Pt }) => { const path = findPath(me.grid, from, to); if (path && path.length > 1) routes.push({ pts: path, ...extra }); };
        const others = me.spots.filter((sp) => Math.hypot((sp[0] - pr.x) * PLATE_W, (sp[1] - pr.y) * PLATE_D) > 2.5);
        if (others.length) go(others[seed % others.length]);
        const mate = seats.length > 1 ? seats[(k + 1) % seats.length].st : null;
        if (mate) go(mate.side, { face: [mate.x, mate.y] });
        if (me.lift) go(me.lift, { hide: true });
        staff.set(pr.id, [...(staff.get(pr.id) ?? []), { seat: [st.x, st.y], side: st.side, yaw: st.yaw, shirt: PROP_COLORS[st.shirt], routes, hold: propVisitSpot(pr, size) ?? undefined }]);
      });
    });
    return bd.floors.flatMap((fl, fi) => pairUp(per[fi], fl.desks.map((d) => {
      const me = per[fi], seat = deskSeat(d.x, d.y, d.rotation), seed = Math.abs(d.id), base = { id: d.id, b: bi, f: fi, x: d.x, y: d.y, rotation: d.rotation, occupied: d.occupied, screen: d.occupied ? d.pc : null };
      if (!d.occupied) return { ...base, walk: null };
      // หนึ่งในสามของคนขึ้นลิฟต์ไปออกชั้นอื่น (ชั้นใดก็ได้ที่มีลิฟต์หรือบันได เลือกจากเลขโต๊ะ)
      const others = per.map((p, i) => (p.lift && i !== fi ? i : -1)).filter((i) => i >= 0), f2 = me.lift && seed % 3 === 0 && others.length ? others[Math.floor(seed / 3) % others.length] : -1;
      if (f2 >= 0) {
        const out = findPath(me.grid, seat, me.lift!), there = deskWalk(per[f2].rooms, per[f2].grid, per[f2].lift!, seed, per[f2].spots);
        if (out && out.length > 1 && there) return { ...base, walk: out, trip: there, tripF: f2 };
      }
      // พนักงานมีหลายจุดหมาย: แต่ละรอบสลับไปที่อื่น (ห้องอื่น ตู้น้ำ เครื่องถ่ายเอกสาร ห้องน้ำ ฯลฯ)
      const extra = [5, 11].map((k) => deskWalk(me.rooms, me.grid, seat, seed + k, me.spots)).filter((w): w is Pt[] => !!w && w.length > 1);
      return { ...base, walk: deskWalk(me.rooms, me.grid, seat, seed, me.spots), walks: extra };
    })));
  }); return { desks, tours, staff }; }, [buildings, walkRooms, checkSeq]);
  const sceneDesks = sceneLive.desks;
  const scenePins = useMemo<ScenePin[]>(() => pins.map((p) => ({ pid: p.id, b: p.b, f: p.f, x: p.x, y: p.y, cat: KEY[p.asset.categoryCode] ?? "sw" })), [pins]);
  const movingProp = propArm?.move;
  /** สถานะของเครื่องที่ผูกกับของวาง (ไฟสถานะในฉากและสีป้าย) — null = ไม่ได้ผูก */
  const toneOf = useCallback((p: { assetId: number | null }) => { const a = p.assetId !== null ? linkById.get(p.assetId) : undefined; return a ? propTone(a.status, a.warrantyDays, !!a.openTicket) : null; }, [linkById]);
  const isProblem = useCallback((p: { assetId: number | null }) => { const t = toneOf(p); return t === "warn" || t === "crit"; }, [toneOf]);
  const problemCount = useMemo(() => allProps.filter((p) => isProblem(p)).length, [allProps, isProblem]);
  // กรองอยู่: อุปกรณ์บนผังที่ไม่มีปัญหาซ่อนจากฉากชั่วคราว (เฟอร์นิเจอร์และของที่ไม่ผูกทะเบียนยังอยู่)
  const sceneProps = useMemo<SceneProp[]>(() => allProps.filter((p) => p.id !== movingProp && (!problemOnly || p.assetId === null || isProblem(p))).map((p) => ({ id: p.id, b: p.b, f: p.f, x: p.x, y: p.y, type: p.type, rotation: p.rotation, scale: p.scale, locked: p.locked, tone: toneOf(p), staff: sceneLive.staff.get(p.id) })), [allProps, movingProp, toneOf, sceneLive, problemOnly, isProblem]);
  const sceneView: SceneView = {
    b, f, stacked, top, spin: spin && !canAct, pan, wifi, focus: level === "floor" ? fly : null, armed: (arm !== null || deskArm !== null || propArm !== null) && level === "floor", canMove: canAct && !rename && deskArm === null && !propArm && !openArm,
    selDesk: canAct && level === "floor" ? desk : null, edit: canAct, walls: walls === "shell" ? "half" : walls, shell: level === "floor" ? walls === "shell" : level === "building" && arr === "shell", flat: arr === "flat",
    wall: openArm && level === "floor" ? { width: openArm.width } : null, selOpening: openSel && !openArm && level === "floor" ? { room: openSel.ri, i: openSel.i } : null,
    ghost: propArm && level === "floor" ? { type: propArm.type, rotation: propArm.rotation, scale: propArm.scale } : null,
    campusGhost: camArm && level === "campus" ? { w: camArm.w, d: camArm.d, h: camArm.h ?? CAMPUS_PROP_BY_TYPE[camArm.type]?.h ?? 1, rotation: camArm.rotation } : null,
    selCampus: level === "campus" && !camArm ? camSel : null,
  };
  const movingCampus = camArm?.move;
  const sceneCampus = useMemo(() => campus.filter((p) => p.id !== movingCampus), [campus, movingCampus]);

  const patchFloor = (floorId: number, fn: (ps: PlacementDTO[]) => PlacementDTO[]) =>
    setBuildings((bs) => bs.map((bd) => ({ ...bd, floors: bd.floors.map((fl) => (fl.id === floorId ? { ...fl, placements: fn(fl.placements) } : fl)) })));
  const floorIdOfPin = (pid: number) => { const p = pins.find((x) => x.id === pid); return p ? buildings[p.b].floors[p.f].id : null; };

  function place(x: number, y: number) {
    const asset = pickable.find((a) => a.id === arm);
    if (!asset || !floor) return;
    const id = tempId.current--, floorId = floor.id, devType = DEVICE_PROP_BY_CATEGORY[asset.categoryCode];
    if (devType && PROP_BY_TYPE[devType]) {
      // อุปกรณ์บนผังเป็นโมเดลติดตั้ง (ผู้ใช้สั่ง 2569-10-13) — วางของวางชนิดของหมวดนั้นแล้วผูกทะเบียนตอนบันทึก
      const prop: PropDTO = { id, type: devType, x, y, rotation: 0, scale: 1, assetId: asset.id };
      patchProps(floorId, (ps) => [...ps, prop]); stageAdd(pend.current.prop, id, floorId, prop);
      if (inQueue(asset.id)) { nextInQueue(true); return; }
      setArm(null); setProp(id); setTab("prop"); setPage(1);
      return;
    }
    const item: PlacementDTO = { id, assetId: asset.id, x, y, label: null, asset };
    patchFloor(floorId, (ps) => [...ps, item]); stageAdd(pend.current.pin, id, floorId, item);
    if (inQueue(asset.id)) { nextInQueue(true); return; }
    setArm(null); setSel(id); setTab("on"); setPage(1);
  }
  const inQueue = (assetId: number) => !!queue && queue.ids[queue.i] === assetId;
  /** เลื่อนคิวไปเครื่องถัดไป (done = เครื่องนี้วางแล้ว · ไม่ใช่ = ข้าม) */
  function nextInQueue(done: boolean) {
    if (!queue) return;
    const i = queue.i + 1; setQueue({ ...queue, i, placed: queue.placed + (done ? 1 : 0) }); setArm(queue.ids[i] ?? null);
  }
  function startQueue() {
    if (!canAct) return;
    if (level !== "floor") { toast.message("เปิดชั้นที่จะวางก่อน แล้วกดเริ่มอีกครั้ง"); return; }
    const ids = picked.filter((id) => !placedIds.has(id)); if (!ids.length) return;
    dropArms(); setPicked([]); setQueue({ ids, i: 0, placed: 0 }); setArm(ids[0]); setTop(true); scrollTo(stageBox.current);
  }
  const togglePick = (id: number) => setPicked((ps) => (ps.includes(id) ? ps.filter((v) => v !== id) : [...ps, id]));
  function move(pid: number, x: number, y: number) {
    const floorId = floorIdOfPin(pid); if (floorId === null) return;
    patchFloor(floorId, (ps) => ps.map((p) => (p.id === pid ? { ...p, x, y } : p)));
    stageUp(pend.current.pin, pid, { x, y });
  }
  function unpin(pid: number) {
    const floorId = floorIdOfPin(pid); if (floorId === null) return;
    patchFloor(floorId, (ps) => ps.filter((p) => p.id !== pid)); setSel(null);
    stageDel(pend.current.pin, pid);
  }
  const patchDesks = (floorId: number, fn: (ds: DeskDTO[]) => DeskDTO[]) =>
    setBuildings((bs) => bs.map((bd) => ({ ...bd, floors: bd.floors.map((fl) => (fl.id === floorId ? { ...fl, desks: fn(fl.desks) } : fl)) })));
  const floorIdOfDesk = (id: number) => { const d = allDesks.find((x) => x.id === id); return d ? buildings[d.b].floors[d.f].id : null; };
  const runDesk = (fn: () => Promise<{ success: boolean; error?: string; id?: number }>, ok: string, after?: (id?: number) => void) =>
    startTransition(async () => {
      const res = await fn();
      if (res.success) { toast.success(ok); after?.(res.id); } else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
      router.refresh();
    });
  function placeDesk(x: number, y: number) {
    if (!floor || deskArm === null) return;
    const floorId = floor.id, mode = deskArm;
    setDeskArm(null); setTab("desk"); setSel(null); setPage(1);
    if (mode === "new") {
      const id = tempId.current--, item: DeskDTO = { id, x, y, rotation: 0, code: null, occupied: false, pc: null, employee: null };
      patchDesks(floorId, (ds) => [...ds, item]); setDesk(id);
      stageAdd(pend.current.desk, id, floorId, item);
    } else {
      patchDesks(floorId, (ds) => ds.map((d) => (d.id === mode ? { ...d, x, y } : d))); setDesk(mode);
      stageUp(pend.current.desk, mode, { x, y });
    }
  }
  function rotateDesk(d: Desk) {
    const floorId = floorIdOfDesk(d.id), rotation = (d.rotation + 90) % 360; if (floorId === null) return;
    patchDesks(floorId, (ds) => ds.map((x) => (x.id === d.id ? { ...x, rotation } : x)));
    stageUp(pend.current.desk, d.id, { rotation });
  }
  async function codeDesk(d: Desk) {
    if (d.id < 0) { toast.message("กด “บันทึก” ก่อน จึงตั้งเลขโต๊ะได้"); return; }
    const code = await prompt({ title: "ตั้งเลขโต๊ะ", label: "เลขหรือชื่อโต๊ะ (เว้นว่าง = ใช้เลขที่ระบบตั้งให้)", defaultValue: d.code ?? "" });
    if (code == null || d.id < 0) return;
    const floorId = floorIdOfDesk(d.id); if (floorId === null) return;
    patchDesks(floorId, (ds) => ds.map((x) => (x.id === d.id ? { ...x, code: code.trim() || null } : x)));
    runDesk(() => updateDesk(d.id, { code }), "ตั้งเลขโต๊ะแล้ว");
  }
  async function removeDesk(d: Desk) {
    if (!(await confirm({ title: `เอาโต๊ะ ${deskName(d)} ออกจากผัง?`, description: "พนักงานและอุปกรณ์ไม่ถูกแก้ไข แค่ไม่มีโต๊ะบนผังอีก" }))) return;
    const floorId = floorIdOfDesk(d.id); if (floorId === null) return;
    patchDesks(floorId, (ds) => ds.filter((x) => x.id !== d.id)); setDesk(null);
    stageDel(pend.current.desk, d.id);
  }
  const patchProps = (floorId: number, fn: (ps: PropDTO[]) => PropDTO[]) =>
    setBuildings((bs) => bs.map((bd) => ({ ...bd, floors: bd.floors.map((fl) => (fl.id === floorId ? { ...fl, props: fn(fl.props) } : fl)) })));
  const floorIdOfProp = (p: Prop) => buildings[p.b].floors[p.f].id;
  const propLabel = (p: { type: string }) => PROP_BY_TYPE[p.type]?.label ?? p.type;
  function placeProp(x: number, y: number) {
    if (!floor || !propArm) return;
    const floorId = floor.id, a = propArm;
    if (a.move !== undefined) {
      const id = a.move;
      setPropArm(null); setProp(id);
      patchProps(floorId, (ps) => ps.map((p) => (p.id === id ? { ...p, x, y, rotation: a.rotation } : p)));
      stageUp(pend.current.prop, id, { x, y, rotation: a.rotation });
    } else {
      const id = tempId.current--, item: PropDTO = { id, type: a.type, x, y, rotation: a.rotation, scale: a.scale, assetId: null };
      patchProps(floorId, (ps) => [...ps, item]);
      stageAdd(pend.current.prop, id, floorId, item);
      if (!shiftHeld.current) { setPropArm(null); setProp(id); }
    }
  }
  // ── ประตูและหน้าต่าง (FloorOpening): วางบนผนังจากฉาก · ข้อมูลชุดเดียวกับตัววาดผัง 2 มิติ ──
  /** ช่องเปิดที่ใช้จริงของแต่ละห้องในชั้นที่เปิดอยู่ (ห้องที่ยังไม่ตั้งเองได้ประตูที่ระบบวางให้ auto = true) */
  const usedOpen = useMemo(() => (b !== null && f !== null && walkRooms[b]?.[f] ? roomOpenings(walkRooms[b][f]) : []), [walkRooms, b, f]);
  /** รายการของห้องตามที่จะบันทึก — ประตูที่ระบบวางให้ถูกนับเป็นประตูจริงของห้องตั้งแต่ครั้งแรกที่แก้ (ไม่งั้นวางหน้าต่างบานแรกแล้วประตูหาย) */
  const ownOpenings = (ri: number): EdOpening[] => (usedOpen[ri] ?? []).map(({ side, pos, width, type }) => ({ side, pos, width, type }));
  function saveOpenings(changes: [ri: number, list: EdOpening[]][], summary: string, ok: string | null, stage = false): boolean {
    if (!floor) return false;
    const floorId = floor.id, items = changes.map(([ri, openings]) => ({ roomId: floor.rooms[ri]?.roomId ?? 0, openings }));
    if (items.some((x) => !x.roomId)) { toast.error("ชั้นนี้ยังใช้ผังเดิมที่ฝังในระบบ — เปิด “แก้ไขผัง” แล้วนำเข้าผังก่อน จึงตั้งประตูเองได้"); return false; }
    const next = new Map(items.map((x) => [x.roomId, x.openings]));
    setBuildings((bs) => bs.map((bd) => ({ ...bd, floors: bd.floors.map((fl) => (fl.id !== floorId ? fl : {
      ...fl, rooms: fl.rooms.map((r) => (r.roomId !== undefined && next.has(r.roomId) ? { ...r, openings: next.get(r.roomId)! } : r)), roomsRaw: fl.roomsRaw.map((r) => (next.has(r.id) ? { ...r, openings: next.get(r.id)! } : r)),
    })) })));
    void summary; void ok; void stage;
    for (const x of items) pend.current.open.set(x.roomId, x.openings);
    touch();
    return true;
  }
  function placeOpening(ri: number, side: EdOpening["side"], pos: number) {
    if (!openArm) return;
    const a = openArm, label = OPENING_BY_TYPE[a.type]?.label ?? "ช่องเปิด";
    if (!a.move) { saveOpenings([[ri, [...ownOpenings(ri), { side, pos, width: a.width, type: a.type }]]], `วาง${label}`, `วาง${label}แล้ว`); return; }
    const src = ownOpenings(a.move.ri), from = a.move, moved = { ...src[from.i], side, pos };
    setOpenArm(null);
    if (from.ri === ri) { if (saveOpenings([[ri, src.map((o, k) => (k === from.i ? moved : o))]], `ย้าย${label}`, "ย้ายแล้ว")) setOpenSel({ ri, i: from.i }); return; }
    const target = [...ownOpenings(ri), moved];
    if (saveOpenings([[from.ri, src.filter((_, k) => k !== from.i)], [ri, target]], `ย้าย${label}ไปอีกห้อง`, "ย้ายแล้ว")) setOpenSel({ ri, i: target.length - 1 });
  }
  function editOpening(fn: (o: EdOpening) => void) {
    if (!openSel || b === null || f === null) return;
    const r = walkRooms[b][f][openSel.ri], list = ownOpenings(openSel.ri), o = { ...list[openSel.i] };
    if (!r || !list[openSel.i]) return;
    fn(o);
    o.width = Math.round(Math.max(OPENING_MIN_W, Math.min(OPENING_MAX_W, o.width)) * 100) / 100;
    o.pos = clampOpeningPos(o.pos, o.width, o.side === "n" || o.side === "s" ? r.w * (building?.buildingW || PLATE_W) : r.h * (building?.buildingH || PLATE_D));
    saveOpenings([[openSel.ri, list.map((x, k) => (k === openSel.i ? o : x))]], `แก้${OPENING_BY_TYPE[o.type]?.label ?? "ช่องเปิด"}`, null, true);
  }
  function removeOpening() {
    if (!openSel) return;
    const list = ownOpenings(openSel.ri), label = OPENING_BY_TYPE[list[openSel.i]?.type]?.label ?? "ช่องเปิด";
    if (saveOpenings([[openSel.ri, list.filter((_, k) => k !== openSel.i)]], `เอา${label}ออก`, `เอา${label}ออกแล้ว`)) setOpenSel(null);
  }
  function pickOpening(type: string) {
    if (unsupported) { toast.error("เบราว์เซอร์นี้เปิดภาพ 3 มิติไม่ได้ จึงวางประตูจากหน้านี้ไม่ได้"); return; }
    if (level !== "floor") { toast.message("เปิดชั้นที่จะวางประตูหรือหน้าต่างก่อน"); return; }
    setOpenArm(openArm && !openArm.move && openArm.type === type ? null : { type, width: OPENING_BY_TYPE[type].w });
    setOpenSel(null); setProp(null); setPropArm(null); setSel(null); setDesk(null); setArm(null); setDeskArm(null); setRename(false); scrollTo(stageBox.current);
  }
  /** เก็บการปรับของวางไว้รอผู้ใช้กด "บันทึก" (ไม่ส่งเอง) */
  function stageProp(p: Prop, data: PropPatch) { stageUp(pend.current.prop, p.id, data); }
  /** ล็อกหรือปลดล็อกของวางในชั้น — ชิ้นที่ล็อกกดเลือกและลากในฉากไม่ได้ แก้ไม่ได้ จนกว่าจะปลดล็อกจากรายการ */
  function lockProp(p: Prop) { const locked = !p.locked; patchProps(floorIdOfProp(p), (ps) => ps.map((x) => (x.id === p.id ? { ...x, locked } : x))); stageProp(p, { locked }); }
  function rotateProp(p: Prop, to?: number) {
    if (p.locked) return;
    const rotation = (((to ?? p.rotation + PROP_ROT_STEP) % 360) + 360) % 360;
    patchProps(floorIdOfProp(p), (ps) => ps.map((x) => (x.id === p.id ? { ...x, rotation } : x)));
    stageProp(p, { rotation });
  }
  /** เลื่อนทีละช่องของตารางวาง ตามทิศของผังเมื่อมองจากบน (dx ขวา · dy ลง) */
  function nudgeProp(p: Prop, dx: number, dy: number) {
    if (p.locked) return;
    const x = Math.max(0, Math.min(1, p.x + (dx * PROP_SNAP) / PLATE_W)), y = Math.max(0, Math.min(1, p.y + (dy * PROP_SNAP) / PLATE_D));
    patchProps(floorIdOfProp(p), (ps) => ps.map((v) => (v.id === p.id ? { ...v, x, y } : v)));
    stageProp(p, { x, y });
  }
  /** ย้าย = กดแล้วกดจุดใหม่บนพื้นชั้น · ทำสำเนา = วางชิ้นแบบเดียวกันอีกชิ้น */
  function moveProp(p: Prop) { if (p.locked) return; if (p.b !== b || p.f !== f) go(p.b, p.f); setPropArm({ type: p.type, rotation: p.rotation, scale: p.scale, move: p.id }); setArm(null); setDeskArm(null); scrollTo(stageBox.current); }
  function copyProp(p: Prop) { if (p.b !== b || p.f !== f) go(p.b, p.f); setPropArm({ type: p.type, rotation: p.rotation, scale: p.scale }); setProp(null); scrollTo(stageBox.current); }
  function resizeProp(p: Prop, value: number) {
    if (p.locked) return;
    const scale = clampPropScale(value);
    patchProps(floorIdOfProp(p), (ps) => ps.map((v) => (v.id === p.id ? { ...v, scale } : v)));
    stageProp(p, { scale });
  }
  async function removeProp(p: Prop) {
    if (p.locked) { toast.message("ชิ้นนี้ล็อกอยู่ — ปลดล็อกก่อนเอาออก"); return; }
    const linked = p.assetId !== null ? linkById.get(p.assetId) : undefined;
    if (!(await confirm({ title: `เอา${propLabel(p)}ออกจากผัง?`, description: linked ? `อุปกรณ์ ${linked.assetId} ที่ผูกไว้ไม่ถูกแก้ไข แค่ไม่มีตำแหน่งบนผังอีก` : "เอาออกเฉพาะรูปบนผัง" }))) return;
    patchProps(floorIdOfProp(p), (ps) => ps.filter((v) => v.id !== p.id)); setProp(null);
    stageDel(pend.current.prop, p.id);
  }
  /** ผูก/เลิกผูกทะเบียน — รอกด "บันทึก" (ชิ้นที่ยังไม่บันทึกผูกตอนสร้าง · ชิ้นที่บันทึกแล้วเข้าคิว link) */
  function linkProp(p: Prop, assetId: number | null) {
    setLinking(false); setLinkQ("");
    patchProps(floorIdOfProp(p), (ps) => ps.map((v) => (v.id === p.id ? { ...v, assetId } : v)));
    if (p.id < 0) stageUp(pend.current.prop, p.id, { assetId });
    else { pend.current.link.set(p.id, assetId); touch(); }
  }
  function pickProp(type: string) {
    if (unsupported) { toast.error("เบราว์เซอร์นี้เปิดภาพ 3 มิติไม่ได้ จึงวางของจากหน้านี้ไม่ได้"); return; }
    if (level !== "floor") { toast.message("เปิดชั้นที่จะวางของก่อน"); return; }
    setPropArm(propArm && propArm.move === undefined && propArm.type === type ? null : { type, rotation: 0, scale: 1 }); noteRecent(`p:${type}`);
    setOpenArm(null); setOpenSel(null); setProp(null); setSel(null); setDesk(null); setArm(null); setDeskArm(null); setRename(false); scrollTo(stageBox.current);
  }
  // ── ของวางระดับแคมปัส: พิกัดเป็นเมตรบนพื้นแคมปัส (+x ตะวันออก +z ใต้) ค่าทุกตัวผ่าน normalizeCampusProp ก่อนแสดงและก่อนส่ง ──
  /** แก้ชิ้นที่วางไว้ (เลื่อน หมุน ปรับขนาด) — เก็บไว้รอผู้ใช้กด "บันทึก" ไม่ส่งเอง */
  function changeCampus(p: CampusProp, patch: Partial<Pick<CampusProp, "x" | "z" | "rotation" | "w" | "d" | "h" | "fill">>) {
    if (p.locked) return;
    const next = normalizeCampusProp({ ...p, ...patch }); if (!next) return;
    setCampus((list) => list.map((v) => (v.id === p.id ? { ...next, id: p.id } : v)));
    stageUp(pend.current.cam, p.id, { x: next.x, z: next.z, rotation: next.rotation, w: next.w, d: next.d, h: next.h ?? null, fill: next.fill ?? null });
  }
  function placeCampus(x: number, z: number) {
    if (!camArm) return;
    const a = camArm;
    if (a.move !== undefined) {
      const id = a.move, cur = campus.find((p) => p.id === id), next = cur ? normalizeCampusProp({ ...cur, x, z, rotation: a.rotation }) : null;
      setCamArm(null); setCamSel(id);
      if (!next) return;
      setCampus((list) => list.map((v) => (v.id === id ? { ...next, id } : v)));
      stageUp(pend.current.cam, id, { x: next.x, z: next.z, rotation: next.rotation });
    } else {
      const fresh = normalizeCampusProp({ type: a.type, x, z, rotation: a.rotation, w: a.w, d: a.d, h: a.h ?? null }); if (!fresh) return;
      const id = tempId.current--, item: CampusProp = { ...fresh, id };
      setCampus((list) => [...list, item]);
      stageAdd(pend.current.cam, id, 0, item);
      if (!shiftHeld.current) { setCamArm(null); setCamSel(id); }
    }
  }
  async function removeCampus(p: CampusProp) {
    if (p.locked) { toast.message("ชิ้นนี้ล็อกอยู่ — ปลดล็อกก่อนเอาออก"); return; }
    if (!(await confirm({ title: `เอา${campusLabel(p)}ออกจากผัง?`, description: "เอาออกเฉพาะรูปบนพื้นแคมปัส" }))) return;
    setCampus((list) => list.filter((v) => v.id !== p.id)); setCamSel(null);
    stageDel(pend.current.cam, p.id);
  }
  // ล้างคิวการแก้ (บันทึกหรือทิ้ง) = ปิดการ์ด "วางครบ" ของการวางต่อเนื่องด้วย ข้อความ "ยังไม่ได้บันทึก" จะได้ไม่ค้าง
  const clearPend = () => { pend.current = newPend(); setDirty(0); redoStack.current = []; setQueue((q) => (q && q.i >= q.ids.length ? null : q)); };
  function restoreSnap(to: Snap) { restoring.current = true; pend.current = clonePend(to.pend); setBuildings(to.buildings); setCampus(to.campus); setDirty(pendSize(to.pend)); dropArms(); dropTempSel(); syncHistN(); }
  /** เลิกทำการแก้ครั้งล่าสุด (ย้อนได้ถึงสภาพที่บันทึกไว้ล่าสุด) · ทำซ้ำ = เอาการแก้ที่เพิ่งเลิกทำกลับมา */
  function undo() { if (saving || hist.current.length < 2) return; redoStack.current.push(hist.current.pop()!); restoreSnap(hist.current[hist.current.length - 1]); }
  function redo() { const to = saving ? undefined : redoStack.current.pop(); if (!to) return; hist.current.push(to); restoreSnap(to); }
  /** ขยับอาคารบนพื้นแคมปัสทีละ 1 เมตร (dx ตะวันออก · dz ใต้) — เก็บไว้รอกด "บันทึก" */
  function nudgeBuilding(bi: number, dx: number, dz: number) {
    const bd = buildings[bi], at = sceneBuildings[bi]?.pos; if (!bd || !at) return;
    const x = Math.round((at[0] + dx) * 2) / 2, z = Math.round((at[1] + dz) * 2) / 2;
    pend.current.site.set(bd.siteId, { x, z }); touch();
    setBuildings((bs) => bs.map((v, i) => (i === bi ? { ...v, campusX: x, campusZ: z } : v)));
  }
  /** ชิ้นใหม่ที่เลือกอยู่ (id ติดลบ) จะได้ id จริงหลังบันทึก หรือหายไปเมื่อยกเลิก → เลิกเลือก */
  const dropTempSel = () => { setSel((v) => (v !== null && v < 0 ? null : v)); setDesk((v) => (v !== null && v < 0 ? null : v)); setProp((v) => (v !== null && v < 0 ? null : v)); setCamSel((v) => (v !== null && v < 0 ? null : v)); };
  /** ส่งการแก้ที่ค้างทั้งหมดเมื่อผู้ใช้กด "บันทึก" — ทีละคำสั่งตามลำดับ (ลบ → แก้ → วางใหม่) ไม่ยิงพร้อมกัน เพราะ connection pool ของฐานข้อมูลมีจำกัด */
  function savePending() {
    const P = pend.current, n = dirty; if (!n || saving) return;
    type Res = { success: boolean; error?: string; id?: number };
    /** run = คำสั่ง · again = ลองซ้ำได้เมื่อเชื่อมต่อหลุด (ผลไม่เปลี่ยนถ้าทำซ้ำ) · back = ใส่การแก้นี้กลับเข้าคิวเมื่อไม่สำเร็จ (ไม่มี = ใส่กลับไม่ได้) */
    type Job = { run: () => Promise<Res>; again: boolean; back?: () => void };
    const jobs: Job[] = [], Q = () => pend.current;
    const del = (k: "pin" | "desk" | "prop" | "cam", id: number, run: () => Promise<Res>) => jobs.push({ run, again: true, back: () => Q()[k].del.add(id) });
    for (const id of P.pin.del) del("pin", id, () => removePlacement(id));
    for (const id of P.desk.del) del("desk", id, () => deleteDesk(id));
    for (const id of P.prop.del) del("prop", id, () => deleteProp(id));
    for (const id of P.cam.del) del("cam", id, () => deleteCampusProp(id));
    // แก้ชิ้นที่บันทึกแล้ว: ใส่กลับโดยให้ค่าที่ผู้ใช้แก้ต่อระหว่างรอบันทึก (ถ้ามี) ชนะ
    const up = <T,>(st: () => Stage<T>, id: number, d: Partial<T>, run: () => Promise<Res>) => jobs.push({ run, again: true, back: () => { const q = st(); if (!q.del.has(id)) q.up.set(id, { ...d, ...q.up.get(id) }); } });
    for (const [id, d] of P.pin.up) if (d.x !== undefined && d.y !== undefined) { const { x, y } = d; up(() => Q().pin, id, d, () => movePlacement(id, x, y)); }
    for (const [id, d] of P.desk.up) up(() => Q().desk, id, d, () => updateDesk(id, { x: d.x, y: d.y, rotation: d.rotation }));
    for (const [id, d] of P.prop.up) up(() => Q().prop, id, d, () => updateProp(id, { x: d.x, y: d.y, rotation: d.rotation, scale: d.scale, locked: d.locked }));
    for (const [id, d] of P.cam.up) up(() => Q().cam, id, d, () => updateCampusProp(id, { x: d.x, z: d.z, rotation: d.rotation, w: d.w, d: d.d, h: d.h, locked: d.locked, fill: d.fill }));
    // วางชิ้นใหม่ไม่ลองซ้ำ (อาจได้สองชิ้น) · ไม่สำเร็จ = ชิ้นกลับเข้าคิวด้วย id ชั่วคราวเดิม
    const add = <T,>(st: () => Stage<T>, tid: number, a: { floorId: number; item: T }, run: () => Promise<Res>) => jobs.push({ run, again: false, back: () => { const q = st(); if (!q.add.has(tid)) q.add.set(tid, a); } });
    for (const [tid, a] of P.pin.add) add(() => Q().pin, tid, a, () => addPlacement(a.floorId, a.item.assetId, a.item.x, a.item.y));
    for (const [tid, a] of P.desk.add) add(() => Q().desk, tid, a, async () => { const r: Res = await createDesk(a.floorId, a.item.x, a.item.y); return r.success && r.id && a.item.rotation ? updateDesk(r.id, { rotation: a.item.rotation }) : r; });
    // ของวางในชั้นที่ผูกทะเบียนตอนวาง: สร้างสำเร็จแต่ผูกไม่สำเร็จ = ไม่ใส่กลับ (จะได้สองชิ้น) แจ้งให้ผูกใหม่
    for (const [tid, a] of P.prop.add) add(() => Q().prop, tid, a, async () => {
      const { item } = a, r: Res = await createProp(a.floorId, { type: item.type, x: item.x, y: item.y, rotation: item.rotation, scale: item.scale, locked: item.locked });
      if (!r.success || !r.id || item.assetId === null) return r;
      const l = await linkPropAsset(r.id, item.assetId); return l.success ? l : { success: true, error: `วางแล้วแต่ผูกทะเบียนไม่สำเร็จ — ${l.error ?? "ผูกใหม่จากการ์ดของชิ้น"}` };
    });
    for (const [tid, a] of P.cam.add) add(() => Q().cam, tid, a, () => createCampusProp({ type: a.item.type, x: a.item.x, z: a.item.z, rotation: a.item.rotation, w: a.item.w, d: a.item.d, h: a.item.h ?? null, locked: a.item.locked, fill: a.item.fill ?? null }));
    for (const [siteId, at] of P.site) jobs.push({ run: () => updateBuildingShape(siteId, { campusX: at.x, campusZ: at.z }), again: true, back: () => { if (!Q().site.has(siteId)) Q().site.set(siteId, at); } });
    if (P.open.size) { const items = [...P.open].map(([roomId, openings]) => ({ roomId, openings })); jobs.push({ run: () => saveRoomOpenings(items, "ปรับประตูและหน้าต่าง"), again: true, back: () => { for (const [k, v] of P.open) if (!Q().open.has(k)) Q().open.set(k, v); } }); }
    for (const [roomId, f] of P.finish) jobs.push({ run: () => setRoomFinish(roomId, f), again: true, back: () => Q().finish.set(roomId, { ...f, ...Q().finish.get(roomId) }) });
    for (const [k, v] of P.rename) jobs.push({ run: () => (v.roomId ? updateRoom(v.roomId, { label: v.label }) : renameRoom(v.floorId, v.index, v.label)), again: true, back: () => { if (!Q().rename.has(k)) Q().rename.set(k, v); } });
    for (const [id, assetId] of P.link) jobs.push({ run: () => linkPropAsset(id, assetId), again: true, back: () => { if (!Q().link.has(id)) Q().link.set(id, assetId); } });
    clearPend(); dropTempSel(); setSaving(true);
    startTransition(async () => {
      const bad: string[] = [], warn: string[] = []; let kept = 0;
      const fail = (j: Job, why: string) => { bad.push(why); if (j.back) { j.back(); kept++; } };
      for (const job of jobs) {
        try { const r = await job.run(); if (!r.success) fail(job, r.error ?? "บันทึกไม่สำเร็จ"); else if (r.error) warn.push(r.error); }
        catch {
          if (!job.again) { fail(job, "เชื่อมต่อไม่ได้"); continue; }
          await new Promise((ok) => setTimeout(ok, 900));
          try { const r = await job.run(); if (!r.success) fail(job, r.error ?? "บันทึกไม่สำเร็จ"); } catch { fail(job, "เชื่อมต่อไม่ได้"); }
        }
      }
      // รายการที่ไม่สำเร็จกลับเข้าคิวแล้ว — ข้อมูลจาก server ที่จะมาถึงถูกทับด้วยคิว (withPend) ผังจึงยังแสดงค่าที่แก้ไว้
      if (kept) touch();
      if (bad.length) toast.error(`บันทึกไม่สำเร็จ ${bad.length} จาก ${jobs.length} คำสั่ง — ${bad[0]}${kept ? ` · ${kept} รายการยังค้างอยู่ กด “บันทึก” อีกครั้ง` : ""}`);
      else toast.success(`บันทึก ${n} รายการแล้ว`);
      if (warn.length) toast.message(warn[0]);
      setSaving(false);
      router.refresh();
    });
  }
  /** ทิ้งการแก้ที่ค้าง กลับไปใช้ค่าที่บันทึกไว้ล่าสุด */
  async function cancelPending() {
    if (!(await confirm({ title: `ทิ้งการแก้ ${dirty} รายการ?`, description: "ผังกลับไปเป็นค่าที่บันทึกไว้ล่าสุด และย้อนกลับไม่ได้ · ถ้าจะย้อนทีละขั้นใช้ปุ่ม “ย้อน 1 ขั้น”", confirmLabel: "ทิ้งการแก้" }))) return;
    clearPend(); dropTempSel();
    setBuildings(propBuildings); setCampus(campusProps); setOpenSel(null);
  }
  const dropArms = () => { setQueue(null); setPaint(false); setArm(null); setDeskArm(null); setPropArm(null); setOpenArm(null); setCamArm(null); setRename(false); setRenaming(null); };
  function enterEdit() {
    if (unsupported) { toast.error("เบราว์เซอร์นี้เปิดภาพ 3 มิติไม่ได้ จึงแก้ไขผังจากหน้านี้ไม่ได้"); return; }
    setEdit(true); setCamSel(null); setOpenSel(null);
    // ให้ฉากกับแถบคลังอยู่ในจอพร้อมกัน (ความสูงของฉากในโหมดแก้ไขคิดจากความสูงจอ — nx-floorplan.css)
    if (!hud) setTimeout(() => stageBox.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 80);
    // ระดับอาคารไม่มีอะไรให้แก้ — พาไปชั้นล่างสุดของอาคารที่ดูอยู่
    if (level === "building" && building && building.floors.length) go(b, 0);
  }
  /** ออกจากโหมดแก้ไข: การแก้ที่ค้างถูกบันทึกก่อน (ทิ้งการแก้ = ปุ่ม "ยกเลิกการแก้" ในแถบที่ค้าง) */
  function exitEdit() { if (dirty > 0) savePending(); redoStack.current = []; syncHistN(); dropArms(); setCamSel(null); setOpenSel(null); setBldSel(null); setEdit(false); }
  /** สลับไปแก้ในอาคาร: กลับไปชั้นล่าสุดที่เปิดดู ไม่มีก็ชั้นล่างสุดของอาคารแรกที่มีชั้น */
  function editInside() {
    const last = lastIn.current, bi = last && buildings[last.b]?.floors[last.f] ? last.b : b !== null && buildings[b].floors.length ? b : buildings.findIndex((x) => x.floors.length > 0);
    if (bi < 0) { toast.message("ยังไม่มีอาคารที่มีชั้น — เปิด “วาดผังห้อง (2 มิติ)” เพื่อเพิ่มชั้นก่อน"); return; }
    go(bi, last && last.b === bi && buildings[bi].floors[last.f] ? last.f : 0);
  }
  function applyFinish(index: number) {
    if (!floor) return;
    const room = floor.rooms[index], floorId = floor.id;
    if (!room?.roomId) { toast.error("ชั้นนี้ยังใช้ผังเดิมที่ฝังในระบบ — เปิด “วาดผังห้อง (2 มิติ)” แล้วนำเข้าผังก่อน จึงตั้งวัสดุห้องได้"); return; }
    if (paintFloor === undefined && paintWall === undefined) { toast.message("เลือกลายพื้นหรือสีผนังจากแถบด้านล่างก่อน"); return; }
    const patch = { ...(paintFloor !== undefined ? { floorFinish: paintFloor } : {}), ...(paintWall !== undefined ? { wallFinish: paintWall } : {}) }, roomId = room.roomId;
    setBuildings((bs) => bs.map((bd) => ({ ...bd, floors: bd.floors.map((fl) => (fl.id === floorId ? { ...fl, rooms: fl.rooms.map((r, i) => (i === index ? { ...r, ...patch } : r)) } : fl)) })));
    pend.current.finish.set(roomId, { ...pend.current.finish.get(roomId), ...patch }); touch();
  }
  /** เลือกหมวดของแถบคลัง — เลิกสิ่งที่กำลังวางอยู่ */
  function pickGroup(g: PropGroup | "opening" | "desk" | "recent") { setPropGroup(g); setCatQ(""); dropArms(); }
  // ออกจากหน้าทั้งที่ยังมีการแก้ค้าง (ปิดแท็บ รีเฟรช หรือกดลิงก์/เมนูในแอป) → ถามก่อน · ปิดไว้ตอนอยู่ในตัววาดผัง เพราะตอนนั้นกล่องถามของหน้านี้ไม่ได้ถูกวาด ลิงก์จะกดไม่ติด
  const exitDialog = usePageExitGuard(dirty > 0 && !editing);
  // ของในแถบคลัง: พิมพ์ค้นหา = หาจากทุกหมวด · หมวด "ใช้ล่าสุด" = ของที่เพิ่งหยิบ
  const cq = catQ.trim().toLowerCase();
  const recentCam = recent.filter((k) => k.startsWith("c:")).map((k) => k.slice(2)).filter((t) => CAMPUS_PROP_BY_TYPE[t]);
  const recentFloor = recent.filter((k) => k.startsWith("p:")).map((k) => k.slice(2)).filter((t) => PROP_BY_TYPE[t]);
  const camAll = [...CAMPUS_PROP_CATALOG.map((c) => c.type), ...PROP_CATALOG.map((p) => `f:${p.type}`)];
  const camItems = cq ? camAll.filter((t) => CAMPUS_PROP_BY_TYPE[t].label.toLowerCase().includes(cq)) : camGroup === "recent" ? recentCam
    : CAMPUS_GROUPS.some((g) => g.key === camGroup) ? CAMPUS_PROP_CATALOG.filter((c) => c.group === camGroup).map((c) => c.type) : PROP_CATALOG.filter((p) => p.group === camGroup).map((p) => `f:${p.type}`);
  const floorItems = cq ? PROP_CATALOG.filter((p) => p.label.toLowerCase().includes(cq)) : recentFloor.map((t) => PROP_BY_TYPE[t]);
  const pendBar = (dirty > 0 || saving || (edit && histN.redo > 0)) && (
    <div className="nxfp-pend" role="status">
      <span>{saving ? "กำลังบันทึก…" : dirty > 0 ? <>แก้ไว้ <b>{dirty} รายการ</b> ยังไม่ได้บันทึก</> : "ย้อนครบแล้ว — ผังตรงกับที่บันทึกไว้"}</span>
      <span className="nxfp-pend-act">
        <button className="nx-chip" onClick={undo} disabled={saving || histN.undo < 1} title="Ctrl+Z">ย้อน 1 ขั้น</button>
        <button className="nx-chip" onClick={redo} disabled={saving || histN.redo < 1} title="Ctrl+Shift+Z">ทำซ้ำ</button>
        {dirty > 0 && <><button className="nx-chip crit" onClick={() => void cancelPending()} disabled={saving}>ทิ้งการแก้ทั้งหมด</button><button className="nx-chip nxfp-save" onClick={savePending} disabled={saving} title="Ctrl+S">บันทึก</button></>}
      </span>
    </div>
  );
  function pickCampus(type: string) {
    const def = CAMPUS_PROP_BY_TYPE[type];
    if (unsupported) { toast.error("เบราว์เซอร์นี้เปิดภาพ 3 มิติไม่ได้ จึงวางของจากหน้านี้ไม่ได้"); return; }
    setCamArm(camArm && camArm.move === undefined && camArm.type === type ? null : { type, w: def.w, d: def.d, rotation: 0 }); noteRecent(`c:${type}`);
    setCamSel(null); setSel(null); setDesk(null); setProp(null); scrollTo(stageBox.current);
  }
  /** เริ่มย้ายหรือวางอีกชิ้นจากชิ้นที่เลือก (ใช้ขนาดและมุมที่เห็นอยู่ รวมที่ปรับค้างไว้) */
  /** เลื่อนของวางรอบแคมปัสทีละ 0.5 ม. ตามที่เห็นบนจอ (dx ขวา · dy ลง) — หมุนกล้องแล้วลูกศรยังไปทางเดียวกับที่ตาเห็น */
  /** ล็อกหรือปลดล็อกของวางรอบแคมปัส — ชิ้นที่ล็อกกดเลือกและลากในฉากไม่ได้ แก้ไม่ได้ จนกว่าจะปลดล็อกจากรายการ */
  function lockCampus(p: CampusProp) { const locked = !p.locked; setCampus((list) => list.map((v) => (v.id === p.id ? { ...v, locked } : v))); stageUp(pend.current.cam, p.id, { locked }); }
  function nudgeCampus(p: CampusProp, dx: number, dy: number) { const [x, z] = screenDir(stageRef.current?.yaw() ?? 0, dx, dy); changeCampus(p, { x: p.x + x * CAMPUS_SNAP, z: p.z + z * CAMPUS_SNAP }); }
  function armFromCampus(p: CampusProp, move: boolean) {
    setCamArm({ type: p.type, w: p.w, d: p.d, rotation: p.rotation, h: p.h ?? null, ...(move ? { move: p.id } : {}) }); if (!move) setCamSel(null);
    scrollTo(stageBox.current);
  }
  const propRoom = (p: Prop) => { const i = roomAt(walkRooms[p.b][p.f], [p.x, p.y]); return i < 0 ? "" : buildings[p.b].floors[p.f].rooms[i]?.label ?? ""; };

  const deskRoom = (d: Desk) => { const i = roomAt(walkRooms[d.b][d.f], [d.x, d.y]); return i < 0 ? "" : buildings[d.b].floors[d.f].rooms[i]?.label ?? ""; };

  function saveRoomName() {
    if (!renaming || !floor) return;
    const { index, value } = renaming, room = floor.rooms[index], label = value.trim();
    setRenaming(null);
    if (!room || !label || label === room.label) return;
    const floorId = floor.id;
    setBuildings((bs) => bs.map((bd) => ({ ...bd, floors: bd.floors.map((fl) => (fl.id === floorId ? { ...fl, rooms: fl.rooms.map((r, i) => (i === index ? { ...r, label } : r)) } : fl)) })));
    // รอกด "บันทึก" พร้อมการแก้อื่น — ห้องที่วาดเอง (มี roomId) แก้ที่ FloorRoom · ผังเดิมของอาคาร 115 เก็บเป็นชื่อทับตามลำดับห้อง
    pend.current.rename.set(`${floorId}:${index}`, { floorId, index, roomId: room.roomId, label }); touch();
  }

  const here = (a: PlaceAsset) => { const r = registryFloor(a.location, buildings); return !!r && b !== null && r.b === b && (f === null || r.f === f); };
  const q = query.trim().toLowerCase();
  const match = (a: PlaceAsset) => (!layer || a.categoryCode === layer) && (!q || [a.assetId, a.deviceName, a.brand, a.ip, a.phone, a.netLabel, a.location, a.itemType].some((v) => (v ?? "").toLowerCase().includes(q)));
  const scopePins = pins.filter((p) => (b === null || p.b === b) && (f === null || p.f === f));
  const onRows = (q || dupOnly ? pins : scopePins).filter((p) => match(p.asset) && (!dupOnly || dups.has(p.assetId)));
  const offRows = pickable.filter((a) => !placedIds.has(a.id) && match(a)).map((a) => ({ a, here: here(a) })).sort((x, y) => Number(y.here) - Number(x.here));
  const deskMatch = (d: Desk) => !q || [deskName(d), d.employee?.name, d.employee?.dept, ...(d.employee?.assets.map((a) => a.assetId) ?? [])].some((v) => (v ?? "").toLowerCase().includes(q));
  const deskRows = allDesks.filter((d) => (q || ((b === null || d.b === b) && (f === null || d.f === f))) && deskMatch(d));
  const selDesk = desk !== null ? allDesks.find((d) => d.id === desk) ?? null : null;
  const propMatch = (p: Prop) => !q || [propLabel(p), p.assetId !== null ? linkById.get(p.assetId)?.assetId : "", p.assetId !== null ? linkById.get(p.assetId)?.name : ""].some((v) => (v ?? "").toLowerCase().includes(q));
  const propRows = allProps.filter((p) => (q || ((b === null || p.b === b) && (f === null || p.f === f))) && propMatch(p));
  // แท็บ "บนผัง": หมุด + อุปกรณ์ที่วางเป็นโมเดล (ของวางที่ผูกทะเบียน) — ตัวเลขจึงตรงกับแถบสรุป
  const onList: ({ p: Pin } | { m: Prop })[] = [...(problemOnly ? [] : onRows.map((p) => ({ p }))), ...(dupOnly ? [] : propRows.filter((p) => { const a = p.assetId !== null ? linkById.get(p.assetId) : undefined; return !!a && (!layer || a.categoryCode === layer) && (!problemOnly || isProblem(p)); }).map((m) => ({ m })))];
  const selProp = prop !== null ? allProps.find((p) => p.id === prop) ?? null : null;
  // แท็บของวางที่ระดับแคมปัส: ของวางรอบแคมปัสขึ้นก่อน แล้วตามด้วยของวางในชั้น
  const camRows = level === "campus" ? campus.filter((p) => !q || campusLabel(p).toLowerCase().includes(q)) : [];
  const propList: ({ c: CampusProp } | { f: Prop })[] = [...camRows.map((c) => ({ c })), ...propRows.map((f) => ({ f }))];
  const selCam = level === "campus" && camSel !== null ? campus.find((p) => p.id === camSel) ?? null : null;
  // แท็บ "ของวาง" จัดเป็น หมวด → ชนิด → ชิ้น (prop-list.pure.ts) จำนวนแถวจึงไม่โตตามจำนวนชิ้น ไม่แบ่งหน้า
  const placed = bucketPlaced<(typeof propList)[number]>(propList.map((r) => {
    if ("c" in r) { const d = CAMPUS_PROP_BY_TYPE[r.c.type]; return { type: `c:${r.c.type}`, group: d?.group ?? "build", label: d?.label ?? r.c.type, item: r }; }
    const d = PROP_BY_TYPE[r.f.type]; return { type: `f:${r.f.type}`, group: d?.group ?? "misc", label: d?.label ?? r.f.type, item: r };
  }), [...CAMPUS_GROUPS, ...PROP_GROUPS]);
  const total = tab === "on" ? onList.length : tab === "off" ? offRows.length : tab === "desk" ? deskRows.length : propList.length, pages = tab === "prop" ? 1 : Math.max(1, Math.ceil(total / PER_PAGE)), pg = Math.min(page, pages);
  const selPin = sel !== null ? pins.find((p) => p.id === sel) ?? null : null;
  /** ไอคอนของของวาง = ภาพย่อของชนิดนั้นในคลัง (ยังวาดไม่เสร็จ = สัญลักษณ์เดิม) · big = แถวชนิด */
  const propIcon = (row: { c: CampusProp } | { f: Prop }, big = false) => {
    const cls = big ? "nxfp-th md" : "nxfp-th sm";
    if ("c" in row) { const d = CAMPUS_PROP_BY_TYPE[row.c.type], src = d?.furniture ? thumbs[d.furniture] : camThumbs[row.c.type]; return src ? <img className={cls} src={src} alt="" /> : <CampusGlyph />; }
    return thumbs[row.f.type] ? <img className={cls} src={thumbs[row.f.type]} alt="" /> : <i className={cls} aria-hidden="true" />;
  };
  /** แถวของของวางหนึ่งชิ้น · sub = อยู่ใต้แถวชนิด (ย่อหน้า บรรทัดแรกเป็นตำแหน่งแทนชื่อชนิดที่ซ้ำ) */
  const propRowEl = (row: { c: CampusProp } | { f: Prop }, sub: boolean) => {
    if ("c" in row) { const c = row.c, where = `${Math.abs(c.x)} ม. ทาง${c.x >= 0 ? "ตะวันออก" : "ตะวันตก"} · ${Math.abs(c.z)} ม. ทาง${c.z <= 0 ? "เหนือ" : "ใต้"} ของ 115`, size = CAMPUS_PROP_BY_TYPE[c.type]?.size !== "none" ? campusSize(c) : ""; return (
      <button key={`c${c.id}`} className={sub ? "nxfp-dev sub" : "nxfp-dev"} aria-pressed={camSel === c.id} onClick={() => { setCamSel(c.id); setSel(null); setDesk(null); setProp(null); scrollTo(stageBox.current); }}>
        {propIcon(row)}
        <span className="min-w-0"><b className="nxfp-el">{sub ? where : `${campusLabel(c)}${size ? ` · ${size}` : ""}`}</b><span className="s nxfp-el">{sub ? size || campusLabel(c) : where}</span></span>
        {c.locked && <span className="go"><Lock size={15} aria-label="ล็อกอยู่" /></span>}
      </button>
    ); }
    const p = row.f, linked = p.assetId !== null ? linkById.get(p.assetId) : undefined, at2 = level === "floor" && !q ? "" : `${shortBuilding(buildings[p.b])} · ${shortFloor(buildings[p.b].floors[p.f].name)}`;
    const detail = [linked ? linked.assetId : "", propRoom(p), p.scale !== 1 ? `${Math.round(p.scale * 100)}%` : ""].filter(Boolean).join(" · ");
    return (
      <button key={p.id} className={sub ? "nxfp-dev sub" : "nxfp-dev"} aria-pressed={prop === p.id} onClick={() => { if (p.b !== b || p.f !== f) go(p.b, p.f); setProp(p.id); setFly({ x: p.x, y: p.y }); setSel(null); setDesk(null); setArm(null); scrollTo(stageBox.current); }}>
        {propIcon(row)}
        <span className="min-w-0"><b className="nxfp-el">{sub ? detail || at2 || propLabel(p) : propLabel(p)}</b><span className="s nxfp-el">{sub ? (detail ? at2 : "") || "ของวาง" : detail || "ของวาง"}</span></span>
        <span className="go">{p.locked && <Lock size={15} aria-label="ล็อกอยู่" />}{sub || !at2 ? "" : ` ${at2}`}</span>
      </button>
    );
  };
  // เต็มจอ: บอกฉากว่าขอบไหนถูกแผงบัง (บน ขวา ล่าง ซ้าย) ป้ายชื่ออาคารและแถบปุ่มของชิ้นจึงไม่จมใต้แผง · จอแคบแผงเป็นแผ่นล่าง ไม่เปิดเองตอนเลือกชิ้น
  const wideHud = () => typeof window !== "undefined" && window.matchMedia("(min-width: 1000px)").matches;
  const pendShown = dirty > 0 || saving || (edit && histN.redo > 0);
  useEffect(() => {
    const el = rootRef.current?.querySelector<HTMLElement>(".nxfb-view"); if (!el) return;
    const wide = wideHud();
    el.dataset.safe = hud ? [hudShow.tools ? (pendShown ? 200 : 132) : 70, hudShow.list && wide ? 404 : 0, edit ? 290 : 76, hudShow.stats && !edit && wide ? 280 : 0].join(",") : "0,0,0,0";
  }, [hud, hudShow, edit, pendShown, unsupported]); // eslint-disable-line react-hooks/exhaustive-deps
  // แผงขวา: เลือกอะไรใหม่ = เปิดแท็บรายละเอียด · ไม่มีอะไรให้ดูแล้ว = กลับไปรายการ
  const hasSel = !!(selPin || selDesk || selProp || selCam) || (level === "campus" && canAct);
  const selKey = `${selPin?.id ?? ""}|${selDesk?.id ?? ""}|${selProp?.id ?? ""}|${selCam?.id ?? ""}|${partSel ?? ""}|${bldSel ?? ""}`;
  useEffect(() => { if (selKey !== "|||||") setDock("sel"); }, [selKey]);
  useEffect(() => { if (!hasSel) setDock((d) => (d === "sel" ? "list" : d)); }, [hasSel]);
  const armed = arm !== null ? pickable.find((a) => a.id === arm) ?? null : null;
  // เต็มจอ: ทุกแผงอยู่กับที่บนจอแล้ว ไม่ต้องเลื่อนหน้า
  const scrollTo = (el: HTMLElement | null) => { if (!hud) el?.scrollIntoView({ block: "nearest", behavior: "smooth" }); };

  function pickOff(a: PlaceAsset) {
    if (!canAct) return;
    if (unsupported) { toast.error("เบราว์เซอร์นี้เปิดภาพ 3 มิติไม่ได้ จึงปักหมุดจากหน้านี้ไม่ได้"); return; }
    const r = registryFloor(a.location, buildings);
    if (level === "floor") { setTop(true); setDeskArm(null); setArm(arm === a.id ? null : a.id); setRename(false); scrollTo(stageBox.current); }
    else if (r && r.f >= 0) { go(r.b, r.f); setTop(true); setArm(a.id); scrollTo(stageBox.current); }
    else toast.message("เลือกชั้นที่จะปักหมุดก่อน");
  }

  // คีย์ลัดของของวาง: R หมุน · ลูกศรเลื่อนทีละช่อง · Delete เอาออก (ไม่ทำงานตอนพิมพ์ในช่องกรอก)
  useEffect(() => {
    if (!canAct || (!selProp && !propArm)) return;
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select, [role='dialog']")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "r" || e.key === "R") { if (propArm) setPropArm({ ...propArm, rotation: (propArm.rotation + (e.shiftKey ? -PROP_ROT_STEP : PROP_ROT_STEP) + 360) % 360 }); else if (selProp) rotateProp(selProp, selProp.rotation + (e.shiftKey ? -PROP_ROT_STEP : PROP_ROT_STEP)); }
      else if (selProp && !propArm && e.key.startsWith("Arrow")) { e.preventDefault(); nudgeProp(selProp, e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0, e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0); }
      else if (selProp && !propArm && e.key === "Delete") void removeProp(selProp);
      else if (selProp && !propArm && (e.key === "l" || e.key === "L")) lockProp(selProp);
    };
    document.addEventListener("keydown", key); return () => document.removeEventListener("keydown", key);
  });

  // คีย์ลัดของโหมดแก้ไข: Ctrl+Z เลิกทำ · Ctrl+Shift+Z หรือ Ctrl+Y ทำซ้ำ · Ctrl+S บันทึก · Esc เลิกเลือกชิ้น (ถ้ากำลังวางอยู่ Esc เลิกวางก่อน — effect ด้านบน)
  useEffect(() => {
    if (!canAct || editing) return;
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select, [role='dialog']")) return;
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (mod && k === "y") { e.preventDefault(); redo(); }
      else if (mod && k === "s") { e.preventDefault(); savePending(); }
      else if (e.key === "Escape" && !arm && !rename && deskArm === null && !propArm && !openArm && !camArm) { setCamSel(null); setProp(null); setDesk(null); setSel(null); setOpenSel(null); setBldSel(null); setPartSel(null); }
    };
    document.addEventListener("keydown", key); return () => document.removeEventListener("keydown", key);
  });

  // คีย์ลัดของของวางระดับแคมปัส: R หมุน 15° (Shift+R หมุนกลับ) · ลูกศรเลื่อนทีละ 0.5 ม. (ขึ้น = เหนือ) · Delete เอาออก
  useEffect(() => {
    if (!canAct || level !== "campus" || (!selCam && !camArm)) return;
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select, [role='dialog']")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const turn = (e.shiftKey ? -1 : 1) * CAMPUS_ROT_STEP;
      if (e.key === "r" || e.key === "R") { if (camArm) setCamArm({ ...camArm, rotation: (camArm.rotation + turn + 360) % 360 }); else if (selCam) changeCampus(selCam, { rotation: selCam.rotation + turn }); }
      else if (selCam && !camArm && e.key.startsWith("Arrow")) { e.preventDefault(); nudgeCampus(selCam, e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0, e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0); }
      else if (selCam && !camArm && e.key === "Delete") void removeCampus(selCam);
      else if (selCam && !camArm && (e.key === "l" || e.key === "L")) lockCampus(selCam);
    };
    document.addEventListener("keydown", key); return () => document.removeEventListener("keydown", key);
  });

  const selOpen = openSel && !openArm ? usedOpen[openSel.ri]?.[openSel.i] ?? null : null;
  // คีย์ลัดของประตู/หน้าต่างที่เลือก: ← → เลื่อนตามผนังทีละ 25 ซม. · Delete เอาออก
  useEffect(() => {
    if (!canAct || !selOpen || b === null || f === null) return;
    const r = walkRooms[b][f][openSel!.ri], len = selOpen.side === "n" || selOpen.side === "s" ? r.w * (building?.buildingW || PLATE_W) : r.h * (building?.buildingH || PLATE_D);
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select, [role='dialog']")) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); editOpening((o) => { o.pos += ((e.key === "ArrowLeft" ? -1 : 1) * 0.25) / len; }); }
      else if (e.key === "Delete") removeOpening();
    };
    document.addEventListener("keydown", key); return () => document.removeEventListener("keydown", key);
  });

  if (editing) return <NxFloorEditor buildings={propBuildings} initialSiteId={building?.siteId} initialFloorId={floor?.id} onClose={() => setEditing(false)} />;

  const crumbs: { label: string; go: () => void }[] = [{ label: "แคมปัส", go: () => go(null, null) }];
  if (building) crumbs.push({ label: building.name, go: () => go(b, null) });
  if (floor) crumbs.push({ label: floor.name, go: () => {} });
  const scopeLabel = q ? "ผลค้นหาทั้งแคมปัส" : dupOnly ? "หมุดซ้ำทั้งแคมปัส" : level === "campus" ? "ทั้งแคมปัส" : level === "building" ? building!.name : shortFloor(floor!.name);
  const emptyBuilding = buildings.some((x) => x.floors.length === 0);

  return (
    <div className={`nxfp nxfb nx-enter${level === "campus" && !unsupported && !emptyBuilding ? " at-campus" : ""}${edit ? " ed" : ""}${dirty > 0 || saving || (edit && histN.redo > 0) ? " has-pend" : ""}${present !== null ? " present" : ""}${hud ? ` hud${hudShow.stats ? " h-stats" : ""}${hudShow.tools ? " h-tools" : ""}${hudShow.list ? " h-list" : ""}` : ""}`} ref={rootRef}>
      <div className="nxfp-head">
        <nav className="nxfp-path" aria-label="ตำแหน่งที่กำลังดู">
          {crumbs.map((c, i) => (
            <span key={i} className="contents">
              {i > 0 && <i aria-hidden="true">›</i>}
              <button className="nxfp-crumb" aria-current={i === crumbs.length - 1 ? "page" : undefined} onClick={c.go}>{c.label}</button>
            </span>
          ))}
        </nav>
        {canEdit && (
          <div className="nxfp-acts">
            {edit ? <>
              <div className="nx-seg" role="group" aria-label="ส่วนที่แก้ไข">
                <button aria-pressed={level === "campus"} title="ของวางรอบแคมปัสและตำแหน่งอาคาร" onClick={() => go(null, null)}>นอกอาคาร</button>
                <button aria-pressed={level !== "campus"} title="หมุด โต๊ะ ของวาง ประตูและหน้าต่างในชั้น" onClick={() => { if (level === "campus") editInside(); }}>ในอาคาร</button>
              </div>
              <button className="nx-chip" onClick={exitEdit}>{dirty > 0 ? "บันทึกและออกจากโหมดแก้ไข" : "ออกจากโหมดแก้ไข"}</button>
            </> : <button className="nxfp-btn" title="วาง ย้าย หรือเอาของออกจากผัง แล้วกดบันทึกทีเดียว" onClick={enterEdit}>โหมดแก้ไข</button>}
          </div>
        )}
      </div>

      <div className="nxfp-cov" role="group" aria-label="อุปกรณ์ที่วางบนผังแล้ว แยกตามประเภท — กดเพื่อกรอง">
        <span className="sum"><b>{cov.placed}</b> จาก {cov.total} เครื่อง วางบนผังแล้ว</span>
        <span className="nxfp-meter" role="img" aria-label={`วางบนผังแล้ว ${cov.placed} จาก ${cov.total} เครื่อง`}><i style={{ width: `${cov.total ? (cov.placed / cov.total) * 100 : 0}%` }} /></span>
        {cov.rows.map((r) => (
          <button key={r.code} aria-pressed={layer === r.code} title={`กดเพื่อดูเฉพาะ ${styleOf(r.code).label}`} onClick={() => { setLayer(layer === r.code ? null : r.code); setPage(1); }}>
            <Glyph code={r.code} /><span className="nxfp-el">{styleOf(r.code).label}</span><b>{r.placed}</b><small>/ {r.total}</small>
          </button>
        ))}
        {dups.size > 0 && (
          <button className="warn" aria-pressed={dupOnly} title="อุปกรณ์เดียวกันถูกปักมากกว่าหนึ่งจุด" onClick={() => { setDupOnly(!dupOnly); setTab("on"); setPage(1); }}>
            <span className="nxfp-el">หมุดซ้ำ ต้องตรวจ</span><b>{dups.size}</b><small>เครื่อง</small>
          </button>
        )}
      </div>

      <div className="nxfp-lay">
        <div className="nxfp-pick">
          <label>อาคาร
            <Select aria-label="อาคาร" value={b ?? ""} onChange={(e) => go(e.target.value === "" ? null : Number(e.target.value), null)}>
              <option value="">ทั้งแคมปัส</option>
              {buildings.map((x, i) => <option key={x.siteId} value={i}>{x.name}{x.floors.length ? "" : " (ยังไม่มีชั้น)"}</option>)}
            </Select>
          </label>
          {building && (
            <label>ชั้น
              <Select aria-label="ชั้น" value={f ?? ""} onChange={(e) => go(b, e.target.value === "" ? null : Number(e.target.value))}>
                <option value="">ทั้งอาคาร</option>
                {building.floors.map((x, i) => <option key={x.id} value={i}>{x.name}</option>)}
              </Select>
            </label>
          )}
        </div>

        <section className="nxfp-stage" aria-label="ผังอาคาร 3 มิติ" ref={stageBox}>
          <div className="nxfp-tb">
            <div className="nxfp-tbl">
              {level === "campus" && <span className="ttl">{buildings.length} อาคาร · {canAct ? "กดของวางหรืออาคารเพื่อเลือก" : "กดอาคารเพื่อเข้าไปดู"}</span>}
              {level === "building" && (
                <div className="nx-seg" role="group" aria-label="การจัดชั้น">
                  <button aria-pressed={arr === "open"} onClick={() => setArr("open")}>กางชั้น</button>
                  <button aria-pressed={arr === "stack"} onClick={() => setArr("stack")}>ซ้อนชั้น</button>
                  <button aria-pressed={arr === "flat"} title="ทุกชั้นวางเรียงข้างกันบนพื้นเดียว เห็นทุกชั้นพร้อมกัน" onClick={() => setArr("flat")}>เรียงระนาบเดียว</button>
                  <button aria-pressed={arr === "shell"} title="ทั้งอาคารพร้อมผิวนอก" onClick={() => setArr("shell")}>ทั้งอาคาร</button>
                </div>
              )}
              {level === "floor" && (
                <div className="nx-seg" role="group" aria-label="มุมกล้อง">
                  <button aria-pressed={!top} onClick={() => setTop(false)}>มุมเอียง</button>
                  <button aria-pressed={top} onClick={() => setTop(true)}>มองจากบน</button>
                </div>
              )}
              {level === "floor" && (
                <Select aria-label="ความสูงของผนัง" value={walls} onChange={(e) => setWalls(e.target.value as typeof walls)}>
                  <option value="none">พื้นอย่างเดียว</option><option value="half">ผนังครึ่ง</option><option value="full">ผนังเต็ม</option><option value="shell">ทั้งอาคาร</option>
                </Select>
              )}
              <button className="nxfp-ic txt" aria-pressed={labels} onClick={() => setLabels(!labels)}>ป้ายชื่อ</button>
              {(problemCount > 0 || problemOnly) && (
                <button className="nxfp-ic txt nxfp-prob" aria-pressed={problemOnly} title="แสดงเฉพาะเครื่องที่มีใบซ่อมเปิดอยู่ ส่งซ่อม ประกันใกล้หมด หรือเลิกใช้แล้ว" onClick={() => { const on = !problemOnly; setProblemOnly(on); if (on) { setTab("on"); setPage(1); } }}><i aria-hidden="true" />มีปัญหา <b>{problemCount}</b></button>
              )}
              {/* ปุ่มที่ใช้ไม่บ่อย (หมุนอัตโนมัติ เวลาจริง ไฟ Wi-Fi แสงและอากาศ คุณภาพ บันทึกภาพ) อยู่ในเมนูนี้ — แถบเครื่องมือจึงเหลือแถวเดียวทุกระดับ */}
              <button className="nxfp-ic txt nxfp-vbtn" aria-expanded={viewMenu} aria-haspopup="true" onClick={() => setViewMenu(!viewMenu)}>มุมมอง <ChevronDown size={16} aria-hidden="true" /></button>
            </div>
            <div className="nxfp-tools">
              <button className="nxfp-ic" aria-label="ซูมออก" onClick={() => stageRef.current?.zoomBy(0.77)}>−</button>
              <button className="nxfp-ic" aria-label="ซูมเข้า" onClick={() => stageRef.current?.zoomBy(1.3)}>+</button>
              <button className="nxfp-ic" aria-label="รีเซ็ตมุมมอง" title="รีเซ็ตมุมมอง" onClick={() => stageRef.current?.resetView()}><RotateCcw size={17} aria-hidden="true" /></button>
              {!unsupported && !canAct && presentOrder.length > 0 && <button className="nxfp-ic txt nxfp-fs" title="นำเสนอเต็มจอ: หมุนรอบทีละอาคาร อาคารละ 20 วินาที ซ่อนแผง รถ และคน · กด Esc เพื่อออก" onClick={startPresent}><Presentation size={16} aria-hidden="true" /> นำเสนอ</button>}
              {!unsupported && <button className="nxfp-ic txt nxfp-fs" aria-pressed={hud} title="มุมมองเต็มจอ (กด F) · ในเต็มจอกด H เพื่อซ่อนหรือแสดงแผงทั้งหมด" onClick={toggleHud}><Maximize size={16} aria-hidden="true" /> เต็มจอ</button>}
            </div>
          </div>
          {pendBar}
          {building && building.floors.length === 0 && (
            <div className="nxfp-note"><span>{building.name} ยังไม่มีชั้นในระบบ</span>{canEdit && <button className="nx-chip" onClick={() => setEditing(true)}>เพิ่มชั้นและวาดผัง</button>}</div>
          )}
          {floor && floor.rooms.length === 0 && !armed && deskArm === null && (
            <div className="nxfp-note"><span>ชั้นนี้ยังไม่มีผังห้อง — ปักหมุดได้เลย หรือวาดห้องก่อน</span>{canEdit && <button className="nx-chip" onClick={() => setEditing(true)}>วาดผังชั้นนี้</button>}</div>
          )}
          {unsupported ? (
            <div className="nxfp-none">เบราว์เซอร์นี้เปิดภาพ 3 มิติไม่ได้ — เลือกอาคารและชั้นจากตัวเลือกด้านบน แล้วดูอุปกรณ์จากรายการ</div>
          ) : (
            <FloorStage ref={stageRef} sceneDark={bench ? bench.night : night} lights={bench ? bench.night : lightsOn} detail={bench ? true : quality !== "0.75"} hiddenParts={hidden} hideKinds={present !== null ? presentHide : hideKinds} showcase={bench?.orbit ? 0 : present} showFps={showFps} atmos={bench ? { ...atmos, weather: bench.rain ? "rain" : "clear" } : atmos} ultra={ultraOn ? sceneTier : 0} pixelCap={ultraOn ? (sceneTier === 4 ? 2 : 1.5) : ultraMode ? 2 : Number(quality)} onUltra={onUltra} onUltraSlow={bench ? () => {} : ultraSlow} buildings={sceneBuildings} pins={scenePins} desks={sceneDesks} props={sceneProps} tours={sceneLive.tours} campusProps={sceneCampus} selectedProp={selProp && !propArm ? selProp.id : null} view={sceneView} label="ผังอาคาร 3 มิติ — ใช้ปุ่มชั้นและรายการอุปกรณ์เพื่อนำทางด้วยคีย์บอร์ด"
              events={{ onCampusPlace: placeCampus, onPropMove: (id, x, y) => { const p = allProps.find((v) => v.id === id); if (p) { patchProps(floorIdOfProp(p), (ps) => ps.map((v) => (v.id === id ? { ...v, x, y } : v))); stageUp(pend.current.prop, id, { x, y }); } },
                onDeskMove: (id, x, y) => { const floorId = floorIdOfDesk(id); if (floorId !== null) { patchDesks(floorId, (ds) => ds.map((v) => (v.id === id ? { ...v, x, y } : v))); stageUp(pend.current.desk, id, { x, y }); } },
                onCampusMove: (id, x, z) => { const p = campus.find((v) => v.id === id); if (p) changeCampus(p, { x, z }); }, onPartPick: (part) => { setPartSel(part); setCamSel(null); setBldSel(null); scrollTo(sideBox.current); }, onBuildingPick: (nb) => { setPartSel(null); setBldSel(nb); setCamSel(null); scrollTo(sideBox.current); }, onCampusProp: (id) => { setCamSel(id); if (id !== null && hud && wideHud()) setHudShow((v) => (v.list ? v : { ...v, list: true })); if (id !== null) { setPartSel(null); setBldSel(null); setSel(null); setDesk(null); setProp(null); setOpenSel(null); } },
                onBuilding: (nb) => go(nb, null), onFloor: (nb, nf) => go(nb, nf), onPlace: (x, y) => (propArm ? placeProp(x, y) : deskArm !== null ? placeDesk(x, y) : place(x, y)), onMove: move, onDesk: (id) => { setDesk(id); setSel(null); setProp(null); setTab("desk"); setPage(1); },
                onProp: (id) => { setProp(id); setOpenSel(null); if (id !== null && hud && wideHud()) setHudShow((v) => (v.list ? v : { ...v, list: true })); if (id !== null) { setSel(null); setDesk(null); } },
                onOpening: placeOpening, onOpeningPick: (ri, i) => { setOpenSel({ ri, i }); setSel(null); setDesk(null); setProp(null); } }} onUnsupported={() => setUnsupported(true)}
              extra={<>
                {present !== null && buildings[present] && (() => {
                  // อุปกรณ์บนผัง = หมุด + ของวางที่ผูกทะเบียน (นับไม่ซ้ำเครื่อง — แบบเดียวกับตัวนับ "วางบนผังแล้ว" ด้านบน)
                  const x = buildings[present], n = new Set(x.floors.flatMap((fl) => [...fl.placements.map((p) => p.assetId), ...fl.props.flatMap((p) => p.assetId ?? [])])).size;
                  return <>
                    <div className="nxfp-pres" aria-live="polite">
                      <small>ผังอาคาร 3 มิติ</small>
                      <strong>{x.code === "HOSPITAL" ? "โรงพยาบาล" : x.name}</strong>
                      <span>{x.floors.length} ชั้น · อุปกรณ์บนผัง {n} เครื่อง</span>
                      {presentOrder.length > 1 && <div className="dots" aria-hidden="true">{presentOrder.map((i) => <i key={i} className={i === present ? "on" : undefined} />)}</div>}
                    </div>
                    <button type="button" className="nxfp-pres-x" data-ui="" onClick={endPresent}>ออก (Esc)</button>
                  </>;
                })()}
                {viewMenu && (
                  <div className="nxfp-vmenu" data-ui="" role="group" aria-label="ตัวเลือกมุมมอง">
                    <button className="row" role="switch" aria-checked={spin} onClick={() => setSpin(!spin)}>หมุนอัตโนมัติ<i className="sw" aria-hidden="true" /></button>
                    <button className="row" role="switch" aria-checked={clock} title="ฉากเป็นกลางวันหรือกลางคืนตามเวลาจริง (กลางคืน 18:30–06:00) · ปิด = ตามโหมดสีของแอป" onClick={() => { const v = !clock; setClock(v); try { localStorage.setItem("nxfp-clock", v ? "1" : "0"); } catch { /* ไม่มีที่เก็บ */ } }}>แสงตามเวลาจริง<i className="sw" aria-hidden="true" /></button>
                    {level !== "campus" && <button className="row" role="switch" aria-checked={wifi} title="วงรัศมีสัญญาณโดยประมาณ 8 เมตรรอบ Access Point ที่ปักไว้ (ไม่ได้วัดจริง)" onClick={() => setWifi(!wifi)}>รัศมี Wi-Fi<i className="sw" aria-hidden="true" /></button>}
                    <button className="row" role="switch" aria-checked={pan} title="ลากเพื่อเลื่อนผังซ้าย ขวา ขึ้น ลง แทนการหมุน (หรือกด Shift ค้างแล้วลาก)" onClick={() => setPan(!pan)}>เลื่อนผังด้วยการลาก<i className="sw" aria-hidden="true" /></button>
                    <hr />
                    <p className="sec">แสดงในฉาก</p>
                    {HIDE_ROWS.map(([k, label, tip]) => <button key={k} className="row" role="switch" aria-checked={!hideKinds.includes(k)} title={tip} onClick={() => toggleHide(k)}>{label}<i className="sw" aria-hidden="true" /></button>)}
                    <hr />
                    {level !== "campus" && <button className="row" title="อัตโนมัติ = เปิดในเวลาทำการ 08:00–18:00 · เห็นผลตอนฉากเป็นกลางคืน" onClick={() => setLightMode(lightMode === "auto" ? "on" : lightMode === "on" ? "off" : "auto")}>ไฟในอาคาร<span className="val">{lightMode === "auto" ? "อัตโนมัติ" : lightMode === "on" ? "เปิด" : "ปิด"}</span></button>}
                    <button className="row" onClick={() => { setDock("atm"); setViewMenu(false); if (hud) setHudShow((v) => (v.list ? v : { ...v, list: true })); scrollTo(sideBox.current); }}>แสงและอากาศ<span className="val">ปรับ</span></button>
                    <div className="nxfp-q">
                      <span id="nxfp-q-l">คุณภาพภาพ</span>
                      <div className="opts" role="group" aria-labelledby="nxfp-q-l">
                        {QUALITY_ROWS.map(([v, label]) => <button key={v} type="button" aria-pressed={quality === v} onClick={() => (v === "ultra" || v === "extreme" ? (quality !== v ? askUltra(v) : ultraTier < MODE_TIER[v] && pickQuality(v)) : pickQuality(v))}>{label}</button>)}
                      </div>
                      <span className="note" aria-live="polite">{qualityNote}</span>
                    </div>
                    <button className="row" role="switch" aria-checked={showFps} title="จำนวนภาพต่อวินาทีที่เครื่องนี้วาดได้ — จุดเขียว ≥50 · ส้ม 30–49 · แดง ต่ำกว่า 30" onClick={toggleFps}>แสดง FPS<i className="sw" aria-hidden="true" /></button>
                    <button className="row" title="บันทึกมุมที่ดูอยู่เป็นไฟล์ภาพ" onClick={() => { setViewMenu(false); saveImage(); }}>บันทึกภาพ<span className="val">PNG</span></button>
                    <div className="nxfp-q">
                      <span id="nxfp-ph-l">ถ่ายภาพสวย</span>
                      <div className="opts two" role="group" aria-labelledby="nxfp-ph-l">
                        <button type="button" disabled={shooting} onClick={() => void savePhoto("screen")}>ขนาดจอ</button>
                        <button type="button" disabled={shooting} onClick={() => void savePhoto("4k")}>4K</button>
                      </div>
                      <span className="note">ภาพนิ่งคุณภาพสูงสุด (ลายผิว เงาละเอียด แสงท้องฟ้า) ไม่มีป้ายชื่อ · ใช้เวลาไม่กี่วินาที</span>
                    </div>
                  </div>
                )}
                {/* ข้อความตอนกำลังวาง: ลอยทับขอบบนของฉาก ไม่ดันแถบคลังให้เลื่อนหนีเคอร์เซอร์ */}
                <div className="nxfp-arms" data-ui="">
                  {paint && level === "floor" && (
                    <div className="nxfp-note"><span>เลือกลายพื้นหรือสีผนังจากแถบด้านล่าง แล้วกดชื่อห้องที่มีเส้นประเพื่อใช้กับห้องนั้น</span><button className="nx-chip" onClick={() => setPaint(false)}>เสร็จ</button></div>
                  )}
              {queue && level === "floor" && (queue.i < queue.ids.length ? (() => {
                const a = pickable.find((x) => x.id === queue.ids[queue.i]); if (!a) return null;
                return (
                  <div className="nxfp-note nxfp-qcard" role="status">
                    <div className="h"><Glyph code={a.categoryCode} /><span className="min-w-0"><b className="nxfp-el">{a.assetId} · {styleOf(a.categoryCode).label}</b><small className="nxfp-el">{line2(a, true)}</small></span><em>เครื่องที่ {queue.i + 1} จาก {queue.ids.length}</em></div>
                    <div className="bar" aria-hidden="true"><i style={{ width: `${(queue.i / queue.ids.length) * 100}%` }} /></div>
                    <div className="a"><span>กดจุดบนพื้นเพื่อวาง</span><span className="b"><button className="nx-chip" onClick={() => nextInQueue(false)}>ข้ามเครื่องนี้</button><button className="nx-chip" onClick={() => { setQueue(null); setArm(null); }}>หยุด</button></span></div>
                  </div>
                );
              })() : (
                <div className="nxfp-note nxfp-qcard done" role="status"><span>วางครบ <b>{queue.placed} เครื่อง</b>แล้ว — ยังไม่ได้บันทึก กด “บันทึก” เมื่อพร้อม · ย้อนทีละเครื่องได้ด้วย “ย้อน 1 ขั้น”</span><button className="nx-chip" onClick={() => setQueue(null)}>ปิด</button></div>
              ))}
              {armed && level === "floor" && !queue && (
                <div className="nxfp-note"><span>กดบนพื้นชั้นตรงจุดที่ติดตั้ง <b>{assetName(armed)}</b> ({armed.assetId})</span><button className="nx-chip" onClick={() => setArm(null)}>ยกเลิก</button></div>
              )}
              {deskArm !== null && level === "floor" && (
                <div className="nxfp-note"><span>{deskArm === "new" ? "กดบนพื้นชั้นตรงจุดที่จะวางโต๊ะ" : "กดบนพื้นชั้นตรงจุดใหม่ของโต๊ะ"}</span><button className="nx-chip" onClick={() => setDeskArm(null)}>ยกเลิก</button></div>
              )}
              {openArm && level === "floor" && (
                <div className="nxfp-note">
                  <span>{openArm.move ? "ชี้ผนังใหม่ของ" : "ชี้ผนังของห้องแล้วกดเพื่อวาง"} <b>{OPENING_BY_TYPE[openArm.type]?.label}</b>{openArm.move ? "" : " · วางซ้ำได้หลายบาน"}</span>
                  <button className="nx-chip" onClick={() => setOpenArm(null)}>{openArm.move ? "ยกเลิก" : "เลิกวาง"}</button>
                </div>
              )}
              {propArm && level === "floor" && (
                <div className="nxfp-note">
                  <span>{propArm.move !== undefined ? "กดบนพื้นชั้นตรงจุดใหม่ของ" : "กดบนพื้นชั้นเพื่อวาง"} <b>{propLabel(propArm)}</b>{propArm.move === undefined ? " — วางแล้วเลิกวางเอง (กด Shift ค้างตอนคลิกเพื่อวางต่อ) · Esc ยกเลิก" : " · Esc ยกเลิก"}</span>
                  <button className="nx-chip" onClick={() => setPropArm({ ...propArm, rotation: (propArm.rotation + PROP_ROT_STEP) % 360 })}>หมุน {PROP_ROT_STEP}°</button>
                  <button className="nx-chip" onClick={() => { if (propArm.move !== undefined) setProp(propArm.move); setPropArm(null); }}>{propArm.move !== undefined ? "ยกเลิก" : "เลิกวาง"}</button>
                </div>
              )}
              {camArm && level === "campus" && (
                <div className="nxfp-note">
                  <span>{camArm.move !== undefined ? "กดบนพื้นแคมปัสตรงจุดใหม่ของ" : "กดบนพื้นแคมปัสเพื่อวาง"} <b>{campusLabel(camArm)}</b>{camArm.move === undefined ? " — วางแล้วเลิกวางเอง (กด Shift ค้างตอนคลิกเพื่อวางต่อ) · Esc ยกเลิก" : " · Esc ยกเลิก"}</span>
                  {camArm.move === undefined && (() => {
                // ตั้งขนาดได้ตั้งแต่ก่อนวาง (ผู้ใช้สั่ง 2569-10-13) — ค่าผ่าน normalizeCampusProp เหมือนตอนบันทึก
                const def = CAMPUS_PROP_BY_TYPE[camArm.type];
                const step = (k: "w" | "d" | "h", dv: number) => { const n = normalizeCampusProp({ type: camArm.type, x: 0, z: 0, rotation: 0, w: camArm.w, d: camArm.d, h: camArm.h ?? null, [k]: (k === "h" ? camArm.h ?? def.h : camArm[k]) + dv }); if (n) setCamArm({ ...camArm, w: n.w, d: n.d, h: n.h ?? null }); };
                const ctl = (label: string, k: "w" | "d" | "h", dv: number, val: string) => (
                  <span className="nxfp-armsz" key={k}>{label} {val} ม.<button className="nxfp-ic" aria-label={`${label} ลดลง`} onClick={() => step(k, -dv)}>−</button><button className="nxfp-ic" aria-label={`${label} เพิ่มขึ้น`} onClick={() => step(k, dv)}>+</button></span>
                );
                return <>{(def.size === "len" || def.size === "area") && ctl(def.size === "len" ? "ยาว" : "กว้าง", "w", 1, String(camArm.w))}{def.size === "area" && ctl("ลึก", "d", 1, String(camArm.d))}{def.size === "dep" && ctl("หน้ากว้าง", "d", 1, String(camArm.d))}{def.tall && ctl("สูง", "h", 0.2, (camArm.h ?? def.h).toFixed(1))}</>;
              })()}
              <button className="nx-chip" onClick={() => setCamArm({ ...camArm, rotation: (camArm.rotation + CAMPUS_ROT_STEP) % 360 })}>หมุน 15°</button>
                  <button className="nx-chip" onClick={() => { if (camArm.move !== undefined) setCamSel(camArm.move); setCamArm(null); }}>{camArm.move !== undefined ? "ยกเลิก" : "เลิกวาง"}</button>
                </div>
              )}
              {rename && level === "floor" && (
                <div className="nxfp-note"><span>กดชื่อห้องที่มีเส้นประเพื่อแก้ชื่อ · Enter บันทึก · Esc ยกเลิก</span><button className="nx-chip" onClick={() => { setRename(false); setRenaming(null); }}>เสร็จ</button></div>
              )}
                </div>
                {building && building.floors.length > 0 && (
                  <div className="nxfb-lift" role="group" aria-label="เลือกชั้น">
                    <button className="all" aria-current={f === null} aria-label="ดูทั้งอาคาร" onClick={() => go(b, null)}>ตึก</button>
                    {building.floors.map((x, i) => ({ x, i })).reverse().map(({ x, i }) => (
                      <button key={x.id} aria-current={f === i} aria-label={`${x.name} — ${x.placements.length} หมุด`} title={`${x.name} · ${x.placements.length} หมุด`} onClick={() => go(b, i)}>
                        {x.floorNo}{x.placements.length > 0 && <i aria-hidden="true" />}
                      </button>
                    ))}
                  </div>
                )}
                <p className="nxfb-hint">{pan ? "ลากเพื่อเลื่อนผัง" : "ลากเพื่อหมุน · Shift+ลาก หรือคลิกขวาลากเพื่อเลื่อน"} · เลื่อนล้อเพื่อซูม{fsEl && level === "campus" ? " · W A S D เดิน · Space บินขึ้น · Ctrl ดิ่งลง · Shift เร็วขึ้น" : ""} · เส้นสาย จุดวิ่ง และการเดินของคนเป็นภาพประกอบ</p>
              </>}>
              {level === "campus" && <>
                {buildings.map((x, i) => x.floors.length > 0 && (
                  <button key={x.siteId} className="nxfb-tag" data-at={`${i}|${x.floors.length - 1}|0|3.2|0`} data-an="-50%, -100%" onClick={() => go(i, null)}>
                    {x.code === "HOSPITAL" ? "โรงพยาบาล" : x.name}<small>{x.floors.length} ชั้น · {x.floors.reduce((n, fl) => n + fl.placements.length, 0)} หมุด</small>
                  </button>
                ))}
                {labels && !narrow && sceneBuildings.some((x) => x.skin) && CAMPUS_LABELS.map((l) => <span key={l.text} className="nxfb-flab" data-at={`w|${l.at.join("|")}`} data-an="-50%, -50%" data-fit="">{l.text}</span>)}
                {labels && <span className="nxfb-flab" data-at="hub" data-an="-50%, 0%" data-fit="">แกนกลาง · ห้อง Server</span>}
                {labels && !narrow && <span className="nxfb-flab" data-at="isp" data-an="-50%, -130%" data-fit="">ออกอินเทอร์เน็ต</span>}
              </>}
              {level === "building" && labels && building!.floors.map((x, i) => (
                <span key={x.id} className="nxfb-flab" data-at={`${b}|${i}|13|0|-7.5`} data-an="0%, -50%">{shortFloor(x.name)} · {x.placements.length} หมุด</span>
              ))}
              {level === "floor" && (labels || rename || paint) && floor!.rooms.map((r, i) => {
                if (narrow && !r.accent && !rename && !paint) return null;
                const flat = r.kind === "label" || r.kind === "open" || r.kind === "void";
                const [x, z] = toLocal((r.x + r.w / 2) / BUILDING.w, (r.y + r.h / 2) / BUILDING.h), at3 = `${b}|${f}|${x}|${flat ? 0.1 : WALL_H}|${z}`;
                if (renaming?.index === i) return (
                  <input key={`r${i}`} className="nxfb-rl" data-at={at3} aria-label="ชื่อห้อง" autoFocus value={renaming.value} onChange={(e) => setRenaming({ index: i, value: e.target.value })}
                    onKeyDown={(e) => { if (e.key === "Enter") saveRoomName(); if (e.key === "Escape") { e.stopPropagation(); setRenaming(null); } }} onBlur={saveRoomName} />
                );
                if (paint && r.kind !== "label") return <button key={`r${i}`} className="nxfb-rl ren" data-at={at3} onClick={() => applyFinish(i)}>{r.label}</button>;
                if (rename && r.kind !== "label") return <button key={`r${i}`} className="nxfb-rl ren" data-at={at3} onClick={() => setRenaming({ index: i, value: r.label })}>{r.label}</button>;
                return <span key={`r${i}`} className={`nxfb-rl${r.accent ? ` acc k-${ACCENT_KEY[r.accent] ?? "sw"}` : ""}`} data-at={at3} data-an="-50%, -135%" data-fit="">{r.label}{r.assetCount ? ` · ${r.assetCount} เครื่อง` : ""}</span>;
              })}
              {level === "floor" && selDesk && selDesk.b === b && selDesk.f === f && (() => { const [x, z] = toLocal(selDesk.x, selDesk.y); return (
                <span key="desk" className="nxfb-flab" data-at={`${b}|${f}|${x}|${DESK_LABEL_H}|${z}`} data-an="-50%, -100%">{deskName(selDesk)}{selDesk.employee ? ` · ${selDesk.employee.name}` : ""}</span>
              ); })()}
              {level === "floor" && labels && !narrow && floor!.props.map((p) => {
                const def = PROP_BY_TYPE[p.type], linked = p.assetId !== null ? linkById.get(p.assetId) : undefined;
                if (!def || !linked || p.id === movingProp) return null;
                const [x, z] = toLocal(p.x, p.y);
                return <span key={`pa${p.id}`} className={`nxfb-flab t-${toneOf(p) ?? "ok"}`} data-at={`${b}|${f}|${x}|${def.h * p.scale + 0.3}|${z}`} data-an="-50%, -100%">{linked.assetId}</span>;
              })}
              {/* แถบปุ่มลอยเหนือชิ้นที่เลือก (โหมดแก้ไข): งานที่ใช้บ่อยอยู่ตรงที่กำลังมอง ไม่ต้องละสายตาไปที่แผง */}
              {canAct && level === "campus" && selCam && !camArm && selCam.locked && (
                <div key="qb" className="nxfp-qbar" role="group" aria-label={`คำสั่งของ${campusLabel(selCam)}`} data-at={`w|${selCam.x}|${(selCam.h ?? CAMPUS_PROP_BY_TYPE[selCam.type]?.h ?? 1) + 1.2}|${selCam.z}`} data-an="-50%, -100%">
                  <button className="wide" onClick={() => lockCampus(selCam)}><LockOpen size={18} aria-hidden="true" /> ปลดล็อก</button>
                </div>
              )}
              {canAct && level === "campus" && selCam && !camArm && !selCam.locked && (
                <div key="qb" className="nxfp-qbar" role="group" aria-label={`คำสั่งของ${campusLabel(selCam)}`} data-at={`w|${selCam.x}|${(selCam.h ?? CAMPUS_PROP_BY_TYPE[selCam.type]?.h ?? 1) + 1.2}|${selCam.z}`} data-an="-50%, -100%">
                  <button aria-label={`หมุนซ้าย ${CAMPUS_ROT_STEP} องศา`} onClick={() => changeCampus(selCam, { rotation: selCam.rotation + CAMPUS_ROT_STEP })}><RotateCcw size={18} aria-hidden="true" /></button>
                  <button aria-label={`หมุนขวา ${CAMPUS_ROT_STEP} องศา`} onClick={() => changeCampus(selCam, { rotation: selCam.rotation - CAMPUS_ROT_STEP })}><RotateCw size={18} aria-hidden="true" /></button>
                  <button aria-label="ย้าย (กดแล้วกดจุดใหม่)" onClick={() => armFromCampus(selCam, true)}><Move size={18} aria-hidden="true" /></button>
                  <button aria-label="ทำสำเนา" onClick={() => armFromCampus(selCam, false)}><Copy size={18} aria-hidden="true" /></button>
                  <button aria-label="ล็อกชิ้นนี้" onClick={() => lockCampus(selCam)}><Lock size={18} aria-hidden="true" /></button>
                  <button className="crit" aria-label="เอาออก" onClick={() => removeCampus(selCam)}><Trash2 size={18} aria-hidden="true" /></button>
                </div>
              )}
              {canAct && level === "floor" && selProp && !propArm && selProp.locked && selProp.b === b && selProp.f === f && (() => { const [x, z] = toLocal(selProp.x, selProp.y); return (
                <div key="qb" className="nxfp-qbar" role="group" aria-label={`คำสั่งของ${propLabel(selProp)}`} data-at={`${b}|${f}|${x}|${(PROP_BY_TYPE[selProp.type]?.h ?? 1) * selProp.scale + 1}|${z}`} data-an="-50%, -100%">
                  <button className="wide" onClick={() => lockProp(selProp)}><LockOpen size={18} aria-hidden="true" /> ปลดล็อก</button>
                </div>
              ); })()}
              {canAct && level === "floor" && selProp && !propArm && !selProp.locked && selProp.b === b && selProp.f === f && (() => { const [x, z] = toLocal(selProp.x, selProp.y); return (
                <div key="qb" className="nxfp-qbar" role="group" aria-label={`คำสั่งของ${propLabel(selProp)}`} data-at={`${b}|${f}|${x}|${(PROP_BY_TYPE[selProp.type]?.h ?? 1) * selProp.scale + 1}|${z}`} data-an="-50%, -100%">
                  <button aria-label={`หมุนซ้าย ${PROP_ROT_STEP} องศา`} onClick={() => rotateProp(selProp, selProp.rotation + PROP_ROT_STEP)}><RotateCcw size={18} aria-hidden="true" /></button>
                  <button aria-label={`หมุนขวา ${PROP_ROT_STEP} องศา`} onClick={() => rotateProp(selProp, selProp.rotation - PROP_ROT_STEP)}><RotateCw size={18} aria-hidden="true" /></button>
                  <button aria-label="ย้าย (กดแล้วกดจุดใหม่)" onClick={() => moveProp(selProp)}><Move size={18} aria-hidden="true" /></button>
                  <button aria-label="ทำสำเนา" onClick={() => copyProp(selProp)}><Copy size={18} aria-hidden="true" /></button>
                  <button aria-label="ล็อกชิ้นนี้" onClick={() => lockProp(selProp)}><Lock size={18} aria-hidden="true" /></button>
                  <button className="crit" aria-label="เอาออก" onClick={() => removeProp(selProp)}><Trash2 size={18} aria-hidden="true" /></button>
                </div>
              ); })()}
              {level === "floor" && floor!.placements.map((p) => {
                const [x, z] = toLocal(p.x, p.y), dim = (layer && p.asset.categoryCode !== layer) || (dupOnly && !dups.has(p.assetId));
                const Icon = styleOf(p.asset.categoryCode).Icon;
                return (
                  <button key={p.id} className={`nxfp-pin nxfb-pin k-${KEY[p.asset.categoryCode] ?? "sw"}${dim ? " dim" : ""}`} data-pid={p.id} data-at={`${b}|${f}|${x}|${PIN_H}|${z}`} aria-pressed={sel === p.id}
                    aria-label={`${nameOf(p)} · ${styleOf(p.asset.categoryCode).label} · ${STATUS_TH[p.asset.status] ?? p.asset.status}`} onClick={() => { setSel(sel === p.id ? null : p.id); setDesk(null); setProp(null); setArm(null); }}>
                    <span className="d"><Icon /></span>{labels && !narrow && <span className="t">{nameOf(p)}</span>}
                  </button>
                );
              })}
            </FloorStage>
          )}
          {canAct && !unsupported && (
            <div className={`nxfp-build${bmin ? " min" : ""}`} role="region" aria-label="คลังของสำหรับวางบนผัง">
              <div className="nxfp-bhead">
              <div className="nxfp-bcat" role="group" aria-label="หมวดของคลัง">
                {level !== "building" && (
                  <label className="nxfp-bfind"><Search size={16} aria-hidden="true" /><input type="search" placeholder="ค้นหาของในคลัง" aria-label="ค้นหาของในคลัง" value={catQ} onChange={(e) => setCatQ(e.target.value)} /></label>
                )}
                {level === "campus" ? <>
                  {recentCam.length > 0 && <button aria-pressed={!cq && camGroup === "recent"} onClick={() => { setCamGroup("recent"); setCatQ(""); dropArms(); }}>ใช้ล่าสุด</button>}
                  {CAMPUS_GROUPS.map((g) => <button key={g.key} aria-pressed={!cq && camGroup === g.key} onClick={() => { setCamGroup(g.key); setCatQ(""); dropArms(); }}>{g.label}</button>)}
                  <i className="sep" aria-hidden="true" /><span className="ttl">เฟอร์นิเจอร์</span>
                  {PROP_GROUPS.map((g) => <button key={g.key} aria-pressed={!cq && camGroup === g.key} onClick={() => { setCamGroup(g.key); setCatQ(""); dropArms(); }}>{g.label}</button>)}
                </> : <>
                  {recentFloor.length > 0 && <button aria-pressed={!cq && propGroup === "recent"} onClick={() => pickGroup("recent")}>ใช้ล่าสุด</button>}
                  <button aria-pressed={!cq && propGroup === "desk"} onClick={() => pickGroup("desk")}>โต๊ะทำงาน</button>
                  <button aria-pressed={!cq && propGroup === "opening"} onClick={() => pickGroup("opening")}>ประตูและหน้าต่าง</button>
                  {PROP_GROUPS.map((g) => <button key={g.key} aria-pressed={!cq && propGroup === g.key} onClick={() => pickGroup(g.key)}>{g.label}</button>)}
                </>}
                <i className="sep" aria-hidden="true" />
                {level !== "campus" && <button onClick={() => { dropArms(); setTab("off"); setPage(1); scrollTo(sideBox.current); if (hud) setHudShow((v) => ({ ...v, list: true })); toast.message(level === "floor" ? "เลือกอุปกรณ์จากรายการ “ยังไม่วาง” แล้วกดบนพื้นชั้น" : "เลือกอุปกรณ์จากรายการ “ยังไม่วาง” — ถ้าทะเบียนระบุชั้นไว้ ระบบพาไปชั้นนั้นให้"); }}>ปักหมุดอุปกรณ์</button>}
                {level === "floor" && <button aria-pressed={paint} title="เลือกลายพื้นและสีผนังของแต่ละห้อง" onClick={() => { const on = !paint; dropArms(); setPaint(on); if (on) setLabels(true); }}>พื้นและผนัง</button>}
                {level === "floor" && <button aria-pressed={rename} onClick={() => { const on = !rename; dropArms(); setRename(on); if (on) { setLabels(true); setTop(true); } }}>แก้ชื่อห้อง</button>}
                <button title="วาดห้อง ผนัง ขอบอาคาร และเพิ่มชั้น บนกระดาน 2 มิติ" onClick={() => { dropArms(); setEditing(true); }}>วาดผังห้อง (2 มิติ)</button>
              </div>
              <button className="nxfp-bmin" aria-expanded={!bmin} onClick={toggleBmin}><ChevronDown size={18} aria-hidden="true" className={bmin ? undefined : "nxfp-rot"} />{bmin ? "ขยายแถบคลัง" : "ย่อแถบคลัง"}</button>
              </div>
              <div className="nxfp-bitems">
                {level === "campus" && camItems.map((t) => { const c = CAMPUS_PROP_BY_TYPE[t], src = c.furniture ? thumbs[c.furniture] : camThumbs[t]; return (
                  <button key={t} title={c.hint || undefined} aria-pressed={!!camArm && camArm.move === undefined && camArm.type === t} onClick={() => pickCampus(t)}>
                    {src ? <img src={src} alt="" /> : <i className="th" aria-hidden="true" />}<span>{c.label}</span>{!c.furniture && <em>{c.size === "none" ? (c.tall ? "ปรับสูงได้" : "ขนาดตายตัว") : c.size === "len" ? "ปรับยาวได้" : c.size === "dep" ? "ปรับหน้ากว้างได้" : "ปรับกว้างลึกได้"}</em>}
                  </button>
                ); })}
                {level === "campus" && camItems.length === 0 && <p className="msg">{cq ? `ไม่พบของที่ชื่อมีคำว่า “${catQ.trim()}” ในคลัง` : "หมวดนี้ยังไม่มีของ"}</p>}
                {level === "building" && <p className="msg">เลือกชั้นจากปุ่มเลขชั้นทางซ้ายของฉาก แล้วจึงวางของในชั้นนั้น</p>}
                {level === "floor" && paint && <>
                  {[{ key: null as string | null, label: "พื้นเดิมของระบบ", swatch: "transparent" }, ...FLOOR_FINISHES].map((x) => (
                    <button key={`f${x.key}`} aria-pressed={paintFloor === x.key} onClick={() => setPaintFloor(paintFloor === x.key ? undefined : x.key)}><i className="nxfp-sw" style={{ background: x.swatch }} aria-hidden="true" /><span>{x.label}</span><em>พื้น</em></button>
                  ))}
                  {[{ key: null as string | null, label: "ผนังเดิมของระบบ", swatch: "transparent" }, ...WALL_FINISHES].map((x) => (
                    <button key={`w${x.key}`} aria-pressed={paintWall === x.key} onClick={() => setPaintWall(paintWall === x.key ? undefined : x.key)}><i className="nxfp-sw" style={{ background: x.swatch }} aria-hidden="true" /><span>{x.label}</span><em>ผนัง</em></button>
                  ))}
                </>}
                {level === "floor" && !paint && (cq || propGroup === "recent") && floorItems.map((p) => (
                  <button key={p.type} aria-pressed={!!propArm && propArm.move === undefined && propArm.type === p.type} onClick={() => pickProp(p.type)}>
                    {thumbs[p.type] ? <img src={thumbs[p.type]} alt="" /> : <i className="th" aria-hidden="true" />}<span>{p.label}</span>{p.asset && <em className="ok">ผูกทะเบียนได้</em>}
                  </button>
                ))}
                {level === "floor" && !paint && cq && OPENING_CATALOG.filter((c) => c.label.toLowerCase().includes(cq)).map((c) => (
                  <button key={`o${c.type}`} aria-pressed={!!openArm && !openArm.move && openArm.type === c.type} onClick={() => pickOpening(c.type)}>
                    <OpeningIcon type={c.type} /><span>{c.label}</span><em>{c.w} ม. · {c.door ? "เดินผ่านได้" : "เดินผ่านไม่ได้"}</em>
                  </button>
                ))}
                {level === "floor" && !paint && cq && "โต๊ะทำงาน".includes(cq) && (
                  <button aria-pressed={deskArm === "new"} onClick={() => { const on = deskArm !== "new"; dropArms(); setSel(null); setDesk(null); setProp(null); setOpenSel(null); if (on) setDeskArm("new"); }}><DeskGlyph /><span>โต๊ะทำงาน</span><em>ผูกพนักงานได้ 1 คน</em></button>
                )}
                {level === "floor" && !paint && cq && floorItems.length === 0 && !OPENING_CATALOG.some((c) => c.label.toLowerCase().includes(cq)) && !"โต๊ะทำงาน".includes(cq) && <p className="msg">ไม่พบของที่ชื่อมีคำว่า “{catQ.trim()}” ในคลัง</p>}
                {level === "floor" && !paint && !cq && propGroup === "desk" && (
                  <button aria-pressed={deskArm === "new"} onClick={() => { const on = deskArm !== "new"; dropArms(); setSel(null); setDesk(null); setProp(null); setOpenSel(null); if (on) setDeskArm("new"); }}><DeskGlyph /><span>โต๊ะทำงาน</span><em>ผูกพนักงานได้ 1 คน</em></button>
                )}
                {level === "floor" && !paint && !cq && propGroup === "opening" && OPENING_CATALOG.map((c) => (
                  <button key={c.type} aria-pressed={!!openArm && !openArm.move && openArm.type === c.type} onClick={() => pickOpening(c.type)}>
                    <OpeningIcon type={c.type} /><span>{c.label}</span><em>{c.w} ม. · {c.door ? "เดินผ่านได้" : "เดินผ่านไม่ได้"}</em>
                  </button>
                ))}
                {level === "floor" && !paint && !cq && propGroup !== "recent" && PROP_CATALOG.filter((p) => p.group === propGroup).map((p) => (
                  <button key={p.type} aria-pressed={!!propArm && propArm.move === undefined && propArm.type === p.type} onClick={() => pickProp(p.type)}>
                    {thumbs[p.type] ? <img src={thumbs[p.type]} alt="" /> : <i className="th" aria-hidden="true" />}<span>{p.label}</span>{p.asset && <em className="ok">ผูกทะเบียนได้</em>}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="nxfp-legend">{PIN_CATEGORIES.map((c) => <span key={c} className={`k-${KEY[c]}`}><i />{styleOf(c).label}</span>)}</div>
        </section>

        <aside className="nxfp-side" aria-label="อุปกรณ์" ref={sideBox}>
          <div className="nxfp-find">
            <Search aria-hidden="true" />
            <input type="search" placeholder="หาอุปกรณ์ โต๊ะ ของวาง หรือพนักงาน" aria-label="ค้นหาอุปกรณ์ โต๊ะ ของวาง และพนักงานทั้งแคมปัส" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); setDock("list"); }} />
          </div>

          {/* แผงขวาแผงเดียว: รายละเอียดของสิ่งที่เลือก / รายการ / แสงและอากาศ — เดิมซ้อนกันเป็นการ์ดยาว และแผงแสงลอยทับรายการตอนเต็มจอ */}
          <div className="nxfp-dtabs" role="tablist" aria-label="แผงด้านขวา">
            <button role="tab" aria-selected={dock === "sel"} disabled={!hasSel} onClick={() => setDock("sel")}>รายละเอียด</button>
            <button role="tab" aria-selected={dock === "list"} onClick={() => setDock("list")}>รายการ</button>
            <button role="tab" aria-selected={dock === "atm"} onClick={() => setDock("atm")}>แสงและอากาศ</button>
          </div>
          <div className="nxfp-dpane" hidden={dock !== "sel"}>
          {selPin && (() => {
            const a = selPin.asset, rf = registryFloor(a.location, buildings), flags: string[] = [];
            if (dups.has(a.id)) { const all = pins.filter((p) => p.assetId === a.id); flags.push(`เครื่องนี้ถูกปักไว้ ${all.length} จุด (${all.map((p) => `${buildings[p.b].name} ${shortFloor(buildings[p.b].floors[p.f].name)}`).join(" และ ")}) — ควรเหลือจุดเดียว`); }
            if (rf && (rf.b !== selPin.b || (rf.f >= 0 && rf.f !== selPin.f))) flags.push(`ทะเบียนระบุที่ตั้ง "${a.location}" ไม่ตรงกับชั้นที่ปักหมุด`);
            if (a.status === "retired" || a.status === "lost" || a.status === "transferred") flags.push(`เครื่องนี้สถานะ "${STATUS_TH[a.status] ?? a.status}" แต่ยังมีหมุดบนผัง`);
            const kv: [string, string, boolean?][] = [["ประเภท", styleOf(a.categoryCode).label], ["ยี่ห้อ / รุ่น", [a.brand, a.itemType].filter(Boolean).join(" ") || "—"]];
            if (a.categoryCode === "06") kv.push(["เบอร์โทร", a.phone || "—"]);
            if (a.categoryCode === "10") kv.push(["ป้ายกำกับ", a.netLabel || "—"]);
            kv.push(["IP Address", a.ip || "—", true], ["MAC", a.mac || "—", true], ["แผนก", a.dept || "—"], ["ปักหมุดที่", `${buildings[selPin.b].name} · ${shortFloor(buildings[selPin.b].floors[selPin.f].name)}`], ["ที่ตั้งตามทะเบียน", a.location || "—"]);
            return (
              <div className="nxfp-box"><div className="nxfp-det">
                <div className="nxfp-dh"><Glyph code={a.categoryCode} /><div><b>{nameOf(selPin)}</b><span>{a.assetId}</span></div><button className="nxfp-ic" aria-label="ปิดรายละเอียด" onClick={() => setSel(null)}><X size={18} /></button></div>
                <span className={`nxfp-st ${statusTone(a.status)}`}>{STATUS_TH[a.status] ?? a.status}</span>
                {flags.map((t) => <div key={t} className="nxfp-flag">{t}</div>)}
                <dl className="nxfp-kv">{kv.map(([k, v, mono]) => <div key={k} className="contents"><dt>{k}</dt><dd className={mono ? "m" : undefined}>{v}</dd></div>)}</dl>
                <div className="nxfp-row">
                  <Link className="nx-chip" href={`/assets/item/${encodeURIComponent(a.assetId)}`}>เปิดหน้าอุปกรณ์</Link>
                  <Link className="nx-chip" href={`/assets/labels?preselect=${encodeURIComponent(a.assetId)}`}>พิมพ์ป้าย</Link>
                  {canAct && <button className="nx-chip crit" onClick={() => unpin(selPin.id)}>เอาหมุดออก</button>}
                </div>
                {canAct && !unsupported && <p className="nx-note">ย้ายตำแหน่ง: ลากหมุดบนฉาก</p>}
                {canEdit && !edit && <p className="nx-note">จะย้ายหรือเอาหมุดออก กด “โหมดแก้ไข” ด้านบนก่อน</p>}
              </div></div>
            );
          })()}

          {selDesk && !selPin && (
            <div className="nxfp-box"><div className="nxfp-det">
              <div className="nxfp-dh"><DeskGlyph /><div><b>{selDesk.employee?.name ?? deskName(selDesk)}</b><span>{deskName(selDesk)}</span></div><button className="nxfp-ic" aria-label="ปิดรายละเอียด" onClick={() => setDesk(null)}><X size={18} /></button></div>
              <dl className="nxfp-kv">
                {([["พนักงาน", selDesk.employee?.name ?? (selDesk.occupied ? "มีคนนั่ง (เห็นชื่อเฉพาะแผนกไอที)" : "ยังไม่ผูกพนักงาน")], ["แผนก", selDesk.employee?.dept ?? "—"], ["ห้อง", deskRoom(selDesk) || "—"], ["คอมพิวเตอร์ (Agent)", selDesk.pc === "on" ? "ออนไลน์" : selDesk.pc === "off" ? `ไม่ส่งข้อมูลเกิน ${ONLINE_THRESHOLD_MINUTES} นาที` : "ไม่มีข้อมูล"],
                  ["ที่ตั้ง", `${buildings[selDesk.b].name} · ${shortFloor(buildings[selDesk.b].floors[selDesk.f].name)}`]] as [string, string][]).map(([k, v]) => <div key={k} className="contents"><dt>{k}</dt><dd>{v}</dd></div>)}
              </dl>
              {selDesk.employee && (
                <div className="nxfp-own">
                  <span className="nxfp-ownh">อุปกรณ์ที่ถือครอง · {selDesk.employee.assets.length}</span>
                  {selDesk.employee.assets.map((a) => <Link key={a.assetId} className="nxfp-ownr" href={`/assets/item/${encodeURIComponent(a.assetId)}`}><span className="nxfp-el">{a.name || a.category}</span><small>{a.assetId} · {a.category}</small></Link>)}
                  {selDesk.employee.assets.length === 0 && <span className="nxfp-ownn">ทะเบียนยังไม่มีอุปกรณ์ที่คนนี้ถือครอง</span>}
                </div>
              )}
              {canAct && selDesk.id > 0 && (
                <div className="nxfp-row">
                  {seePeople && <button className="nx-chip" onClick={() => setAssignFor(selDesk.id)}>{selDesk.occupied ? "เปลี่ยนคนนั่ง" : "ผูกพนักงาน"}</button>}
                  <button className="nx-chip" onClick={() => { if (selDesk.b !== b || selDesk.f !== f) go(selDesk.b, selDesk.f); setDesk(selDesk.id); setDeskArm(selDesk.id); setTop(true); setArm(null); scrollTo(stageBox.current); }}>ย้ายโต๊ะ</button>
                  <button className="nx-chip" onClick={() => rotateDesk(selDesk)}>หมุน 90°</button>
                  <button className="nx-chip" onClick={() => codeDesk(selDesk)}>ตั้งเลขโต๊ะ</button>
                  <button className="nx-chip crit" onClick={() => removeDesk(selDesk)}>เอาโต๊ะออก</button>
                </div>
              )}
            </div></div>
          )}

          {selProp && !selPin && !selDesk && (() => {
            const def = PROP_BY_TYPE[selProp.type], linked = selProp.assetId !== null ? linkById.get(selProp.assetId) : undefined, pct = Math.round(selProp.scale * 100), editable = canAct;
            const lq = linkQ.trim().toLowerCase();
            const options = def.asset && linking ? linkable.filter((a) => def.asset!.includes(a.categoryCode) && a.propId === null && !placedIds.has(a.id) && (!lq || [a.assetId, a.name, a.brand, a.itemType, a.serialNo, a.dept].some((v) => (v ?? "").toLowerCase().includes(lq)))) : [];
            return (
              <div className="nxfp-box"><div className="nxfp-det">
                <div className="nxfp-dh">{thumbs[selProp.type] ? <img className="nxfp-th" src={thumbs[selProp.type]} alt="" /> : <i className="nxfp-th" aria-hidden="true" />}<div><b>{def.label}</b><span>{linked ? linked.assetId : "ของวาง"}</span></div><button className="nxfp-ic" aria-label="ปิดรายละเอียด" onClick={() => setProp(null)}><X size={18} /></button></div>
                {linked && <span className={`nxfp-st ${toneOf(selProp) === "ok" ? "" : toneOf(selProp) ?? ""}`}>{STATUS_TH[linked.status] ?? linked.status}</span>}
                {linked && (linked.status === "retired" || linked.status === "lost" || linked.status === "transferred") && <div className="nxfp-flag">เครื่องที่ผูกไว้สถานะ "{STATUS_TH[linked.status] ?? linked.status}" แต่ยังอยู่บนผัง</div>}
                {linked && linked.status === "repair" && <div className="nxfp-flag">เครื่องนี้กำลังส่งซ่อม</div>}
                {linked && linked.warrantyDays !== null && linked.warrantyDays >= 0 && linked.warrantyDays <= 30 && <div className="nxfp-flag">ประกันจะหมดใน {linked.warrantyDays} วัน ({linked.warrantyEnd})</div>}
                {linked && linked.warrantyDays !== null && linked.warrantyDays < 0 && <div className="nxfp-flag">หมดประกันแล้วตั้งแต่ {linked.warrantyEnd}</div>}
                <dl className="nxfp-kv">
                  {([["ห้อง", propRoom(selProp) || "—"], ["ที่ตั้ง", `${buildings[selProp.b].name} · ${shortFloor(buildings[selProp.b].floors[selProp.f].name)}`], ["หัน", `${selProp.rotation}°`]] as [string, string][]).map(([k, v]) => <div key={k} className="contents"><dt>{k}</dt><dd>{v}</dd></div>)}
                </dl>
                {editable && <>
                  {selProp.locked && <div className="nxfp-tip"><span>ชิ้นนี้ล็อกอยู่ — กดเลือกและลากในฉากไม่ได้ แก้ไม่ได้</span><button className="nx-chip" onClick={() => lockProp(selProp)}><LockOpen size={16} aria-hidden="true" /> ปลดล็อก</button></div>}
                  <div className="nxfp-tf" hidden={!!selProp.locked}>
                    <div className="nxfp-tfh"><b>ตำแหน่ง</b><span>เลื่อนทีละช่อง ตามผังเมื่อมองจากบน</span></div>
                    <div className="nxfp-pad start" role="group" aria-label="เลื่อนทีละช่อง ตามผังเมื่อมองจากบน">
                      <button className="nxfp-ic u" aria-label="เลื่อนขึ้น" onClick={() => nudgeProp(selProp, 0, -1)}><ArrowUp size={17} aria-hidden="true" /></button>
                      <button className="nxfp-ic l" aria-label="เลื่อนไปทางซ้าย" onClick={() => nudgeProp(selProp, -1, 0)}><ArrowLeft size={17} aria-hidden="true" /></button>
                      <button className="nxfp-ic d" aria-label="เลื่อนลง" onClick={() => nudgeProp(selProp, 0, 1)}><ArrowDown size={17} aria-hidden="true" /></button>
                      <button className="nxfp-ic r" aria-label="เลื่อนไปทางขวา" onClick={() => nudgeProp(selProp, 1, 0)}><ArrowRight size={17} aria-hidden="true" /></button>
                    </div>
                    <div className="nxfp-sep" />
                    <div className="nxfp-tfh"><b>หมุน</b><span>ทีละ {PROP_ROT_STEP}° · ตอนนี้ {selProp.rotation}°</span></div>
                    <div className="nxfp-quick" role="group" aria-label="หมุน">
                      <button className="nxfp-ic" aria-label={`หมุนซ้าย ${PROP_ROT_STEP} องศา`} onClick={() => rotateProp(selProp, selProp.rotation + PROP_ROT_STEP)}><RotateCcw size={17} aria-hidden="true" /></button>
                      {[0, 90, 180, 270].map((a) => <button key={a} aria-pressed={selProp.rotation === a} onClick={() => rotateProp(selProp, a)}>{a}°</button>)}
                      <button className="nxfp-ic" aria-label={`หมุนขวา ${PROP_ROT_STEP} องศา`} onClick={() => rotateProp(selProp, selProp.rotation - PROP_ROT_STEP)}><RotateCw size={17} aria-hidden="true" /></button>
                    </div>
                    <div className="nxfp-sep" />
                    <div className="nxfp-lab2"><label htmlFor="nxfp-size">ขนาด</label><b>{pct}%</b></div>
                    <div className="nxfp-size">
                      <button className="nxfp-ic" aria-label="ย่อ" onClick={() => resizeProp(selProp, selProp.scale - 0.1)}>−</button>
                      <input id="nxfp-size" type="range" min={PROP_SCALE_MIN * 100} max={PROP_SCALE_MAX * 100} step={5} value={pct} onChange={(e) => resizeProp(selProp, Number(e.target.value) / 100)} />
                      <button className="nxfp-ic" aria-label="ขยาย" onClick={() => resizeProp(selProp, selProp.scale + 0.1)}>+</button>
                    </div>
                    <div className="nxfp-sep" />
                    <div className="nxfp-acts">
                      <button className="nx-chip" title="กดแล้วกดจุดใหม่บนพื้นชั้น — ใช้แทนการลาก" onClick={() => moveProp(selProp)}><Move size={16} aria-hidden="true" />ย้าย</button>
                      <button className="nx-chip" onClick={() => copyProp(selProp)}><Copy size={16} aria-hidden="true" />ทำสำเนา</button>
                      <button className="nx-chip" title="ล็อกแล้วกดเลือกและลากในฉากไม่ได้ (กด L)" onClick={() => lockProp(selProp)}><Lock size={16} aria-hidden="true" />ล็อก</button>
                      <button className="nx-chip crit" onClick={() => removeProp(selProp)}><Trash2 size={16} aria-hidden="true" />เอาออก</button>
                    </div>
                  </div>
                </>}
                {linked && (() => {
                  const tone = toneOf(selProp), tk = linked.openTicket;
                  const txt = tk ? "มีใบซ่อมเปิดอยู่" : linked.status !== "active" ? STATUS_TH[linked.status] ?? linked.status : linked.warrantyDays !== null && linked.warrantyDays >= 0 && linked.warrantyDays <= 30 ? `ประกันเหลือ ${linked.warrantyDays} วัน` : "ใช้งาน";
                  return (
                    <div className="nxfp-rep">
                      <span className={`nxfp-rst ${tone ?? ""}`}><i aria-hidden="true" />{txt}</span>
                      {tk && <Link className="nxfp-rtk" href={`/repairs/${encodeURIComponent(tk.no)}`}><b>{tk.no}</b><small>{[tk.status, `เปิดมา ${tk.days} วัน`, tk.vendor].filter(Boolean).join(" · ")}</small><em>ดูใบซ่อม ›</em></Link>}
                      <span className="nxfp-rhist">{linked.repairCount > 0 ? <>ซ่อมมาแล้ว {linked.repairCount} ใบ · <Link href={`/repairs/device-report?assetId=${linked.id}`}>ประวัติซ่อมของเครื่องนี้</Link></> : "ยังไม่เคยมีใบซ่อม"}</span>
                      <div className="nxfp-racts">
                        {tk ? <Link className="nx-chip pri" href={`/repairs/${encodeURIComponent(tk.no)}`}>ดูใบซ่อม</Link>
                          : !["repair", "lost", "transferred"].includes(linked.status) && <Link className="nx-chip pri" href={`/assets/item/${encodeURIComponent(linked.assetId)}?repair=1`}>เปิดใบซ่อม</Link>}
                        <Link className="nx-chip" href={`/assets/item/${encodeURIComponent(linked.assetId)}`}>หน้าอุปกรณ์</Link>
                      </div>
                    </div>
                  );
                })()}
                {linked && (
                  <div className="nxfp-own">
                    <span className="nxfp-ownh">ทะเบียนที่ผูกไว้</span>
                    <dl className="nxfp-kv">
                      {([["รหัส", linked.assetId], ["ชื่อ / รุ่น", [linked.name, linked.brand, linked.itemType].filter(Boolean).join(" · ") || "—"], ["หมวด", linked.categoryName], ["S/N", linked.serialNo || "—"], ["แผนก", linked.dept || "—"], ["ที่ตั้งตามทะเบียน", linked.location || "—"], ["ประกันถึง", linked.warrantyEnd || "—"], ["Agent", linked.online === null ? "ไม่มี" : linked.online ? "ออนไลน์" : `ไม่ส่งข้อมูลเกิน ${ONLINE_THRESHOLD_MINUTES} นาที`], ["สถานะ", STATUS_TH[linked.status] ?? linked.status]] as [string, string][]).map(([k, v]) => <div key={k} className="contents"><dt>{k}</dt><dd>{v}</dd></div>)}
                    </dl>
                    <div className="nxfp-row">
                      {editable && <button className="nx-chip" onClick={() => linkProp(selProp, null)}>เลิกผูก</button>}
                    </div>
                  </div>
                )}
                {!linked && def.asset && editable && !linking && (
                  <div className="nxfp-own"><span className="nxfp-ownn">ของชิ้นนี้ผูกกับทะเบียนอุปกรณ์ได้ ผูกแล้วกดที่ของจะเห็นข้อมูลเครื่อง</span><div className="nxfp-row"><button className="nxfp-btn" onClick={() => setLinking(true)}>ผูกทะเบียน</button></div></div>
                )}
                {!linked && def.asset && editable && linking && (
                  <div className="nxfp-own">
                    <span className="nxfp-ownh">เลือกเครื่องที่จะผูก · {options.length}</span>
                    <div className="nxfp-find"><Search aria-hidden="true" /><input type="search" autoFocus placeholder="รหัส ชื่อ รุ่น S/N หรือแผนก" aria-label="ค้นหาเครื่องที่จะผูก" value={linkQ} onChange={(e) => setLinkQ(e.target.value)} /></div>
                    {options.slice(0, 6).map((a) => <button key={a.id} className="nxfp-ownr" onClick={() => linkProp(selProp, a.id)}><span className="nxfp-el">{a.name || [a.brand, a.itemType].filter(Boolean).join(" ") || a.categoryName}</span><small>{a.assetId} · {a.categoryName}{a.dept ? ` · ${a.dept}` : ""}</small></button>)}
                    {options.length > 6 && <span className="nxfp-ownn">แสดง 6 จาก {options.length} เครื่อง — พิมพ์ค้นหาเพื่อให้เหลือน้อยลง</span>}
                    {options.length === 0 && <span className="nxfp-ownn">ไม่มีเครื่องในหมวดนี้ที่ยังไม่ได้ผูกหรือปักหมุด</span>}
                    <div className="nxfp-row"><button className="nx-chip" onClick={() => { setLinking(false); setLinkQ(""); }}>ยกเลิก</button></div>
                  </div>
                )}
              </div></div>
            );
          })()}

          {selOpen && openSel && floor && !selPin && !selDesk && !selProp && (() => {
            const room = floor.rooms[openSel.ri], wr = walkRooms[b!][f!][openSel.ri], def = OPENING_BY_TYPE[selOpen.type], len = selOpen.side === "n" || selOpen.side === "s" ? wr.w * (building?.buildingW || PLATE_W) : wr.h * (building?.buildingH || PLATE_D);
            const editable = canAct && room?.roomId !== undefined, last = !selOpen.auto && (room?.openings?.length ?? 0) === 1;
            return (
              <div className="nxfp-box"><div className="nxfp-det">
                <div className="nxfp-dh"><OpeningIcon type={selOpen.type} /><div><b>{def?.label ?? selOpen.type}</b><span>{selOpen.auto ? "ระบบวางให้" : "ประตูและหน้าต่าง"}</span></div><button className="nxfp-ic" aria-label="ปิดรายละเอียด" onClick={() => setOpenSel(null)}><X size={18} /></button></div>
                <dl className="nxfp-kv">
                  {([["ห้อง", room?.label || "—"], ["ผนัง", `${SIDE_TH[selOpen.side]} · ยาว ${len.toFixed(1)} ม.`], ["คนเดินผ่าน", def?.door ? "ได้" : "ไม่ได้"]] as [string, string][]).map(([k, v]) => <div key={k} className="contents"><dt>{k}</dt><dd>{v}</dd></div>)}
                </dl>
                {editable && <>
                  <label className="nxfp-lab2 col">ชนิด
                    <Select aria-label="ชนิด" value={selOpen.type} onChange={(e) => { const t = e.target.value; editOpening((o) => { o.type = t; o.width = OPENING_BY_TYPE[t].w; }); }}>{OPENING_CATALOG.map((c) => <option key={c.type} value={c.type}>{c.label}</option>)}</Select>
                  </label>
                  <div className="nxfp-nudge" role="group" aria-label="ความกว้าง">
                    <span>กว้าง {selOpen.width.toFixed(2)} ม.</span>
                    <button className="nxfp-ic" aria-label="แคบลง 10 เซนติเมตร" onClick={() => editOpening((o) => { o.width -= 0.1; })}>−</button>
                    <button className="nxfp-ic" aria-label="กว้างขึ้น 10 เซนติเมตร" onClick={() => editOpening((o) => { o.width += 0.1; })}>+</button>
                  </div>
                  <div className="nxfp-nudge" role="group" aria-label="เลื่อนตามแนวผนัง">
                    <span>ห่างจากมุม {Math.max(0, selOpen.pos * len - selOpen.width / 2).toFixed(2)} ม.</span>
                    <button className="nxfp-ic" aria-label="เลื่อนไปทางต้นผนัง 25 เซนติเมตร" onClick={() => editOpening((o) => { o.pos -= 0.25 / len; })}>←</button>
                    <button className="nxfp-ic" aria-label="เลื่อนไปทางปลายผนัง 25 เซนติเมตร" onClick={() => editOpening((o) => { o.pos += 0.25 / len; })}>→</button>
                  </div>
                  <div className="nxfp-row">
                    <button className="nx-chip" onClick={() => { setOpenArm({ type: selOpen.type, width: selOpen.width, move: openSel }); scrollTo(stageBox.current); }}>ย้ายไปผนังอื่น</button>
                    <button className="nx-chip" onClick={() => { setOpenArm({ type: selOpen.type, width: selOpen.width }); setOpenSel(null); scrollTo(stageBox.current); }}>วางอีกบาน</button>
                    <button className="nx-chip crit" onClick={removeOpening}>เอาออก</button>
                  </div>
                </>}
                 <p className="nx-note">{!editable && canAct ? "ชั้นนี้ยังใช้ผังเดิมที่ฝังในระบบ — เปิด “แก้ไขผัง” แล้วนำเข้าผังก่อน จึงตั้งประตูเองได้" : selOpen.auto ? "ห้องนี้ยังไม่ได้ตั้งประตูเอง ระบบจึงวางประตูกลางผนังให้ · แก้บานนี้หรือวางบานใหม่ในห้องนี้เมื่อไร บานนี้จะกลายเป็นประตูของห้องที่ย้ายและเอาออกได้" : last ? "นี่คือช่องเดียวของห้อง ถ้าเอาออก ระบบจะกลับไปวางประตูกลางผนังให้" : "แก้ละเอียดได้อีกที่ “แก้ไขผัง” (ตัววาด 2 มิติ) — ข้อมูลชุดเดียวกัน"}</p>
              </div></div>
            );
          })()}

          {level === "campus" && canAct && partSel && BUILTIN_PARTS[partSel] && !selCam && (
            <div className="nxfp-box"><div className="nxfp-det">
              <div className="nxfp-dh"><CampusGlyph /><div><b>{BUILTIN_PARTS[partSel]}</b><span>ชิ้นส่วนที่ปั้นติดกับตัวอาคาร</span></div><button className="nxfp-ic" aria-label="ปิดรายละเอียด" onClick={() => setPartSel(null)}><X size={18} /></button></div>
              <p className="nx-note">ชิ้นนี้เป็นส่วนหนึ่งของรูปทรงอาคาร จึงขยับไม่ได้ — เอาออกจากผังได้ และนำกลับมาได้ทีหลังจากการ์ด “ตำแหน่งอาคาร”</p>
              <div className="nxfp-row"><button className="nx-chip crit" onClick={() => changeHidden([...hidden, partSel])}>เอาออกจากผัง</button></div>
            </div></div>
          )}
          {level === "campus" && canAct && !selCam && !selPin && !selDesk && !selProp && (
            <div className="nxfp-box"><div className="nxfp-det">
              <div className="nxfp-dh"><CampusGlyph /><div><b>ตำแหน่งอาคาร</b><span>ขยับทีละ 1 เมตร ตามทิศจริง · ถนนและสิ่งรอบข้างไม่ขยับตาม</span></div></div>
              {buildings.map((bd, bi) => { const at = sceneBuildings[bi]?.pos; return (
                <div key={bd.siteId} className={`nxfp-nudge${bldSel === bi ? " on" : ""}`} role="group" aria-label={`ขยับ${bd.name}`}>
                  <span><b>{bd.name}</b>{at ? ` · ${Math.abs(at[0])} ม. ${at[0] >= 0 ? "ตะวันออก" : "ตะวันตก"} · ${Math.abs(at[1])} ม. ${at[1] <= 0 ? "เหนือ" : "ใต้"}` : ""}</span>
                  <button className="nxfp-ic" aria-label={`ขยับ${bd.name}ไปทางตะวันตก`} onClick={() => nudgeBuilding(bi, -1, 0)}>←</button>
                  <button className="nxfp-ic" aria-label={`ขยับ${bd.name}ไปทางเหนือ`} onClick={() => nudgeBuilding(bi, 0, -1)}>↑</button>
                  <button className="nxfp-ic" aria-label={`ขยับ${bd.name}ไปทางใต้`} onClick={() => nudgeBuilding(bi, 0, 1)}>↓</button>
                  <button className="nxfp-ic" aria-label={`ขยับ${bd.name}ไปทางตะวันออก`} onClick={() => nudgeBuilding(bi, 1, 0)}>→</button>
                </div>
              ); })}
              {hidden.filter((k) => BUILTIN_PARTS[k]).length > 0 && (
                <div className="nxfp-own">
                  <span className="nxfp-ownh">ชิ้นส่วนติดอาคารที่เอาออกแล้ว · {hidden.filter((k) => BUILTIN_PARTS[k]).length}</span>
                  {hidden.filter((k) => BUILTIN_PARTS[k]).map((k) => (
                    <div key={k} className="nxfp-nudge"><span>{BUILTIN_PARTS[k]}</span><button className="nx-chip" onClick={() => changeHidden(hidden.filter((v) => v !== k))}>นำกลับ</button></div>
                  ))}
                </div>
              )}
            </div></div>
          )}
          {selCam && !selPin && !selDesk && !selProp && (() => {
            const def = CAMPUS_PROP_BY_TYPE[selCam.type], editable = canAct, bays = selCam.type === "parking" ? parkingBays(selCam.w, selCam.d) : null;
            const where = `${Math.abs(selCam.x)} ม. ทาง${selCam.x >= 0 ? "ตะวันออก" : "ตะวันตก"} · ${Math.abs(selCam.z)} ม. ทาง${selCam.z <= 0 ? "เหนือ" : "ใต้"} ของอาคาร 115`;
            return (
              <div className="nxfp-box"><div className="nxfp-det">
                <div className="nxfp-dh"><CampusGlyph /><div><b>{def.label}</b><span>ของวางรอบแคมปัส</span></div><button className="nxfp-ic" aria-label="ปิดรายละเอียด" onClick={() => setCamSel(null)}><X size={18} /></button></div>
                {(!editable || bays) && (
                  <dl className="nxfp-kv">
                    {([...(editable ? [] : [["ขนาด", campusSize(selCam)]]), ...(bays ? [["จอดได้", `${bays.perRow * bays.rows} คัน`]] : []), ...(editable ? [] : [["หัน", `${selCam.rotation}°`], ["ตำแหน่ง", where]])] as [string, string][]).map(([k, v]) => <div key={k} className="contents"><dt>{k}</dt><dd>{v}</dd></div>)}
                  </dl>
                )}
                {editable && selCam.locked && (
                  <div className="nxfp-tip"><span>ชิ้นนี้ล็อกอยู่ — กดเลือกและลากในฉากไม่ได้ แก้ไม่ได้</span><button className="nx-chip" onClick={() => lockCampus(selCam)}><LockOpen size={16} aria-hidden="true" /> ปลดล็อก</button></div>
                )}
                {editable && !selCam.locked && (
                  <div className="nxfp-tf">
                    <div className="nxfp-tfh"><b>ตำแหน่ง</b><span>วัดจากกลางอาคาร 115</span></div>
                    <div className="nxfp-moverow">
                      <div className="nxfp-tfg">
                        <NumField label="ไปทางตะวันออก" unit="ม." value={selCam.x} onCommit={(v) => changeCampus(selCam, { x: v })} />
                        <NumField label="ไปทางเหนือ" unit="ม." value={-selCam.z} onCommit={(v) => changeCampus(selCam, { z: -v })} />
                      </div>
                      <div className="nxfp-pad" role="group" aria-label="เลื่อนทีละครึ่งเมตร ตามที่เห็นบนจอ">
                        <button className="nxfp-ic u" aria-label="เลื่อนขึ้น" onClick={() => nudgeCampus(selCam, 0, -1)}><ArrowUp size={17} aria-hidden="true" /></button>
                        <button className="nxfp-ic l" aria-label="เลื่อนไปทางซ้าย" onClick={() => nudgeCampus(selCam, -1, 0)}><ArrowLeft size={17} aria-hidden="true" /></button>
                        <button className="nxfp-ic d" aria-label="เลื่อนลง" onClick={() => nudgeCampus(selCam, 0, 1)}><ArrowDown size={17} aria-hidden="true" /></button>
                        <button className="nxfp-ic r" aria-label="เลื่อนไปทางขวา" onClick={() => nudgeCampus(selCam, 1, 0)}><ArrowRight size={17} aria-hidden="true" /></button>
                      </div>
                    </div>
                    <div className="nxfp-sep" />
                    <div className="nxfp-tfh"><b>หมุน</b><span>ทีละ {CAMPUS_ROT_STEP}°</span></div>
                    <div className="nxfp-rot">
                      <button className="nxfp-ic" aria-label={`หมุนซ้าย ${CAMPUS_ROT_STEP} องศา`} onClick={() => changeCampus(selCam, { rotation: selCam.rotation + CAMPUS_ROT_STEP })}><RotateCcw size={17} aria-hidden="true" /></button>
                      <NumField label="มุมที่หัน" unit="°" step={CAMPUS_ROT_STEP} value={selCam.rotation} onCommit={(v) => changeCampus(selCam, { rotation: v })} />
                      <button className="nxfp-ic" aria-label={`หมุนขวา ${CAMPUS_ROT_STEP} องศา`} onClick={() => changeCampus(selCam, { rotation: selCam.rotation - CAMPUS_ROT_STEP })}><RotateCw size={17} aria-hidden="true" /></button>
                    </div>
                    <div className="nxfp-quick" role="group" aria-label="มุมสำเร็จรูป">
                      {[0, 90, 180, 270].map((a) => <button key={a} aria-pressed={selCam.rotation === a} onClick={() => changeCampus(selCam, { rotation: a })}>{a}°</button>)}
                    </div>
                    <div className="nxfp-sep" />
                    <div className="nxfp-tfh"><b>ขนาด</b><span>{def.size === "none" ? (def.tall ? "ปรับได้เฉพาะความสูง" : "ชิ้นนี้ขนาดตายตัว") : def.size === "len" ? "ปรับความยาว" : def.size === "dep" ? "ปรับหน้ากว้างของร้าน (ตามแนวลึกของปั๊ม)" : "ปรับกว้างและลึก"}</span></div>
                    <div className="nxfp-tfg three">
                      <NumField label={def.size === "area" ? "กว้าง" : "ยาว"} unit="ม." value={selCam.w} disabled={def.size === "none" || def.size === "dep"} onCommit={(v) => changeCampus(selCam, { w: v })} />
                      <NumField label={def.size === "dep" ? "หน้ากว้าง" : "ลึก"} unit="ม." value={selCam.d} disabled={def.size !== "area" && def.size !== "dep"} onCommit={(v) => changeCampus(selCam, { d: v })} />
                      <NumField label="สูง" unit="ม." step={0.1} value={selCam.h ?? def.h} disabled={!def.tall} onCommit={(v) => changeCampus(selCam, { h: v })} />
                    </div>
                    {selCam.type === "forest" && <>
                      {/* ป่า: ความหนาแน่น (ผู้ใช้สั่ง 2569-10-14) — ต้นไม้แต่ละจุดสุ่มคงที่ เพิ่ม % แล้วต้นเดิมยังอยู่ที่เดิม · ป่าโปร่งลงยังช่วยให้ฉากเบาลงด้วย */}
                      <div className="nxfp-sep" />
                      <div className="nxfp-tfh"><b>ความหนาแน่น</b><span>0% = เหลือแต่พื้นป่า · 100% = ทึบเต็มที่</span></div>
                      <div className="nxfp-tfg">
                        <NumField label="ต้นไม้" unit="%" step={PARKING_FILL_STEP * 100} value={Math.round((selCam.fill ?? FOREST_FILL_DEFAULT) * 100)} onCommit={(v) => changeCampus(selCam, { fill: Math.max(0, Math.min(100, v)) / 100 })} />
                      </div>
                    </>}
                    {isBangchakFill(selCam.type) && <>
                      {/* ปั๊มบางจาก: จำนวนรถที่จอดหน้าร้านและลานหลังปั๊ม (ผู้ใช้สั่ง 2569-10-16) */}
                      <div className="nxfp-sep" />
                      <div className="nxfp-tfh"><b>{selCam.type === "bangchak" ? "รถที่จอดในปั๊ม" : "รถที่จอดหน้าร้าน"}</b><span>0% = ไม่มีรถจอด · 100% = เต็มทุกช่อง</span></div>
                      <div className="nxfp-tfg">
                        <NumField label="จอดอยู่" unit="%" step={PARKING_FILL_STEP * 100} value={Math.round((selCam.fill ?? BANGCHAK_FILL_DEFAULT) * 100)} onCommit={(v) => changeCampus(selCam, { fill: Math.max(0, Math.min(100, v)) / 100 })} />
                      </div>
                    </>}
                    {selCam.type === "parking" && <>
                      {/* ลานจอดรถ: ตั้งจำนวนรถที่จอดอยู่ (0% = ลานโล่ง) — ช่องที่ว่างอยู่คือช่องที่รถขับเข้ามาจอด */}
                      <div className="nxfp-sep" />
                      <div className="nxfp-tfh"><b>รถในลาน</b><span>0% = ลานโล่ง · 100% = เต็มทุกช่อง</span></div>
                      <div className="nxfp-tfg">
                        <NumField label="จอดอยู่" unit="%" step={PARKING_FILL_STEP * 100} value={Math.round((selCam.fill ?? PARKING_FILL_DEFAULT) * 100)} onCommit={(v) => changeCampus(selCam, { fill: Math.max(0, Math.min(100, v)) / 100 })} />
                      </div>
                    </>}
                    <div className="nxfp-sep" />
                    <div className="nxfp-acts">
                      <button className="nx-chip" title="กดแล้วกดจุดใหม่บนพื้น — ใช้แทนการลาก" onClick={() => armFromCampus(selCam, true)}><Move size={16} aria-hidden="true" />ย้าย</button>
                      <button className="nx-chip" onClick={() => armFromCampus(selCam, false)}><Copy size={16} aria-hidden="true" />ทำสำเนา</button>
                      <button className="nx-chip" title="ล็อกแล้วกดเลือกและลากในฉากไม่ได้ (กด L) — ใช้กับพื้น ถนน รั้ว ที่วางเสร็จแล้ว" onClick={() => lockCampus(selCam)}><Lock size={16} aria-hidden="true" />ล็อก</button>
                      <button className="nx-chip crit" onClick={() => removeCampus(selCam)}><Trash2 size={16} aria-hidden="true" />เอาออก</button>
                    </div>
                  </div>
                )}
              </div></div>
            );
          })()}
          </div>

          <div className="nxfp-box" hidden={dock !== "list"}>
            <div className="nxfp-tabs" role="tablist">
              <button role="tab" aria-selected={tab === "on"} onClick={() => { setTab("on"); setPage(1); setArm(null); }}>บนผัง {onList.length}</button>
              <button role="tab" aria-selected={tab === "off"} onClick={() => { setTab("off"); setPage(1); }}>ยังไม่วาง {offRows.length}</button>
              <button role="tab" aria-selected={tab === "desk"} onClick={() => { setTab("desk"); setPage(1); setArm(null); }}>โต๊ะ {deskRows.length}</button>
              <button role="tab" aria-selected={tab === "prop"} onClick={() => { setTab("prop"); setPage(1); setArm(null); }}>ของวาง {propList.length}</button>
            </div>
            {tab === "prop" && canAct && level !== "campus" && propGroup === "check" && (
              <div className="nxfp-own nxfp-seq">
                <span className="nxfp-ownh">ลำดับการตรวจของลูกค้า — ชั้นที่วางจุดตรวจตามนี้ไว้ตั้งแต่ 2 จุด จะมีลูกค้าเดินไล่ตามลำดับ</span>
                {checkSeq.map((t, i) => (
                  <div key={`${t}-${i}`} className="nxfp-seqr">
                    <span>{i + 1}. {PROP_BY_TYPE[t]?.label ?? t}</span>
                    <button className="nxfp-ic" aria-label="เลื่อนขึ้น" disabled={i === 0} onClick={() => { const n = [...checkSeq]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; changeSeq(n); }}>↑</button>
                    <button className="nxfp-ic" aria-label="เลื่อนลง" disabled={i === checkSeq.length - 1} onClick={() => { const n = [...checkSeq]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; changeSeq(n); }}>↓</button>
                    <button className="nxfp-ic" aria-label={`เอา ${PROP_BY_TYPE[t]?.label ?? t} ออกจากลำดับ`} onClick={() => changeSeq(checkSeq.filter((_, k) => k !== i))}><X size={16} /></button>
                  </div>
                ))}
                {checkSeq.length === 0 && <span className="nxfp-ownn">ยังไม่มีจุดตรวจในลำดับ</span>}
                <div className="nxfp-seqadd">
                  <Select aria-label="เพิ่มจุดตรวจต่อท้ายลำดับ" value="" onChange={(e) => { if (e.target.value) changeSeq([...checkSeq, e.target.value]); }}>
                    <option value="">+ เพิ่มจุดตรวจต่อท้าย</option>
                    {CHECK_STATION_TYPES.filter((t) => !checkSeq.includes(t)).map((t) => <option key={t} value={t}>{PROP_BY_TYPE[t]?.label ?? t}</option>)}
                  </Select>
                </div>
              </div>
            )}
            <div className="nxfp-grp">{tab === "off" ? "ทั้งทะเบียน" : tab === "prop" ? `วางแล้ว · ${scopeLabel}` : scopeLabel}{layer && tab !== "desk" && tab !== "prop" ? ` · เฉพาะ ${styleOf(layer).label}` : ""}</div>
            {tab === "off" && canEdit && !edit && total > 0 && (
              <div className="nxfp-tip"><span>วางอุปกรณ์ลงผังได้ในโหมดแก้ไข</span><button className="nx-chip" onClick={enterEdit}>เข้าโหมดแก้ไข</button></div>
            )}
            {tab === "prop" && placed.length > 1 && (
              <div className="nxfp-pchips" role="group" aria-label="กรองตามหมวด">
                <button aria-pressed={!propGrp} onClick={() => setPropGrp(null)}>ทั้งหมด {propList.length}</button>
                {placed.map((g) => <button key={g.group} aria-pressed={propGrp === g.group} onClick={() => setPropGrp(propGrp === g.group ? null : g.group)}>{g.label} {g.count}</button>)}
              </div>
            )}
            <div className="nxfp-rows" tabIndex={-1}>
            {total === 0 && (
              <div className="nxfp-none">{tab === "prop" ? (q ? "ไม่พบของวางตามที่ค้นหา" : `ยังไม่มีของวางในส่วนนี้${canEdit ? " — เข้าโหมดแก้ไข แล้วเลือกของจากแถบคลังใต้ฉาก" : ""}`) : tab === "desk" ? (q ? "ไม่พบโต๊ะตามที่ค้นหา" : `ยังไม่มีโต๊ะในส่วนนี้${canEdit ? " — เข้าโหมดแก้ไข เปิดชั้น แล้วเลือกหมวด “โต๊ะทำงาน” ในแถบคลังใต้ฉาก" : ""}`) : tab === "on" ? (q || layer ? "ไม่พบอุปกรณ์ตามที่กรอง" : `ยังไม่มีหมุดในส่วนนี้${canEdit ? " — เข้าโหมดแก้ไข แล้วเปิดแท็บ “ยังไม่วาง” เพื่อเริ่มวาง" : ""}`) : "ไม่มีอุปกรณ์ที่ยังไม่ปักตามที่กรอง"}</div>
            )}
            {tab === "on" && onList.slice((pg - 1) * PER_PAGE, pg * PER_PAGE).map((row) => { if ("m" in row) { const p = row.m, a = linkById.get(p.assetId!)!; return (
              <button key={`m${p.id}`} className="nxfp-dev" aria-pressed={prop === p.id} onClick={() => { if (p.b !== b || p.f !== f) go(p.b, p.f); setProp(p.id); setFly({ x: p.x, y: p.y }); setSel(null); setDesk(null); setArm(null); scrollTo(stageBox.current); }}>
                {thumbs[p.type] ? <img className="nxfp-th sm" src={thumbs[p.type]} alt="" /> : <i className="nxfp-th sm" aria-hidden="true" />}
                <span className="min-w-0"><b className="nxfp-el">{a.assetId}</b><span className="s nxfp-el">{[a.name, propLabel(p), propRoom(p)].filter(Boolean).join(" · ")}</span></span>
                <span className="go">{isProblem(p) && <i className={`nxfp-pdot ${toneOf(p)}`} aria-label="มีปัญหา" />}{`${shortBuilding(buildings[p.b])} · ${shortFloor(buildings[p.b].floors[p.f].name)}`}</span>
              </button>
            ); } const p = row.p; return (
              <button key={p.id} className="nxfp-dev" aria-pressed={sel === p.id} onClick={() => { if (p.b !== b || p.f !== f) go(p.b, p.f); setSel(p.id); setFly({ x: p.x, y: p.y }); setProp(null); setArm(null); scrollTo(stageBox.current); }}>
                <Glyph code={p.asset.categoryCode} />
                <span className="min-w-0"><b className="nxfp-el">{nameOf(p)}</b><span className="s nxfp-el">{line2(p.asset)}</span></span>
                <span className="go">{level === "floor" && !q && !dupOnly ? "" : `${shortBuilding(buildings[p.b])} · ${shortFloor(buildings[p.b].floors[p.f].name)}`}</span>
              </button>
            ); })}
            {tab === "desk" && deskRows.slice((pg - 1) * PER_PAGE, pg * PER_PAGE).map((d) => (
              <button key={d.id} className="nxfp-dev" aria-pressed={desk === d.id} onClick={() => { if (d.b !== b || d.f !== f) go(d.b, d.f); setDesk(d.id); setFly({ x: d.x, y: d.y }); setSel(null); setProp(null); setArm(null); scrollTo(stageBox.current); }}>
                <DeskGlyph />
                <span className="min-w-0"><b className="nxfp-el">{d.employee?.name ?? deskName(d)}</b><span className="s nxfp-el">{[deskName(d), deskRoom(d), d.employee ? `${d.employee.assets.length} อุปกรณ์` : d.occupied ? "มีคนนั่ง" : "ว่าง"].filter(Boolean).join(" · ")}</span></span>
                <span className="go">{level === "floor" && !q ? "" : `${shortBuilding(buildings[d.b])} · ${shortFloor(buildings[d.b].floors[d.f].name)}`}</span>
              </button>
            ))}
            {tab === "prop" && placed.filter((g) => !propGrp || g.group === propGrp).map((g) => (
              <div key={g.group} className="contents">
                <div className="nxfp-grp">{g.label} · {g.count}</div>
                {g.types.map((t) => {
                  // ชนิดที่มีชิ้นเดียวแสดงชิ้นนั้นเลย · หลายชิ้นเป็นแถวพับได้ (ค้นหาอยู่ = กางทุกชนิด)
                  if (t.items.length === 1) return propRowEl(t.items[0], false);
                  const open = !!q || openTypes.has(t.type), first = t.items[0];
                  return (
                    <div key={t.type} className="contents">
                      <button className="nxfp-dev ptype" aria-expanded={open} onClick={() => setOpenTypes((s) => { const n = new Set(s); if (n.has(t.type)) n.delete(t.type); else n.add(t.type); return n; })}>
                        {propIcon(first, true)}
                        <span className="min-w-0"><b className="nxfp-el">{t.label}</b><span className="s nxfp-el">{t.items.length} ชิ้น</span></span>
                        <span className="go"><ChevronDown size={18} aria-hidden="true" className={open ? "nxfp-rot" : undefined} /></span>
                      </button>
                      {open && t.items.map((r) => propRowEl(r, true))}
                    </div>
                  );
                })}
              </div>
            ))}
            {tab === "off" && offRows.slice((pg - 1) * PER_PAGE, pg * PER_PAGE).map(({ a, here: hr }, i, part) => {
              const rf = registryFloor(a.location, buildings), head = level !== "campus" && (i === 0 || part[i - 1].here !== hr);
              return (
                <div key={a.id} className="contents">
                  {head && (
                    <div className="nxfp-grp nxfp-grpa"><span>{hr ? `ทะเบียนระบุว่าอยู่${level === "floor" ? "ชั้นนี้" : "อาคารนี้"}` : "เครื่องอื่น"}</span>
                      {canAct && hr && <button onClick={() => setPicked((ps) => [...ps, ...offRows.filter((r) => r.here && !ps.includes(r.a.id)).map((r) => r.a.id)])}>ติ๊กทั้งกลุ่ม</button>}
                    </div>
                  )}
                  <div className={canAct ? "nxfp-offr" : "contents"}>
                    {canAct && <label className="nxfp-tick"><input type="checkbox" checked={picked.includes(a.id)} onChange={() => togglePick(a.id)} aria-label={`เลือก ${a.assetId} ไว้วางต่อเนื่อง`} /></label>}
                    <button className="nxfp-dev" aria-pressed={arm === a.id} onClick={() => pickOff(a)} disabled={!canAct}>
                      <Glyph code={a.categoryCode} />
                      <span className="min-w-0"><b className="nxfp-el">{assetName(a)}</b><span className="s nxfp-el">{line2(a, true)}</span></span>
                      <span className="go">{!canAct ? "" : arm === a.id ? "กำลังวาง" : picked.includes(a.id) ? `ลำดับ ${picked.indexOf(a.id) + 1}` : level === "floor" ? "วาง" : rf && rf.f >= 0 ? "ไปชั้นนั้น" : ""}</span>
                    </button>
                  </div>
                </div>
              );
            })}
            </div>
            {tab === "off" && canAct && (
              <div className="nxfp-qfoot"><span>{picked.length ? `ติ๊กไว้ ${picked.length} เครื่อง` : "ติ๊กเครื่องที่จะวางบนชั้นนี้"}</span>
                {picked.length > 0 && <button className="nx-chip" onClick={() => setPicked([])}>ล้าง</button>}
                <button className="nx-chip pri" disabled={!picked.length || (!!queue && queue.i < queue.ids.length)} onClick={startQueue}>เริ่มวางทีละเครื่อง</button>
              </div>
            )}
            {pages > 1 && (
              <div className="nxfp-pager">
                <button className="nx-chip" disabled={pg <= 1} onClick={() => setPage(pg - 1)}>ก่อนหน้า</button>
                <span>หน้า {pg} / {pages}</span>
                <button className="nx-chip" disabled={pg >= pages} onClick={() => setPage(pg + 1)}>ถัดไป</button>
              </div>
            )}
          </div>
          {dock === "atm" && (
                  <div className="nxfp-atm" data-ui="" role="group" aria-label="แสงและอากาศ">
                    <div className="h"><b>แสงและอากาศ</b><button className="nxfp-ic" aria-label="ปิดแผงแสงและอากาศ" onClick={() => setDock(hasSel ? "sel" : "list")}><X size={18} /></button></div>
                    <div className="nx-seg" role="group" aria-label="ช่วงเวลา">
                      <button onClick={() => setAtmos({ az: 95, el: 22, sun: 0.9, amb: 0.9 })}>เช้า</button>
                      <button onClick={() => setAtmos({ az: 54, el: 66, sun: 1.1, amb: 1 })}>กลางวัน</button>
                      <button onClick={() => setAtmos({ az: -95, el: 14, sun: 0.85, amb: 0.8 })}>เย็น</button>
                    </div>
                    <div className="nx-seg" role="group" aria-label="สภาพอากาศ">
                      {([["clear", "ฟ้าโปร่ง"], ["cloudy", "มีเมฆ"], ["rain", "ฝนตก"], ["fog", "หมอก"]] as const).map(([k, l]) => <button key={k} aria-pressed={atmos.weather === k} onClick={() => setAtmos({ weather: k })}>{l}</button>)}
                    </div>
                    {([["az", "ทิศทางแดด", -180, 180, 1, "°"], ["el", "ความสูงดวงอาทิตย์", 5, 85, 1, "°"], ["sun", "ความเข้มแสงแดด", 0, 2, 0.05, ""], ["amb", "แสงเติมในเงา", 0.2, 1.6, 0.05, ""]] as const).map(([k, l, min, max, step, unit]) => (
                      <label key={k}><span>{l}<b>{k === "az" || k === "el" ? Math.round(atmos[k]) : atmos[k].toFixed(2)}{unit}</b></span><input type="range" min={min} max={max} step={step} value={atmos[k]} disabled={!!night} onChange={(e) => setAtmos({ [k]: Number(e.target.value) })} /></label>
                    ))}
                    <button className="nx-chip" onClick={() => setAtmos(ATMOS_DEFAULT)}>คืนค่าแสงมาตรฐาน</button>
                    {night ? <p className="nx-note">ตอนนี้ฉากเป็นกลางคืน ไม่มีแสงแดด แถบปรับแดดจึงปิดไว้ — ปิด “แสงตามเวลาจริง” ในเมนูมุมมอง (และใช้โหมดสว่างของแอป) เพื่อปรับแดด</p> : null}
                  </div>
          )}
        </aside>
      </div>
      {assignFor !== null && (() => { const d = allDesks.find((x) => x.id === assignFor); return d ? (
        <DeskAssignDialog deskId={d.id} deskName={deskName(d)} currentEmployeeId={d.employee?.id ?? null} employees={employees} onClose={() => setAssignFor(null)} onSaved={() => router.refresh()} />
      ) : null; })()}
      {hud && (
        <div className="nxfb-dock nx-still" role="toolbar" aria-label="แผงของมุมมองเต็มจอ">
          {([["stats", "สถิติ"], ["tools", "เครื่องมือ"], ["list", "รายการ"]] as const).map(([k, l]) => <button key={k} aria-pressed={hudShow[k]} onClick={() => setHudShow((s) => ({ ...s, [k]: !s[k] }))}>{l}</button>)}
          <button title="ซ่อนหรือแสดงแผงทั้งหมด (กด H)" onClick={() => setHudShow((s) => (s.stats || s.tools || s.list ? { stats: false, tools: false, list: false } : { stats: false, tools: true, list: true }))}>{hudShow.stats || hudShow.tools || hudShow.list ? "ซ่อนทั้งหมด" : "แสดงแผง"}</button>
          <button className="out" onClick={toggleHud}>ออกจากเต็มจอ</button>
        </div>
      )}
      {/* ข้อความแจ้งผลของแอปอยู่นอกกล่องที่เต็มจอ จึงมองไม่เห็น — วางอีกตัวไว้ในกล่องเฉพาะตอนเต็มจอ */}
      {hud && fsEl && createPortal(<Toaster theme="system" position="top-center" closeButton />, fsEl)}
      {confirmDialog}{promptDialog}{exitDialog}
      {benchOn && <FloorBench campus={level === "campus"} onConfig={setBench} onClose={() => router.replace("/network/floorplan")} />}
      <UltraDialog mode={ultraAsk ?? "ultra"} open={ultraAsk !== null} onClose={() => setUltraAsk(null)} onConfirm={() => { if (ultraAsk) pickQuality(ultraAsk); setUltraAsk(null); }} />
    </div>
  );
}
