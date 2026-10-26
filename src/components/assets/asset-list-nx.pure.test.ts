import { test } from "node:test";
import assert from "node:assert/strict";
import type { AssetRow } from "./asset-list-table";
import { filterOptions, moreFiltersFor, NONE_VALUE, panelTitle, buildMix, careItems, commonSiteOf, detailLines, detailWorthColumn, filterRows, matchMix, mixAxisOf, MIX_OTHER, nameModeOf, isSortKey, panelFacts, sortRows, warrantyInfo, whoWhere } from "./asset-list-nx.pure";

const NOW = Date.parse("2026-10-07T05:00:00Z");
const row = (p: Partial<AssetRow>): AssetRow => ({
  id: 1, assetId: "11001001", itemType: null, deviceName: null, brand: null, series: null, serialNo: null, location: null,
  status: "active", warrantyEnd: null, assignedDate: null, purchasePrice: null, remark: null, assignedEmployee: null, department: null, ...p,
});
const NO_FILTER = { q: "", st: "", type: "", care: "", more: {} as Record<string, string> };

test("อยู่กับใคร / ที่ไหน: มีคนถือขึ้นชื่อคน ไม่มีขึ้นที่ตั้ง ไม่มีทั้งคู่ขึ้นแผนก", () => {
  const held = whoWhere(row({ assignedEmployee: { fullName: "สมชาย ใจดี", nickname: "ชาย" }, location: "อาคาร 115 ชั้น 3", department: { name: "บัญชี" } }), null);
  assert.equal(held.kind, "user");
  assert.match(held.main, /สมชาย/);
  assert.equal(held.sub, "อาคาร 115 ชั้น 3 · บัญชี");

  const fixed = whoWhere(row({ location: "ห้องตรวจ 2", department: { name: "รังสีวิทยา" } }), null);
  assert.deepEqual(fixed, { main: "ห้องตรวจ 2", kind: "place", sub: "รังสีวิทยา" });

  assert.equal(whoWhere(row({ department: { name: "ทะเบียน" } }), null).main, "ทะเบียน");
  assert.equal(whoWhere(row({}), null).kind, "none");
});

test("สาขาขึ้นเฉพาะแถวที่ไม่ได้อยู่สาขาหลักของหมวด", () => {
  const rows = [row({ siteName: "โรงพยาบาล" }), row({ siteName: "โรงพยาบาล" }), row({ siteName: "คลินิกนวนคร" })];
  const common = commonSiteOf(rows);
  assert.equal(common, "โรงพยาบาล");
  assert.equal(whoWhere(row({ location: "ชั้น 1", siteName: "โรงพยาบาล" }), common).sub, "");
  assert.equal(whoWhere(row({ location: "ชั้น 1", siteName: "คลินิกนวนคร" }), common).sub, "คลินิกนวนคร");
});

test("ประกัน: ไม่ระบุ / หมดแล้ว / เหลือไม่เกิน 30 วัน / ยังอีกนาน", () => {
  assert.deepEqual(warrantyInfo(row({}), NOW), { text: "ไม่ระบุ", late: false, known: false });
  assert.equal(warrantyInfo(row({ warrantyEnd: "2025-03-21" }), NOW).late, true);
  assert.match(warrantyInfo(row({ warrantyEnd: "2025-03-21" }), NOW).text, /^หมด /);
  assert.equal(warrantyInfo(row({ warrantyEnd: "2026-10-20" }), NOW).text, "เหลือ 13 วัน");
  assert.equal(warrantyInfo(row({ warrantyEnd: "2029-01-31" }), NOW).late, false);
});

test("เรียงตามชื่อ: เครื่องที่ยังไม่ตั้งชื่ออยู่ท้ายทั้งสองทิศ และ PC-2 มาก่อน PC-10", () => {
  const rows = [row({ assetId: "A1" }), row({ assetId: "A2", deviceName: "PC-10" }), row({ assetId: "A3", deviceName: "PC-2" })];
  assert.deepEqual(sortRows(rows, "name", 1, null).map((r) => r.assetId), ["A3", "A2", "A1"]);
  assert.deepEqual(sortRows(rows, "name", -1, null).map((r) => r.assetId), ["A2", "A3", "A1"]);
});

