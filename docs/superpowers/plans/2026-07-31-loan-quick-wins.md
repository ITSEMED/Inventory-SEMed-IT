# แผน 1/3: ยืม-คืน — แก้บั๊กรายงาน + ฟอร์มเลือกอุปกรณ์ + ระบบติดตาม

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** แก้สามปัญหาของระบบยืม-คืนที่ไม่ต้องแตะฐานข้อมูลเลย — รายงานที่ไม่มีข้อมูลขึ้น ฟอร์มที่พนักงานเลือกอุปกรณ์ไม่ถูก และรหัสติดตามที่สร้างไว้แล้วแต่ไม่เคยแสดงให้ใครเห็น

**Architecture:** ไม่มี migration ไม่มีการเปลี่ยน schema — ทั้งหมดคือการดึงข้อมูลที่มีอยู่แล้วมาใช้ให้ถูก
แยก logic ที่ตัดสินใจได้เป็น pure function ใน `src/lib/utils/` เพื่อเขียนเทสได้โดยไม่ต้องมี DB
แล้วให้หน้าเว็บเรียกใช้ ส่วนหน้าติดตามสาธารณะลอกโครงจาก `/track-request` ที่ทำงานอยู่แล้ว

**Tech Stack:** Next.js 15 (App Router) · React 19 · Prisma · Tailwind · TypeScript · `node:test` ผ่าน `tsx`

## Global Constraints

- **ห้ามรัน `npm run build` ขณะ `next dev` ทำงานอยู่** — `.next` จะเสียและทุก route กลายเป็น 404
- **ห้ามส่ง React component (ไอคอน lucide) เป็น prop จาก server component ไป client component** — serialize ไม่ได้ หน้าจะพังทั้งหน้าโดย error ถูก `src/app/(main)/error.tsx` กลืน (เคยเกิดกับ `/repairs/calendar` มาแล้ว) ให้ส่งเป็น string key แล้วให้ client map เอง
- **ข้อความ UI ทั้งหมดเป็นภาษาไทย**
- เทสใหม่ทุกไฟล์ใช้ `node:test` + `node:assert/strict` วางคู่กับไฟล์ที่เทส (`x.ts` → `x.test.ts`)
- คำสั่งเทส: `npx tsx --test <path>` (ทั้งชุด: `npm test`)
- คำสั่งตรวจ type: `npx tsc --noEmit` — **มี error เดิมค้างอยู่ 68 จุด** ในโมดูล kb/pm-labels/agent-computers ที่ไม่เกี่ยวกับงานนี้ ให้กรองด้วย `grep` เฉพาะไฟล์ที่แก้
- `git commit` ทุก task · ลงท้ายข้อความ commit ด้วย `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>`

---

## File Structure

| ไฟล์ | หน้าที่ | Task |
|---|---|---|
| `src/lib/utils/loan-report-range.ts` | สร้าง where-clause ของรายงานยืม (แหล่งเดียวที่ตัดสินว่าใช้ฟิลด์วันไหน) | 1 |
| `src/lib/utils/loan-device-label.ts` | แปลงข้อมูลเครื่อง → ข้อความ "มันคืออะไร" + คีย์ไอคอน | 2 |
| `src/lib/queries/loan-conflicts.ts` | เพิ่มฟิลด์ที่ขาด + กรอง status (แก้ไฟล์เดิม) | 3 |
| `src/app/loan-request/loan-device-picker.tsx` | การ์ดเลือกอุปกรณ์ (client — map คีย์ไอคอนเป็นไอคอนจริงที่นี่) | 3 |
| `src/app/loan-request/loan-request-form.tsx` | เปลี่ยน dropdown → การ์ด + แสดงรหัสติดตามหลังส่ง (แก้ไฟล์เดิม) | 3, 4 |
| `src/app/track-loan/page.tsx` + `track-loan-lookup.tsx` | หน้ากรอกรหัสติดตามการยืม | 5 |
| `src/app/track-loan/[token]/page.tsx` | หน้าแสดงสถานะการยืม | 5 |
| `src/components/loans/loan-status-view.tsx` | แสดง stepper + รายละเอียดใบยืม (สาธารณะ) | 5 |
| `src/components/loans/loans-view.tsx` | ปุ่มคัดลอกลิงก์ติดตาม (แก้ไฟล์เดิม) | 6 |
| `src/app/(main)/loans/page.tsx` | ส่ง `trackToken` ลงมาให้ view (แก้ไฟล์เดิม) | 6 |
| `src/app/(main)/loans/report/page.tsx` | ใช้ where-clause ใหม่ (แก้ไฟล์เดิม) | 1 |
| `src/app/service/page.tsx` | เพิ่มปุ่มติดตามการยืม (แก้ไฟล์เดิม) | 5 |

---

## Task 1: แก้บั๊กรายงานยืมไม่มีข้อมูลขึ้น

**Files:**
- Create: `src/lib/utils/loan-report-range.ts`
- Test: `src/lib/utils/loan-report-range.test.ts`
- Modify: `src/app/(main)/loans/report/page.tsx` (บรรทัด 26 และหมายเหตุบรรทัด ~136)

**Interfaces:**
- Consumes: ไม่มี
- Produces: `loanReportWhere(from: Date, to: Date): { createdAt: { gte: Date; lte: Date } }`

**บริบท (อ่านก่อนเริ่ม):** หน้ารายงานกรองด้วย `startDate` (วันที่**จะเริ่มใช้**) ข้อมูลจริงในระบบตอนนี้คือ
ใบ `LN-2569-0001` ที่ `createdAt = 2026-07-31` แต่ `startDate = 2026-08-01` — สร้างและคืนจบไปแล้ววันนี้
แต่ระบุวันเริ่มใช้เป็นเดือนหน้า จึงหายจากรายงาน "เดือนนี้" (ช่วง 1–31 ก.ค.) และหายจากทุกช่วงเวลาด้วย
เพราะ `resolveRange` ตั้ง `to = endOfDay(now)` เสมอ

**ห้ามแก้ `src/lib/report-range.ts`** — มีหน้ารายงานอื่นใช้ร่วมกันอีก 8 หน้า (defects, repairs/report,
reports, reports/maintenance, reports/showback, reports/vendors, stock/report, stock/report/by-department)

- [ ] **Step 1: เขียนเทสที่ยังไม่ผ่าน**

สร้าง `src/lib/utils/loan-report-range.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { loanReportWhere } from "./loan-report-range";

test("loanReportWhere: กรองด้วย createdAt ไม่ใช่ startDate", () => {
  const w = loanReportWhere(new Date("2026-07-01T00:00:00.000Z"), new Date("2026-07-31T23:59:59.999Z"));
  assert.ok("createdAt" in w, "ต้องกรองด้วยวันที่ทำรายการ");
  assert.ok(!("startDate" in w), "ห้ามกรองด้วยวันที่จะเริ่มใช้ — ใบที่สร้างวันนี้เพื่อใช้เดือนหน้าจะหายจากรายงาน");
});

test("loanReportWhere: ขอบเขตช่วงถูกส่งต่อครบทั้งสองด้าน", () => {
  const from = new Date("2026-07-01T00:00:00.000Z");
  const to = new Date("2026-07-31T23:59:59.999Z");
  assert.deepEqual(loanReportWhere(from, to), { createdAt: { gte: from, lte: to } });
});

// เคสจริงจากฐานข้อมูล: LN-2569-0001 สร้าง 31 ก.ค. แต่ระบุวันเริ่มใช้ 1 ส.ค.
test("loanReportWhere: ใบที่สร้างในช่วงแต่วันเริ่มใช้เป็นเดือนหน้า ต้องอยู่ในช่วงที่ query", () => {
  const from = new Date("2026-07-01T00:00:00.000Z");
  const to = new Date("2026-07-31T23:59:59.999Z");
  const loan = { createdAt: new Date("2026-07-31T10:00:00.000Z"), startDate: new Date("2026-08-01T00:00:00.000Z") };
  const w = loanReportWhere(from, to);
  const inRange = loan.createdAt >= w.createdAt.gte && loan.createdAt <= w.createdAt.lte;
  assert.equal(inRange, true, "ใบนี้ต้องขึ้นในรายงานเดือน ก.ค.");
});
```

