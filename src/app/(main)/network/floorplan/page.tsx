export const dynamic = "force-dynamic";

import { OPEN_TICKET_WHERE, REPAIR_STATUS_LABEL } from "@/lib/repair-status";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { getOperator, hasCap } from "@/lib/actions/_session";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { NxFloorplan } from "@/components/network/nx-floorplan";
import { roomsForFloor, BUILDING, type Room } from "./floor-config";
import { canSeeDeskPeople } from "@/lib/floorplan/desk-access";
import { ONLINE_THRESHOLD_MINUTES } from "@/lib/agent-computers/thresholds.pure";
import { CHECK_SEQUENCE_DEFAULT, CHECK_STATION_TYPES, PROP_CATALOG } from "@/lib/floorplan/props.pure";
import { daysUntil, formatDate } from "@/lib/utils";
import { getSignedUrls } from "@/lib/media";
import type { EdOpening, EdWall, LayoutRoomRow, Side } from "@/lib/floorplan/editor.pure";
import { CAMPUS_PROP_BY_TYPE, type CampusProp } from "@/lib/floorplan/campus-props.pure";
import { viewGate } from "@/components/layout/require-view";

const MAIN_SITE_CODES = ["115", "111", "123"];
// หมวดอุปกรณ์ network/infra ที่วางบนแปลนได้: IP Phone, Access Control, Access Point, CCTV, Network
const PLACEABLE_CATEGORY_CODES = ["06", "10", "11", "12", "13"];

export type PlaceAsset = {
  id: number;
  assetId: string;
  deviceName: string | null;
  categoryCode: string;
  categoryName: string;
  brand: string | null;
  itemType: string | null;
  status: string;
  ip: string | null;
  mac: string | null;
  dept: string | null;
  phone: string | null;      // เบอร์โทร (IP Phone / โทรศัพท์)
  netLabel: string | null;   // ป้ายกำกับอุปกรณ์เครือข่าย (เช่น ZKTeco)
  location: string | null;   // ชื่อสถานที่ติดตั้ง
};

export type PlacementDTO = {
  id: number;
  assetId: number;
  x: number;
  y: number;
  label: string | null;
  asset: PlaceAsset;
};

/** ห้องตามที่เก็บในฐานข้อมูล (สัดส่วน 0..1) พร้อมประเภทการใช้งาน มุมที่ตัด และประตู/หน้าต่าง — ชนิดเดียวกับที่ตัววาดผังบันทึกกลับ */
export type RoomRow = LayoutRoomRow;

/** โต๊ะทำงานบนแผ่นชั้น — employee มีค่าเฉพาะเมื่อผู้ดูอยู่แผนกไอที (desk-access.ts) คนอื่นรู้แค่ occupied */
export type DeskDTO = {
  id: number; x: number; y: number; rotation: number; code: string | null; occupied: boolean;
  /** คอมของคนที่นั่งโต๊ะนี้ตาม Agent: on = ส่งข้อมูลภายใน ONLINE_THRESHOLD_MINUTES (45) นาที · off = มี Agent แต่เงียบ · null = ไม่มี Agent หรือไม่มีคนนั่ง */
  pc: "on" | "off" | null;
  employee: { id: number; name: string; dept: string | null; assets: { assetId: string; name: string | null; category: string }[] } | null;
};
/** ตัวเลือกพนักงานของหน้าต่างผูกโต๊ะ (ส่งให้เฉพาะแผนกไอที) */
export type DeskEmployeeOption = { id: number; name: string; dept: string | null; deskId: number | null };

