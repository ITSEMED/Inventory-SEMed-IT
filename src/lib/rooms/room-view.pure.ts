/**
 * ตรรกะของหน้า "อุปกรณ์ตามห้อง" (/rooms) — แหล่งเดียวของการอ่าน "เบาะแส" จากช่องสถานที่แบบข้อความเดิม
 * (Asset.location) ว่าเครื่องที่ยังไม่ระบุห้องน่าจะอยู่อาคาร/ชั้นไหน
 *
 * ใช้ร่วมกัน 3 ที่ ต้องได้ผลตรงกันเสมอ: ตัวเลขในหน้า /rooms · ตัวกรองของ /rooms/unassigned ·
 * action กำหนดห้องทั้งแผนก (lib/actions/asset-room.ts) — จำนวนที่ปุ่มบอกจึงเท่ากับจำนวนที่ถูกแก้จริง
 */

/** สาขาที่อาคาร (Site.kind = building) สังกัด — Asset.siteId ของเครื่องในอาคารชี้มาที่สาขานี้ ไม่ใช่ที่อาคาร */
export const CAMPUS_BRANCH_CODE = "HOSPITAL";

export type SiteLite = { id: number; code: string; name: string; kind: string };

/** เครื่องของ site นี้อยู่ในพื้นที่ที่มีอาคาร (ผังชั้น) ไหม: ตัวอาคารเอง หรือสาขาที่อาคารสังกัด */
export function isCampusSite(site: Pick<SiteLite, "code" | "kind">): boolean {
  return site.kind === "building" || site.code === CAMPUS_BRANCH_CODE;
}

export type LocationClue =
  | { kind: "floor"; building: string; floorNo: number }
  | { kind: "building"; building: string }
  | { kind: "field" }
  | { kind: "other" }
  | { kind: "none" };

/** อ่านช่องสถานที่เดิม เช่น "อาคาร 115 ชั้น 3" → อาคาร 115 ชั้น 3 · "หน้างาน" → เครื่องที่ไม่อยู่ประจำห้อง */
export function parseLocationClue(location: string | null | undefined): LocationClue {
  const loc = (location ?? "").trim();
  if (!loc || loc === "-" || /^n\/?a$/i.test(loc)) return { kind: "none" };
  const floor = loc.match(/อาคาร\s*(\d+)\s*ชั้น\s*(\d+)/);
  if (floor) return { kind: "floor", building: floor[1], floorNo: Number(floor[2]) };
  const building = loc.match(/อาคาร\s*(\d+)/);
  if (building) return { kind: "building", building: building[1] };
  // "หน้้างาน" (วรรณยุกต์ซ้ำ) มีอยู่จริงในข้อมูล
  if (/หน้[้]*างาน|ออกหน่วย/.test(loc)) return { kind: "field" };
  return { kind: "other" };
}

/** กลุ่มของเครื่องที่ยังไม่ระบุห้อง — ลำดับนี้คือลำดับที่แสดงในแถบเบาะแส */
export const CLUE_KINDS = ["floor", "building", "field", "other", "none", "branch"] as const;
export type ClueKind = (typeof CLUE_KINDS)[number];

export const CLUE_LABEL: Record<ClueKind, string> = {
  floor: "ระบุชั้นได้",
  building: "ระบุแค่อาคาร",
  field: "หน้างาน / ออกหน่วย",
  other: "ข้อความอื่น",
  none: "ไม่มีเบาะแส",
  branch: "สาขาอื่น",
};

export function isClueKind(v: string | undefined | null): v is ClueKind {
  return !!v && (CLUE_KINDS as readonly string[]).includes(v);
}

export type FloorLite = { id: number; siteId: number; floorNo: number; name: string };

/** ดัชนีของผังชั้นที่มีอยู่จริง — ใช้ตัดสินว่าเบาะแสชี้ไปชั้นที่มีผังหรือไม่ */
export type PlanIndex = {
  siteById: Map<number, SiteLite>;
  /** รหัสอาคารที่มีผังชั้นอย่างน้อย 1 ชั้น */
  buildingCodes: Set<string>;
  /** "รหัสอาคาร/ชั้น" → id ของผังชั้น */
  floorIdByKey: Map<string, number>;
};

export const floorKey = (buildingCode: string, floorNo: number) => `${buildingCode}/${floorNo}`;

export function buildPlanIndex(sites: SiteLite[], floors: FloorLite[]): PlanIndex {
  const siteById = new Map(sites.map((s) => [s.id, s]));
  const buildingCodes = new Set<string>();
  const floorIdByKey = new Map<string, number>();
  for (const f of floors) {
    const site = siteById.get(f.siteId);
    if (!site) continue;
    buildingCodes.add(site.code);
    floorIdByKey.set(floorKey(site.code, f.floorNo), f.id);
  }
  return { siteById, buildingCodes, floorIdByKey };
}

