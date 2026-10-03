import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mapDsmLoadInfo, parseLoadInfoText, DEFAULT_LOW_SPACE_GB, type MappedNas } from "./dsm-map";

const here = path.dirname(fileURLToPath(import.meta.url));
// ข้อมูลทดสอบแก้ค่าซ้อนหลายชั้นตามกรณี — ใช้ any เฉพาะที่นี่ (โครงของ DSM ไม่ได้ประกาศชนิดไว้)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const raw = (): Record<string, any> => JSON.parse(readFileSync(path.join(here, "__fixtures__", "rs1221-load-info.json"), "utf8"));

function mapped(payload: unknown = raw(), threshold?: number): MappedNas {
  const r = mapDsmLoadInfo(payload, threshold != null ? { lowSpaceThresholdGb: threshold } : {});
  assert.equal(r.ok, true, r.ok ? "" : r.error);
  return (r as { ok: true; value: MappedNas }).value;
}

test("ข้อมูลจริง RS1221RP+: ตรงกับที่ Storage Manager แสดง (5 ดิสก์ RAID 5 วอลุ่ม 27.7/7.2 TB)", () => {
  const m = mapped();
  assert.equal(m.model, "RS1221RP+");
  assert.equal(m.name, "NAS-SEMed-01");
  assert.equal(m.bayCount, 8);
  assert.equal(m.disks.length, 5);
  assert.equal(m.pools.length, 1);
  assert.equal(m.volumes.length, 1);

  const pool = m.pools[0];
  assert.equal(pool.raidType, "RAID 5");
  assert.equal(pool.faultTolerance, 1);
  assert.equal(pool.ok, true);
  assert.deepEqual(pool.diskSlots, [1, 2, 3, 4, 5]);
  assert.ok(Math.abs(pool.sizeGb / 1024 - 36.3) < 0.1); // DSM: 36.3 TB

  const vol = m.volumes[0];
  assert.equal(vol.fsType, "btrfs");
  assert.ok(Math.abs(vol.usedGb / 1024 - 27.7) < 0.05); // DSM: ใช้ 27.7 TB
  assert.ok(Math.abs(vol.freeGb / 1024 - 7.2) < 0.05); // DSM: ว่าง 7.2 TB
  assert.ok(Math.abs(vol.sizeGb / 1024 - 34.9) < 0.05);
  assert.equal(vol.isLowSpace, false);

  assert.equal(m.health, "ok");
  assert.deepEqual(m.abnormal, []);
  assert.deepEqual(m.warnings, []);
});

test("เลขช่องใช้ slot_id ไม่ใช่ id (sata1 คือ Drive 2) และเรียงตามช่อง", () => {
  const m = mapped();
  assert.deepEqual(m.disks.map((d) => d.slot), [1, 2, 3, 4, 5]);
  assert.equal(m.disks.find((d) => d.slot === 2)!.deviceId, "sata1");
  assert.equal(m.disks.find((d) => d.slot === 1)!.deviceId, "sata3");
  // pool.diskSlots แปลงจาก id → เลขช่องถูกต้อง
  assert.deepEqual(m.pools[0].diskSlots, [1, 2, 3, 4, 5]);
});

test("ดิสก์ 10TB ตามฉลาก = 9.1 TiB และไม่ใช่ SSD", () => {
  const d = mapped().disks[0];
  assert.equal(d.nominalTb, 10);
  assert.ok(Math.abs(d.sizeGb / 1024 - 9.1) < 0.05);
  assert.equal(d.isSsd, false);
  assert.equal(d.vendor, "Seagate");
  assert.equal(d.model, "ST10000VN000-3AK101");
  assert.equal(d.serial, null); // DSM ส่งค่าว่าง — ต้องไม่กลายเป็น "" ใน DB
  assert.equal(d.temperatureC, 34);
});

test("พื้นที่เหลือต่ำกว่าเกณฑ์: ตั้งเกณฑ์สูงกว่าที่เหลือ → isLowSpace (เทียบด้วยไบต์)", () => {
  assert.equal(mapped(raw(), DEFAULT_LOW_SPACE_GB).volumes[0].isLowSpace, false);
  assert.equal(mapped(raw(), 8000).volumes[0].isLowSpace, true); // เหลือ ~7344 GiB < 8000
  // เกณฑ์เท่ากับที่เหลือพอดี (ปัดแล้ว) ต้องไม่ถือว่าต่ำ ถ้าไบต์จริงยังไม่ต่ำกว่า
  const free = mapped().volumes[0];
  const exactBytes = free.sizeBytes - free.usedBytes;
  assert.equal(mapped(raw(), exactBytes / 2 ** 30).volumes[0].isLowSpace, false);
});

