---
target: Contracts (สัญญาบริการ/SLA)
total_score: 8
max_score: 16
p0_count: 2
p1_count: 2
p2_count: 1
timestamp: 2026-08-14T07-36-24Z
slug: src-app-main-contracts-page-tsx
---
Method: dual-agent (A: ad8a10f0e8d9000f4 · B: a3f12328b820637b9)

## Design Health Score

Average ≈ 1.9/4 (Acceptable-low) — driven by heuristics #3/#4/#5/#9. Full detail in Assessment A's original report; summarized findings below.

## Design Specificity Verdict

**LLM assessment (A):** พบปัญหาสถาปัตยกรรมที่ร้ายแรงกว่า UI ทั่วไป — หน้า `/contracts` สร้างจาก `Vendor.findMany({include: contracts})` เท่านั้น ไม่มี query ที่ดึง `Contract` ตรงๆ เลย ในขณะที่ `Contract.vendorId` เป็น optional และฟอร์มเอง (Combobox allowCreate) ไม่บังคับให้ตรงกับ vendor ที่มีอยู่ — สัญญาที่พิมพ์ชื่อผู้ขายผิดตัวอักษรเดียวจะ "หาย" จากทุกหน้าจอทันที

**Deterministic scan (B):** ยืนยันด้วยหลักฐานจริง — auth-gate ครบ 5/5 mutation, race-safe contract number generation (retry-on-P2002) ถูกต้อง แต่พบเกณฑ์แจ้งเตือนวันหมดอายุ hardcode แยกกัน 6 จุดใน 5 ไฟล์ ไม่ตรงกัน (60 vs 90) และไม่ผ่าน `ESCALATION_DAYS` ที่ comment ในโค้ดเองบอกว่า "แหล่งเดียว ห้ามเขียนซ้ำที่อื่น"

## Overall Impression

โมดูลนี้มีจุดแข็งเชิง craft (race-safe contract-no generation, cascade delete guard ที่ DB level, comment อธิบายเหตุผลครบ) แต่สถาปัตยกรรม vendor-centric ทำให้ "สัญญาที่ไม่มีผู้ขาย" เป็น edge case ที่ไม่มีทางเข้าถึงได้เลยในระบบเดิม — นี่คือ trust-breaking bug ที่ทั้ง global search และหน้า list ประสบปัญหาร่วมกัน

## What's Working

1. Race-safe contract number generation (retry-on-P2002) ป้องกันเลขสัญญาชนกันเวลามีคนสร้างพร้อมกัน
2. Auth guard ครบทุก mutation (`requireCap("contract:write")`)
3. Escalation ผูกกับระบบกลางถูกต้อง (แม้ hardcode ตัวเลขซ้ำ — แก้แล้ว)
4. Cascade onDelete ที่ DB level ถูกต้องสำหรับ ContractAsset/ContractAttachment
5. `revalidateAll` มี comment อธิบายเหตุผลของทุก path ที่ revalidate

## Priority Issues

**[P0] สัญญาที่ไม่มี vendor ผูก หายจากทุกหน้าจอของระบบ** ✅ **แก้แล้ว**
- What: `/contracts` query จาก `Vendor.findMany` เท่านั้น ไม่มี fallback view สำหรับสัญญาที่ `vendorId: null`
- Why it matters: สัญญา MA/SLA ที่ "หาย" เป็นความเสี่ยงจริงในบริบทโรงพยาบาล — เครื่องพิมพ์/UPS ที่ไม่มีใครต่อสัญญาเพราะไม่มีใครเห็นว่าใกล้หมดอายุ
- Fix ที่ทำ: เพิ่ม query แยกดึงสัญญา orphan (vendorId: null) แสดงเป็นการ์ดเตือนสีเหลืองบนหน้า `/contracts` พร้อมปุ่มแก้ไขอินไลน์ (ContractDialog) ให้ผูก vendor ได้ทันที

**[P0] Global search พาไปหน้าที่ค้นหาไม่เจอสิ่งที่ค้น (broken deep link)** ✅ **แก้แล้ว**
- What: href เดิมพาไป `/contracts?q=<contractNo>` แต่หน้านั้นค้นหาจากฟิลด์ผู้ขายเท่านั้น (ไม่มี contractNo/title ใน searchText) ทำให้ตารางกรองจนว่างทุกครั้ง
- Why it matters: ฟีเจอร์ค้นหาที่ดูเหมือนใช้ได้แต่ให้ผลลัพธ์ว่างเปล่าเป็นระบบ ผู้ใช้จะสรุปผิดว่าไม่มีสัญญานี้ในระบบ
- Fix ที่ทำ: เพิ่ม `vendorId` เข้า select ของ search query แล้วเปลี่ยน href เป็น `/contracts/${vendorId}` เมื่อมี vendor (พาไปหน้าเวนเดอร์ที่แสดงรายละเอียดสัญญาจริง) หรือ `/contracts` เมื่อไม่มี (จะเห็นในการ์ด orphan ที่เพิ่งเพิ่ม)

