import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAssetRepairTrend } from "./asset-repair-trend";
import { mergeRepairAggregate } from "./utils/maintenance-cost";
import type { AssetRepairHistoryRows } from "./queries/asset-repair-cost";

const d = (s: string) => new Date(s);
// "ตอนนี้" คงที่ = 15 ก.ย. 2569 (2026-09-15) — 12 เดือนย้อนหลังคือ ต.ค. 2568 (2025-10) ถึง ก.ย. 2569
const NOW = d("2026-09-15T10:00:00Z").getTime();

function rows(overrides: Partial<AssetRepairHistoryRows> = {}): AssetRepairHistoryRows {
  return { tickets: [], visits: [], consumables: [], ...overrides };
}

test("แนวโน้มซ่อม: คืน 12 เดือนเสมอ เรียงเก่า→ใหม่ เดือนว่างเป็น 0", () => {
  const pts = buildAssetRepairTrend(rows(), NOW);
  assert.equal(pts.length, 12);
  assert.equal(pts[0].key, "2025-10");
  assert.equal(pts[11].key, "2026-09");
  for (const p of pts) {
    assert.equal(p.count, 0);
    assert.equal(p.cost, 0);
  }
});

test("แนวโน้มซ่อม: ใบซ่อมที่ปิดแล้วนับ 1 ครั้ง + ค่าจริง", () => {
  const pts = buildAssetRepairTrend(
    rows({
      tickets: [
        { id: 1, ticketNo: "RP-1", type: "repair", status: "returned", createdAt: d("2026-06-10"), returnedDate: d("2026-06-12"), cost: 1500, vendorName: null, symptom: null },
      ],
    }),
    NOW,
  );
  const june = pts.find((p) => p.key === "2026-06")!;
  assert.equal(june.count, 1);
  assert.equal(june.cost, 1500);
});

test("แนวโน้มซ่อม: ใบที่ยังไม่ปิด (cost=null) นับ 1 ครั้ง ค่า ฿0 ไม่ error", () => {
  const pts = buildAssetRepairTrend(
    rows({
      tickets: [
        { id: 2, ticketNo: "RP-2", type: "repair", status: "open", createdAt: d("2026-08-01"), returnedDate: null, cost: null, vendorName: null, symptom: null },
      ],
    }),
    NOW,
  );
  const aug = pts.find((p) => p.key === "2026-08")!;
  assert.equal(aug.count, 1);
  assert.equal(aug.cost, 0);
});

test("แนวโน้มซ่อม: visit corrective นับครั้ง+ค่าใช้จ่าย, preventive นับแค่ค่าใช้จ่ายไม่นับครั้ง", () => {
  const pts = buildAssetRepairTrend(
    rows({
      visits: [
        { id: 1, visitDate: d("2026-05-05"), kind: "corrective", totalCost: 800, technicianName: "ช่าง A" },
        { id: 2, visitDate: d("2026-05-20"), kind: "preventive", totalCost: 300, technicianName: "ช่าง B" },
      ],
    }),
    NOW,
  );
  const may = pts.find((p) => p.key === "2026-05")!;
  assert.equal(may.count, 1, "corrective นับครั้ง, preventive ไม่นับ");
  assert.equal(may.cost, 1100, "ค่าใช้จ่ายรวมทั้ง corrective และ preventive");
});

test("แนวโน้มซ่อม: วัสดุสิ้นเปลือง (แบต/หมึก) นับเป็นค่าใช้จ่ายเท่านั้น ไม่นับครั้งซ่อม", () => {
  const pts = buildAssetRepairTrend(
    rows({ consumables: [{ replacedDate: d("2026-04-01"), price: 450 }] }),
    NOW,
  );
  const apr = pts.find((p) => p.key === "2026-04")!;
  assert.equal(apr.count, 0);
  assert.equal(apr.cost, 450);
});

test("แนวโน้มซ่อม: ข้ามปีถูกต้อง (ปี พ.ศ./ค.ศ. ไม่สับสน — เดือนก่อนหน้าอยู่ปี 2025)", () => {
  const pts = buildAssetRepairTrend(
    rows({
      tickets: [
        { id: 3, ticketNo: "RP-3", type: "internal", status: "returned", createdAt: d("2025-11-15"), returnedDate: d("2025-11-16"), cost: 200, vendorName: null, symptom: null },
      ],
    }),
    NOW,
  );
  const nov = pts.find((p) => p.key === "2025-11")!;
  assert.equal(nov.count, 1);
  assert.equal(nov.cost, 200);
});

test("แนวโน้มซ่อม: งานนอกช่วง 12 เดือนถูกตัดออก ไม่ error ไม่นับ", () => {
  const pts = buildAssetRepairTrend(
    rows({
      tickets: [
        { id: 4, ticketNo: "RP-4", type: "repair", status: "returned", createdAt: d("2023-01-01"), returnedDate: d("2023-01-02"), cost: 999, vendorName: null, symptom: null },
      ],
    }),
    NOW,
  );
  const total = pts.reduce((s, p) => s + p.count, 0);
  assert.equal(total, 0);
});

test("แนวโน้มซ่อม: ผลรวม 12 เดือนต้องเท่ากับ mergeRepairAggregate เมื่อข้อมูลทั้งหมดอยู่ในช่วง", () => {
  const data = rows({
    tickets: [
      { id: 1, ticketNo: "RP-1", type: "repair", status: "returned", createdAt: d("2026-06-10"), returnedDate: d("2026-06-12"), cost: 1500, vendorName: null, symptom: null },
      { id: 2, ticketNo: "RP-2", type: "repair", status: "open", createdAt: d("2026-08-01"), returnedDate: null, cost: null, vendorName: null, symptom: null },
    ],
    visits: [
      { id: 1, visitDate: d("2026-05-05"), kind: "corrective", totalCost: 800, technicianName: "ช่าง A" },
      { id: 2, visitDate: d("2026-05-20"), kind: "preventive", totalCost: 300, technicianName: "ช่าง B" },
    ],
    consumables: [{ replacedDate: d("2026-04-01"), price: 450 }],
  });
  const pts = buildAssetRepairTrend(data, NOW);
  const trendCount = pts.reduce((s, p) => s + p.count, 0);
  const trendCost = pts.reduce((s, p) => s + p.cost, 0);

  const agg = mergeRepairAggregate(
    data.tickets.map((t) => t.cost),
    data.visits.map((v) => ({ kind: v.kind, totalCost: v.totalCost })),
    data.consumables.map((c) => c.price),
  );
  assert.equal(trendCount, agg.repairCount, "จำนวนครั้งรวมของกราฟต้องเท่ากับการ์ดสรุป");
  assert.equal(trendCost, agg.totalCost, "ค่าใช้จ่ายรวมของกราฟต้องเท่ากับการ์ดสรุป");
});