test("วอลุ่มเต็มจนเหลือ 0 ไม่ติดลบ", () => {
  const p = raw();
  p.data.volumes[0].size.used = String(Number(p.data.volumes[0].size.total) + 1000);
  assert.equal(mapped(p).volumes[0].freeGb, 0);
});

test("ดิสก์เสีย (crashed): bay=fail, health=degraded, abnormal มีช่อง", () => {
  const p = raw();
  p.data.disks.find((d: { slot_id: number }) => d.slot_id === 3).status = "crashed";
  const m = mapped(p);
  assert.equal(m.disks.find((d) => d.slot === 3)!.health, "fail");
  assert.equal(m.health, "degraded");
  assert.deepEqual(m.abnormal, ["disk:3"]);
  assert.match(m.reasons[0], /ช่อง 3/);
});

test("สถานะแปลก ๆ ที่ไม่เคยเห็น ถือว่าผิดปกติไว้ก่อน (warn) และเก็บค่าดิบ", () => {
  const p = raw();
  p.data.disks[0].status = "some_new_state";
  const d = mapped(p).disks.find((x) => x.slot === 2)!;
  assert.equal(d.health, "warn");
  assert.equal(d.status, "some_new_state");
});

test("SMART เตือน หรือมี sector เสียที่แก้ไม่ได้ → warn", () => {
  const p = raw();
  p.data.disks[0].smart_status = "warning";
  p.data.disks[1].unc = 4;
  const m = mapped(p);
  assert.equal(m.disks.find((x) => x.slot === 2)!.health, "warn");
  assert.equal(m.disks.find((x) => x.slot === 5)!.health, "warn");
  assert.equal(m.health, "degraded");
});

test("pool degraded: ดิสก์ใน RAID น้อยกว่าที่ออกแบบ → pool ไม่ ok", () => {
  const p = raw();
  p.data.storagePools[0].raids[0].normalDevCount = 4;
  const m = mapped(p);
  assert.equal(m.pools[0].ok, false);
  assert.deepEqual(m.abnormal, ["pool:reuse_1"]);
  assert.equal(m.health, "degraded");
});

test("กำลัง rebuild: pool.rebuilding และดิสก์ที่ rebuild แสดงสถานะ rebuild", () => {
  const p = raw();
  p.data.storagePools[0].is_backgroundbuilding = true;
  p.data.disks[2].action_status_key = "rebuilding";
  const m = mapped(p);
  assert.equal(m.pools[0].rebuilding, true);
  assert.equal(m.pools[0].ok, false);
  assert.equal(m.disks.find((x) => x.slot === 1)!.health, "rebuild");
});

test("วอลุ่มอ่านได้อย่างเดียว หรือสถานะไม่ normal → ผิดปกติ", () => {
  const p = raw();
  p.data.volumes[0].is_writable = false;
  const m = mapped(p);
  assert.equal(m.volumes[0].ok, false);
  assert.equal(m.volumes[0].readOnly, true);
  assert.deepEqual(m.abnormal, ["volume:volume_1"]);
});

test("mdstat ของพาร์ทิชันระบบ [8/5] ไม่เกี่ยว — ไม่มีทางทำให้ degraded (ตัวแปลงไม่อ่าน mdstat)", () => {
  const p = { collectedAt: "2026-10-02T08:00:00Z", loadInfo: raw(), mdstat: "md0 : active raid1 [8/5] [UUUUU___]" };
  assert.equal(mapped(p).health, "ok");
});

test("รับซองจากสคริปต์ { collectedAt, dsmVersion, loadInfo } และคืนเวลาเป็น ISO", () => {
  const m = mapped({ collectedAt: "2026-10-02T14:00:00+07:00", dsmVersion: "7.2.1-69057", loadInfo: raw() });
  assert.equal(m.collectedAt, "2026-10-02T07:00:00.000Z");
  assert.equal(m.dsmVersion, "7.2.1-69057");
});

test("เวลาในซองเพี้ยน → null ไม่ทำให้ล้ม", () => {
  assert.equal(mapped({ collectedAt: "ไม่ใช่วันที่", loadInfo: raw() }).collectedAt, null);
});