test("แถบสัดส่วน: เกิน 6 กลุ่มรวมที่เหลือเป็น อื่น ๆ และยอดรวมเท่าจำนวนแถว", () => {
  const types = ["ก", "ก", "ก", "ข", "ข", "ค", "ง", "จ", "ฉ", "ช"];
  const rows = types.map((t, i) => row({ id: i, itemType: t }));
  const mix = buildMix(rows, "generic");
  assert.equal(mix.length, 6);
  assert.equal(mix.at(-1)!.key, MIX_OTHER);
  assert.equal(mix.reduce((s, m) => s + m.count, 0), rows.length);
  assert.equal(rows.filter((r) => matchMix("generic", r, MIX_OTHER, mix, "type")).length, mix.at(-1)!.count);
  assert.equal(buildMix(rows.slice(0, 6), "generic").some((m) => m.key === MIX_OTHER), false);
});

test("คอมพิวเตอร์: SERVER แสดงเป็น Server และคอลัมน์รายละเอียดเป็นระบบปฏิบัติการ + EDR", () => {
  assert.equal(buildMix([row({ deviceType: "SERVER" })], "computer")[0].key, "Server");
  assert.deepEqual(detailLines("computer", row({ osLicenseType: "HOME_OEM", edrInstalled: false }), NOW),
    [{ text: "Windows Home (OEM)", tone: "" }, { text: "ไม่มี EDR", tone: "warn" }]);
  assert.equal(detailLines("generic", row({ deviceName: "ปริ้นเตอร์หน้าห้อง", serialNo: "SN1" }), NOW).some((l) => l.text === "ปริ้นเตอร์หน้าห้อง"), false);
});

test("สถานะ Agent: บรรทัดในคอลัมน์ระบบ + ช่อง 'ยังไม่มี Agent' ไม่นับ Server/Linux/เครื่องยกเลิก/หมวดอื่น", () => {
  const agentOf = (p: Partial<AssetRow>) => detailLines("computer", row(p), NOW).find((l) => l.text.includes("Agent")) ?? null;
  assert.deepEqual(agentOf({ hasAgent: true, agentLastSeen: "2026-10-06T00:00:00Z" }), { text: "Agent", tone: "ok" });
  assert.deepEqual(agentOf({ hasAgent: true, agentLastSeen: "2026-09-17T05:00:00Z" }), { text: "Agent เงียบ 20 วัน", tone: "warn" });
  assert.deepEqual(agentOf({ hasAgent: true, agentLastSeen: null }), { text: "Agent ยังไม่รายงาน", tone: "warn" });
  assert.deepEqual(agentOf({ hasAgent: false }), { text: "ไม่มี Agent", tone: "warn" });
  assert.equal(agentOf({ hasAgent: false, deviceType: "SERVER" }), null);
  assert.equal(agentOf({ hasAgent: false, osLicenseType: "Linux Ubuntu" }), null);
  assert.equal(agentOf({ hasAgent: false, status: "retired" }), null);

  const rows = [
    row({ id: 1, assetId: "A1", hasAgent: false }),
    row({ id: 2, assetId: "A2", hasAgent: true, agentLastSeen: "2026-10-06T00:00:00Z" }),
    row({ id: 3, assetId: "A3", hasAgent: false, deviceType: "SERVER" }),
    row({ id: 4, assetId: "A4", hasAgent: false, status: "lost" }),
  ];
  const mix = buildMix(rows, "computer");
  assert.deepEqual(filterRows(rows, { ...NO_FILTER, care: "noAgent" }, "computer", NOW, mix, "type").map((r) => r.assetId), ["A1"]);
  assert.deepEqual(filterRows(rows, { ...NO_FILTER, more: { agent: "มี Agent" } }, "computer", NOW, mix, "type").map((r) => r.assetId), ["A2"]);
  // หมวดอื่นไม่มี hasAgent — ไม่ขึ้น "ไม่มี Agent" และช่องคอลัมน์ Agent ว่าง
  assert.deepEqual(detailLines("computer", row({}), NOW).some((l) => l.text.includes("Agent")), false);
});