- [ ] **Step 2: รันเทสให้เห็นว่าแดง**

รัน: `npx tsx --test src/lib/utils/loan-report-range.test.ts`
คาดว่า: FAIL — `Cannot find module './loan-report-range'`

- [ ] **Step 3: เขียน implementation ให้น้อยที่สุด**

สร้าง `src/lib/utils/loan-report-range.ts`:

```ts
/**
 * ช่วงวันของรายงานยืม-คืน — ตัดสินจาก createdAt (วันที่ทำรายการ) ไม่ใช่ startDate (วันที่จะเริ่มใช้)
 *
 * เดิมกรองด้วย startDate ทำให้ใบที่สร้างวันนี้เพื่อใช้เดือนหน้าหายจากรายงานทุกช่วงเวลา
 * (resolveRange ตั้ง to = สิ้นวันนี้เสมอ ไม่ใช่สิ้นเดือน — วันเริ่มใช้ที่เป็นอนาคตจึงเกินขอบบนตลอด)
 *
 * แยกออกมาเป็นฟังก์ชันเพื่อให้เทสล็อกการตัดสินใจนี้ไว้ — ถ้ามีคนเปลี่ยนกลับไปใช้ startDate เทสจะแดงทันที
 */
export function loanReportWhere(from: Date, to: Date): { createdAt: { gte: Date; lte: Date } } {
  return { createdAt: { gte: from, lte: to } };
}
```

- [ ] **Step 4: รันเทสให้ผ่าน**

รัน: `npx tsx --test src/lib/utils/loan-report-range.test.ts`
คาดว่า: PASS ทั้ง 3 เทส

- [ ] **Step 5: ให้หน้ารายงานใช้ฟังก์ชันนี้**

แก้ `src/app/(main)/loans/report/page.tsx` — เพิ่ม import ต่อจาก import เดิมบรรทัด 4:

```ts
import { loanReportWhere } from "@/lib/utils/loan-report-range";
```

แล้วเปลี่ยน where ใน query (บรรทัด ~26) จาก:

```ts
    where: { startDate: { gte: range.from, lte: range.to } },
```

เป็น:

```ts
    where: loanReportWhere(range.from, range.to),
```

- [ ] **Step 6: แก้หมายเหตุที่บอกว่านับตามวันเริ่มยืม**

ในไฟล์เดียวกัน หา `<span className="text-2xs text-muted-foreground">` ที่มีข้อความขึ้นต้นว่า
`* นับตามวันเริ่มยืมในช่วงที่เลือก` แล้วเปลี่ยนข้อความทั้งบล็อกเป็น:

```tsx
              * นับตามวันที่ทำรายการยืมในช่วงที่เลือก · &quot;เกินกำหนดคืน&quot; คือสถานะ ณ ปัจจุบัน
```

> หมายเหตุ: ประโยค "ระบบไม่ได้เก็บวันคืนจริง จึงย้อนดูว่าคืนช้าหรือไม่ไม่ได้" ยังคงไว้ก่อน —
> จะลบออกในแผน 2 ตอนที่เพิ่มฟิลด์วันรับคืนจริงเข้าฐานข้อมูลแล้ว

- [ ] **Step 7: ตรวจ type**

รัน: `npx tsc --noEmit 2>&1 | grep -E "loan-report-range|loans/report"`
คาดว่า: ไม่มี output (ไม่มี error ในไฟล์ที่แก้)

- [ ] **Step 8: Commit**

```bash
git add src/lib/utils/loan-report-range.ts src/lib/utils/loan-report-range.test.ts "src/app/(main)/loans/report/page.tsx"
git commit -m "$(cat <<'EOF'
fix(loans): report counted loans by intended start date, hiding most rows

The loan report filtered on startDate, but resolveRange caps every period
at end-of-today, so any loan whose usage starts in the future fell outside
every window. A loan created and returned today for next-month use showed
up in no period at all. Filter on createdAt instead, via a small helper so
a test locks the decision.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: ฟังก์ชันแปลงข้อมูลเครื่อง → ข้อความที่พนักงานเข้าใจ

**Files:**
- Create: `src/lib/utils/loan-device-label.ts`
- Test: `src/lib/utils/loan-device-label.test.ts`

**Interfaces:**
- Consumes: ไม่มี
- Produces:
  - `type LoanDeviceInput = { categoryCode: string; categoryNameTh: string; itemType: string | null }`
  - `type LoanDeviceIconKey = "notebook" | "desktop" | "tablet" | "tv" | "printer" | "monitor" | "phone" | "other"`
  - `loanDeviceLabel(a: LoanDeviceInput): string`
  - `loanDeviceIconKey(a: LoanDeviceInput): LoanDeviceIconKey`

**บริบท:** ข้อมูล `itemType` ถูกทำความสะอาดไปแล้วเมื่อ 2026-07-31 — ค่า `"กร"` ที่เป็น typo ถูกแก้เป็น `"PC"`
และ `"Mini PC"` / `"MINi PC"` / `"MINI PC"` ถูกรวมเป็น `"Mini PC"` ค่าเดียว (3 แถวที่แก้: `17001002`,
`17001004`, `18001012`) ตามที่ [CLAUDE.md](../../CLAUDE.md) ระบุไว้ว่า Device Types คือ
`PC | Notebook | AIO | Mini PC | SERVER`

สถานะปัจจุบัน: `Notebook` 70 · `PC` 68 · `AIO` 55 · `SERVER` 6 · `Mini PC` 5 · `null` 1

**แต่ยังต้อง normalize + fallback ในโค้ดอยู่ดี** เพราะ `itemType` เป็น free text (`VarChar(50)`) ไม่ใช่ enum —
ไม่มีอะไรกันคนพิมพ์ `"MINI PC"` เข้ามาใหม่พรุ่งนี้ และยังมีแถว `null` เหลืออยู่ 1 แถว
ค่าที่ไม่รู้จักต้อง fallback เป็นชื่อหมวด ไม่ใช่โชว์ค่าดิบให้พนักงานเห็น

รหัสหมวดที่มีจริงในระบบ: `01` เครื่องคอมพิวเตอร์ · `02` จอมอนิเตอร์ · `03` คีย์บอร์ด/เมาส์ ·
`04` อุปกรณ์เสริม · `05` เครื่องสำรองไฟ · `06` โทรศัพท์ตั้งโต๊ะ · `07` แท็บเล็ต · `08` โทรทัศน์ ·
`09` โทรศัพท์มือถือ · `10` ระบบควบคุมการเข้าออก · `11` Access Point Wifi · `12` กล้องวงจรปิด ·
`13` อุปกรณ์เครือข่าย · `14` เครื่องพิมพ์ · `15` Software License

- [ ] **Step 1: เขียนเทสที่ยังไม่ผ่าน**

สร้าง `src/lib/utils/loan-device-label.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { loanDeviceLabel, loanDeviceIconKey } from "./loan-device-label";