export type AssetPlace =
  | { kind: "floor"; building: string; floorId: number }
  | { kind: "building"; building: string }
  | { kind: "field" | "other" | "none" | "branch" };

/**
 * เครื่องนี้ (จากสาขา + ช่องสถานที่เดิม) น่าจะอยู่ไหน
 * - เครื่องของสาขาที่ไม่มีอาคาร → "branch" เสมอ ไม่อ่านช่องสถานที่ (คลินิกอาจเขียน "ชั้น 1" ของตัวเอง)
 * - เบาะแสที่ชี้ไปชั้นที่ไม่มีผัง ตกลงมาเป็น "ระบุแค่อาคาร" · ชี้ไปอาคารที่ไม่มีผังเลย ตกเป็น "ข้อความอื่น"
 */
export function placeAsset(asset: { siteId: number | null; location: string | null }, index: PlanIndex): AssetPlace {
  const site = asset.siteId != null ? index.siteById.get(asset.siteId) : undefined;
  if (site && !isCampusSite(site)) return { kind: "branch" };
  const clue = parseLocationClue(asset.location);
  if (clue.kind === "floor") {
    const floorId = index.floorIdByKey.get(floorKey(clue.building, clue.floorNo));
    if (floorId != null) return { kind: "floor", building: clue.building, floorId };
    return index.buildingCodes.has(clue.building) ? { kind: "building", building: clue.building } : { kind: "other" };
  }
  if (clue.kind === "building") {
    return index.buildingCodes.has(clue.building) ? { kind: "building", building: clue.building } : { kind: "other" };
  }
  return { kind: clue.kind };
}

/** ส่วนขยายของชื่อชั้น: "ชั้น 3 · Server Room + IT" → "Server Room + IT" · "ชั้น 2" → "" */
export function floorNote(name: string): string {
  return name.replace(/^\s*ชั้น\s*\d+\s*[·\-–:]?\s*/, "").trim();
}

export type RoomsViewInput = {
  /** เครื่องสถานะ ใช้งาน/สำรอง ทั้งหมด */
  assets: { siteId: number | null; location: string | null; departmentId: number | null; floorRoomId: number | null }[];
  sites: SiteLite[];
  floors: FloorLite[];
  rooms: { id: number; floorPlanId: number; label: string | null; count: number }[];
  departments: { id: number; name: string }[];
};

export type FloorDept = { id: number | null; name: string; waiting: number; all: number };
export type FloorView = {
  id: number;
  floorNo: number;
  note: string;
  /** เครื่องที่ยังไม่ระบุห้อง และช่องสถานที่เดิมชี้มาชั้นนี้ */
  waiting: number;
  rooms: { id: number; label: string; count: number }[];
  /** แผนกของเครื่องที่ช่องสถานที่เดิมชี้มาชั้นนี้ เรียงจากที่รอมากสุด */
  depts: FloorDept[];
};
export type BuildingView = {
  siteId: number;
  code: string;
  name: string;
  /** อาคารนี้อยู่ในพื้นที่ที่ใช้ยอดของ deptCampus ได้ */
  campus: boolean;
  roomCount: number;
  /** เครื่องที่รอของทุกชั้น + ที่บอกแค่อาคาร */
  waiting: number;
  /** เครื่องที่บอกอาคารแต่ไม่บอกชั้น */
  noFloor: number;
  floors: FloorView[];
};
export type RoomsView = {
  total: number;
  assigned: number;
  waiting: number;
  clues: { kind: ClueKind; count: number }[];
  buildings: BuildingView[];
  /** จำนวนเครื่องที่รอมากสุดของชั้นเดียว — ฐานของเส้นสัดส่วนในผังตึก */
  maxFloorWaiting: number;
  /** ต่อแผนก: เครื่องในพื้นที่ที่มีอาคารทั้งหมด (ใช้เมื่อไม่จำกัดตามช่องสถานที่เดิม) */
  deptCampus: Record<number, { waiting: number; all: number }>;
};

export const NO_DEPARTMENT = "ไม่ระบุแผนก";