test("กรอง: ช่องต้องดูแลใช้กฎเดิมของหมวด และค้นหาเจอจากที่ตั้ง", () => {
  const rows = [
    row({ id: 1, assetId: "A1", edrInstalled: false, location: "ห้องประชุมใหญ่" }),
    row({ id: 2, assetId: "A2", edrInstalled: true, warrantyEnd: "2020-01-01" }),
  ];
  const mix = buildMix(rows, "computer");
  assert.deepEqual(filterRows(rows, { ...NO_FILTER, care: "noEdr" }, "computer", NOW, mix, "type").map((r) => r.assetId), ["A1"]);
  assert.deepEqual(filterRows(rows, { ...NO_FILTER, care: "warrantyExpired" }, "computer", NOW, mix, "type").map((r) => r.assetId), ["A2"]);
  assert.deepEqual(filterRows(rows, { ...NO_FILTER, q: "ประชุม" }, "computer", NOW, mix, "type").map((r) => r.assetId), ["A1"]);
  assert.equal(careItems("computer").find((c) => c.key === "unassigned")!.label, "ไม่มีผู้ถือครอง");
  assert.equal(careItems("network").some((c) => c.key === "unassigned"), false);
  // ทีวีและกล้องใช้ variant generic ร่วมกับเครื่องพิมพ์ แต่ไม่มีผู้ถือครองเป็นคน
  assert.equal(careItems("generic", "08").some((c) => c.key === "unassigned"), false);
  assert.equal(careItems("generic", "12").some((c) => c.key === "unassigned"), false);
  assert.equal(careItems("generic", "14").some((c) => c.key === "unassigned"), true);
  assert.deepEqual(detailLines("generic", row({ serialNo: "-" }), NOW), []);
});

test("แผงเครื่อง: ช่องที่ไม่มีค่าไม่ขึ้น และมีประกันกับประวัติซ่อมเสมอ", () => {
  const facts = panelFacts("computer", row({ cpu: "i5", deviceType: "PC" }), NOW).map((f) => f.label);
  assert.ok(facts.includes("CPU"));
  assert.ok(!facts.includes("RAM"));
  assert.ok(facts.includes("ประกัน") && facts.includes("ประวัติซ่อม"));
  // จอ: ชนิดคือขนาดหน้าจอ ไม่ขึ้นซ้ำสองบรรทัด · ค่า "-" ไม่ขึ้น
  const mon = panelFacts("monitor", row({ screenSize: "19 นิ้ว", serialNo: "-", remark: "-" }), NOW).map((f) => f.label);
  assert.deepEqual(mon, ["ชนิด", "ประกัน", "ประวัติซ่อม"]);
  // หัวแผง: มีชื่อใช้ชื่อ ไม่มีใช้ยี่ห้อ/รุ่น ไม่มีทั้งคู่ใช้รหัส
  assert.deepEqual(panelTitle(row({ deviceName: "PC-1", brand: "Dell" })), { title: "PC-1", line: "Dell" });
  assert.deepEqual(panelTitle(row({ brand: "Acer", series: "V19" })), { title: "Acer V19", line: "" });
  assert.deepEqual(panelTitle(row({ deviceName: "-" })), { title: "11001001", line: "" });
});

test("หมวดที่ไม่ได้ตั้งชื่ออุปกรณ์: รหัสเป็นตัวหลัก และเรียงตามรหัส", () => {
  const rows = [row({ assetId: "B2" }), row({ assetId: "B1" }), row({ assetId: "B3", deviceName: "เมาส์สำรอง" })];
  assert.equal(nameModeOf(rows), "id");
  assert.equal(nameModeOf([row({ deviceName: "PC-1" }), row({})]), "name");
  assert.equal(nameModeOf([]), "id");
  // ชื่อที่กรอกเป็น "-" ไม่นับว่าตั้งชื่อแล้ว
  assert.equal(nameModeOf([row({ deviceName: "-" }), row({ deviceName: " " })]), "id");
  assert.deepEqual(sortRows(rows, "name", 1, null, "id").map((r) => r.assetId), ["B1", "B2", "B3"]);
});