const computer = { categoryCode: "01", categoryNameTh: "เครื่องคอมพิวเตอร์" };

test("loanDeviceLabel: หมวดคอมพิวเตอร์ใช้ itemType", () => {
  assert.equal(loanDeviceLabel({ ...computer, itemType: "Notebook" }), "โน้ตบุ๊ก");
  assert.equal(loanDeviceLabel({ ...computer, itemType: "PC" }), "คอมพิวเตอร์ตั้งโต๊ะ");
  assert.equal(loanDeviceLabel({ ...computer, itemType: "AIO" }), "ออลอินวัน");
  assert.equal(loanDeviceLabel({ ...computer, itemType: "SERVER" }), "เซิร์ฟเวอร์");
});

// itemType เป็น free text ไม่ใช่ enum — เคยมี Mini PC สะกด 3 แบบพร้อมกันในระบบจริงมาแล้ว
// (ล้างข้อมูลไปเมื่อ 2026-07-31 แต่กันไว้เพราะไม่มีอะไรห้ามคนพิมพ์เข้ามาใหม่)
test("loanDeviceLabel: itemType ตัวพิมพ์/ช่องว่างไม่ตรงกันต้องได้ผลเดียวกัน", () => {
  assert.equal(loanDeviceLabel({ ...computer, itemType: "Mini PC" }), "มินิพีซี");
  assert.equal(loanDeviceLabel({ ...computer, itemType: "MINi PC" }), "มินิพีซี");
  assert.equal(loanDeviceLabel({ ...computer, itemType: "MINI PC" }), "มินิพีซี");
  assert.equal(loanDeviceLabel({ ...computer, itemType: "mini  pc" }), "มินิพีซี");
  assert.equal(loanDeviceLabel({ ...computer, itemType: "  notebook  " }), "โน้ตบุ๊ก");
});

// ค่าที่พิมพ์ผิด/ว่าง ห้ามหลุดไปโชว์ให้พนักงานเห็นเป็นข้อความดิบ
// (ยังมีแถว null เหลืออยู่ 1 แถวในระบบจริง)
test("loanDeviceLabel: itemType ที่ไม่รู้จักหรือว่าง fallback เป็นชื่อหมวด", () => {
  assert.equal(loanDeviceLabel({ ...computer, itemType: "ก" }), "เครื่องคอมพิวเตอร์");
  assert.equal(loanDeviceLabel({ ...computer, itemType: null }), "เครื่องคอมพิวเตอร์");
  assert.equal(loanDeviceLabel({ ...computer, itemType: "   " }), "เครื่องคอมพิวเตอร์");
});

test("loanDeviceLabel: หมวดอื่นใช้ชื่อหมวด ไม่สนใจ itemType", () => {
  assert.equal(loanDeviceLabel({ categoryCode: "08", categoryNameTh: "โทรทัศน์", itemType: "LED" }), "โทรทัศน์");
  assert.equal(loanDeviceLabel({ categoryCode: "14", categoryNameTh: "เครื่องพิมพ์", itemType: "Office Laser" }), "เครื่องพิมพ์");
  assert.equal(loanDeviceLabel({ categoryCode: "07", categoryNameTh: "แท็บเล็ต", itemType: null }), "แท็บเล็ต");
});

test("loanDeviceIconKey: หมวดคอมพิวเตอร์แยกโน้ตบุ๊กออกจากตั้งโต๊ะ", () => {
  assert.equal(loanDeviceIconKey({ ...computer, itemType: "Notebook" }), "notebook");
  assert.equal(loanDeviceIconKey({ ...computer, itemType: "PC" }), "desktop");
  assert.equal(loanDeviceIconKey({ ...computer, itemType: "AIO" }), "desktop");
  assert.equal(loanDeviceIconKey({ ...computer, itemType: null }), "desktop");
});

test("loanDeviceIconKey: หมวดอื่น map ตามรหัสหมวด", () => {
  assert.equal(loanDeviceIconKey({ categoryCode: "07", categoryNameTh: "แท็บเล็ต", itemType: null }), "tablet");
  assert.equal(loanDeviceIconKey({ categoryCode: "08", categoryNameTh: "โทรทัศน์", itemType: null }), "tv");
  assert.equal(loanDeviceIconKey({ categoryCode: "14", categoryNameTh: "เครื่องพิมพ์", itemType: null }), "printer");
  assert.equal(loanDeviceIconKey({ categoryCode: "02", categoryNameTh: "จอมอนิเตอร์", itemType: null }), "monitor");
  assert.equal(loanDeviceIconKey({ categoryCode: "09", categoryNameTh: "โทรศัพท์มือถือ", itemType: null }), "phone");
  assert.equal(loanDeviceIconKey({ categoryCode: "04", categoryNameTh: "อุปกรณ์เสริม", itemType: null }), "other");
});
```

- [ ] **Step 2: รันเทสให้เห็นว่าแดง**

รัน: `npx tsx --test src/lib/utils/loan-device-label.test.ts`
คาดว่า: FAIL — `Cannot find module './loan-device-label'`

- [ ] **Step 3: เขียน implementation**

สร้าง `src/lib/utils/loan-device-label.ts`:

```ts
/**
 * แปลงข้อมูลเครื่อง → ข้อความที่พนักงานทั่วไปเข้าใจ ("โน้ตบุ๊ก" ไม่ใช่ "11001003 · PC-10-03")
 *
 * กฎเดียว: หมวดคอมพิวเตอร์ (01) ใช้ itemType เพราะเป็นหมวดเดียวที่มีชนิดย่อยซึ่งพนักงานแยกออก
 * หมวดอื่นใช้ชื่อหมวดตรงๆ
 *
 * ข้อมูล itemType จริงในระบบสะกดไม่สม่ำเสมอ (Mini PC / MINi PC / MINI PC เป็นสิ่งเดียวกัน)
 * และมีข้อมูลเสียปนอยู่ ("กร") จึงต้อง normalize ก่อนเทียบ และ fallback เป็นชื่อหมวดเมื่อไม่รู้จัก
 */
export type LoanDeviceInput = {
  categoryCode: string;
  categoryNameTh: string;
  itemType: string | null;
};

export type LoanDeviceIconKey = "notebook" | "desktop" | "tablet" | "tv" | "printer" | "monitor" | "phone" | "other";

const COMPUTER_CATEGORY = "01";

/** ตัดช่องว่างหัวท้าย ยุบช่องว่างซ้ำ แล้วทำเป็นตัวพิมพ์ใหญ่ — กัน "MINi PC" กับ "Mini PC" แตกเป็นคนละค่า */
function normalizeItemType(raw: string | null): string {
  return (raw ?? "").trim().replace(/\s+/g, " ").toUpperCase();
}

const COMPUTER_LABEL: Record<string, string> = {
  NOTEBOOK: "โน้ตบุ๊ก",
  PC: "คอมพิวเตอร์ตั้งโต๊ะ",
  AIO: "ออลอินวัน",
  "MINI PC": "มินิพีซี",
  SERVER: "เซิร์ฟเวอร์",
};

const COMPUTER_ICON: Record<string, LoanDeviceIconKey> = {
  NOTEBOOK: "notebook",
  PC: "desktop",
  AIO: "desktop",
  "MINI PC": "desktop",
  SERVER: "desktop",
};

const CATEGORY_ICON: Record<string, LoanDeviceIconKey> = {
  "01": "desktop",
  "02": "monitor",
  "07": "tablet",
  "08": "tv",
  "09": "phone",
  "14": "printer",
};