export function buildRoomsView(input: RoomsViewInput): RoomsView {
  const index = buildPlanIndex(input.sites, input.floors);
  const deptName = new Map(input.departments.map((d) => [d.id, d.name]));
  const clueCount: Record<ClueKind, number> = { floor: 0, building: 0, field: 0, other: 0, none: 0, branch: 0 };
  const floorWaiting = new Map<number, number>();
  const floorDepts = new Map<number, Map<number | null, { waiting: number; all: number }>>();
  const noFloor = new Map<string, number>();
  const deptCampus: RoomsView["deptCampus"] = {};
  let assigned = 0;

  for (const a of input.assets) {
    const waiting = a.floorRoomId == null;
    if (!waiting) assigned++;
    const place = placeAsset(a, index);
    if (place.kind !== "branch" && a.departmentId != null) {
      const d = (deptCampus[a.departmentId] ??= { waiting: 0, all: 0 });
      d.all++;
      if (waiting) d.waiting++;
    }
    if (place.kind === "floor") {
      const depts = floorDepts.get(place.floorId) ?? new Map();
      floorDepts.set(place.floorId, depts);
      const d = depts.get(a.departmentId) ?? { waiting: 0, all: 0 };
      depts.set(a.departmentId, d);
      d.all++;
      if (waiting) d.waiting++;
    }
    if (!waiting) continue;
    clueCount[place.kind]++;
    if (place.kind === "floor") floorWaiting.set(place.floorId, (floorWaiting.get(place.floorId) ?? 0) + 1);
    if (place.kind === "building") noFloor.set(place.building, (noFloor.get(place.building) ?? 0) + 1);
  }

  const roomsByFloor = new Map<number, FloorView["rooms"]>();
  for (const r of input.rooms) {
    const list = roomsByFloor.get(r.floorPlanId) ?? [];
    roomsByFloor.set(r.floorPlanId, list);
    list.push({ id: r.id, label: r.label?.trim() || "(ไม่ตั้งชื่อ)", count: r.count });
  }

  const bySite = new Map<number, FloorLite[]>();
  for (const f of input.floors) bySite.set(f.siteId, [...(bySite.get(f.siteId) ?? []), f]);

  const buildings: BuildingView[] = [];
  for (const [siteId, list] of bySite) {
    const site = index.siteById.get(siteId);
    if (!site) continue;
    // ชั้นบนอยู่บน เหมือนมองตึกจากด้านข้าง
    const floors: FloorView[] = [...list].sort((a, b) => b.floorNo - a.floorNo).map((f) => {
      const depts: FloorDept[] = [...(floorDepts.get(f.id) ?? new Map<number | null, { waiting: number; all: number }>())]
        .map(([id, c]) => ({ id, name: id != null ? deptName.get(id) ?? NO_DEPARTMENT : NO_DEPARTMENT, ...c }))
        .sort((a, b) => b.waiting - a.waiting || b.all - a.all || a.name.localeCompare(b.name, "th"));
      return { id: f.id, floorNo: f.floorNo, note: floorNote(f.name), waiting: floorWaiting.get(f.id) ?? 0, rooms: roomsByFloor.get(f.id) ?? [], depts };
    });
    const nf = noFloor.get(site.code) ?? 0;
    buildings.push({
      siteId, code: site.code, name: site.name, campus: isCampusSite(site), noFloor: nf,
      roomCount: floors.reduce((s, f) => s + f.rooms.length, 0),
      waiting: floors.reduce((s, f) => s + f.waiting, 0) + nf,
      floors,
    });
  }
  // ตึกสูงอยู่ซ้าย
  buildings.sort((a, b) => b.floors.length - a.floors.length || a.code.localeCompare(b.code));

  const total = input.assets.length;
  return {
    total, assigned, waiting: total - assigned,
    clues: CLUE_KINDS.map((kind) => ({ kind, count: clueCount[kind] })),
    buildings,
    maxFloorWaiting: Math.max(0, ...buildings.flatMap((b) => b.floors.map((f) => f.waiting))),
    deptCampus,
  };
}

/** ชั้นที่เปิดไว้ตอนเข้าหน้า: ชั้นที่มีห้องและมีเครื่องรอมากสุด → ไม่มีก็ชั้นที่มีห้อง → ชั้นที่รอมากสุด */
export function defaultFloorId(view: RoomsView): number | null {
  const floors = view.buildings.flatMap((b) => b.floors);
  const pick = (list: FloorView[]) => [...list].sort((a, b) => b.waiting - a.waiting)[0];
  const withRooms = floors.filter((f) => f.rooms.length > 0);
  return (pick(withRooms) ?? pick(floors))?.id ?? null;
}

/** ตัวกรองของ /rooms/unassigned จาก query string: ?clue=<กลุ่ม>[&b=<รหัสอาคาร>][&floor=<id ผังชั้น>] */
export type UnassignedFilter = { clue: ClueKind; building?: string; floorId?: number };

export function matchesUnassignedFilter(place: AssetPlace, filter: UnassignedFilter): boolean {
  if (place.kind !== filter.clue) return false;
  if (filter.building && (place.kind === "floor" || place.kind === "building") && place.building !== filter.building) return false;
  if (filter.floorId != null && place.kind === "floor" && place.floorId !== filter.floorId) return false;
  return true;
}