/** อุปกรณ์ที่ผูกกับของวางได้ (หมวดตามคลัง props.pure.ts) — propId = ของวางที่ผูกอยู่ตอนนี้ */
export type PropLinkAsset = {
  id: number; assetId: string; name: string | null; categoryCode: string; categoryName: string; brand: string | null; itemType: string | null;
  serialNo: string | null; dept: string | null; status: string; /** สถานะจาก Agent ของเครื่องนี้ (null = ไม่มี Agent) */ online: boolean | null; warrantyEnd: string | null; /** วันคงเหลือของประกัน (ติดลบ = หมดแล้ว) */ warrantyDays: number | null; location: string | null; propId: number | null;
  /** ใบซ่อมของทั้งเครื่องที่ยังเปิดอยู่ (ใบล่าสุด) — null = ไม่มี · ทำให้เครื่องเป็นสถานะ "มีปัญหา" สีแดงบนผัง */
  openTicket: { no: string; status: string; days: number; vendor: string | null } | null;
  /** จำนวนใบซ่อมทั้งหมดของเครื่อง (ไม่นับใบที่ลบ) */
  repairCount: number;
};
/** ของวางบนแผ่นชั้น (FloorProp) — assetId = อุปกรณ์ในทะเบียนที่ผูกไว้ (รายละเอียดอยู่ใน linkable ของหน้า) */
export type PropDTO = { id: number; type: string; x: number; y: number; rotation: number; scale: number; assetId: number | null; /** ล็อก = กดเลือกและลากในฉากไม่ได้ แก้ไม่ได้ */ locked?: boolean };

export type FloorDTO = {
  id: number;
  floorNo: number;
  name: string;
  imageUrl: string;
  imageW: number;
  imageH: number;
  rooms: Room[];       // เมตร (สำหรับ renderer เดิม)
  roomsRaw: RoomRow[]; // normalized (สำหรับ editor)
  partitions: EdWall[]; // ผนังกั้น (สัดส่วน 0..1)
  outline: [number, number][] | null; // เส้นรอบอาคารของชั้น (สัดส่วน 0..1) — null = สี่เหลี่ยมเต็มแผ่น
  bgUrl: string | null; // รูปแปลนพื้นหลังของตัววาดผัง (ลิงก์มีอายุ 1 ชม.)
  bgOpacity: number;
  placements: PlacementDTO[];
  desks: DeskDTO[];
  props: PropDTO[];
};

function toAsset(a: {
  id: number; assetId: string; deviceName: string | null; status: string;
  brand: string | null; itemType: string | null; location: string | null;
  category: { code: string; nameTh: string };
  department: { name: string } | null;
  site: { name: string } | null;
  networkDetails: { ipAddress: string | null; macAddress: string | null; label: string | null } | null;
  phoneDetails: { phoneNumber: string | null } | null;
}): PlaceAsset {
  return {
    id: a.id,
    assetId: a.assetId,
    deviceName: a.deviceName,
    categoryCode: a.category.code,
    categoryName: a.category.nameTh,
    brand: a.brand,
    itemType: a.itemType,
    status: a.status,
    ip: a.networkDetails?.ipAddress ?? null,
    mac: a.networkDetails?.macAddress ?? null,
    dept: a.department?.name ?? null,
    phone: a.phoneDetails?.phoneNumber ?? null,
    netLabel: a.networkDetails?.label ?? null,
    location: a.location ?? a.site?.name ?? null,
  };
}

export type BuildingCounts = { ap: number; sw: number; cctv: number; acc: number; phone: number; total: number; active: number };
export type BuildingDTO = {
  siteId: number;
  code: string;
  name: string;
  floors: FloorDTO[];
  counts: BuildingCounts;
  buildingW: number;
  buildingH: number;
  campusX: number | null;
  campusZ: number | null;
  defaultFloors: number | null;
  shape: string | null;
};

const include = {
  category: { select: { code: true, nameTh: true } },
  department: { select: { name: true } },
  site: { select: { name: true } },
  networkDetails: { select: { ipAddress: true, macAddress: true, label: true } },
  phoneDetails: { select: { phoneNumber: true } },
} as const;

const CODE_TO_COUNT: Record<string, keyof BuildingCounts> = { "11": "ap", "13": "sw", "12": "cctv", "10": "acc", "06": "phone" };