export function loanDeviceLabel(a: LoanDeviceInput): string {
  if (a.categoryCode === COMPUTER_CATEGORY) {
    return COMPUTER_LABEL[normalizeItemType(a.itemType)] ?? a.categoryNameTh;
  }
  return a.categoryNameTh;
}

export function loanDeviceIconKey(a: LoanDeviceInput): LoanDeviceIconKey {
  if (a.categoryCode === COMPUTER_CATEGORY) {
    return COMPUTER_ICON[normalizeItemType(a.itemType)] ?? "desktop";
  }
  return CATEGORY_ICON[a.categoryCode] ?? "other";
}
```

- [ ] **Step 4: รันเทสให้ผ่าน**

รัน: `npx tsx --test src/lib/utils/loan-device-label.test.ts`
คาดว่า: PASS ทั้ง 6 เทส

- [ ] **Step 5: Commit**

```bash
git add src/lib/utils/loan-device-label.ts src/lib/utils/loan-device-label.test.ts
git commit -m "$(cat <<'EOF'
feat(loans): derive a human-readable device label from category and itemType

Employees pick a device from a list that says "11001003 · PC-10-03" — an
internal code plus an IT-authored name, neither of which says what the
thing is. Derive "โน้ตบุ๊ก" / "โทรทัศน์" from data already on the row.

itemType is dirty in production (Mini PC, MINi PC and MINI PC all exist,
plus one row reading "กร"), so normalize before matching and fall back to
the category name rather than showing a raw value.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: การ์ดเลือกอุปกรณ์ในฟอร์มขอยืม

**Files:**
- Modify: `src/lib/queries/loan-conflicts.ts` (ฟังก์ชัน `getLoanableAssetsWithBookings`)
- Modify: `src/app/loan-request/page.tsx` (sign รูป)
- Create: `src/app/loan-request/loan-device-picker.tsx`
- Modify: `src/app/loan-request/loan-request-form.tsx` (บรรทัด 15, 86-98)

**Interfaces:**
- Consumes: `loanDeviceLabel`, `loanDeviceIconKey`, `LoanDeviceIconKey` จาก Task 2
- Produces:
  - `type LoanableAsset = { id: number; assetId: string; label: string; sublabel: string; iconKey: LoanDeviceIconKey; imageUrl: string | null; bookedUntil: string | null; bookedPurpose: string | null }`
  - `<LoanDevicePicker assets={LoanableAsset[]} value={string} onChange={(v: string) => void} />`

- [ ] **Step 1: แก้ query ให้ดึงฟิลด์ที่ขาดและกรอง status**

แก้ `src/lib/queries/loan-conflicts.ts` — แทนที่ฟังก์ชัน `getLoanableAssetsWithBookings` ทั้งฟังก์ชันด้วย:

```ts
/**
 * เครื่องที่เปิดให้ยืม พร้อมสรุปช่วงที่ติดจอง — ใช้ในฟอร์มขอยืมสาธารณะ
 *
 * กรอง status ด้วย ไม่ใช่แค่ isLoanable — เครื่องที่ส่งซ่อม/ปลดระวางแล้วแต่ลืมปิดสวิตช์
 * ต้องไม่โผล่ให้พนักงานจอง
 *
 * select category/itemType/imageUrl มาด้วย เพราะฟอร์มต้องบอกให้ได้ว่า "มันคืออะไร"
 * (ดู loanDeviceLabel) ไม่ใช่โชว์แค่รหัสเครื่องกับชื่อที่ IT ตั้งเอง
 */
export async function getLoanableAssetsWithBookings() {
  const assets = await prisma.asset.findMany({
    where: { isLoanable: true, status: { in: ["active", "spare"] } },
    select: {
      id: true, assetId: true, deviceName: true, brand: true, series: true,
      screenSize: true, itemType: true, imageUrl: true,
      category: { select: { code: true, nameTh: true } },
      loans: {
        where: { status: { in: [...ACTIVE_STATUSES] } },
        select: { endDate: true, purpose: true },
        orderBy: { endDate: "asc" },
      },
    },
    orderBy: { assetId: "asc" },
  });
  const now = new Date();
  return assets.map((a) => {
    const current = a.loans.find((l) => l.endDate >= now);
    return {
      id: a.id,
      assetId: a.assetId,
      categoryCode: a.category.code,
      categoryNameTh: a.category.nameTh,
      itemType: a.itemType,
      // บรรทัดรอง: ยี่ห้อ + รุ่น + ขนาดจอ — ถ้าไม่มีเลยค่อยใช้ชื่อที่ IT ตั้ง
      sublabel: [a.brand, a.series, a.screenSize].filter(Boolean).join(" ") || a.deviceName || "",
      imagePath: a.imageUrl,
      bookedUntil: current ? current.endDate.toISOString() : null,
      bookedPurpose: current ? current.purpose : null,
    };
  });
}
```

- [ ] **Step 2: ให้หน้าฟอร์ม sign รูปและแปลงเป็น props ที่ client ใช้ได้**

แก้ `src/app/loan-request/page.tsx` — เพิ่ม import:

```ts
import { getSignedUrls } from "@/lib/media";
import { loanDeviceLabel, loanDeviceIconKey } from "@/lib/utils/loan-device-label";
import type { LoanableAsset } from "./loan-device-picker";
```

แล้วแทนที่ body ของฟังก์ชันตั้งแต่บรรทัด `const [assets, departments] = await Promise.all([` จนถึงบรรทัดปิด `]);` ด้วย:

```ts
  const [rawAssets, departments] = await Promise.all([
    getLoanableAssetsWithBookings(),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  // sign เฉพาะรูปของเครื่องที่เปิดให้ยืม — หน้านี้ไม่ต้องล็อกอิน จึงจำกัดขอบเขตให้แคบที่สุด
  const signed = await getSignedUrls(rawAssets.map((a) => a.imagePath).filter((p): p is string => !!p));

  // แปลงเป็นข้อความ/คีย์ไอคอนฝั่ง server แล้วส่งลงไปเป็น string ล้วน
  // (ห้ามส่ง component ของ lucide ข้าม boundary — client เป็นคน map คีย์เป็นไอคอนเอง)
  const assets: LoanableAsset[] = rawAssets.map((a) => ({
    id: a.id,
    assetId: a.assetId,
    label: loanDeviceLabel(a),
    sublabel: a.sublabel,
    iconKey: loanDeviceIconKey(a),
    imageUrl: a.imagePath ? (signed[a.imagePath] ?? null) : null,
    bookedUntil: a.bookedUntil,
    bookedPurpose: a.bookedPurpose,
  }));
```

- [ ] **Step 3: สร้างคอมโพเนนต์การ์ด**

สร้าง `src/app/loan-request/loan-device-picker.tsx`:

