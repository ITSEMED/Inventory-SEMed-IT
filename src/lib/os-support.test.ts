import test from "node:test";
import assert from "node:assert/strict";
import { osSupportStatus } from "./os-support";

test("Windows 10 ทุกรุ่น = หมดการสนับสนุน", () => {
  assert.equal(osSupportStatus("Microsoft Windows 10 Pro", "22H2"), "eos");
  assert.equal(osSupportStatus("Microsoft Windows 10 Home Single Language"), "eos");
});
test("Windows 11 ตาม DisplayVersion", () => {
  assert.equal(osSupportStatus("Microsoft Windows 11 Pro", "23H2"), "eos");
  assert.equal(osSupportStatus("Microsoft Windows 11 Pro", "24H2"), "ok");
  assert.equal(osSupportStatus("Microsoft Windows 11 Home", null), "unknown");
});
test("Windows รุ่นเก่า/Server", () => {
  assert.equal(osSupportStatus("Microsoft Windows 7 Professional"), "eos");
  assert.equal(osSupportStatus("Microsoft Windows 8.1 Pro"), "eos");
  assert.equal(osSupportStatus("Microsoft Windows Server 2012 R2"), "eos");
  assert.equal(osSupportStatus("Microsoft Windows Server 2022"), "ok");
  assert.equal(osSupportStatus(null), "unknown");
  assert.equal(osSupportStatus("Ubuntu 22.04"), "unknown");
});