test("แถบสัดส่วน: ช่องประเภทว่างเกินครึ่งให้แบ่งตามยี่ห้อ และตัวกรองใช้แกนเดียวกัน", () => {
  const rows = [row({ id: 1, brand: "APC" }), row({ id: 2, brand: "APC" }), row({ id: 3, brand: "CHUPHOTIC", itemType: "เครื่องสำรองไฟ" })];
  assert.equal(mixAxisOf(rows, "ups"), "brand");
  const mix = buildMix(rows, "ups");
  assert.deepEqual(mix, [{ key: "APC", count: 2 }, { key: "CHUPHOTIC", count: 1 }]);
  assert.equal(filterRows(rows, { ...NO_FILTER, type: "APC" }, "ups", NOW, mix, mixAxisOf(rows, "ups")).length, 2);
  assert.equal(mixAxisOf([row({ itemType: "Switch" }), row({})], "network"), "type");
});

test("คอลัมน์รายละเอียด: มีค่าน้อยกว่า 1 ใน 5 ของหมวดไม่คุ้มเป็นคอลัมน์", () => {
  const sparse = [row({ serialNo: "S1" }), ...Array.from({ length: 9 }, (_, i) => row({ id: i + 2 }))];
  assert.equal(detailWorthColumn(sparse, "generic", NOW), false);
  assert.equal(detailWorthColumn(sparse.slice(0, 4), "generic", NOW), true);
  assert.equal(detailWorthColumn([row({})], "computer", NOW), true);
});

test("ตัวกรองเพิ่มเติม: ตัวเลือกมาจากค่าที่มีจริง แถวที่ว่างเลือกได้ด้วย ไม่ระบุ และซ้อนกันหลายตัวได้", () => {
  const rows = [
    row({ id: 1, assetId: "A1", brand: "Dell", department: { name: "บัญชี" }, location: "ชั้น 2", osLicenseType: "HOME", edrInstalled: true, deviceType: "PC" }),
    row({ id: 2, assetId: "A2", brand: "Dell", department: { name: "ทะเบียน" }, location: "-", osLicenseType: "NONE", edrInstalled: false, deviceType: "Notebook", assignedEmployee: { fullName: "ก", nickname: null } }),
    row({ id: 3, assetId: "A3", brand: null, department: null, osLicenseType: null, edrInstalled: null, deviceType: "PC" }),
  ];
  const fs = moreFiltersFor("computer"), by = (k: string) => fs.find((f) => f.key === k)!;
  assert.deepEqual(fs.map((f) => f.key), ["dept", "site", "loc", "brand", "kind", "os", "edr", "agent", "holder"]);
  assert.deepEqual(filterOptions(rows, by("brand")), ["Dell", NONE_VALUE]);
  assert.deepEqual(filterOptions(rows, by("loc")), ["ชั้น 2", NONE_VALUE]);
  assert.deepEqual(filterOptions(rows, by("kind")), ["Notebook", "PC"]);
  assert.deepEqual(filterOptions(rows, by("edr")), ["มี EDR", "ไม่มี EDR", NONE_VALUE]);
  const mix = buildMix(rows, "computer"), run = (more: Record<string, string>) => filterRows(rows, { ...NO_FILTER, more }, "computer", NOW, mix, "type").map((r) => r.assetId);
  assert.deepEqual(run({ brand: "Dell" }), ["A1", "A2"]);
  assert.deepEqual(run({ brand: NONE_VALUE }), ["A3"]);
  assert.deepEqual(run({ loc: NONE_VALUE }), ["A2", "A3"]);
  assert.deepEqual(run({ brand: "Dell", edr: "ไม่มี EDR" }), ["A2"]);
  assert.deepEqual(run({ holder: "มีผู้ถือครอง" }), ["A2"]);
  assert.deepEqual(run({ os: "Windows Home", kind: "PC" }), ["A1"]);
  assert.deepEqual(run({ dept: "ไม่มีแผนกนี้" }), []);
  // หมวดอื่นไม่มีตัวกรองระบบปฏิบัติการ/EDR และค่าที่ค้างใน URL จากหมวดคอมพิวเตอร์ไม่ทำให้รายการว่าง
  assert.equal(moreFiltersFor("monitor").some((f) => f.key === "os" || f.key === "edr"), false);
  assert.equal(filterRows(rows, { ...NO_FILTER, more: { edr: "ไม่มี EDR" } }, "monitor", NOW, mix, "type").length, 3);
});