```tsx
"use client";

import { Laptop, Monitor, Tablet, Tv, Printer, Smartphone, Package, type LucideIcon } from "lucide-react";
import { formatDate, cn } from "@/lib/utils";
import type { LoanDeviceIconKey } from "@/lib/utils/loan-device-label";

export type LoanableAsset = {
  id: number;
  assetId: string;
  label: string;
  sublabel: string;
  iconKey: LoanDeviceIconKey;
  imageUrl: string | null;
  bookedUntil: string | null;
  bookedPurpose: string | null;
};

// map คีย์ → ไอคอน ต้องทำฝั่ง client เท่านั้น — ส่ง component ข้าม server/client boundary ไม่ได้
const ICON: Record<LoanDeviceIconKey, LucideIcon> = {
  notebook: Laptop,
  desktop: Monitor,
  tablet: Tablet,
  tv: Tv,
  printer: Printer,
  monitor: Monitor,
  phone: Smartphone,
  other: Package,
};

/**
 * เลือกอุปกรณ์ด้วยการ์ด — ใช้ radio จริงซ่อนไว้ใต้ label เพื่อให้ได้ keyboard navigation
 * และ form semantics ฟรี (ลูกศรเลื่อนระหว่างตัวเลือกได้เองตามพฤติกรรมของ radio group)
 *
 * เครื่องที่ติดจองยังเลือกได้ ไม่ disable — ผู้ใช้อาจขอยืมวันหลังจากที่จองหมดแล้ว
 * ป้ายวันเป็นข้อมูลประกอบ การเช็คชนจริงทำฝั่ง server ตอน submit
 */
export function LoanDevicePicker({
  assets, value, onChange,
}: { assets: LoanableAsset[]; value: string; onChange: (v: string) => void }) {
  if (assets.length === 0) {
    return (
      <p className="rounded-xl border border-border bg-foreground/[0.02] px-3 py-6 text-center text-sm text-muted-foreground">
        ตอนนี้ยังไม่มีอุปกรณ์ที่เปิดให้ยืม — กรุณาติดต่อฝ่าย IT โดยตรง
      </p>
    );
  }

  return (
    <div role="radiogroup" aria-label="อุปกรณ์ที่ต้องการยืม" className="grid grid-cols-2 gap-2.5">
      {assets.map((a) => {
        const Icon = ICON[a.iconKey];
        const selected = String(a.id) === value;
        return (
          <label
            key={a.id}
            className={cn(
              "flex cursor-pointer flex-col rounded-xl border p-3 transition-colors",
              "focus-within:ring-2 focus-within:ring-primary/40",
              selected ? "border-primary bg-primary/[0.07]" : "border-border bg-foreground/[0.02] hover:border-primary/40"
            )}
          >
            <input
              type="radio"
              name="loan-asset"
              value={a.id}
              checked={selected}
              onChange={(e) => onChange(e.target.value)}
              className="sr-only"
            />
            <span className="mb-2 flex h-14 items-center justify-center overflow-hidden rounded-lg bg-foreground/[0.04]">
              {a.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.imageUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <Icon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
              )}
            </span>
            <span className="text-sm font-bold leading-tight text-foreground">{a.label}</span>
            {a.sublabel && <span className="mt-0.5 text-xs text-muted-foreground">{a.sublabel}</span>}
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {a.bookedUntil ? (
                <span className="rounded px-1.5 py-0.5 text-2xs font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/15">
                  ติดจองถึง {formatDate(a.bookedUntil)}
                </span>
              ) : (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-2xs font-semibold text-emerald-600 dark:text-emerald-400">
                  ว่าง
                </span>
              )}
              <span className="font-mono text-2xs text-muted-foreground/60">{a.assetId}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 4: เปลี่ยนฟอร์มจาก dropdown เป็นการ์ด**

แก้ `src/app/loan-request/loan-request-form.tsx`:

(ก) ลบ type `AssetOption` (บรรทัด 15) แล้วเพิ่ม import แทน:

```ts
import { LoanDevicePicker, type LoanableAsset } from "./loan-device-picker";
```

(ข) เปลี่ยน signature ของคอมโพเนนต์ (บรรทัด 23) — `assets: AssetOption[]` → `assets: LoanableAsset[]`

(ค) แทนที่บล็อก `<Field label="อุปกรณ์ที่ต้องการยืม">…</Field>` ทั้งบล็อก (บรรทัด 86-98) ด้วย:

```tsx
      <div>
        <p className="mb-1.5 text-sm font-medium text-foreground">อุปกรณ์ที่ต้องการยืม</p>
        <LoanDevicePicker assets={assets} value={assetId} onChange={setAssetId} />
        {picked?.bookedUntil && (
          <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
            เครื่องนี้ติดจองถึง {formatDate(picked.bookedUntil)}{picked.bookedPurpose ? ` (${picked.bookedPurpose})` : ""} — เลือกวันหลังจากนั้น หรือเลือกเครื่องอื่น
          </p>
        )}
      </div>
```

(ง) ถ้า `Select` ไม่ถูกใช้ที่อื่นในไฟล์แล้วให้ลบออกจาก import — **ตรวจก่อน** ด้วย
`grep -n "<Select" src/app/loan-request/loan-request-form.tsx` (ยังใช้ในช่อง "แผนก" จึงต้องคงไว้)

- [ ] **Step 5: ตรวจ type**

รัน: `npx tsc --noEmit 2>&1 | grep -E "loan-request|loan-conflicts|loan-device"`
คาดว่า: ไม่มี output

- [ ] **Step 6: ตรวจด้วยตา**

รัน `npm run dev` แล้วเปิด `http://localhost:3000/loan-request`

ต้องเห็น:
- การ์ดที่มีคำว่า **"คอมพิวเตอร์ตั้งโต๊ะ"** เป็นตัวใหญ่สุด (ข้อมูลจริง: `11001003` เป็น `itemType: "PC"`)
- บรรทัดรอง `DELL OptiPlex 5000 SFF`
- ไอคอนจอ (ไม่มีรูปในระบบ)
- ป้าย "ว่าง" สีเขียว + รหัส `11001003` ตัวเล็กจาง
- กด Tab เข้ากลุ่มได้ ลูกศรเลื่อนได้ Space เลือกได้
- ย่อจอเหลือ 375px — การ์ด 2 คอลัมน์ไม่ล้น

- [ ] **Step 7: Commit**

```bash
git add src/lib/queries/loan-conflicts.ts src/app/loan-request/
git commit -m "$(cat <<'EOF'
feat(loans): pick a device by what it is, not by asset code

Replace the request form's dropdown with a card grid showing the derived
device label, brand and model, a photo or category icon, and availability.
The asset code stays but is demoted to the smallest, faintest element.

Cards are real radio inputs under labels, so keyboard navigation and form
semantics come for free. A booked device stays selectable because the
requested dates may fall after the booking ends; the real conflict check
still runs server-side inside the serializable transaction.

Also stop offering devices whose status is repair or retired — the query
filtered on isLoanable alone, so a device sent out for repair stayed
bookable if nobody remembered to flip the toggle.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: แสดงรหัสติดตามหลังส่งคำขอ

**Files:**
- Modify: `src/app/loan-request/loan-request-form.tsx` (บรรทัด 25, 57, 65-78)

**Interfaces:**
- Consumes: `formatTrackToken` จาก `src/lib/track-token.ts` (มีอยู่แล้ว)
- Produces: ไม่มี (เปลี่ยนเฉพาะการแสดงผล)

**บริบท:** API `/api/loan-request` คืน `{ success, loanNo, trackToken }` มาให้อยู่แล้ว
(ดู `src/app/api/loan-request/route.ts` บรรทัด 125) แต่ฟอร์มเก็บแค่ `loanNo` แล้วทิ้ง `trackToken`

- [ ] **Step 1: เก็บ trackToken จาก response**

แก้ `src/app/loan-request/loan-request-form.tsx`:

(ก) เพิ่ม import:

```ts
import { formatTrackToken } from "@/lib/track-token";
```

(ข) เปลี่ยน state (บรรทัด 25) จาก:

```ts
  const [result, setResult] = useState<{ loanNo: string } | null>(null);
