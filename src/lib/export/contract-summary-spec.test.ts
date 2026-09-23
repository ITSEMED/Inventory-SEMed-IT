import { test } from "node:test";
import assert from "node:assert/strict";
import { buildContractSummarySpec, contractTermLabel, resolveContractContact, type ContractSummaryInput } from "./contract-summary-spec";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

function base(over: Partial<ContractSummaryInput> = {}): ContractSummaryInput {
  return {
    contractNo: "CT-2568-0001", title: "เช่า VPS SERVER", kindLabel: "เช่าเครื่อง", siteLabel: null,
    startDate: d("2025-01-14"), endDate: d("2027-06-17"), autoRenew: false, value: 39864, billingCycle: "yearly",
    slaTerms: "การันตี uptime 99.9%", notes: null,
    contact: { name: null, phone: null, email: null },
    vendor: { name: "Network Technical System Co., Ltd.", taxId: "0105555000000", address: "กรุงเทพฯ", primaryContact: { name: "คุณเอ", phone: "021073466", email: null } },
    vendorNameFallback: null,
    assets: [], licenses: [], attachments: [],
    preparedBy: { name: "รัชชานนท์ เสือสิงห์", jobTitle: "เจ้าหน้าที่เทคโนโลยีสารสนเทศ" },
    printedAt: d("2026-09-23"),
    ...over,
  };
}

const headings = (spec: ReturnType<typeof buildContractSummarySpec>) =>
  spec.sections.map((s) => (s.type === "box" ? s.label : s.heading) ?? "");

test("อายุสัญญานับวันสิ้นสุดรวมด้วย — 1 ปีพอดีไม่ใช่ 11 เดือน 30 วัน", () => {
  assert.equal(contractTermLabel(d("2026-04-03"), d("2027-04-02")), "1 ปี");
  assert.equal(contractTermLabel(d("2025-01-14"), d("2027-06-17")), "2 ปี 5 เดือน 4 วัน");
  assert.equal(contractTermLabel(d("2026-01-01"), d("2026-01-31")), "1 เดือน");
});

test("ผู้ติดต่อ: ของสัญญาชนะ ว่างค่อยใช้ผู้ติดต่อหลักของร้านพร้อมกำกับที่มา", () => {
  const own = resolveContractContact(base({ contact: { name: "คุณบี", phone: null, email: null } }));
  assert.deepEqual(own, { name: "คุณบี", phone: null, email: null, fromVendor: false });
  const fb = resolveContractContact(base());
  assert.equal(fb.name, "คุณเอ");
  assert.equal(fb.fromVendor, true);
  const spec = buildContractSummarySpec(base());
  const party = spec.sections.find((s) => s.type === "fields" && s.heading === "คู่สัญญา");
  assert.ok(party && party.type === "fields");
  assert.equal(party.fields.find((f) => f.label === "ผู้ติดต่อ")?.value, "คุณเอ · โทร 021073466 (จากข้อมูลร้าน)");
});

test("สัญญาบริการล้วน (ไม่ผูกเครื่อง/ลิขสิทธิ์) → ขึ้นข้อความบอกว่าเป็นบริการ ไม่ใช่ตารางว่าง", () => {
  const spec = buildContractSummarySpec(base());
  const cov = spec.sections.find((s) => "heading" in s && s.heading?.startsWith("ขอบเขตของสัญญา"));
  assert.ok(cov && cov.type === "text");
  assert.match(cov.value, /สัญญาบริการ/);
});

test("สัญญาลิขสิทธิ์ → ตารางลิขสิทธิ์พร้อมจำนวนที่ซื้อ ไม่มีตารางเครื่อง", () => {
  const spec = buildContractSummarySpec(base({
    licenses: [{ name: "Microsoft 365", planLabel: "Business Basic", totalSeats: 123, expiryDate: d("2027-04-02") }],
  }));
  const h = headings(spec);
  assert.ok(h.some((x) => x.includes("ลิขสิทธิ์ซอฟต์แวร์ (1 รายการ)")));
  assert.ok(!h.some((x) => x.includes("เครื่องที่คุ้มครอง")));
  const t = spec.sections.find((s) => s.type === "table" && s.heading?.includes("ลิขสิทธิ์"));
  assert.ok(t && t.type === "table");
  assert.equal(t.rows[0].seats, "123 สิทธิ์");
});

test("สัญญาเครื่อง → ตารางมี S/N และสถานที่", () => {
  const spec = buildContractSummarySpec(base({
    assets: [{ assetId: "11001005", brand: "Dell", model: "OptiPlex 7090", deviceName: null, serialNo: "ABC123", location: "อาคาร 115 ชั้น 3" }],
  }));
  const t = spec.sections.find((s) => s.type === "table" && s.heading?.includes("เครื่องที่คุ้มครอง"));
  assert.ok(t && t.type === "table");
  assert.deepEqual(t.rows[0], { no: "1", assetId: "11001005", model: "Dell OptiPlex 7090", serial: "ABC123", location: "อาคาร 115 ชั้น 3" });
});

test("ไม่มีไฟล์แนบ → คำเตือนตัวหนา · มีไฟล์ → ตารางรายการไฟล์", () => {
  const none = buildContractSummarySpec(base());
  const warn = none.sections.find((s) => s.type === "text" && s.heading === "เอกสารประกอบในระบบ");
  assert.ok(warn && warn.type === "text" && warn.emphasis === true);
  const some = buildContractSummarySpec(base({ attachments: [{ fileName: "สัญญา.pdf", createdAt: d("2026-09-01") }] }));
  assert.ok(headings(some).includes("เอกสารประกอบในระบบ (1 ไฟล์)"));
});

test("ลายเซ็น 2 ช่อง: ผู้จัดทำเติมชื่อคนพิมพ์ ผู้ตรวจสอบเว้นว่าง + ข้อความรับรอง · เลขเอกสาร = เลขสัญญา · ไม่พิมพ์สถานะ", () => {
  const spec = buildContractSummarySpec(base());
  assert.deepEqual(spec.signatures.map((s) => s.role), ["ผู้จัดทำ", "ผู้ตรวจสอบ"]);
  assert.equal(spec.signatures[0].nameValue, "รัชชานนท์ เสือสิงห์");
  assert.equal(spec.signatures[1].nameValue, undefined);
  assert.equal(spec.signatureNote, "ได้ตรวจสอบแล้วว่าข้อมูลข้างต้นตรงกับสัญญาฉบับจริง");
  assert.equal(spec.formCode, "CT-2568-0001");
  const text = JSON.stringify(spec);
  assert.ok(!/เหลือ \d+ วัน|ใช้งานปกติ|หมดแล้ว/.test(text), "ห้ามพิมพ์สถานะที่เปลี่ยนทุกวันลงกระดาษ");
});
