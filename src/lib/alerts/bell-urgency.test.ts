import { test } from "node:test";
import assert from "node:assert/strict";
import { BELL_GROUP_CATEGORY, rankBellGroups } from "./bell-urgency";
import { ALERT_CATEGORIES } from "./registry";

type G = { key: string; tier: "today" | "backlog"; tone: "red" | "amber" | "sky" | "slate"; urgent?: boolean };
const g = (key: string, tier: "today" | "backlog" = "today"): G => ({ key, tier, tone: "red" });

test("rankBellGroups: กลุ่ม critical ขึ้นก่อน สีตาม severity · กองสะสมอยู่ท้ายไม่แตะ", () => {
  const out = rankBellGroups([g("accessRequests"), g("outofstock"), g("screenOffline"), g("nasDegraded"), g("expirySoon"), g("noowner", "backlog")]);
  assert.deepEqual(out.map((x) => x.key), ["outofstock", "nasDegraded", "accessRequests", "screenOffline", "expirySoon", "noowner"]);
  assert.deepEqual(out.map((x) => x.tone), ["red", "red", "sky", "amber", "red", "red"]);
  assert.deepEqual(out.map((x) => !!x.urgent), [true, true, false, false, false, false]);
});

test("BELL_GROUP_CATEGORY ชี้หมวดที่มีจริงใน registry ทุกตัว", () => {
  const keys = new Set(ALERT_CATEGORIES.map((c) => c.key));
  for (const [group, cat] of Object.entries(BELL_GROUP_CATEGORY)) assert.ok(keys.has(cat), `${group} → ${cat}`);
});
