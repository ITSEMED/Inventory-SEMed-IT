import { test } from "node:test";
import assert from "node:assert/strict";
import { toProcRow } from "./procurement-request-row";

const baseRequest = {
  id: 1,
  requestNo: "REQ-0001",
  trackToken: "abc123",
  source: "public",
  reporterName: "สมชาย ใจดี",
  reporterPhone: "0812345678",
  requesterEmployeeId: null,
  departmentId: 5,
  neededByDate: new Date("2026-08-15T00:00:00.000Z"),
  reason: "จอเสีย",
  priority: "medium" as const,
  status: "requested" as const,
  poNumber: null,
  vendorName: null,
  verifiedByEmail: null,
  verifyNote: null,
  approvedByEmail: null,
  approveNote: null,
  resolutionNote: null,
  createdAt: new Date("2026-08-01T00:00:00.000Z"),
  closedAt: null,
  department: { name: "สารสนเทศ" },
  items: [] as {
    id: number; lineNo: number; itemDescription: string; quantity: number; issuedQty: number;
    stockItemId: number | null; categoryId: number | null; status: "pending" | "awaiting_stock" | "issued" | "cancelled"; issueMode: string | null;
    createdAssetId: number | null; oldAssetId: number | null; requestKind: string; resolutionNote: string | null;
    category: { code: string; nameTh: string } | null;
    stockItem: { brand: string | null; model: string | null; unitPrice: number | null; unit: string } | null;
  }[],
};

const baseItem: (typeof baseRequest)["items"][number] = {
  id: 10,
  lineNo: 1,
  itemDescription: "จอมอนิเตอร์ 22 นิ้ว",
  quantity: 1,
  issuedQty: 0,
  stockItemId: null,
  categoryId: 2,
  status: "pending",
  issueMode: null,
  createdAssetId: null,
  oldAssetId: null,
  requestKind: "new",
  resolutionNote: null,
  category: { code: "02", nameTh: "จอมอนิเตอร์" },
  stockItem: null,
};

test("toProcRow: department เป็น null → departmentName เป็น null", () => {
  const row = toProcRow({ ...baseRequest, departmentId: null, department: null }, new Map());
  assert.equal(row.departmentName, null);
});

test("toProcRow: item ที่ category เป็น null → categoryCode/categoryLabel เป็น null", () => {
  const row = toProcRow(
    { ...baseRequest, items: [{ ...baseItem, categoryId: null, category: null }] },
    new Map(),
  );
  assert.equal(row.items[0].categoryCode, null);
  assert.equal(row.items[0].categoryLabel, null);
});

test("toProcRow: neededByDate และ closedAt เป็น null → map เป็น null ไม่พัง", () => {
  const row = toProcRow({ ...baseRequest, neededByDate: null, closedAt: null }, new Map());
  assert.equal(row.neededByDate, null);
  assert.equal(row.closedAt, null);
});

test("toProcRow: createdAssetId ที่ไม่มีใน assetById → createdAssetLabel เป็น null ไม่พัง", () => {
  const row = toProcRow(
    { ...baseRequest, items: [{ ...baseItem, createdAssetId: 999 }] },
    new Map(), // ไม่มี id 999 อยู่ใน map
  );
  assert.equal(row.items[0].createdAssetLabel, null);
});

test("toProcRow: แถวข้อมูลครบ map ฟิลด์หลักถูกต้อง", () => {
  const assetById = new Map([[42, { assetId: "11502005" }]]);
  const row = toProcRow(
    {
      ...baseRequest,
      items: [{ ...baseItem, createdAssetId: 42 }],
    },
    assetById,
  );
  assert.equal(row.requestNo, "REQ-0001");
  assert.equal(row.departmentName, "สารสนเทศ");
  assert.equal(row.neededByDate, "2026-08-15T00:00:00.000Z");
  assert.equal(row.createdAt, "2026-08-01T00:00:00.000Z");
  assert.equal(row.items.length, 1);
  assert.equal(row.items[0].categoryLabel, "02 · จอมอนิเตอร์");
  assert.equal(row.items[0].createdAssetLabel, "11502005");
});