test("loadInfo เป็นข้อความที่มีบรรทัด log นำหน้า (เหมือนผลจริงของ synowebapi) ก็อ่านได้", () => {
  const text = `[Line 295] Exec WebAPI:  api=SYNO.Storage.CGI.Storage, version=1, method=load_info, param={}, runner=SYSTEM_ADMIN\n${JSON.stringify(raw(), null, 3)}\n`;
  assert.equal(mapped({ loadInfo: text }).disks.length, 5);
  assert.equal((parseLoadInfoText(text) as { success: boolean }).success, true);
});

test("parseLoadInfoText: ไม่มี JSON → โยน error", () => {
  assert.throws(() => parseLoadInfoText("permission denied"));
});

test("payload เสีย/ว่าง/ไม่ใช่ DSM → ok:false พร้อมข้อความ ไม่โยน", () => {
  for (const bad of [null, "abc", 5, [], {}, { loadInfo: 7 }, { loadInfo: "ไม่มี json" }, { data: "x" }]) {
    const r = mapDsmLoadInfo(bad);
    assert.equal(r.ok, false, JSON.stringify(bad));
  }
});

test("DSM ตอบ success=false → ok:false พร้อม code", () => {
  const r = mapDsmLoadInfo({ success: false, error: { code: 105 }, data: {} });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /105/);
});

test("แปลงได้ 0 ดิสก์และ 0 วอลุ่ม → ok:false (กันลบข้อมูลเดิมทิ้งจาก payload ที่พัง)", () => {
  const p = raw();
  p.data.disks = [];
  p.data.volumes = [];
  const r = mapDsmLoadInfo(p);
  assert.equal(r.ok, false);
});

test("ดิสก์ที่ไม่มีเลขช่อง/ขนาดถูกข้ามพร้อม warning แต่ตัวอื่นยังแปลงได้", () => {
  const p = raw();
  delete p.data.disks[0].slot_id;
  delete p.data.disks[0].num_id;
  const m = mapped(p);
  assert.equal(m.disks.length, 4);
  assert.equal(m.warnings.length, 1);
});

test("ชนิด RAID ที่ไม่รู้จักแสดงเป็นข้อความดิบ tolerance=null; RAID 1 ทนได้ n-1", () => {
  const p = raw();
  p.data.storagePools[0].device_type = "shr_weird";
  const unknown = mapped(p).pools[0];
  assert.equal(unknown.raidType, "SHR WEIRD");
  assert.equal(unknown.faultTolerance, null);
  p.data.storagePools[0].device_type = "raid_1";
  assert.equal(mapped(p).pools[0].faultTolerance, 4);
  p.data.storagePools[0].device_type = "raid_6";
  assert.equal(mapped(p).pools[0].faultTolerance, 2);
});

test("ซอง/ข้อมูลไม่มีชื่อรุ่น ใช้ค่าสำรอง; bay_number ไม่มีใช้จำนวนดิสก์", () => {
  const p = raw();
  delete p.data.env.model_name;
  delete p.data.env.bay_number;
  const m = mapped(p);
  assert.equal(m.model, "Synology");
  assert.equal(m.bayCount, 5);
});

test("ชั่วโมงใช้งานจากส่วน smart ของสคริปต์ จับคู่ด้วยชื่ออุปกรณ์ · HDD ไม่มีอายุคงเหลือ %", () => {
  const raw = JSON.parse(readFileSync(path.join(here, "__fixtures__", "rs1221-load-info.json"), "utf8"));
  const first = raw.data.disks[0];
  const r = mapDsmLoadInfo({ loadInfo: raw, smart: { [first.id]: { powerOnHours: 18412 } } });
  assert.ok(r.ok);
  const d = r.value.disks.find((x) => x.deviceId === first.id)!;
  assert.equal(d.powerOnHours, 18412);
  assert.ok(r.value.disks.filter((x) => x.deviceId !== first.id).every((x) => x.powerOnHours === null));
  assert.ok(r.value.disks.every((x) => x.remainLifePct === null), "HDD ส่ง remain_life = -1 ต้องเป็น null");
});

test("ไม่มีส่วน smart (สคริปต์รุ่นเก่า) → ชั่วโมงใช้งานเป็น null ไม่ error", () => {
  const raw = JSON.parse(readFileSync(path.join(here, "__fixtures__", "rs1221-load-info.json"), "utf8"));
  const r = mapDsmLoadInfo(raw);
  assert.ok(r.ok);
  assert.ok(r.value.disks.every((x) => x.powerOnHours === null));
});