test("ผู้เบิกที่พิมพ์ชื่อเอง: นับเป็นผู้ถือครอง ขึ้นในคอลัมน์ ค้นหาเจอ และไม่อยู่ในกลุ่มไม่มีผู้ถือครอง", () => {
  const typed = row({ id: 1, assetId: "A1", recipientName: "ช่างภายนอก สมศักดิ์", location: "ห้องประชุม" });
  const none = row({ id: 2, assetId: "A2", location: "คลัง IT" });
  assert.deepEqual(whoWhere(typed, null), { main: "ช่างภายนอก สมศักดิ์", kind: "user", sub: "ห้องประชุม" });
  const rows = [typed, none], mix = buildMix(rows, "generic");
  const unassigned = careItems("generic").find((c) => c.key === "unassigned")!;
  assert.deepEqual(rows.filter((r) => unassigned.match(r, NOW)).map((r) => r.assetId), ["A2"]);
  assert.deepEqual(filterRows(rows, { ...NO_FILTER, q: "สมศักดิ์" }, "generic", NOW, mix, "type").map((r) => r.assetId), ["A1"]);
  assert.deepEqual(filterRows(rows, { ...NO_FILTER, more: { holder: "มีผู้ถือครอง" } }, "generic", NOW, mix, "type").map((r) => r.assetId), ["A1"]);
  // พนักงานที่ผูกไว้มาก่อนชื่อที่พิมพ์เอง
  assert.match(whoWhere(row({ recipientName: "ก", assignedEmployee: { fullName: "สมชาย ใจดี", nickname: null } }), null).main, /สมชาย/);
});

test("คอลัมน์เพิ่มเติม: วันที่เพิ่มเรียงตามเวลาจริง ช่องว่างอยู่ท้ายทั้งสองทิศ (ผู้ใช้ขอ 2569-10-17)", () => {
  const rows = [
    row({ assetId: "2001", dateAdded: null }),
    row({ assetId: "15002014", dateAdded: "2026-05-31" }),
    row({ assetId: "16002015", dateAdded: "2026-10-17" }),
    row({ assetId: "16002011", dateAdded: "2025-10-31" }),
  ];
  assert.deepEqual(sortRows(rows, "x:dateAdded", -1, null).map((r) => r.assetId), ["16002015", "15002014", "16002011", "2001"]);
  assert.deepEqual(sortRows(rows, "x:dateAdded", 1, null).map((r) => r.assetId), ["16002011", "15002014", "16002015", "2001"]);
});

test("คอลัมน์เพิ่มเติม: ราคาเรียงตามตัวเลข ไม่ใช่ตัวอักษร (900 < 12,000)", () => {
  const rows = [row({ assetId: "A", purchasePrice: 12000 }), row({ assetId: "B", purchasePrice: 900 }), row({ assetId: "C" })];
  assert.deepEqual(sortRows(rows, "x:price", 1, null).map((r) => r.assetId), ["B", "A", "C"]);
});

test("คีย์เรียงจาก URL: รับเฉพาะคอลัมน์ที่มีจริง", () => {
  assert.equal(isSortKey("x:dateAdded"), true);
  assert.equal(isSortKey("war"), true);
  assert.equal(isSortKey("x:nope"), false);
  assert.equal(isSortKey("x:"), false);
});