```

เป็น:

```ts
  const [result, setResult] = useState<{ loanNo: string; trackToken: string | null } | null>(null);
```

(ค) เปลี่ยนบรรทัด 57 จาก:

```ts
      setResult({ loanNo: data.loanNo });
```

เป็น:

```ts
      setResult({ loanNo: data.loanNo, trackToken: data.trackToken ?? null });
```

- [ ] **Step 2: แสดงรหัสติดตามในหน้าจอผลลัพธ์**

แทนที่บล็อก `if (result) { … }` ทั้งบล็อก (บรรทัด 65-78) ด้วย:

```tsx
  if (result) {
    return (
      <div className="flex flex-col items-center gap-4 py-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/10">
          <CheckCircle2 className="h-8 w-8 text-emerald-500" />
        </div>
        <div>
          <h2 className="font-manrope text-lg font-semibold text-foreground">ส่งคำขอยืมแล้ว</h2>
          <p className="mt-1 text-sm text-muted-foreground">เลขที่คำขอ <span className="font-mono text-primary">{result.loanNo}</span></p>
        </div>

        {result.trackToken && (
          <div className="w-full rounded-xl border border-primary/25 bg-primary/[0.06] p-4">
            <p className="text-xs text-muted-foreground">รหัสติดตาม — เก็บไว้ใช้ดูสถานะเอง</p>
            <p className="mt-1 font-mono text-2xl font-bold tracking-widest text-primary">{formatTrackToken(result.trackToken)}</p>
            <a href={`/track-loan/${result.trackToken}`} className="mt-2 inline-block text-xs text-primary underline-offset-2 hover:underline">
              เปิดหน้าติดตามสถานะ →
            </a>
          </div>
        )}

        <p className="text-xs text-muted-foreground">รอ IT ตรวจสอบและอนุมัติ</p>
      </div>
    );
  }
```

- [ ] **Step 3: ตรวจ type**

รัน: `npx tsc --noEmit 2>&1 | grep -E "loan-request"`
คาดว่า: ไม่มี output

> ลิงก์ `/track-loan/[token]` จะยัง 404 จนกว่าจะทำ Task 5 เสร็จ — เป็นเรื่องปกติในขั้นนี้

- [ ] **Step 4: Commit**

```bash
git add src/app/loan-request/loan-request-form.tsx
git commit -m "$(cat <<'EOF'
feat(loans): show the tracking code after a request is submitted

The API has always generated and stored a trackToken for every loan
request and returned it in the response, but the form discarded it and
showed only the loan number, so nobody could ever look up their own
request.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 5: หน้าติดตามสถานะการยืม (สาธารณะ)

**Files:**
- Create: `src/components/loans/loan-status-view.tsx`
- Create: `src/app/track-loan/page.tsx`
- Create: `src/app/track-loan/track-loan-lookup.tsx`
- Create: `src/app/track-loan/[token]/page.tsx`
- Modify: `src/app/service/page.tsx` (เพิ่มปุ่ม)

**Interfaces:**
- Consumes: `normalizeTrackToken`, `formatTrackToken`, `TRACK_TOKEN_LENGTH` จาก `src/lib/track-token.ts` · `StepTracker`, `StepItem` จาก `src/components/ui/step-tracker.tsx`
- Produces: `<LoanStatusView loan={LoanStatusData} />` โดย `LoanStatusData` ประกาศในไฟล์เดียวกัน

- [ ] **Step 1: สร้างคอมโพเนนต์แสดงสถานะ**

สร้าง `src/components/loans/loan-status-view.tsx`:

```tsx
import { ClipboardList, PackageCheck, Laptop, Undo2, Ban } from "lucide-react";
import { StepTracker, type StepItem } from "@/components/ui/step-tracker";
import { formatDate } from "@/lib/utils";
import type { LoanStatus } from "@prisma/client";

export type LoanStatusData = {
  loanNo: string;
  assetLabel: string;
  assetId: string;
  borrowerFullName: string;
  departmentName: string | null;
  purpose: string;
  startDate: string;
  endDate: string;
  status: LoanStatus;
};

const STATUS_TH: Record<LoanStatus, string> = {
  requested: "รอ IT อนุมัติ",
  approved: "อนุมัติแล้ว — มารับเครื่องได้",
  picked_up: "รับเครื่องไปแล้ว",
  returned: "คืนเรียบร้อยแล้ว",
  cancelled: "คำขอถูกยกเลิก",
};

/** ขั้นที่ไปถึงแล้ว — index ใน STEPS (cancelled จัดการแยก ไม่เข้า stepper) */
const REACHED: Record<LoanStatus, number> = {
  requested: 0, approved: 1, picked_up: 2, returned: 3, cancelled: 0,
};

export function LoanStatusView({ loan }: { loan: LoanStatusData }) {
  const cancelled = loan.status === "cancelled";
  const reached = REACHED[loan.status];

  const steps: StepItem[] = [
    { key: "requested", label: "ส่งคำขอ", state: "done", icon: <ClipboardList className="h-4 w-4" /> },
    { key: "approved", label: "อนุมัติ", state: reached >= 1 ? "done" : "todo", icon: <PackageCheck className="h-4 w-4" /> },
    { key: "picked_up", label: "รับเครื่อง", state: reached >= 2 ? "done" : "todo", icon: <Laptop className="h-4 w-4" /> },
    { key: "returned", label: "คืนแล้ว", state: reached >= 3 ? "done" : "todo", icon: <Undo2 className="h-4 w-4" /> },
  ];
  // ขั้นถัดจากที่ไปถึงคือขั้นที่กำลังรออยู่
  if (!cancelled && reached < 3) steps[reached + 1].state = "active";

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="font-mono text-lg text-primary">{loan.loanNo}</p>
        <p className="mt-0.5 text-sm text-foreground">{loan.assetLabel}</p>
        <p className="text-xs text-muted-foreground">{loan.assetId}</p>
      </div>

      {cancelled ? (
        <div className="flex items-center gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2.5">
          <Ban className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <p className="text-sm font-medium text-destructive">{STATUS_TH.cancelled}</p>
        </div>
      ) : (
        <>
          <StepTracker steps={steps} />
          <p className="text-center text-sm font-medium text-foreground">{STATUS_TH[loan.status]}</p>
        </>
      )}

      <dl className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-foreground/[0.02] p-3 text-sm">
        <div><dt className="text-xs text-muted-foreground">ผู้ยืม</dt><dd className="text-foreground">{loan.borrowerFullName}</dd></div>
        <div><dt className="text-xs text-muted-foreground">แผนก</dt><dd className="text-foreground">{loan.departmentName ?? "-"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">วันที่จะใช้</dt><dd className="text-foreground">{formatDate(loan.startDate)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">กำหนดคืน</dt><dd className="text-foreground">{formatDate(loan.endDate)}</dd></div>
        <div className="col-span-2"><dt className="text-xs text-muted-foreground">ใช้สำหรับงาน</dt><dd className="whitespace-pre-wrap break-words text-foreground">{loan.purpose}</dd></div>
      </dl>
    </div>
  );
}
```

- [ ] **Step 2: สร้างหน้ากรอกรหัส**

