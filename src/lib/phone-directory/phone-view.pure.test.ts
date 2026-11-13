import { describe, it } from "node:test";
import { DEFAULT_POLICY } from "@/lib/policy/policy.pure";
import assert from "node:assert/strict";
import {
  OTHER_BLOCK, daysLeftLabel, deskSortKey, duplicateNumbers, extensionBlock, formatPhoneNumber, groupByBlock,
  isSimExpiring, matchesPhoneQuery, parseExtension,
} from "./phone-view.pure";

describe("formatPhoneNumber", () => {
  it("จัดเบอร์มือถือ 10 หลักเป็น 0xx-xxx-xxxx ไม่ว่าจะเก็บมาแบบไหน", () => {
    assert.equal(formatPhoneNumber("0807379103"), "080-737-9103");
    assert.equal(formatPhoneNumber("086-3321452"), "086-332-1452");
    assert.equal(formatPhoneNumber("086-307-3585"), "086-307-3585");
  });
  it("ไม่แตะเบอร์รูปแบบอื่น", () => {
    assert.equal(formatPhoneNumber("110"), "110");
    assert.equal(formatPhoneNumber("(02-199-2111) 110"), "(02-199-2111) 110");
    assert.equal(formatPhoneNumber("02-123-4567 ต่อ 101"), "02-123-4567 ต่อ 101");
    assert.equal(formatPhoneNumber("02-199-2111"), "02-199-2111");
  });
});

describe("matchesPhoneQuery", () => {
  it("คำค้นว่างตรงทุกแถว", () => assert.equal(matchesPhoneQuery("  ", "x", "110"), true));
  it("พิมพ์เบอร์ไม่มีขีดก็เจอเบอร์ที่เก็บแบบมีขีด และกลับกัน", () => {
    assert.equal(matchesPhoneQuery("0863073585", "086-307-3585 AIS", "086-307-3585"), true);
    assert.equal(matchesPhoneQuery("080-737", "0807379103", "0807379103"), true);
  });
  it("ตัวเลขน้อยกว่า 3 หลักเทียบแบบข้อความเท่านั้น", () => {
    assert.equal(matchesPhoneQuery("86", "086-307-3585", "086-307-3585"), true);
    assert.equal(matchesPhoneQuery("8-6", "0807379103", "0807379103"), false);
  });
  it("เทียบข้อความไม่สนตัวพิมพ์", () => assert.equal(matchesPhoneQuery("samsung", "7030 Samsung A8", "0621683401"), true));
  it("ไม่ตรงคืน false", () => assert.equal(matchesPhoneQuery("999", "110 Flyingvoice", "110"), false));
});

describe("parseExtension / extensionBlock", () => {
  it("แยกสายนอกในวงเล็บออกจากเบอร์ภายใน", () => {
    assert.deepEqual(parseExtension("(02-199-2111) 110"), { ext: "110", prefix: "02-199-2111" });
    assert.deepEqual(parseExtension("156"), { ext: "156", prefix: null });
  });
  it("เบอร์เต็มไม่ใช่เบอร์ภายใน", () => {
    assert.equal(parseExtension("02-199-2111").ext, null);
    assert.equal(parseExtension("02-123-4567 ต่อ 101").ext, null);
  });
  it("จัดช่วงละ 10 เบอร์", () => {
    assert.equal(extensionBlock("110"), "110–119");
    assert.equal(extensionBlock("168"), "160–169");
    assert.equal(extensionBlock("1001"), OTHER_BLOCK);
    assert.equal(extensionBlock(null), OTHER_BLOCK);
  });
});

describe("groupByBlock", () => {
  it("เรียงเบอร์ในช่วง เรียงช่วง และวางเบอร์อื่นไว้ท้าย", () => {
    const g = groupByBlock(["230", "02-199-2111", "112", "(02-199-2111) 110", "150"].map((number) => ({ number })));
    assert.deepEqual(g.map((x) => x.block), ["110–119", "150–159", "230–239", OTHER_BLOCK]);
    assert.deepEqual(g[0].rows.map((r) => r.number), ["(02-199-2111) 110", "112"]);
  });
  it("เบอร์ภายในเรียงตามค่าตัวเลข", () => assert.ok(deskSortKey("99") < deskSortKey("110")));
});

describe("duplicateNumbers", () => {
  it("คืนเฉพาะเบอร์ที่มีมากกว่า 1 รายการ", () => {
    assert.deepEqual([...duplicateNumbers(["110", "156", "156", "230"])], ["156"]);
    assert.equal(duplicateNumbers(["110"]).size, 0);
  });
});

describe("วันหมดอายุของซิม", () => {
  it("ข้อความวันคงเหลือ", () => {
    assert.equal(daysLeftLabel(111), "อีก 111 วัน");
    assert.equal(daysLeftLabel(0), "หมดอายุวันนี้");
    assert.equal(daysLeftLabel(-7), "เลยมาแล้ว 7 วัน");
  });
  it("เตือนเมื่อเหลือไม่เกิน 30 วันหรือเลยแล้ว ไม่เตือนเมื่อไม่มีวันหมดอายุ", () => {
    assert.equal(isSimExpiring(30, DEFAULT_POLICY.alertWindows.sim), true);
    assert.equal(isSimExpiring(-3, DEFAULT_POLICY.alertWindows.sim), true);
    assert.equal(isSimExpiring(31, DEFAULT_POLICY.alertWindows.sim), false);
    assert.equal(isSimExpiring(null, DEFAULT_POLICY.alertWindows.sim), false);
  });
});
