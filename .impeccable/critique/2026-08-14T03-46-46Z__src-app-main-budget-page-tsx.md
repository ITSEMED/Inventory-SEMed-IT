---
target: Budget (งบประมาณ/ค่าใช้จ่าย)
total_score: 23
max_score: 40
p0_count: 1
p1_count: 2
p2_count: 3
p3_count: 1
timestamp: 2026-08-14T03-46-46Z
slug: src-app-main-budget-page-tsx
---
Method: dual-agent (A: a733004668c74a272 · B: a643aea79f2080e27)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | มี loading state/toast แต่ auto-save รายเซลล์ในตารางแผนไม่มี feedback เชิงบวก (เห็นแค่ตอน error) |
| 2 | Match System / Real World | 2 | ป้าย "ปีงบ" ชวนเข้าใจผิดว่าตรงปีงบราชการ (ต.ค.-ก.ย.) ที่ `currentFiscalYearBE()` ใช้จริงในโมดูลอื่น แต่ในโมดูลนี้เดือนอ้างอิงปฏิทิน ม.ค.-ธ.ค. ตามที่คอมเมนต์ใน `budget-aggregate.ts` ระบุไว้ตรงๆ (เป็นการตัดสินใจที่ตั้งใจ ไม่ใช่บั๊ก แต่ก็สร้างความสับสนได้จริงช่วงรอยต่อปีงบ) |
| 3 | User Control and Freedom | 2 | ปุ่ม "เติมค่าเท่ากันทุกเดือน" ทับข้อมูล 12 เดือนทันทีไม่มี confirm (แก้แล้ว); สถานะแผนถอยหลังได้อิสระด้วยสิทธิ์ staff ธรรมดา (แก้แล้ว) |
| 4 | Consistency and Standards | 2 | `createExpense` validate title/date แต่ `updateExpense` เดิมไม่ validate เลย (แก้แล้ว); dup-check/retry pattern มีอยู่แล้วใน `nextExpenseNo` แต่ไม่ได้เอามาใช้กับ `getOrCreatePlanInternal` (แก้แล้ว) |
| 5 | Error Prevention | 1 | ไม่มี status-transition guard ปกป้องแผนที่อนุมัติแล้ว (แก้แล้ว); ไม่มี validate end date ≥ start date ของโครงการ (แก้แล้ว); ยังไม่มี validate ยอดติดลบ (vatAmount/whtAmount) ฝั่ง server (ยังไม่แก้ — ดู Priority Issues) |
| 6 | Recognition Rather Than Recall | 3 | datalist ผู้ขาย, สรุปยอดสุทธิใน dialog ช่วยจำได้ดี |
| 7 | Flexibility and Efficiency | 3 | filter หมวด/สถานะ, fillAll, deep-link ปีงบผ่าน query param |
| 8 | Aesthetic and Minimalist Design | 3 | Layout สะอาด แยกโมดูลย่อยชัดเจนด้วย subnav |
| 9 | Error Recovery | 2 | error message ส่วนใหญ่คือ raw `(e as Error).message` จาก Prisma ส่งตรงถึงผู้ใช้ (ยังไม่แก้ — เป็นเรื่อง UX copy กว้างกว่าขอบเขต bug-fix รอบนี้) |
| 10 | Help and Documentation | 2 | ไม่มี tooltip อธิบาย "จองงบ vs จ่ายจริง" หรือผลกระทบต่อ over-budget |

**Total: 23/40 (Acceptable — 58%)**

## Design Specificity Verdict

**LLM assessment (A):** พบบั๊กเชิงกระบวนการที่ลึกกว่าที่ตาเปล่าเห็น — workflow อนุมัติ 4 ขั้นที่ออกแบบไว้ในหน้าตาไม่มีผลจริงในโค้ด (แก้แล้ว), audit log ขาดหายไปทั้งโมดูลทั้งที่ CLAUDE.md กำหนดไว้ชัดว่าต้องมี (แก้แล้ว), และคำถามเชิงสถาปัตยกรรมที่แท้จริง (ความหมาย "ปีงบ" ในโมดูลนี้) ซึ่งเป็นการตัดสินใจผลิตภัณฑ์ที่ต้องถามทีมงบประมาณจริง ไม่ใช่บั๊กที่แก้เองได้ฝ่ายเดียว

