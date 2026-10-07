import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildPlanIndex, buildRoomsView, defaultFloorId, floorNote, isCampusSite, matchesUnassignedFilter,
  parseLocationClue, placeAsset, type FloorLite, type SiteLite,
} from "./room-view.pure";

const sites: SiteLite[] = [
  { id: 1, code: "111", name: "อาคาร 111", kind: "building" },
  { id: 2, code: "115", name: "อาคาร 115", kind: "building" },
  { id: 14, code: "HOSPITAL", name: "โรงพยาบาล", kind: "branch" },
  { id: 4, code: "LKB", name: "คลินิกลาดกระบัง", kind: "branch" },
];
const floors: FloorLite[] = [
  { id: 10, siteId: 1, floorNo: 1, name: "ชั้น 1" },
  { id: 11, siteId: 1, floorNo: 2, name: "ชั้น 2" },
  { id: 20, siteId: 2, floorNo: 3, name: "ชั้น 3 · Server Room + IT" },
];
const index = buildPlanIndex(sites, floors);

describe("parseLocationClue", () => {
  it("อ่านอาคารและชั้น", () => {
    assert.deepEqual(parseLocationClue("อาคาร 115 ชั้น 3"), { kind: "floor", building: "115", floorNo: 3 });
    assert.deepEqual(parseLocationClue(" อาคาร115ชั้น4 ห้องบัญชี "), { kind: "floor", building: "115", floorNo: 4 });
  });
  it("บอกแค่อาคาร", () => {
    assert.deepEqual(parseLocationClue("อาคาร 111 LAB"), { kind: "building", building: "111" });
  });
  it("เครื่องที่ไม่อยู่ประจำห้อง รวมที่สะกดวรรณยุกต์ซ้ำ", () => {
    for (const v of ["หน้างาน", "หน้้างาน", "ออกหน่วย"]) assert.equal(parseLocationClue(v).kind, "field");
  });
  it("ว่าง ขีด และ N/A ไม่นับเป็นเบาะแส", () => {
    for (const v of [null, undefined, "", "  ", "-", "N/A", "n/a", "NA"]) assert.equal(parseLocationClue(v).kind, "none");
  });
  it("ข้อความอื่น", () => {
    assert.equal(parseLocationClue("คลัง IT").kind, "other");
  });
});

describe("placeAsset", () => {
  it("เครื่องของสาขาที่ไม่มีอาคาร เป็นสาขาอื่นเสมอ ไม่อ่านช่องสถานที่", () => {
    assert.deepEqual(placeAsset({ siteId: 4, location: "อาคาร 115 ชั้น 3" }, index), { kind: "branch" });
  });
  it("เครื่องของสาขาโรงพยาบาลและของตัวอาคารเอง อ่านเบาะแส", () => {
    assert.deepEqual(placeAsset({ siteId: 14, location: "อาคาร 115 ชั้น 3" }, index), { kind: "floor", building: "115", floorId: 20 });
    assert.deepEqual(placeAsset({ siteId: 1, location: "อาคาร 111 ชั้น 1" }, index), { kind: "floor", building: "111", floorId: 10 });
  });
  it("ชี้ชั้นที่ไม่มีผัง ตกเป็นระบุแค่อาคาร · ชี้อาคารที่ไม่มีผัง ตกเป็นข้อความอื่น", () => {
    assert.deepEqual(placeAsset({ siteId: 14, location: "อาคาร 115 ชั้น 9" }, index), { kind: "building", building: "115" });
    assert.deepEqual(placeAsset({ siteId: 14, location: "อาคาร 999 ชั้น 1" }, index), { kind: "other" });
    assert.deepEqual(placeAsset({ siteId: 14, location: "อาคาร 999" }, index), { kind: "other" });
  });
  it("ไม่มีสาขา ถือว่าอยู่ในพื้นที่ที่มีอาคาร", () => {
    assert.deepEqual(placeAsset({ siteId: null, location: null }, index), { kind: "none" });
  });
});

describe("isCampusSite / floorNote", () => {
  it("อาคารและสาขาโรงพยาบาลอยู่ในพื้นที่เดียวกัน", () => {
    assert.equal(isCampusSite(sites[0]), true);
    assert.equal(isCampusSite(sites[2]), true);
    assert.equal(isCampusSite(sites[3]), false);
  });
  it("ตัดคำว่าชั้นออกจากชื่อ", () => {
    assert.equal(floorNote("ชั้น 3 · Server Room + IT"), "Server Room + IT");
    assert.equal(floorNote("ชั้น 2"), "");
    assert.equal(floorNote("ลานจอดรถ"), "ลานจอดรถ");
  });
});