สร้าง `src/app/track-loan/track-loan-lookup.tsx`:

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search, ArrowRight } from "lucide-react";
import { normalizeTrackToken, formatTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";

/** ค้นรหัสติดตาม "การยืมอุปกรณ์" — แยกจากแจ้งซ่อม/เบิกของ (routes ไป /track-loan/[token]) */
export function TrackLoanLookup() {
  const router = useRouter();
  const [raw, setRaw] = useState("");

  const normalized = normalizeTrackToken(raw);
  const ready = normalized.length === TRACK_TOKEN_LENGTH;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    router.push(`/track-loan/${normalized}`);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label htmlFor="track-code" className="block text-sm font-medium text-foreground">รหัสติดตามการยืม</label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          id="track-code"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          placeholder="เช่น TDKQ-VW42"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={12}
          aria-describedby="track-code-hint"
          className="w-full rounded-xl border border-border bg-background/60 py-3 pl-10 pr-3.5 text-base font-mono uppercase tracking-widest text-foreground placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-muted-foreground/60 focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
      </div>
      <p id="track-code-hint" className="text-xs text-muted-foreground">
        รหัส 8 ตัวที่ได้ตอนส่งคำขอยืม · พิมพ์ตัวเล็กหรือไม่ใส่ขีดก็ได้
        {normalized.length > 0 && !ready && <span className="ml-1 text-amber-600 dark:text-amber-400">(ยังไม่ครบ {TRACK_TOKEN_LENGTH} ตัว)</span>}
        {ready && <span className="ml-1 text-emerald-600 dark:text-emerald-400">→ {formatTrackToken(normalized)}</span>}
      </p>
      <button type="submit" disabled={!ready} className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3.5 text-base font-semibold text-primary-foreground transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 glow-primary">
        ติดตามสถานะ <ArrowRight className="h-4 w-4" aria-hidden />
      </button>
    </form>
  );
}
```

สร้าง `src/app/track-loan/page.tsx`:

```tsx
import { Laptop, ShieldCheck } from "lucide-react";
import { TrackLoanLookup } from "./track-loan-lookup";
import { NebulaAmbient } from "@/components/layout/nebula-ambient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ติดตามการยืมอุปกรณ์ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "กรอกรหัสติดตามเพื่อดูสถานะคำขอยืมอุปกรณ์ IT (ไม่ต้องเข้าสู่ระบบ)",
};

export default function TrackLoanLandingPage() {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <NebulaAmbient />
      <div className="relative z-10 w-full max-w-md">
        <div className="mb-8 flex flex-col items-center gap-4">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
            <Laptop className="relative z-10 h-8 w-8 text-primary" />
          </div>
          <div className="text-center">
            <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">ติดตามการยืมอุปกรณ์</h1>
            <p className="mt-1 text-xs tracking-wide text-muted-foreground">ตรวจสอบสถานะคำขอยืมอุปกรณ์ IT ด้วยรหัสติดตาม 8 ตัว</p>
          </div>
        </div>

        <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
          <TrackLoanLookup />
        </div>

        <div className="mt-6 flex flex-col items-center gap-1.5 text-center text-xs tracking-tight text-muted-foreground">
          <div className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-primary/70" /> โรงพยาบาลซีเมดลีฟวิ่งแคร์ · IT Department</div>
          <p>ระบบนี้ไม่ต้องเข้าสู่ระบบ</p>
          <a href="/loan-request" className="mt-1 text-primary underline-offset-2 hover:underline">ขอยืมอุปกรณ์ใหม่ →</a>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: สร้างหน้าแสดงสถานะ**

สร้าง `src/app/track-loan/[token]/page.tsx`:

```tsx
import Link from "next/link";
import { Laptop, ShieldCheck, SearchX, ArrowLeft, Search } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { NebulaAmbient } from "@/components/layout/nebula-ambient";
import { LoanStatusView, type LoanStatusData } from "@/components/loans/loan-status-view";
import { loanDeviceLabel } from "@/lib/utils/loan-device-label";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ติดตามการยืมอุปกรณ์ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "สถานะคำขอยืมอุปกรณ์ IT (ไม่ต้องเข้าสู่ระบบ)",
};

export default async function TrackLoanStatusPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const normalized = normalizeTrackToken(token);

  const raw = normalized.length === TRACK_TOKEN_LENGTH
    ? await prisma.assetLoan.findUnique({
        where: { trackToken: normalized },
        include: {
          department: { select: { name: true } },
          asset: { select: { assetId: true, itemType: true, brand: true, series: true, deviceName: true, category: { select: { code: true, nameTh: true } } } },
        },
      })
    : null;

  const loan: LoanStatusData | null = raw
    ? {
        loanNo: raw.loanNo,
        assetLabel: [
          loanDeviceLabel({ categoryCode: raw.asset.category.code, categoryNameTh: raw.asset.category.nameTh, itemType: raw.asset.itemType }),
          [raw.asset.brand, raw.asset.series].filter(Boolean).join(" ") || raw.asset.deviceName || "",
        ].filter(Boolean).join(" · "),
        assetId: raw.asset.assetId,
        borrowerFullName: [raw.borrowerName, raw.borrowerSurname].filter(Boolean).join(" "),
        departmentName: raw.department?.name ?? null,
        purpose: raw.purpose,
        startDate: raw.startDate.toISOString(),
        endDate: raw.endDate.toISOString(),
        status: raw.status,
      }
    : null;

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <NebulaAmbient />
      <div className="relative z-10 w-full max-w-lg">
        <div className="mb-8 flex flex-col items-center gap-4">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
            <Laptop className="relative z-10 h-8 w-8 text-primary" />
          </div>
          <div className="text-center">
            <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">ติดตามการยืมอุปกรณ์</h1>
            <p className="mt-1 text-xs tracking-wide text-muted-foreground">สถานะคำขอยืมอุปกรณ์ IT</p>
          </div>
          <Link href="/track-loan" className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/[0.07] px-4 py-2 text-xs font-medium text-primary backdrop-blur-sm transition-all hover:border-primary/50 hover:bg-primary/[0.12]">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> ค้นหาด้วยรหัสอื่น <Search className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
          {loan ? (
            <LoanStatusView loan={loan} />
          ) : (
            <div className="flex flex-col items-center gap-4 py-10 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10">
                <SearchX className="h-8 w-8 text-destructive" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">ไม่พบคำขอยืมที่ตรงกับรหัสนี้</p>
                <p className="mt-1 text-xs text-muted-foreground">ตรวจสอบรหัส 8 ตัวอีกครั้ง หรือติดต่อฝ่าย IT</p>
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 flex flex-col items-center gap-1.5 text-center text-xs tracking-tight text-muted-foreground">
          <div className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-primary/70" /> โรงพยาบาลซีเมดลีฟวิ่งแคร์ · IT Department</div>
          <p>ระบบนี้ไม่ต้องเข้าสู่ระบบ</p>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: เพิ่มปุ่มติดตามการยืมในหน้า /service**

แก้ `src/app/service/page.tsx` — ในอาร์เรย์ `SERVICES` เปลี่ยนรายการสุดท้าย (ที่ `href: "/track"`)
จากรายการเดียว เป็นสองรายการ:

```ts
  { href: "/track", icon: Search, title: "ติดตามเรื่องแจ้งซ่อม", desc: "ใช้รหัสติดตามที่ได้รับ ดูความคืบหน้าเรื่องที่แจ้งไว้", accent: "primary" },
  { href: "/track-loan", icon: Search, title: "ติดตามการยืมอุปกรณ์", desc: "ใช้รหัสติดตามที่ได้ตอนขอยืม ดูว่าอนุมัติหรือยัง", accent: "primary" },
```

- [ ] **Step 5: ตรวจ type**

รัน: `npx tsc --noEmit 2>&1 | grep -E "track-loan|loan-status-view|service/page"`
คาดว่า: ไม่มี output

- [ ] **Step 6: ตรวจด้วยตา**

รัน `npm run dev` แล้ว:
1. เปิด `http://localhost:3000/loan-request` → ส่งคำขอ → **หน้าจอต้องแสดงรหัสติดตาม 8 ตัว**
2. คัดลอกรหัส → เปิด `http://localhost:3000/track-loan` → กรอก → เห็น stepper และรายละเอียด
3. เปิด `http://localhost:3000/track-loan/AAAAAAAA` → เห็นหน้า "ไม่พบคำขอยืม" ไม่ใช่ crash
4. เปิด `http://localhost:3000/service` → มีปุ่มติดตาม 2 อัน (แจ้งซ่อม / ยืมอุปกรณ์)

- [ ] **Step 7: Commit**

```bash
git add src/app/track-loan/ src/components/loans/loan-status-view.tsx src/app/service/page.tsx
git commit -m "$(cat <<'EOF'
feat(loans): add a public tracking page for loan requests

Loans already carried a unique trackToken with a lookup index, matching
how repair requests and procurement requests work, but there was no page
to redeem it. Add the lookup and status pages following the existing
/track-request structure, and split the service portal's tracking entry
so borrowers land on the right one.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 6: ปุ่มคัดลอกลิงก์ติดตามฝั่งแอดมิน

**Files:**
- Modify: `src/app/(main)/loans/page.tsx` (เพิ่ม `trackToken` ใน select และ map)
- Modify: `src/components/loans/loans-view.tsx` (type `LoanRow` + ปุ่มในแถว)

**Interfaces:**
- Consumes: `formatTrackToken` จาก `src/lib/track-token.ts`
- Produces: ไม่มี

- [ ] **Step 1: ส่ง trackToken ลงมาให้ view**

แก้ `src/app/(main)/loans/page.tsx` — ใน `const rows: LoanRow[] = loans.map((l) => ({ … }))`
เพิ่มบรรทัดต่อจาก `status: l.status,`:

```ts
    trackToken: l.trackToken,
```

> `prisma.assetLoan.findMany` ในไฟล์นี้ไม่ได้ใช้ `select` จึงมี `trackToken` มาแล้ว ไม่ต้องแก้ query

- [ ] **Step 2: เพิ่มปุ่มคัดลอกในแถว**

แก้ `src/components/loans/loans-view.tsx`:

(ก) เพิ่มฟิลด์ใน type `LoanRow` (ต่อจาก `status: LoanStatus;`):

```ts
  trackToken: string | null;
```

(ข) เพิ่ม import:

```ts
import { Copy } from "lucide-react";
import { formatTrackToken } from "@/lib/track-token";
```

(ค) เพิ่มคอมโพเนนต์นี้ก่อน `export function LoansView`:

```tsx
/** คัดลอกลิงก์ติดตามให้ผู้ยืม — ลิงก์เปิดได้โดยไม่ต้องล็อกอิน */
function CopyTrackLink({ token }: { token: string }) {
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(`${window.location.origin}/track-loan/${token}`);
          toast.success("คัดลอกลิงก์ติดตามแล้ว");
        } catch {
          toast.error("คัดลอกไม่สำเร็จ");
        }
      }}
      className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-2xs text-muted-foreground transition-colors hover:text-foreground"
      title={`รหัสติดตาม ${formatTrackToken(token)}`}
    >
      <Copy className="h-3 w-3" aria-hidden="true" /> ลิงก์ติดตาม
    </button>
  );
}
```

(ง) ในแถวรายการที่ใช้งานอยู่ (บล็อกที่มี `<ActiveActions …/>`) เพิ่มปุ่มถัดจาก `ActiveActions`:

```tsx
                  {l.trackToken && <CopyTrackLink token={l.trackToken} />}