**Deterministic scan (B):** ยืนยัน 100% ของ mutation ผ่าน `requireCap` (auth ไม่มีรู), 0 TypeScript errors, 0 detector findings — แต่เจาะลึกจนพบ TOCTOU race ใน `getOrCreatePlanInternal` (แก้แล้ว) และยืนยันด้วยตัวเลขจริงว่า 0/12 server actions validate ตัวเลขก่อนเขียน DB (บางส่วนแก้แล้ว)

ทั้งสอง assessment ชี้ไปที่จุดเดียวกันโดยไม่เห็นผลกัน: missing status guard บนแผนอนุมัติ และ missing audit trail — เป็นสัญญาณที่หนักแน่นว่าเป็นบั๊กจริง ไม่ใช่ความเห็นส่วนตัว

## Overall Impression

โมดูลนี้ต่างจากโมดูลอื่นที่ตรวจในเซสชันนี้ตรงที่ "หน้าตา" สื่อสาร business rule ไว้ชัดเจนมาก (4 ขั้นอนุมัติแสดงเป็น progress steps, ปุ่ม CAPEX/OPEX ชัดเจน) แต่โค้ดเบื้องหลังไม่ได้ผูก rule เหล่านั้นเป็นการบังคับจริง เป็นช่องว่างระหว่าง UI ที่ "ดูเหมือนควบคุมได้" กับ backend ที่ "ปล่อยอิสระจริง" — อันตรายกว่าการไม่มี UI ควบคุมเลย เพราะผู้ใช้เข้าใจผิดว่าระบบป้องกันให้แล้ว

## What's Working

1. `nextExpenseNo` + retry-loop ใน `createExpense` — จัดการ race condition ของเลขเอกสารอัตโนมัติได้ดี พร้อมคอมเมนต์อธิบายเหตุผลว่าทำไมไม่ retry กรณีผู้ใช้พิมพ์เลขเอง เป็น pattern เดียวกับ `nextTicketNo` ใน repairs
2. Confirm dialog ก่อนลบมีครบทั้ง 3 entity (expense/line/project) พร้อมข้อความ "กู้คืนไม่ได้" ชัดเจน
3. `delete-guard.ts` กันการลบ Asset ที่มี Expense ผูกอยู่ได้ถูกต้อง
4. Responsive design ครบ (ตาราง ≥md สลับเป็นการ์ด &lt;md ในหน้า Expenses/Projects)
5. Export CSV/Excel ใช้ shared helper ตรงตาม pattern ที่มีอยู่แล้วในระบบ

## Priority Issues

**[P0] สถานะ "อนุมัติแล้ว" ของแผนงบไม่ได้ล็อกการแก้ไข** ✅ **แก้แล้ว**
- What: `upsertBudgetLine`/`deleteBudgetLine` ตรวจแค่ `requireCap("budget:write")` ไม่เคยเช็คสถานะแผน — staff ทั่วไปแก้ตัวเลขในแผนที่อนุมัติแล้วได้อิสระ และปุ่มเปลี่ยนสถานะ `approved → draft` ก็ถอยหลังได้ด้วยสิทธิ์ staff ธรรมดา ทำให้ workflow 4 ขั้นในหน้าตาไม่มีผลจริงในเชิงควบคุม
- Why it matters: แผนงบที่ผ่านการอนุมัติจากผู้บริหาร/การเงินแล้วควรแก้ไม่ได้เงียบๆ — เสี่ยงต่อการตรวจสอบภายในถ้าตัวเลขเปลี่ยนหลังอนุมัติโดยไม่มีร่องรอย
- Fix ที่ทำ: เพิ่ม `assertPlanEditable()` เช็คว่า `plan.status === "approved"` ต้องมี `requireCap("budget:approve")` เพิ่มเติมถึงจะแก้/ลบรายการได้ — ใช้ทั้งใน `upsertBudgetLine` และ `deleteBudgetLine` (ครอบคลุม `fillAll` ที่เรียก `upsertBudgetLine` อยู่แล้วโดยอัตโนมัติ) พร้อมล็อก UI ในตาราง (input/ปุ่มเป็น disabled) และแบนเนอร์เตือนเมื่อแผนอนุมัติแล้ว

