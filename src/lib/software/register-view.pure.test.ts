import { test } from "node:test";
import assert from "node:assert/strict";
import {
  departmentsText, filterRegister, isFiltered, kindCounts, lacksProof, matchesFollow, registerYear, sortRegister, splitRegistrationNo, termText, yearCounts,
  EMPTY_REGISTER_FILTER, type RegisterFilter, type RegisterItem,
} from "./register-view.pure";

const item = (over: Partial<RegisterItem> = {}): RegisterItem => ({
  registrationNo: "EXT-APP-2562-0002", type: "external", category: "APP", name: "Vmware Cloud Director", description: "โปรแกรมจัดการ Cloud", licenseType: "ลิขสิทธิ์ 3 เดือน",
  isPerpetual: false, expiryISO: "2025-01-31", expiryLabel: "31 ม.ค. 2568", daysToExpiry: -614, onPc: false, onCloud: true, onServer: false,
  departmentNames: ["เทคโนโลยีสารสนเทศ"], attachmentCount: 1, derived: "expired", ...over,
});

test("เลขทะเบียน: อ่านปี พ.ศ. และแยกส่วนหน้า/ปี-ลำดับ · รูปแบบไม่มาตรฐานไม่พัง", () => {
  assert.equal(registerYear("EXT-APP-2562-0002"), 2562);
  assert.equal(registerYear("INT-APP-2567-0011"), 2567);
  assert.equal(registerYear("ABC"), null);
  assert.deepEqual(splitRegistrationNo("EXT-UTL-2569-0001"), { head: "EXT-UTL-", tail: "2569-0001" });
  assert.deepEqual(splitRegistrationNo("ABC"), { head: "", tail: "ABC" });
});

test("จำนวนรายปี: ต่อเนื่องจากปีแรกถึงปีล่าสุด ปีที่ไม่มีรายการเป็น 0 และข้ามเลขทะเบียนที่อ่านปีไม่ได้", () => {
  const rows = [item({ registrationNo: "EXT-APP-2554-0001" }), item({ registrationNo: "EXT-APP-2556-0001" }), item({ registrationNo: "INT-APP-2556-0002" }), item({ registrationNo: "X" })];
  assert.deepEqual(yearCounts(rows), [{ year: 2554, count: 1 }, { year: 2555, count: 0 }, { year: 2556, count: 2 }]);
  assert.deepEqual(yearCounts([]), []);
});

test("กลุ่มตามเลขทะเบียน: เฉพาะกลุ่มที่มีรายการ เรียงภายนอกก่อนภายใน", () => {
  const rows = [item({ type: "internal", category: "APP" }), item(), item({ category: "SYS" }), item()];
  assert.deepEqual(kindCounts(rows).map((k) => [k.kind, k.count]), [["external-APP", 2], ["external-SYS", 1], ["internal-APP", 1]]);
  assert.equal(kindCounts(rows)[1].label, "ภายนอก · SYSTEM");
});

test("สิ่งที่ต้องติดตาม: ยังไม่แนบหลักฐานไม่นับรายการที่ยกเลิกแล้ว", () => {
  assert.equal(lacksProof(item({ attachmentCount: 0, derived: "active" })), true);
  assert.equal(lacksProof(item({ attachmentCount: 0, derived: "cancelled" })), false);
  assert.equal(lacksProof(item({ attachmentCount: 2 })), false);
  assert.equal(matchesFollow(item(), "expired"), true);
  assert.equal(matchesFollow(item(), "nearExpiry"), false);
  assert.equal(matchesFollow(item({ attachmentCount: 0 }), "noproof"), true);
  assert.equal(matchesFollow(item({ derived: "cancelled" }), "all"), true);
});

test("กรอง: รวมเงื่อนไขทุกตัว ค้นหาได้จากเลขทะเบียน ชื่อ รายละเอียด และประเภทสิทธิ์", () => {
  const rows = [
    item(),
    item({ registrationNo: "EXT-UTL-2565-0001", category: "UTL", name: "Xcitium", onCloud: false, onPc: true, departmentNames: ["บัญชี", "การตลาด"], derived: "active" }),
    item({ registrationNo: "INT-APP-2567-0003", type: "internal", name: "ระบบคิว", onServer: true, derived: "active", licenseType: "ภายใน" }),
  ];
  const f = (over: Partial<RegisterFilter>) => filterRegister(rows, { ...EMPTY_REGISTER_FILTER, ...over }).map((r) => r.registrationNo);
  assert.equal(f({}).length, 3);
  assert.deepEqual(f({ follow: "expired" }), ["EXT-APP-2562-0002"]);
  assert.deepEqual(f({ kind: "external-UTL" }), ["EXT-UTL-2565-0001"]);
  assert.deepEqual(f({ year: 2567 }), ["INT-APP-2567-0003"]);
  assert.deepEqual(f({ platform: "pc" }), ["EXT-UTL-2565-0001"]);
  assert.deepEqual(f({ platform: "cloud" }), ["EXT-APP-2562-0002", "INT-APP-2567-0003"]);
  assert.deepEqual(f({ department: "การตลาด" }), ["EXT-UTL-2565-0001"]);
  assert.deepEqual(f({ query: " xcit " }), ["EXT-UTL-2565-0001"]);
  assert.deepEqual(f({ query: "2567-0003" }), ["INT-APP-2567-0003"]);
  assert.deepEqual(f({ query: "ภายใน" }), ["INT-APP-2567-0003"]);
  assert.deepEqual(f({ platform: "cloud", year: 2562 }), ["EXT-APP-2562-0002"]);
  assert.equal(isFiltered(EMPTY_REGISTER_FILTER), false);
  assert.equal(isFiltered({ ...EMPTY_REGISTER_FILTER, query: "  " }), false);
  assert.equal(isFiltered({ ...EMPTY_REGISTER_FILTER, year: 2567 }), true);
});

test("เรียง: ตามวันหมดอายุให้รายการที่ไม่มีวันหมดอายุอยู่ท้าย และไม่แก้อาร์เรย์เดิม", () => {
  const rows = [
    item({ registrationNo: "C", name: "ข", isPerpetual: true, expiryISO: null }),
    item({ registrationNo: "B", name: "ก", expiryISO: "2027-08-02" }),
    item({ registrationNo: "A", name: "ค", expiryISO: "2025-01-19" }),
  ];
  assert.deepEqual(sortRegister(rows, "expiry").map((r) => r.registrationNo), ["A", "B", "C"]);
  assert.deepEqual(sortRegister(rows, "name").map((r) => r.registrationNo), ["B", "C", "A"]);
  assert.deepEqual(sortRegister(rows, "no").map((r) => r.registrationNo), ["A", "B", "C"]);
  assert.equal(rows[0].registrationNo, "C");
});

test("ข้อความในแถว: อายุสิทธิ์และแผนกที่ใช้", () => {
  assert.equal(termText(item()), "ถึง 31 ม.ค. 2568 · เลยมา 614 วัน");
  assert.equal(termText(item({ daysToExpiry: 299, expiryLabel: "2 ส.ค. 2570" })), "ถึง 2 ส.ค. 2570 · เหลือ 299 วัน");
  assert.equal(termText(item({ isPerpetual: true })), "ตลอดชีพ");
  assert.equal(termText(item({ expiryISO: null, daysToExpiry: null })), "ไม่ได้ระบุวันหมดอายุ");
  assert.equal(departmentsText([]), "ไม่ได้ระบุแผนก");
  assert.equal(departmentsText(["ก", "ข"]), "ก · ข");
  assert.equal(departmentsText(["ก", "ข", "ค", "ง"]), "ก และอีก 3 แผนก");
});