```

- [ ] **Step 3: ตรวจ type**

รัน: `npx tsc --noEmit 2>&1 | grep -E "loans/page|loans-view"`
คาดว่า: ไม่มี output

- [ ] **Step 4: ตรวจด้วยตา**

เปิด `http://localhost:3000/loans` → กดปุ่ม "ลิงก์ติดตาม" → วางในหน้าต่าง incognito → ต้องเปิดได้โดยไม่ต้องล็อกอิน

- [ ] **Step 5: Commit**

```bash
git add "src/app/(main)/loans/page.tsx" src/components/loans/loans-view.tsx
git commit -m "$(cat <<'EOF'
feat(loans): let staff copy a borrower's tracking link

Matches the affordance already present on repair requests and the
procurement inbox.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 7: ตรวจรวมทั้งแผน

**Files:** ไม่แก้ไฟล์ — ตรวจอย่างเดียว

- [ ] **Step 1: รันเทสทั้งชุด**

รัน: `npm test`
คาดว่า: PASS ทั้งหมด · จำนวนเทสเพิ่มจาก 230 เป็น 239 (เพิ่ม 3 จาก Task 1 และ 6 จาก Task 2)

- [ ] **Step 2: ตรวจ type ทั้งโปรเจกต์**

รัน:
```bash
npx tsc --noEmit 2>&1 | grep -E "loan|track-loan|service/page" || echo "ไม่มี error ในไฟล์ของแผนนี้"
```
คาดว่า: `ไม่มี error ในไฟล์ของแผนนี้`

- [ ] **Step 3: ตรวจ light/dark mode และมือถือ**

เปิดแต่ละหน้าแล้วสลับธีมด้วยปุ่มใน TopBar (หน้าสาธารณะสลับผ่าน OS) และย่อจอเหลือ 375px:

| หน้า | ต้องเห็น |
|---|---|
| `/loan-request` | การ์ด 2 คอลัมน์ไม่ล้น · คำว่า "คอมพิวเตอร์ตั้งโต๊ะ" เด่นสุด · ไอคอนขึ้นเมื่อไม่มีรูป |
| `/track-loan` | ช่องกรอกรหัสตัวใหญ่พอ กด ↵ แล้วไปต่อได้ |
| `/track-loan/[token]` | stepper อ่านออกทั้งสองธีม |
| `/loans/report` | ใบ `LN-2569-0001` ขึ้นในรายงาน "เดือนนี้" |
| `/service` | ปุ่ม 5 อัน แตะง่ายบนมือถือ |

- [ ] **Step 4: ตรวจเคสที่ยิงตรงบั๊ก**

1. เปิด `/assets/item/11001003` → เปลี่ยนสถานะเป็น "ส่งซ่อม" (`repair`) โดยยังเปิดสวิตช์ "ยืมชั่วคราวได้" ไว้
2. เปิด `/loan-request` → **เครื่องนี้ต้องหายไปจากรายการ**
3. เปลี่ยนสถานะกลับเป็น `active`

---

## แผนถัดไป (ยังไม่เขียน)

- **แผน 2** — migration ชุดส่งมอบ/รับคืน + ฟอร์มส่งมอบ/รับคืน + เช็คลิสต์ของแถม (สเปกหัวข้อ 1, 2, 3.3)
  เขียนหลังแผน 1 ลง เพราะเป็นก้อนเสี่ยงสุด (แตะ schema) และจะได้บทเรียนจากแผน 1 มาใช้
- **แผน 3** — รื้อหน้า `/loans` เป็นแท็บ + `/loans/[loanNo]` + แยก `/loans/calendar` `/loans/history`
  (สเปกหัวข้อ 3.1, 3.2, 3.4, 3.5) — ต้องรอ schema จากแผน 2 เพราะตารางประวัติมีคอลัมน์วันส่งมอบ/รับคืนจริง