**[P1] ไม่มี audit log สำหรับการแก้ไข/ลบค่าใช้จ่ายและบรรทัดงบ** ✅ **แก้แล้ว**
- What: `createExpense`, `updateExpense`, `deleteExpense`, `upsertBudgetLine`, `deleteBudgetLine`, `upsertBudgetProject`, `deleteBudgetProject` ไม่เคยเรียก `logAudit` เลย (มีแค่ `setBudgetPlanStatus`) ผิดจาก Business Rule ข้อ 3 ใน CLAUDE.md
- Why it matters: เมื่อมีข้อพิพาทเรื่องยอดเบิกจ่าย (เช่น ใบแจ้งหนี้ถูกลบไปแล้วผู้ขายทวงเงิน) ไม่มีทางย้อนดูได้ว่าใครลบ/แก้เมื่อไหร่
- Fix ที่ทำ: เพิ่ม `logAudit` เข้าทุก mutation ข้างต้น ตาม pattern เดียวกับ `setBudgetPlanStatus` ที่มีอยู่แล้ว

**[P1] TOCTOU race ตอนสร้างแผนงบปีใหม่** ✅ **แก้แล้ว**
- What: `getOrCreatePlanInternal` เดิม `findUnique`-แล้ว-`create` แยกขั้นตอน — ถ้าผู้ใช้สองคนกด "สร้างรายการงบ" พร้อมกันในปีงบที่ยังไม่มีแผน ทั้งคู่ find เจอ null แล้ว create ชนกัน (unique constraint) เกิด error ดิบที่ไม่ถูกจับเป็นกรณีพิเศษ
- Why it matters: แม้โอกาสเกิดต่ำ (ต้องสองคนกดพร้อมกันในปีงบที่ยังไม่มีแผน) แต่ผลคือ user เจอ Prisma error ภาษาอังกฤษดิบๆ กะทันหัน
- Fix ที่ทำ: เปลี่ยนเป็น `prisma.budgetPlan.upsert()` ซึ่ง atomic ในตัว ไม่มีช่องให้ race

**[P2] `updateExpense` ไม่ validate และไม่อัปเดตฟิลด์ `fiscalYearBE`** ✅ **แก้แล้ว**
- What: `updateExpense` ไม่เช็ค title/date เหมือน `createExpense` เลย และ payload ที่ client ส่ง `fiscalYearBE` ไปแต่ `data` object ไม่เคยใส่ฟิลด์นี้ — เป็น dead field ที่ผู้ใช้กรอกในหน้าจอแต่แก้ไขไม่มีผลจริง
- Why it matters: ถ้าตั้งใจย้ายรายการค่าใช้จ่ายข้ามปีงบ (แก้ปีงบผิดที่กรอกไว้ตอนสร้าง) จะทำไม่ได้โดยไม่รู้ตัว
- Fix ที่ทำ: เพิ่ม validate title/date เหมือน createExpense และเพิ่ม `fiscalYearBE: input.fiscalYearBE` เข้า update data

**[P2] ไม่มี validation ว่าวันสิ้นสุดโครงการต้องมาหลังวันเริ่ม** ✅ **แก้แล้ว**
- What: `upsertBudgetProject` เช็คแค่ว่ามีทั้ง startDate/endDate แต่ไม่เช็คลำดับ ทำให้ Gantt bar ในหน้า Projects เพี้ยนถ้ากรอกสลับกัน
- Fix ที่ทำ: เพิ่มเช็ค `end < start` คืน error ก่อนบันทึก

**[P2] ปุ่ม "เติมค่าเท่ากันทุกเดือน" ทำลายข้อมูลทันทีไม่มี confirm** ✅ **แก้แล้ว**
- What: ปุ่มนี้ overwrite ทั้ง 12 เดือนด้วยค่าเดือน ม.ค. แล้วบันทึกลง DB ทันที ไม่มี dialog ยืนยันเหมือนปุ่มลบ ทั้งที่ผลกระทบรุนแรงเทียบเท่า
- Fix ที่ทำ: เพิ่ม confirm dialog แสดงยอดที่จะทับและชื่อรายการก่อนดำเนินการ

**[P3] ไม่มี server-side validation กันยอดติดลบ (vatAmount/whtAmount) — ยังไม่แก้**
- What: `createExpense`/`updateExpense` เช็คแค่ title/date ไม่เช็คว่า `vatAmount &gt;= 0`, `whtAmount &gt;= 0` (client เช็คแค่ baseAmount &gt; 0) ทำให้ยอดสุทธิเพี้ยนได้ถ้าเรียก action ตรงข้าม client validation
- ทำไมไม่แก้ตอนนี้: เป็นเรื่อง input-shape validation กว้างกว่าขอบเขต bug-fix รอบนี้ (ต้องคุยเรื่อง VAT/WHT ผิดปกติทางบัญชีจริงว่าเคสไหนควรอนุญาต เช่น credit note ที่ยอดติดลบมีความหมายจริง) — แนะนำให้รันคำสั่ง `/impeccable harden` แยกสำหรับฟอร์ม expense