describe("buildRoomsView", () => {
  const view = buildRoomsView({
    sites, floors,
    departments: [{ id: 1, name: "ทะเบียน" }, { id: 2, name: "การตลาด" }],
    rooms: [{ id: 100, floorPlanId: 10, label: "ห้องเวชระเบียน", count: 1 }, { id: 101, floorPlanId: 10, label: null, count: 0 }],
    assets: [
      { siteId: 14, location: "อาคาร 111 ชั้น 1", departmentId: 1, floorRoomId: 100 },
      { siteId: 14, location: "อาคาร 111 ชั้น 1", departmentId: 1, floorRoomId: null },
      { siteId: 14, location: "อาคาร 111 ชั้น 1", departmentId: null, floorRoomId: null },
      { siteId: 14, location: "อาคาร 115 ชั้น 3", departmentId: 2, floorRoomId: null },
      { siteId: 14, location: "อาคาร 115 ชั้น 3", departmentId: 2, floorRoomId: null },
      { siteId: 14, location: "อาคาร 115", departmentId: 2, floorRoomId: null },
      { siteId: 14, location: "หน้างาน", departmentId: 1, floorRoomId: null },
      { siteId: 14, location: "N/A", departmentId: 1, floorRoomId: null },
      { siteId: 14, location: "คลัง IT", departmentId: 1, floorRoomId: null },
      { siteId: 4, location: "ชั้น 1", departmentId: 1, floorRoomId: null },
    ],
  });

  it("ยอดรวม และกลุ่มเบาะแสรวมกันเท่ากับเครื่องที่รอ", () => {
    assert.equal(view.total, 10);
    assert.equal(view.assigned, 1);
    assert.equal(view.waiting, 9);
    assert.equal(view.clues.reduce((s, c) => s + c.count, 0), view.waiting);
    assert.deepEqual(Object.fromEntries(view.clues.map((c) => [c.kind, c.count])), { floor: 4, building: 1, field: 1, other: 1, none: 1, branch: 1 });
  });

  it("ตึกสูงอยู่ก่อน ชั้นบนอยู่บน", () => {
    assert.deepEqual(view.buildings.map((b) => b.code), ["111", "115"]);
    assert.deepEqual(view.buildings[0].floors.map((f) => f.floorNo), [2, 1]);
  });

  it("ชั้น: เครื่องที่รอ ห้อง และแผนก (นับเครื่องที่ระบุห้องแล้วไว้ใน all)", () => {
    const f = view.buildings[0].floors[1];
    assert.equal(f.waiting, 2);
    assert.deepEqual(f.rooms, [{ id: 100, label: "ห้องเวชระเบียน", count: 1 }, { id: 101, label: "(ไม่ตั้งชื่อ)", count: 0 }]);
    assert.deepEqual(f.depts, [
      { id: 1, name: "ทะเบียน", waiting: 1, all: 2 },
      { id: null, name: "ไม่ระบุแผนก", waiting: 1, all: 1 },
    ]);
  });

  it("อาคาร: เครื่องที่ไม่บอกชั้นนับรวมในที่รอของอาคาร", () => {
    const b = view.buildings[1];
    assert.equal(b.noFloor, 1);
    assert.equal(b.waiting, 3);
    assert.equal(b.floors[0].note, "Server Room + IT");
    assert.equal(view.maxFloorWaiting, 2);
  });

  it("ยอดต่อแผนกทั้งพื้นที่ ไม่นับเครื่องของสาขาอื่น", () => {
    assert.deepEqual(view.deptCampus[1], { waiting: 4, all: 5 });
    assert.deepEqual(view.deptCampus[2], { waiting: 3, all: 3 });
  });

  it("เปิดชั้นที่มีห้องก่อน แม้ชั้นอื่นรอเท่ากัน", () => {
    assert.equal(defaultFloorId(view), 10);
  });
});

describe("matchesUnassignedFilter", () => {
  it("กรองตามกลุ่ม อาคาร และชั้น", () => {
    const p = placeAsset({ siteId: 14, location: "อาคาร 115 ชั้น 3" }, index);
    assert.equal(matchesUnassignedFilter(p, { clue: "floor" }), true);
    assert.equal(matchesUnassignedFilter(p, { clue: "floor", floorId: 20 }), true);
    assert.equal(matchesUnassignedFilter(p, { clue: "floor", floorId: 10 }), false);
    assert.equal(matchesUnassignedFilter(p, { clue: "building", building: "115" }), false);
    const b = placeAsset({ siteId: 14, location: "อาคาร 115" }, index);
    assert.equal(matchesUnassignedFilter(b, { clue: "building", building: "115" }), true);
    assert.equal(matchesUnassignedFilter(b, { clue: "building", building: "111" }), false);
  });
});