async function getData(seePeople: boolean) {
  // wave 1 — query ที่ไม่ขึ้นต่อกัน ยิงพร้อมกัน (sites + หมวด + รายการอุปกรณ์ที่วางได้ + จำนวนต่อห้อง)
  // roomAssetCounts เดิมแยกไปรอเดี่ยว ๆ ทีหลังทั้งที่ไม่ได้ใช้ผลจาก sites/catRows/pickRows เลย — ยกมา
  // ยิงพร้อมกันตั้งแต่ wave นี้ (placementsForCount ยังต้องรอ catIds จาก catRows จึงยังแยกอยู่ด้านล่าง)
  const [sites, catRows, pickRows, roomAssetCounts] = await Promise.all([
    // อาคารหลัก + อาคารใดๆ ที่มีแปลนแล้ว
    prisma.site.findMany({
      where: { OR: [{ code: { in: MAIN_SITE_CODES } }, { floorPlans: { some: {} } }] },
      orderBy: { code: "asc" },
      include: {
        floorPlans: {
          orderBy: { floorNo: "asc" },
          include: {
            placements: { orderBy: { id: "asc" }, include: { asset: { include } } },
            rooms: { orderBy: { sortOrder: "asc" }, include: { openings: { orderBy: { id: "asc" } } } },
            partitions: { orderBy: { id: "asc" } },
            props: { orderBy: { id: "asc" } },
            desks: {
              orderBy: { id: "asc" },
              include: { employee: { select: { id: true, fullName: true, nickname: true, department: { select: { name: true } }, assignedAssets: { where: { status: { in: ["active", "spare", "repair"] } }, orderBy: { assetId: "asc" }, select: { id: true, assetId: true, deviceName: true, category: { select: { nameTh: true } } } } } } },
            },
          },
        },
      },
    }),
    // นับอุปกรณ์เครือข่ายต่ออาคาร (ตามหมวด)
    prisma.assetCategory.findMany({ where: { code: { in: PLACEABLE_CATEGORY_CODES } }, select: { id: true, code: true } }),
    prisma.asset.findMany({
      where: { category: { code: { in: PLACEABLE_CATEGORY_CODES } } },
      orderBy: [{ categoryId: "asc" }, { assetId: "asc" }],
      include,
    }),
    // จำนวนอุปกรณ์ต่อห้อง — คอม/จอ/UPS ไม่ได้ปักหมุด (ปักแล้วรก) จึงโชว์เป็นตัวเลขบนห้องแทน
    prisma.asset.groupBy({
      by: ["floorRoomId"],
      where: { floorRoomId: { not: null }, status: { in: ["active", "spare"] } },
      _count: { _all: true },
    }),
  ]);
  // สถานะออนไลน์จาก Agent: เครื่องที่ส่ง heartbeat ภายใน 45 นาที — ค่าเดียวกับหน้า Agent (Agent ส่งทุก 20 นาที)
  const agents = await prisma.agentDevice.findMany({ where: { assetId: { not: null } }, select: { assetId: true, lastHeartbeatAt: true } });
  const since = Date.now() - ONLINE_THRESHOLD_MINUTES * 60_000, agentOnline = new Map(agents.map((a) => [a.assetId!, !!a.lastHeartbeatAt && a.lastHeartbeatAt.getTime() >= since]));
  const pcOf = (ids: number[]): "on" | "off" | null => { const known = ids.filter((id) => agentOnline.has(id)); return known.length === 0 ? null : known.some((id) => agentOnline.get(id)) ? "on" : "off"; };
  const countByRoom = new Map(roomAssetCounts.map((g) => [g.floorRoomId!, g._count._all]));

  const bgUrls = await getSignedUrls(sites.flatMap((x) => x.floorPlans.flatMap((f) => f.bgImageUrl ?? [])));
  const catCode = new Map(catRows.map((c) => [c.id, c.code]));
  const catIds = catRows.map((c) => c.id);
  // นับ badge ต่ออาคารจาก "อุปกรณ์ที่ปักหมุดบนผังจริง" (DevicePlacement→FloorPlan.siteId) ไม่ใช่ Asset.siteId
  // เพราะตั้งแต่ 2569-08-24 Asset.siteId ของอุปกรณ์ทุกชิ้นในแคมปัสโรงพยาบาลรวมเป็น site เดียว
  // ("HOSPITAL") แล้ว แยกอาคารไม่ได้อีกต่อไป — อาคารจริงรู้ได้จากผังที่ปักหมุดไว้เท่านั้น
  const placementsForCount = await prisma.devicePlacement.findMany({
    where: { asset: { categoryId: { in: catIds } } },
    select: { floorPlan: { select: { siteId: true } }, asset: { select: { categoryId: true, status: true } } },
  });

  const buildings: BuildingDTO[] = sites.map((site) => {
    const counts: BuildingCounts = { ap: 0, sw: 0, cctv: 0, acc: 0, phone: 0, total: 0, active: 0 };
    for (const p of placementsForCount) {
      if (p.floorPlan.siteId !== site.id) continue;
      const code = catCode.get(p.asset.categoryId);
      const key = code ? CODE_TO_COUNT[code] : undefined;
      if (key) { counts[key] += 1; counts.total += 1; }
      if (p.asset.status === "active") counts.active += 1;
    }
    // ขนาดอาคาร (เมตร) — ใช้แปลง normalized → เมตร ให้ renderer เดิม
    const bW = site.buildingW ?? BUILDING.w;
    const bH = site.buildingH ?? BUILDING.h;
    const floors: FloorDTO[] = site.floorPlans.map((f) => {
      const roomsRaw: RoomRow[] = f.rooms.map((r) => ({ id: r.id, x: r.x, y: r.y, w: r.w, h: r.h, label: r.label, kind: r.kind, accent: r.accent, assignable: r.assignable,
        usage: r.usage, cutCorner: r.cutCorner, cutW: r.cutW, cutH: r.cutH,
        openings: r.openings.map((o): EdOpening => ({ side: o.side as Side, pos: o.pos, type: o.type, width: o.width })),
      }));
      const finish = new Map(f.rooms.map((r) => [r.id, [r.floorFinish, r.wallFinish] as const]));
      const outline = Array.isArray(f.outline) && f.outline.length >= 3 ? (f.outline as [number, number][]) : null;
      let rooms: Room[];
      if (roomsRaw.length > 0) {
        // ห้องที่วาดเอง (normalized) → เมตร ตามระบบพิกัดของ renderer เดิม (BUILDING 26×15)
        rooms = roomsRaw.map((r) => ({
          x: r.x * BUILDING.w, y: r.y * BUILDING.h, w: r.w * BUILDING.w, h: r.h * BUILDING.h,
          label: r.label ?? "", kind: (r.kind as Room["kind"]) ?? undefined, accent: (r.accent as Room["accent"]) ?? undefined,
          roomId: r.id, assetCount: countByRoom.get(r.id) ?? 0, usage: r.usage, openings: r.openings, floorFinish: finish.get(r.id)?.[0] ?? null, wallFinish: finish.get(r.id)?.[1] ?? null,
          cut: r.cutCorner === "nw" || r.cutCorner === "ne" || r.cutCorner === "sw" || r.cutCorner === "se" ? { c: r.cutCorner, cw: r.cutW ?? 0.4, ch: r.cutH ?? 0.4 } : null,
        }));
      } else if (site.code === "115") {
        // อาคาร 115 เดิม — ใช้ผัง hardcode + label override
        const overrides = (f.labelOverrides as Record<string, string> | null) ?? {};
        rooms = roomsForFloor(f.floorNo).map((r, i) => (overrides[String(i)] ? { ...r, label: overrides[String(i)] } : r));
      } else {
        rooms = [];
      }
      return {
        id: f.id, floorNo: f.floorNo, name: f.name, imageUrl: f.imageUrl, imageW: f.imageW, imageH: f.imageH, rooms, roomsRaw,
        partitions: f.partitions.map((p) => ({ x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y2 })), outline,
        bgUrl: f.bgImageUrl ? bgUrls[f.bgImageUrl] ?? null : null, bgOpacity: f.bgOpacity,
        placements: f.placements.map((p) => ({ id: p.id, assetId: p.assetId, x: p.x, y: p.y, label: p.label, asset: toAsset(p.asset) })),
        props: f.props.map((p) => ({ id: p.id, type: p.type, x: p.x, y: p.y, rotation: p.rotation, scale: p.scale, assetId: p.assetId, locked: p.locked })),
        desks: f.desks.map((d) => ({
          id: d.id, x: d.x, y: d.y, rotation: d.rotation, code: d.code, occupied: d.employeeId !== null, pc: d.employee ? pcOf(d.employee.assignedAssets.map((a) => a.id)) : null,
          employee: seePeople && d.employee ? {
            id: d.employee.id, name: d.employee.nickname ? `${d.employee.fullName} (${d.employee.nickname})` : d.employee.fullName, dept: d.employee.department?.name ?? null,
            assets: d.employee.assignedAssets.map((a) => ({ assetId: a.assetId, name: a.deviceName, category: a.category.nameTh })),
          } : null,
        })),
      };
    });
    return {
      siteId: site.id, code: site.code, name: site.name, floors, counts,
      buildingW: bW, buildingH: bH, campusX: site.campusX, campusZ: site.campusZ, defaultFloors: site.defaultFloors, shape: site.shape,
    };
  });

  const pickable = pickRows.map(toAsset);

  const employees: DeskEmployeeOption[] = seePeople
    ? (await prisma.employee.findMany({ where: { deletedAt: null, isActive: true }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, nickname: true, department: { select: { name: true } }, floorDesk: { select: { id: true } } } }))
        .map((e) => ({ id: e.id, name: e.nickname ? `${e.fullName} (${e.nickname})` : e.fullName, dept: e.department?.name ?? null, deskId: e.floorDesk?.id ?? null }))
    : [];

  // อุปกรณ์ที่ผูกกับของวางได้: เฉพาะหมวดที่คลังระบุ และยังใช้งานอยู่ (เครื่องที่ผูกไว้แล้วมาด้วยเสมอ แม้เลิกใช้แล้ว จะได้เห็นและเลิกผูกได้)
  const linkCodes = [...new Set(PROP_CATALOG.flatMap((p) => p.asset ?? []))];
  const linkRows = await prisma.asset.findMany({
    where: { category: { code: { in: linkCodes } }, OR: [{ status: { in: ["active", "spare", "repair"] } }, { floorProp: { isNot: null } }] },
    orderBy: { assetId: "asc" },
    select: { id: true, assetId: true, deviceName: true, brand: true, itemType: true, serialNo: true, status: true, warrantyEnd: true, location: true, category: { select: { code: true, nameTh: true } }, department: { select: { name: true } }, floorProp: { select: { id: true } } },
  });
  // ใบซ่อมของเครื่องเหล่านี้: ใบที่ยังเปิดอยู่ (ใบล่าสุดต่อเครื่อง) และจำนวนใบทั้งหมด — "เปิดอยู่" ใช้นิยามกลาง OPEN_TICKET_WHERE (src/lib/repair-status.ts)
  // นับเฉพาะใบซ่อม: คำร้องที่ยังไม่ได้แปลงเป็นใบซ่อมไม่ผูกกับเครื่อง (ดู CONTEXT.md › Placed device)
  const linkIds = linkRows.map((a) => a.id);
  const [openTickets, ticketCounts] = linkIds.length ? await Promise.all([
    prisma.repairTicket.findMany({ where: { ...OPEN_TICKET_WHERE, assetId: { in: linkIds }, assetComponentId: null }, orderBy: { createdAt: "desc" }, select: { assetId: true, ticketNo: true, status: true, createdAt: true, vendorName: true } }),
    prisma.repairTicket.groupBy({ by: ["assetId"], where: { deletedAt: null, assetId: { in: linkIds } }, _count: { _all: true } }),
  ]) : [[], []];
  const openByAsset = new Map<number, (typeof openTickets)[number]>(); for (const t of openTickets) if (!openByAsset.has(t.assetId)) openByAsset.set(t.assetId, t);
  const countByAsset = new Map(ticketCounts.map((c) => [c.assetId, c._count._all]));
  const linkable: PropLinkAsset[] = linkRows.map((a) => ({
    id: a.id, assetId: a.assetId, name: a.deviceName, categoryCode: a.category.code, categoryName: a.category.nameTh, brand: a.brand, itemType: a.itemType, serialNo: a.serialNo,
    dept: a.department?.name ?? null, status: a.status, online: agentOnline.has(a.id) ? agentOnline.get(a.id)! : null, warrantyEnd: a.warrantyEnd ? formatDate(a.warrantyEnd) : null, warrantyDays: daysUntil(a.warrantyEnd), location: a.location, propId: a.floorProp?.id ?? null,
      openTicket: (() => { const t = openByAsset.get(a.id); return t ? { no: t.ticketNo, status: REPAIR_STATUS_LABEL[t.status], days: Math.max(0, -(daysUntil(t.createdAt) ?? 0)), vendor: t.vendorName } : null; })(),
    repairCount: countByAsset.get(a.id) ?? 0,
}));

  // ลำดับจุดตรวจสุขภาพที่ผู้ใช้ตั้ง (ไม่มี = ค่าเริ่มต้น)
  const seqRow = await prisma.appSetting.findUnique({ where: { key: "floorplan_check_sequence" } });
  let checkSequence = CHECK_SEQUENCE_DEFAULT;
  try { const v: unknown = seqRow?.value ? JSON.parse(seqRow.value) : null; if (Array.isArray(v)) checkSequence = v.filter((t): t is string => typeof t === "string" && CHECK_STATION_TYPES.includes(t)); } catch { /* ค่าเสีย = ใช้ค่าเริ่มต้น */ }

  // ของวางระดับแคมปัส (กำแพง ลานจอด ฯลฯ) — ชนิดที่ถูกลบจากคลังภายหลังข้ามไม่ส่ง
  const campusProps: CampusProp[] = (await prisma.campusProp.findMany({ orderBy: { id: "asc" }, select: { id: true, type: true, x: true, z: true, rotation: true, w: true, d: true, h: true, locked: true, fill: true } })).filter((p) => CAMPUS_PROP_BY_TYPE[p.type]);

  const hidRow = await prisma.appSetting.findUnique({ where: { key: "floorplan_hidden_parts" } });
  let hiddenParts: string[] = [];
  try { const v: unknown = hidRow?.value ? JSON.parse(hidRow.value) : null; if (Array.isArray(v)) hiddenParts = v.filter((t): t is string => typeof t === "string"); } catch { /* ค่าเสีย = ไม่ซ่อนอะไร */ }
  return { buildings, pickable, employees, linkable, checkSequence, campusProps, hiddenParts };
}

export default async function FloorPlanPage() {
  const denied = await viewGate("network:view");
  if (denied) return denied;
  const op = await getOperator();
  const [canEdit, seePeople] = await Promise.all([op.isSystemAdmin ? true : hasCap("network:update"), canSeeDeskPeople(op)]);
  const { buildings, pickable, employees, linkable, checkSequence, campusProps, hiddenParts } = await getData(seePeople);

  return (
    <PageShell title="แผนผังอาคาร 3 มิติ" subtitle="ตำแหน่งอุปกรณ์เครือข่ายรายอาคารและรายชั้น">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NxFloorplan buildings={buildings} pickable={pickable} canEdit={canEdit} seePeople={seePeople} employees={employees} linkable={linkable} checkSequence={checkSequence} campusProps={campusProps} hiddenParts={hiddenParts} benchAllowed={op.isSystemAdmin} />
        </div>
      </div>
    </PageShell>
  );
}