## Persona Red Flags

**Alex (power user, ผู้อนุมัติงบ):** เดิมจะรำคาญที่แก้แผนที่อนุมัติแล้วได้ตลอดโดยไม่มีการเตือน — แก้แล้วด้วยแบนเนอร์ + lock UI
**Riley (stress-tester):** ปุ่ม fillAll ไม่มี confirm คือจุดตายที่สุด (แก้แล้ว); ปุ่มเปลี่ยนสถานะ approved→draft กดสลับไปมาได้ไม่จำกัดยังทำได้ (เป็นสิทธิ์ budget:approve ที่ควรพิจารณาแยก แต่ไม่ใช่บั๊กที่ต้องบล็อก — ผู้มีสิทธิ์อนุมัติควรถอยสถานะได้ตามธรรมชาติของ workflow)
**Jordan (มือใหม่):** ยังไม่มี tooltip อธิบาย docType (po=จองงบ vs invoice=จ่ายจริง) — ระบุใน Minor Observations ของ Assessment A แต่ไม่ใช่บั๊กเชิงข้อมูล จึงยังไม่แก้รอบนี้
**Casey (มือถือ):** ตาราง Planning (`min-w-[1100px]`) ใช้งานบนมือถือยากมาก — เป็นข้อจำกัดเชิงโครงสร้างของตารางที่มี 12 ช่องกรอกต่อแถว ไม่ใช่บั๊กที่แก้ด่วนได้ในรอบนี้
**Sam (accessibility):** ปุ่ม status-step ไม่มี label อธิบายว่าคลิกแล้วมีผลทันที — Minor, ยังไม่แก้

## Minor Observations

- `MONTH_KEYS`/`MK` ถูก declare ซ้ำ 3-4 จุด (`budget.ts`, `budget-aggregate.ts`, `planning-client.tsx`, `projects-client.tsx`) — ไม่ผิดแต่เสี่ยง drift
- `netOf`/`net` (ฐาน+VAT-หัก ณ ที่จ่าย) ถูก define ซ้ำ 3 ที่ — ควร extract เป็น shared util
- ระบบ permission มีแค่ `budget:write`/`budget:approve` ไม่มี `budget:view` แยก — ทุกคนที่ login เห็นข้อมูลการเงินเต็มรูปแบบได้หมด ควรพิจารณาว่าตรงนโยบายความลับทางการเงินขององค์กรหรือไม่

## Questions to Consider

- ป้าย "ปีงบ" (`fiscalYearBE`) ในโมดูล Budget ตั้งใจให้เป็นปีปฏิทิน BE (ม.ค.-ธ.ค.) ตามที่คอมเมนต์ใน `budget-aggregate.ts` ระบุไว้ตรงๆ หรือควรตรงกับปีงบราชการ (ต.ค.-ก.ย.) ที่ `currentFiscalYearBE()` ใช้จริงในโมดูลอื่น (asset warranty, PM)? ถ้าตั้งใจให้เป็นปีปฏิทินจริง ควรพิจารณาเปลี่ยนชื่อฟิลด์ให้ชัดเจนไม่ชวนสับสน — นี่คือคำถามเชิงนโยบายที่ควรถามทีมบัญชี/งบประมาณจริง ไม่ใช่บั๊กที่ควรแก้ฝ่ายเดียว
- เมื่อ `Expense.status` เปลี่ยนเป็น "paid" ควรอนุญาตให้แก้ยอด/กลับเป็น "committed" ได้อีกหรือไม่? ตอนนี้ยังทำได้อิสระ ถ้าไม่ควรในเชิงบัญชี ต้องมี guard ป้องกัน "un-pay" เพิ่มเติม
- ควรมีสิทธิ์ `budget:view` แยกจาก `budget:write` สำหรับจำกัดว่าใครดูตัวเลขค่าใช้จ่าย/ยอดผู้ขายได้บ้าง หรือถือว่าโปร่งใสทั้งองค์กรตามนโยบายปัจจุบัน?