**[P1] ลบสัญญาไม่มีคำเตือนจำนวน asset ที่ผูกอยู่ + ข้อความ "กู้คืนไม่ได้" กำกวม** ✅ **แก้แล้ว**
- What: `deleteContract` ไม่เตือนจำนวนเครื่องที่ผูกอยู่ก่อนลบ และ confirm dialog เขียนแค่ "กู้คืนไม่ได้" ทั้งที่เป็น soft-delete (`deletedAt`) แต่ระบบไม่มี trash สำหรับ contract จริง (ต่างจาก asset/employee/software)
- Fix ที่ทำ: confirm dialog แสดงจำนวนเครื่องที่ผูกอยู่ (จาก `contract.assetIds.length` ที่มีอยู่แล้วใน client) และแก้ข้อความให้ตรงความจริง ("ลบถาวร กู้คืนเองไม่ได้ (ไม่มีถังขยะสำหรับสัญญา)")

**[P1] QuickAddContractForm เป็น duplicate action entry point ที่ฟิลด์ไม่เท่ากัน — ยังไม่แก้**
- What: เรียก `createContract` เดียวกันแต่ไม่ส่ง contactName/Phone/Email/siteId/notes/assetIds เลย — สัญญาที่สร้างผ่านทางนี้ไม่มีเบอร์โทร/อีเมลผู้ติดต่อติดมาด้วย
- ทำไมยังไม่แก้: ต้องออกแบบ UI ใหม่ (ยุบรวมกับ ContractDialog แบบ minimal mode) เป็นงานที่ใหญ่กว่าขอบเขต bug-fix รอบนี้ — แนะนำ `/impeccable harden` แยก

**[P2] ISP contract มีสองแหล่งข้อมูลคู่ขนานที่ไม่เชื่อมกัน — ยังไม่แก้ (ตั้งใจตามคอมเมนต์ schema)**
- `AssetNetworkDetail.ispContractEnd` กับ `Contract(kind: "isp")` เป็นคนละตารางไม่มี FK เชื่อมกัน — เป็นการตัดสินใจตั้งใจของทีมเดิม (comment ใน schema ยืนยัน) ไม่ใช่บั๊กที่ควรแก้ฝ่ายเดียว

**[Minor] ลิงก์เลขสัญญาในหน้า asset detail (RelatedContractsCard) พาไป `/contracts` เฉยๆ ไม่ deep-link** ✅ **แก้แล้ว**
- เพิ่ม `vendorId` เข้า `RelatedContractItem` type และเปลี่ยน href เป็น `/contracts/${vendorId}` เมื่อมี vendor

## Persona Red Flags

**Alex (power user, จัดซื้อ):** เจอ P0 บ่อยที่สุด — พิมพ์ชื่อผู้ขายผิด 1 ตัวอักษรระหว่างสร้างสัญญาหลายฉบับติดกัน (แก้แล้ว — ตอนนี้เห็นการ์ดเตือน)
**Riley (stress-tester):** พิมพ์ vendorName ว่างได้ทั้ง vendorId และ vendorName เป็น optional → สัญญาไร้ชื่อ ไร้ผู้ขาย หายจาก list แน่นอน 100% (แก้แล้ว — โผล่ในการ์ด orphan แทน)
**Jordan (มือใหม่):** ไม่รู้กฎซ่อนว่าต้องเลือก vendor ที่มีอยู่แล้วเป๊ะๆ — ยังไม่มี warning ตอนพิมพ์ชื่อไม่ match (ยังไม่แก้ เป็น UX เสริม)

## Questions to Consider

- ควรบังคับ vendor ให้ resolve เป็น `vendorId` จริงเสมอ (ไม่ปล่อย freetext) หรือคง fallback view แบบที่เพิ่มไปนี้ต่อไป?
- `QuickAddContractForm` ควรยุบรวมกับ `ContractDialog` เพื่อลดความเสี่ยงข้อมูลไม่ครบหรือไม่?
- ควรรวม `AssetNetworkDetail.ispContractEnd` เข้ากับ `Contract` model ในระยะยาวหรือยอมรับเป็นสองระบบคู่ขนานถาวร?
