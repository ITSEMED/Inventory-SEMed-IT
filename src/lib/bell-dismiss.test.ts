import { test } from "node:test";
import assert from "node:assert/strict";
import { bellFingerprint, bellFingerprints, dismissedStillCounted, withoutDismissed } from "./bell-dismiss";
import type { AlertItem } from "./alerts";
import type { BellScopeKey } from "./notify-scope";
import { DEFAULT_POLICY } from "@/lib/policy/policy.pure";

const item = (entityId: number, conditionParts = "x", days: number | null = null): AlertItem => ({ name: `n${entityId}`, sub: "", href: "/", entityId, conditionParts, days });
const ALL = new Set<BellScopeKey>(["it", "his", "crm", "design", "access", "repair", "stock", "nas", "expiry", "backlog"]);

test("ล้างแล้วเลขแดงหักครบ — รวมหมวดที่นับแต่ไม่มีกลุ่มใน popover (คำขอเบิก/ยืม)", () => {
  const a = { pendingRequests: [item(1), item(2)], pendingProcurementRequests: [item(7)], pendingLoanRequests: [item(8)], outOfStock: [item(9)] };
  const dismissed = new Set(bellFingerprints(a, ALL, DEFAULT_POLICY.redTierDays));
  const sub = dismissedStillCounted(a, dismissed, DEFAULT_POLICY.redTierDays);
  assert.equal(sub.it, 2);
  assert.equal(sub.stock, 3);
});

test("รายการใหม่และรายการที่สถานะเปลี่ยนไม่ถูกหัก", () => {
  const before = { overdueRepair: [item(1, "d3"), item(2, "d3")] };
  const dismissed = new Set(bellFingerprints(before, ALL, DEFAULT_POLICY.redTierDays));
  const after = { overdueRepair: [item(1, "d3"), item(2, "d10"), item(3, "d1")] };
  assert.equal(dismissedStillCounted(after, dismissed, DEFAULT_POLICY.redTierDays).repair, 1);
  assert.deepEqual(withoutDismissed("overdueRepair", after.overdueRepair, dismissed).map((x) => x.entityId), [2, 3]);
});

test("หมวดนับถอยหลังนับเฉพาะที่เข้าเกณฑ์แดง · รหัสเดียวกันต่างหมวดไม่ชนกัน", () => {
  const a = { warranty: [item(5, "w", 10), item(6, "w", 80)], sim: [item(5, "s", 3)] };
  const dismissed = new Set(bellFingerprints(a, ALL, DEFAULT_POLICY.redTierDays));
  assert.equal(dismissedStillCounted(a, dismissed, DEFAULT_POLICY.redTierDays).expiry, 2);
  assert.ok(dismissed.has(bellFingerprint("warranty", item(6, "w"))), "ประกันไกลกว่าเกณฑ์แสดงในกลุ่มกองงานสะสม จึงถูกล้างด้วย");
  assert.notEqual(bellFingerprint("warranty", item(5, "w")), bellFingerprint("sim", item(5, "w")));
});

test("ล้างเฉพาะกลุ่มงานของคนนี้ — กลุ่มที่ไม่ได้ดูไม่ถูกเก็บ", () => {
  const a = { pendingRequests: [item(1)], hisPendingRequests: [item(2)] };
  const fps = bellFingerprints(a, new Set<BellScopeKey>(["it"]), DEFAULT_POLICY.redTierDays);
  assert.deepEqual(fps, [bellFingerprint("pendingRequests", item(1))]);
});
