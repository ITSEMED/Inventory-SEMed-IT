import { test } from "node:test";
import assert from "node:assert/strict";
import { countByDeviceType, resolveDeviceType } from "./device-type";

test("ทะเบียนอุปกรณ์ชนะ chassis ของ Agent เสมอ — เป็นแหล่งเดียวที่แยก AIO/Mini PC ได้", () => {
  // เครื่อง AIO จริงในฝูงนี้รายงาน chassisType มาเป็น "Other" (Win32_SystemEnclosure แยกไม่ได้)
  assert.equal(resolveDeviceType("AIO", "Other"), "AIO");
  assert.equal(resolveDeviceType("Mini PC", "Desktop"), "Mini PC");
  assert.equal(resolveDeviceType("Notebook", "Desktop"), "Notebook");
});

test("ไม่ผูกทะเบียน → ใช้ chassis ของ Agent แทน", () => {
  assert.equal(resolveDeviceType(null, "Laptop"), "Notebook");
  assert.equal(resolveDeviceType(null, "Desktop"), "PC");
  assert.equal(resolveDeviceType(undefined, "Server"), "SERVER");
});

test("สรุปไม่ได้ → unknown ห้ามเดาเป็น PC", () => {
  // "Other"/"Tablet" คือถังรวมที่ AIO/Mini PC ตกลงไปปนของที่ไม่รู้จักจริง เดาไม่ได้
  assert.equal(resolveDeviceType(null, "Other"), "unknown");
  assert.equal(resolveDeviceType(null, "Tablet"), "unknown");
  assert.equal(resolveDeviceType(null, null), "unknown");
  assert.equal(resolveDeviceType("", ""), "unknown");
});

test("เทียบค่าแบบไม่สนตัวพิมพ์/ช่องว่าง/ขีด", () => {
  assert.equal(resolveDeviceType("mini pc", null), "Mini PC");
  assert.equal(resolveDeviceType("MINI-PC", null), "Mini PC");
  assert.equal(resolveDeviceType(" notebook ", null), "Notebook");
  assert.equal(resolveDeviceType(null, "laptop"), "Notebook");
});

test("ค่าที่ทะเบียนไม่รู้จัก ตกไปใช้ chassis ต่อ ไม่ใช่ unknown ทันที", () => {
  assert.equal(resolveDeviceType("เครื่องแปลก", "Laptop"), "Notebook");
});

test("countByDeviceType คืนเฉพาะถังที่มีของ เรียงตามลำดับคงที่ ไม่เรียงตามจำนวน", () => {
  const out = countByDeviceType(["PC", "Notebook", "Notebook", "unknown", "AIO"]);
  assert.deepEqual(
    out.map((b) => [b.type, b.count]),
    [["Notebook", 2], ["PC", 1], ["AIO", 1], ["unknown", 1]]
  );
  assert.deepEqual(countByDeviceType([]), []);
});
