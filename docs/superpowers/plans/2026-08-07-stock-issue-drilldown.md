# รายงานเบิกของสิ้นเปลือง — เจาะดูรายคน/รายแผนก Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ให้ `/stock/report/by-department` คลิกชื่อคน/แผนกแล้วเห็นว่าเบิก "อะไร" ไปบ้าง พร้อมตารางธุรกรรมทุกบรรทัดที่ค้น/เรียง/ส่งออก Excel ได้

**Architecture:** ตัวกรองเป็น URL param ที่อ่านฝั่ง server (`?person=` / `?dept=`) กรอง `txns` ที่ query มาแล้วก่อนส่งเข้า `aggregate()` จุดเดียว → KPI, ตารางสรุปทั้ง 3, ตารางธุรกรรม และ `pdfSpec` เปลี่ยนพร้อมกันหมด ตรรกะการกรอง/สร้างคีย์แยกเป็น pure function มีเทสต์คุม

**Tech Stack:** Next.js 14 App Router (server component) · Prisma · `DataTable` ของโปรเจกต์ · `node:test`

**Spec:** `docs/superpowers/specs/2026-08-07-stock-issue-drilldown-design.md`

## Global Constraints

- ห้ามเขียนตารางเอง — ตารางใหม่ต้องใช้ `DataTable` (`src/components/ui/data-table.tsx`) · semed-ui ข้อ 1
- **ห้ามเปิด `urlState`** บน DataTable ตัวใหม่ — `DataTableUrlSync` เขียน URL ทุกครั้งที่ state เปลี่ยนโดยไม่มี debounce (`src/components/ui/data-table-url-sync.tsx:57`) และหน้านี้เป็น `force-dynamic` → พิมพ์ค้นหา 1 ตัวอักษร = ยิง Prisma ใหม่ทั้งรายงาน 1 รอบ
- ลิงก์ต้องเป็น `<Link>`/`<a>` ห้าม `<div onClick>` (ต้อง Cmd/กลางคลิกเปิดแท็บใหม่ได้)
- ห้ามสื่อสถานะด้วยสีอย่างเดียว ต้องมีข้อความกำกับ · ปุ่มไอคอนล้วนต้องมี `aria-label` เจาะจง
- ห้ามเรียก `Date.now()` ตอน render
- คีย์กรองเป็น **string เดียวกับที่ `aggregate()` ใช้** ไม่ใช่ id — เพราะ `recipientName` เป็น free text ที่ไม่มี employee record
- ตรวจของจริงที่ 375 / 768 / 1024 / 1440px ก่อนบอกว่าเสร็จ
- ห้ามรัน `npm run build` ขณะ `next dev` ทำงานอยู่
- คำสั่งเทสต์คือ `npm test` (ไม่ใช่ `node --test` ตรง ๆ)

---

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| `src/lib/stock-issue-filter.ts` *(สร้าง)* | pure function: สร้างคีย์คน/แผนก · ตัดสิน "เบิกใช้ในองค์กร" · กรองตามคน/แผนก |
| `src/lib/stock-issue-filter.test.ts` *(สร้าง)* | เทสต์ของข้างบน รวมเคสบั๊ก `issueType = null` |
| `src/components/stock/stock-issue-txn-table.tsx` *(สร้าง)* | client component ครอบ `DataTable` แสดงธุรกรรมทุกบรรทัด |
| `src/components/reports/report-toolbar.tsx` *(แก้)* | prop `keepParams` ให้ปุ่มช่วงเวลาไม่ทิ้งตัวกรอง |
| `src/app/(main)/stock/report/by-department/page.tsx` *(แก้)* | อ่าน param, แก้ where, กรอง, ชิปสถานะ, ลิงก์ในตารางสรุป, ตารางธุรกรรม, pdfSpec |

---

## Task 1: ตรรกะการกรอง (pure function + เทสต์)

**Files:**
- Create: `src/lib/stock-issue-filter.ts`
- Test: `src/lib/stock-issue-filter.test.ts`

**Interfaces:**
- Consumes: ไม่มี (งานแรก)
- Produces:
  - `UNKNOWN_PERSON: "ไม่ระบุผู้รับ"` · `UNKNOWN_DEPT: "ไม่ระบุแผนก"`
  - `type IssueTxnLike = { issueType: string | null; recipientName: string | null; employee: { fullName: string; department: { name: string } | null } | null; department: { name: string } | null }`
  - `personKey(t: IssueTxnLike): string`
  - `departmentKey(t: IssueTxnLike): string`
  - `isInternalIssue(t: Pick<IssueTxnLike, "issueType">): boolean`
  - `filterIssueTxns<T extends IssueTxnLike>(rows: T[], f: { person?: string; dept?: string }): T[]`

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

สร้าง `src/lib/stock-issue-filter.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  personKey, departmentKey, isInternalIssue, filterIssueTxns,
  UNKNOWN_PERSON, UNKNOWN_DEPT, type IssueTxnLike,
} from "./stock-issue-filter";

function txn(p: Partial<IssueTxnLike>): IssueTxnLike {
  return { issueType: "internal", recipientName: null, employee: null, department: null, ...p };
}

test("personKey: ใช้ชื่อพนักงานก่อน", () => {
  assert.equal(personKey(txn({ employee: { fullName: "อนุรักษ์", department: null }, recipientName: "เก่" })), "อนุรักษ์");
});

test("personKey: ไม่มี employee ใช้ recipientName ที่พิมพ์เอง", () => {
  assert.equal(personKey(txn({ recipientName: "เก่" })), "เก่");
});

test("personKey: ไม่มีทั้งคู่ → กลุ่มไม่ระบุ (ต้องกรองได้ ไม่ใช่แถวตาย)", () => {
  assert.equal(personKey(txn({})), UNKNOWN_PERSON);
});

test("departmentKey: departmentId ที่บันทึกไว้ชนะแผนกของผู้รับ", () => {
  const t = txn({ department: { name: "บริหาร" }, employee: { fullName: "ก", department: { name: "ไอที" } } });
  assert.equal(departmentKey(t), "บริหาร");
});

test("departmentKey: ไม่มี departmentId ตกไปใช้แผนกของผู้รับ", () => {
  assert.equal(departmentKey(txn({ employee: { fullName: "ก", department: { name: "ไอที" } } })), "ไอที");
});

test("departmentKey: ไม่มีเลย → กลุ่มไม่ระบุ", () => {
  assert.equal(departmentKey(txn({})), UNKNOWN_DEPT);
});

// ── บั๊กที่เจอบน prod: รายงานเห็น 3 จาก 5 แถว ──
test("isInternalIssue: issueType = null นับเป็นใช้ในองค์กร (แถวเก่าก่อนระบบบังคับเขียนค่า)", () => {
  assert.equal(isInternalIssue({ issueType: null }), true);
});

test("isInternalIssue: internal นับ", () => {
  assert.equal(isInternalIssue({ issueType: "internal" }), true);
});

test("isInternalIssue: customer ไม่นับ — ของที่จ่ายให้ลูกค้าไม่ใช่ภาระของแผนกไหน", () => {
  assert.equal(isInternalIssue({ issueType: "customer" }), false);
});

test("filterIssueTxns: ไม่ส่งตัวกรอง → ได้ทุกแถว", () => {
  const rows = [txn({ recipientName: "ก" }), txn({ recipientName: "ข" })];
  assert.equal(filterIssueTxns(rows, {}).length, 2);
});

test("filterIssueTxns: กรองด้วยชื่อคน", () => {
  const rows = [txn({ recipientName: "ก" }), txn({ recipientName: "ข" })];
  assert.deepEqual(filterIssueTxns(rows, { person: "ก" }).map(personKey), ["ก"]);
});

test("filterIssueTxns: กรองด้วยแผนก ครอบทั้งแบบผูก departmentId ตรง ๆ และแบบได้จากแผนกของผู้รับ", () => {
  const rows = [
    txn({ department: { name: "บริหาร" }, recipientName: "ก" }),
    txn({ employee: { fullName: "ข", department: { name: "บริหาร" } } }),
    txn({ department: { name: "ไอที" }, recipientName: "ค" }),
  ];
  assert.equal(filterIssueTxns(rows, { dept: "บริหาร" }).length, 2);
});

test("filterIssueTxns: กรองกลุ่มไม่ระบุได้", () => {
  const rows = [txn({}), txn({ recipientName: "ก" })];
  assert.equal(filterIssueTxns(rows, { person: UNKNOWN_PERSON }).length, 1);
});

test("filterIssueTxns: ส่งทั้งคนและแผนก ต้อง and กัน ไม่ใช่ or", () => {
  const rows = [
    txn({ recipientName: "ก", department: { name: "บริหาร" } }),
    txn({ recipientName: "ก", department: { name: "ไอที" } }),
    txn({ recipientName: "ข", department: { name: "บริหาร" } }),
  ];
  assert.equal(filterIssueTxns(rows, { person: "ก", dept: "บริหาร" }).length, 1);
});

test("filterIssueTxns: ค่ากรองที่ไม่มีในข้อมูล → ว่าง ไม่ใช่ทั้งหมด (กัน filter หลุดเงียบ)", () => {
  const rows = [txn({ recipientName: "ก" })];
  assert.equal(filterIssueTxns(rows, { person: "ไม่มีคนนี้" }).length, 0);
});

test("filterIssueTxns: ค่ากรองเป็นสตริงว่าง = ไม่กรอง (URL ที่มี ?person= ค้างไว้)", () => {
  const rows = [txn({ recipientName: "ก" }), txn({ recipientName: "ข" })];
  assert.equal(filterIssueTxns(rows, { person: "" }).length, 2);
});

test("filterIssueTxns: ไม่แตะ array เดิม", () => {
  const rows = [txn({ recipientName: "ก" }), txn({ recipientName: "ข" })];
  filterIssueTxns(rows, { person: "ก" });
  assert.equal(rows.length, 2);
});
```

- [ ] **Step 2: รันเทสต์ให้เห็นว่ามันล้ม**

```bash
npx tsx --test src/lib/stock-issue-filter.test.ts
```

Expected: FAIL — `Cannot find module './stock-issue-filter'`

- [ ] **Step 3: เขียน implementation ให้น้อยที่สุดที่ทำให้ผ่าน**

สร้าง `src/lib/stock-issue-filter.ts`:

```ts
/**
 * ตรรกะกรองธุรกรรมเบิกของสิ้นเปลืองสำหรับรายงาน /stock/report/by-department
 *
 * แยกออกมาจากหน้ารายงานเพราะเดิมฝังอยู่ใน server component จึงเทสต์ไม่ได้เลย และมีบั๊กจริง
 * ซ่อนอยู่: เงื่อนไข `issueType != "customer"` ที่ระดับ DB ตัดแถวที่เป็น null ทิ้ง
 * (นับจาก prod 2026-08-07: ธุรกรรมเบิก 5 แถว รายงานเห็น 3)
 */

/** กลุ่มของธุรกรรมที่ไม่รู้ว่าใครรับ — ต้องคลิกกรองได้เหมือนคนอื่น ไม่ใช่แถวตาย */
export const UNKNOWN_PERSON = "ไม่ระบุผู้รับ";
export const UNKNOWN_DEPT = "ไม่ระบุแผนก";

/** รูปร่างขั้นต่ำที่ต้องใช้ — แถวจาก Prisma เข้ากันได้แบบ structural ไม่ต้อง map */
export type IssueTxnLike = {
  issueType: string | null;
  recipientName: string | null;
  employee: { fullName: string; department: { name: string } | null } | null;
  department: { name: string } | null;
};

export function personKey(t: IssueTxnLike): string {
  return t.employee?.fullName ?? t.recipientName ?? UNKNOWN_PERSON;
}

/** แผนกของธุรกรรม: departmentId ที่บันทึกไว้ตอนเบิกชนะ ถ้าไม่มีค่อยใช้แผนกของผู้รับ */
export function departmentKey(t: IssueTxnLike): string {
  return t.department?.name ?? t.employee?.department?.name ?? UNKNOWN_DEPT;
}

/**
 * เบิก "ใช้ในองค์กร" ไหม — null นับด้วย
 *
 * ฝั่งเขียนบังคับค่า `internal` แล้ว (src/lib/actions/stock.ts:129) แต่แถวเก่ายังเป็น null
 * เจตนาของระบบคือ null = ใช้ในองค์กร (ทุก filter ฝั่ง JS เขียนเป็น `!== "customer"`)
 */
export function isInternalIssue(t: Pick<IssueTxnLike, "issueType">): boolean {
  return t.issueType !== "customer";
}

export function filterIssueTxns<T extends IssueTxnLike>(
  rows: T[],
  f: { person?: string; dept?: string }
): T[] {
  const person = f.person?.trim();
  const dept = f.dept?.trim();
  if (!person && !dept) return rows;
  return rows.filter(
    (t) => (!person || personKey(t) === person) && (!dept || departmentKey(t) === dept)
  );
}
```

- [ ] **Step 4: รันเทสต์ให้ผ่าน**

```bash
npx tsx --test src/lib/stock-issue-filter.test.ts
```

Expected: PASS ทั้ง 15 ข้อ (`# fail 0`)

- [ ] **Step 5: รันเทสต์ทั้งชุด + typecheck**

```bash
npx tsc --noEmit && npm test
```

Expected: `tsc` ไม่มี output · `# fail 0`

- [ ] **Step 6: Commit**

```bash
git add src/lib/stock-issue-filter.ts src/lib/stock-issue-filter.test.ts
git commit -m "feat: แยกตรรกะกรองธุรกรรมเบิกของสิ้นเปลืองเป็น pure function พร้อมเทสต์"
```

---

## Task 2: แก้ where ที่นับขาด + กรองตาม URL param

**Files:**
- Modify: `src/app/(main)/stock/report/by-department/page.tsx:11-47`

**Interfaces:**
- Consumes: `filterIssueTxns`, `personKey`, `departmentKey`, `UNKNOWN_PERSON`, `UNKNOWN_DEPT` จาก Task 1
- Produces: ตัวแปร `shown: typeof txns` (ธุรกรรมหลังกรอง) และ `activeFilter: { person?: string; dept?: string }` ให้ Task 4/5 ใช้

- [ ] **Step 1: แก้ signature ของ searchParams และ where**

แทน `src/app/(main)/stock/report/by-department/page.tsx` บรรทัด 11-24 ด้วย:

```tsx
export default async function StockByDepartmentReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string; person?: string; dept?: string }> }) {
  const sp = await searchParams;
  const range = resolveRange(sp);

  // เฉพาะการเบิกออก "ในองค์กร" — ของที่จ่ายให้ลูกค้าไม่ได้ตกเป็นภาระของแผนกไหน
  //
  // ⚠️ ต้องเขียนเป็น OR แบบนี้ ห้ามใช้ `issueType: { not: "customer" }` เฉย ๆ
  // Prisma แปล `not` เป็น SQL ที่ตัดแถว NULL ทิ้ง — วัดบน prod 2026-08-07: ธุรกรรมเบิก 5 แถว
  // เป็น null 2 แถว รายงานเห็นแค่ 3 (คอมเมนต์ที่ actions/stock.ts:125 เตือนไว้ล่วงหน้าแล้ว)
  const txns = await prisma.stockTransaction.findMany({
    where: {
      txnType: "issue",
      OR: [{ issueType: null }, { issueType: { not: "customer" } }],
      txnDate: { gte: range.from, lte: range.to },
    },
    include: {
      stockItem: { select: { name: true, unit: true, unitPrice: true } },
      employee: { select: { fullName: true, department: { select: { name: true } } } },
      department: { select: { name: true } },
      createdAsset: { select: { assetId: true } },
    },
    orderBy: { txnDate: "desc" },
  });
```

- [ ] **Step 2: เพิ่ม import**

แก้บรรทัด 3-7 ให้มี:

```tsx
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import { BackLink } from "@/components/ui/back-link";
import { formatDateTime, formatCurrency } from "@/lib/utils";
import { filterIssueTxns, personKey, departmentKey } from "@/lib/stock-issue-filter";
```

- [ ] **Step 3: กรองก่อนรวมยอด**

แทนบรรทัด 26-47 (`lineValue` ถึง `totalValue`) ด้วย:

```tsx
  // กรองตาม URL ก่อนรวมยอดทุกอย่าง — KPI, ตารางสรุปทั้ง 3, ตารางธุรกรรม และ pdfSpec
  // จึงมาจากชุดข้อมูลเดียวกันเสมอ ไม่มีทางแสดงตัวเลขไม่ตรงกัน
  const activeFilter = { person: sp.person?.trim() || undefined, dept: sp.dept?.trim() || undefined };
  const shown = filterIssueTxns(txns, activeFilter);

  const lineValue = (t: (typeof shown)[number]) => t.quantity * Number(t.stockItem?.unitPrice ?? 0);

  function aggregate(keyOf: (t: (typeof shown)[number]) => string): Agg[] {
    const m = new Map<string, Agg>();
    for (const t of shown) {
      const name = keyOf(t);
      const cur = m.get(name) ?? { name, times: 0, qty: 0, value: 0 };
      cur.times += 1;
      cur.qty += t.quantity;
      cur.value += lineValue(t);
      m.set(name, cur);
    }
    return Array.from(m.values()).sort((a, b) => b.value - a.value || b.qty - a.qty);
  }

  const byDepartment = aggregate(departmentKey);
  const byPerson = aggregate(personKey);
  const byItem = aggregate((t) => t.stockItem?.name ?? "-");

  const totalQty = shown.reduce((s, t) => s + t.quantity, 0);
  const totalValue = shown.reduce((s, t) => s + lineValue(t), 0);
```

- [ ] **Step 4: แก้ตัวเลขในการ์ดสรุปให้ใช้ `shown`**

บรรทัดที่เดิมเขียน `` value: `${txns.length}` `` ในอาเรย์ `summary` เปลี่ยนเป็น:

```tsx
    { label: "ครั้งที่เบิก", value: `${shown.length}`, accent: "#6366f1" },
```

และในบล็อก `pdfSpec` เปลี่ยน `barGroups: txns.length ? …` เป็น `barGroups: shown.length ? …`

- [ ] **Step 5: ตรวจว่าไม่มี `txns` ตกค้างในการคำนวณ**

```bash
grep -n "txns" "src/app/(main)/stock/report/by-department/page.tsx"
```

Expected: เจอเฉพาะบรรทัดที่ประกาศ `const txns = await prisma…` และบรรทัด `filterIssueTxns(txns, …)` เท่านั้น — ถ้าเจอที่อื่นแปลว่ายังมีตัวเลขที่ไม่ได้กรองหลงอยู่

- [ ] **Step 6: typecheck + เทสต์**

```bash
npx tsc --noEmit && npm test
```

Expected: `tsc` ไม่มี output · `# fail 0`

- [ ] **Step 7: Commit**

```bash
git add "src/app/(main)/stock/report/by-department/page.tsx"
git commit -m "fix: รายงานเบิกนับขาดแถวที่ issueType เป็น null + รองรับตัวกรอง person/dept"
```

---

## Task 3: `keepParams` ใน ReportToolbar

**Files:**
- Modify: `src/components/reports/report-toolbar.tsx:11-25`

**Interfaces:**
- Consumes: ไม่มี
- Produces: prop `keepParams?: Record<string, string | undefined>` บน `<ReportToolbar>` — Task 5 จะส่ง `{ person, dept }` เข้ามา

- [ ] **Step 1: เพิ่ม prop และแก้ `go()`**

แก้ `src/components/reports/report-toolbar.tsx` — เพิ่ม `keepParams` ในทั้ง destructure และ type:

```tsx
export function ReportToolbar({ basePath, period, from, to, excelRows, excelName, pdfSpec, pdfName, keepParams }: {
  basePath: string; period: string; from?: string; to?: string;
  excelRows?: Record<string, unknown>[]; excelName?: string;
  /** ส่ง spec เพื่อให้มีปุ่ม "ดาวน์โหลด PDF" ดีไซน์มาตรฐาน (react-pdf) */
  pdfSpec?: ReportSpec; pdfName?: string;
  /**
   * query อื่นที่ต้องคงไว้ตอนกดเปลี่ยนช่วงเวลา (เช่นตัวกรองคน/แผนก)
   *
   * เดิม `go()` สร้าง URL ใหม่เป็น `?period=xxx` เฉย ๆ ทิ้ง query อื่นทั้งหมด — กดเปลี่ยนจาก
   * "เดือนนี้" เป็น "ปีนี้" แล้วตัวกรองคนหลุดทันที
   * รับเป็น prop ไม่อ่าน useSearchParams() เอง เพราะจะพา param ของ DataTableUrlSync
   * จากตารางอื่นในหน้าเดียวกันติดไปด้วยโดยไม่ตั้งใจ
   */
  keepParams?: Record<string, string | undefined>;
}) {
```

แทนบรรทัด `const go = …` ด้วย:

```tsx
  const kept = Object.entries(keepParams ?? {})
    .filter(([, v]) => v)
    .map(([k, v]) => `&${k}=${encodeURIComponent(v as string)}`)
    .join("");
  const go = (p: string, extra = "") => router.push(`${basePath}?period=${p}${extra}${kept}`);
```

- [ ] **Step 2: ยืนยันว่าหน้าอื่นไม่กระทบ**

```bash
grep -rn "<ReportToolbar" src/app | wc -l
```

Expected: ตัวเลข > 1 — ทุกหน้าที่ไม่ส่ง `keepParams` ได้ `kept = ""` ซึ่งให้ URL เดิมทุกประการ

- [ ] **Step 3: typecheck**

```bash
npx tsc --noEmit
```

Expected: ไม่มี output

- [ ] **Step 4: Commit**

```bash
git add src/components/reports/report-toolbar.tsx
git commit -m "fix: ปุ่มเปลี่ยนช่วงเวลาในรายงานทิ้ง query อื่นทั้งหมด (prop keepParams)"
```

---

## Task 4: ตารางธุรกรรมทุกบรรทัด

**Files:**
- Create: `src/components/stock/stock-issue-txn-table.tsx`

**Interfaces:**
- Consumes: `Column` จาก `@/components/ui/data-table`
- Produces: `<StockIssueTxnTable rows={IssueTxnRow[]} />` และ `export type IssueTxnRow` ให้ Task 5 map ข้อมูลเข้ามา

- [ ] **Step 1: สร้างคอมโพเนนต์**

สร้าง `src/components/stock/stock-issue-txn-table.tsx`:

```tsx
"use client";

import Link from "next/link";
import { DataTable, type Column } from "@/components/ui/data-table";
import { formatCurrency } from "@/lib/utils";

/** แถวธุรกรรมที่แปลงเป็นค่าพร้อมใช้จากฝั่ง server แล้ว (วันที่ format มาแล้ว กัน hydration mismatch) */
export type IssueTxnRow = {
  id: number;
  dateLabel: string;
  dateSort: number;
  person: string;
  department: string;
  itemName: string;
  quantity: number;
  unit: string;
  value: number;
  /** Asset ที่เกิดจากการเบิกนี้ (ของที่ canConvertToAsset เช่นแฟลชไดร์ฟ) — ส่วนใหญ่ว่าง */
  assetId: string | null;
  issueTypeLabel: string;
};

const COLUMNS: Column<IssueTxnRow>[] = [
  { key: "date", label: "วันที่", sortable: true, sortValue: (r) => r.dateSort, filterText: (r) => r.dateLabel,
    render: (r) => <span className="whitespace-nowrap text-xs tabular-nums">{r.dateLabel}</span> },
  { key: "person", label: "ผู้เบิก", sortable: true, sortValue: (r) => r.person, filterText: (r) => r.person,
    render: (r) => <span className="text-xs">{r.person}</span> },
  { key: "department", label: "แผนก", sortable: true, sortValue: (r) => r.department, filterText: (r) => r.department,
    render: (r) => <span className="text-xs text-muted-foreground">{r.department}</span> },
  { key: "item", label: "รายการ", sortable: true, sortValue: (r) => r.itemName, filterText: (r) => r.itemName,
    render: (r) => <span className="text-xs font-medium">{r.itemName}</span> },
  { key: "quantity", label: "จำนวน", sortable: true, sortValue: (r) => r.quantity, filterText: (r) => String(r.quantity),
    className: "text-right", thClassName: "text-right",
    render: (r) => <span className="text-xs font-semibold tabular-nums">{r.quantity}</span> },
  { key: "unit", label: "หน่วย", filterText: (r) => r.unit,
    render: (r) => <span className="text-xs text-muted-foreground">{r.unit}</span> },
  { key: "value", label: "มูลค่า", sortable: true, sortValue: (r) => r.value, exportValue: (r) => r.value,
    filterText: (r) => formatCurrency(r.value), className: "text-right", thClassName: "text-right",
    render: (r) => <span className="text-xs tabular-nums">{formatCurrency(r.value)}</span> },
  // ของที่แปลงเป็นทรัพย์สินได้ (แฟลชไดร์ฟ ฯลฯ) จะมี Asset ID ที่ตามตัวต่อได้ — แถวอื่นเว้นว่าง
  // ไม่ใส่ "-" เพราะคอลัมน์นี้ว่างเป็นส่วนใหญ่ ใส่ขีดแล้วรกจนกลบแถวที่มีค่าจริง
  { key: "assetId", label: "Asset ID", filterText: (r) => r.assetId ?? "",
    render: (r) => r.assetId
      ? <Link href={`/assets/item/${r.assetId}`} className="font-mono text-xs text-primary hover:underline">{r.assetId}</Link>
      : null },
  { key: "issueType", label: "ประเภทการเบิก", defaultHidden: true, filterText: (r) => r.issueTypeLabel,
    render: (r) => <span className="text-xs text-muted-foreground">{r.issueTypeLabel}</span> },
];

export function StockIssueTxnTable({ rows }: { rows: IssueTxnRow[] }) {
  return (
    <DataTable
      data={rows}
      columns={COLUMNS}
      getRowKey={(r) => r.id}
      tableId="stock-issue-txns"
      exportName="stock-issue-txns"
      searchText={(r) => [r.person, r.department, r.itemName, r.assetId].filter(Boolean).join(" ")}
      searchPlaceholder="ค้นหาผู้เบิก, รายการ, Asset ID..."
      emptyText="ไม่มีการเบิกในช่วงนี้"
    />
  );
}
```

> **ห้ามใส่ `urlState`** — ดู Global Constraints ข้อ 2 เหตุผลอยู่ที่นั่น

- [ ] **Step 2: typecheck**

```bash
npx tsc --noEmit
```

Expected: ไม่มี output — ถ้าฟ้องว่า `DataTable` ไม่มี prop `emptyText` ให้เปิด `src/components/ui/data-table.tsx` ดูชื่อ prop จริงใน `interface DataTableProps` แล้วแก้ให้ตรง

- [ ] **Step 3: Commit**

```bash
git add src/components/stock/stock-issue-txn-table.tsx
git commit -m "feat: ตารางธุรกรรมเบิกของสิ้นเปลือง (ค้นหา/เรียง/ส่งออก Excel)"
```

---

## Task 5: ต่อทุกอย่างเข้าหน้ารายงาน

**Files:**
- Modify: `src/app/(main)/stock/report/by-department/page.tsx`

**Interfaces:**
- Consumes: `StockIssueTxnTable`, `IssueTxnRow` (Task 4) · `keepParams` (Task 3) · `personKey`/`departmentKey` (Task 1) · `activeFilter`/`shown` (Task 2)
- Produces: ไม่มี (งานสุดท้าย)

- [ ] **Step 1: เพิ่ม import และแปลงแถวสำหรับตาราง**

เพิ่มบน import เดิม:

```tsx
import { StockIssueTxnTable, type IssueTxnRow } from "@/components/stock/stock-issue-txn-table";
import { formatDate } from "@/lib/utils";
```

ใส่ต่อจาก `const totalValue = …`:

```tsx
  const ISSUE_TYPE_LABEL: Record<string, string> = { internal: "ใช้ในองค์กร", customer: "ส่งมอบลูกค้า" };
  const txnRows: IssueTxnRow[] = shown.map((t) => ({
    id: t.id,
    // format ที่ server แล้วส่งเป็น string — ถ้าปล่อยให้ client format จะได้ผลต่างกันเวลา timezone
    // ของเครื่องผู้ใช้ไม่ใช่ไทย (Vercel รัน UTC) แล้วเกิด hydration mismatch
    dateLabel: formatDate(t.txnDate),
    dateSort: new Date(t.txnDate).getTime(),
    person: personKey(t),
    department: departmentKey(t),
    itemName: t.stockItem?.name ?? "-",
    quantity: t.quantity,
    unit: t.stockItem?.unit ?? "",
    value: lineValue(t),
    assetId: t.createdAsset?.assetId ?? null,
    issueTypeLabel: ISSUE_TYPE_LABEL[t.issueType ?? "internal"] ?? "ใช้ในองค์กร",
  }));
```

- [ ] **Step 2: สร้างตัวช่วยทำลิงก์กรอง**

ใส่ต่อจากบล็อกด้านบน:

```tsx
  // คงช่วงเวลาเดิมไว้เสมอเวลาเปลี่ยนตัวกรอง ไม่งั้นกดชื่อคนแล้วเด้งกลับไปเดือนปัจจุบัน
  const baseQs = [
    `period=${range.period}`,
    sp.from ? `from=${encodeURIComponent(sp.from)}` : "",
    sp.to ? `to=${encodeURIComponent(sp.to)}` : "",
  ].filter(Boolean).join("&");
  const linkWith = (patch: { person?: string; dept?: string }) => {
    const next = { ...activeFilter, ...patch };
    const qs = [
      baseQs,
      next.person ? `person=${encodeURIComponent(next.person)}` : "",
      next.dept ? `dept=${encodeURIComponent(next.dept)}` : "",
    ].filter(Boolean).join("&");
    return `/stock/report/by-department?${qs}`;
  };
  const clearHref = `/stock/report/by-department?${baseQs}`;
  const filterChips = [
    activeFilter.dept ? { label: "แผนก", value: activeFilter.dept, href: linkWith({ dept: undefined }) } : null,
    activeFilter.person ? { label: "ผู้เบิก", value: activeFilter.person, href: linkWith({ person: undefined }) } : null,
  ].filter((c): c is { label: string; value: string; href: string } => c !== null);
```

- [ ] **Step 3: ส่ง `keepParams` ให้ ReportToolbar**

แก้บรรทัดที่ render `<ReportToolbar …>` เป็น:

```tsx
      <ReportToolbar basePath="/stock/report/by-department" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="stock-by-department" keepParams={{ person: activeFilter.person, dept: activeFilter.dept }} />
```

- [ ] **Step 4: แสดงชิปตัวกรอง**

ใส่ก่อนบล็อก `<div className="mb-1.5 flex items-baseline gap-2">` (หัวข้อ "สรุป"):

```tsx
          {filterChips.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/[0.06] px-3 py-2">
              <span className="text-xs font-medium text-foreground">กำลังกรอง</span>
              {filterChips.map((c) => (
                <span key={c.label} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2 py-0.5 text-xs">
                  <span className="text-muted-foreground">{c.label}</span>
                  <span className="font-medium text-foreground">{c.value}</span>
                  <Link href={c.href} aria-label={`เลิกกรอง${c.label} ${c.value}`} className="no-print ml-0.5 rounded px-1 text-muted-foreground hover:text-destructive">✕</Link>
                </span>
              ))}
              <Link href={clearHref} className="no-print ml-auto text-xs text-primary hover:underline">ล้างตัวกรองทั้งหมด</Link>
            </div>
          )}
```

- [ ] **Step 5: ทำชื่อในตารางสรุปให้คลิกได้**

ในลูป `tables.map(...)` เปลี่ยน `<td className="px-3 py-2 font-medium">{r.name}</td>` เป็น:

```tsx
                        <td className="px-3 py-2 font-medium">
                          {t.filterKey
                            ? <Link href={linkWith({ [t.filterKey]: r.name } as { person?: string; dept?: string })} className="text-primary hover:underline">{r.name}</Link>
                            : r.name}
                        </td>
```

และเพิ่ม `filterKey` ในนิยาม `tables`:

```tsx
  const tables: { heading: string; col: string; rows: Agg[]; filterKey?: "person" | "dept" }[] = [
    { heading: "เบิกรายแผนก", col: "แผนก", rows: byDepartment, filterKey: "dept" },
    { heading: "เบิกรายคน", col: "ผู้เบิก", rows: byPerson, filterKey: "person" },
    { heading: "รายการที่ถูกเบิกมากสุด", col: "รายการ", rows: byItem },
  ];
```

- [ ] **Step 6: ใส่ตารางธุรกรรม + หมายเหตุขอบเขต**

ใส่ต่อท้ายลูป `tables.map(...)` ก่อนปิด `</div>` ของ `p-6`:

```tsx
          <div className="mb-2">
            <h2 className="mb-2 text-sm font-semibold">ธุรกรรมทั้งหมด ({txnRows.length})</h2>
            <StockIssueTxnTable rows={txnRows} />
          </div>
          {/* บอกขอบเขตบนหน้าจอ ไม่ใช่แค่ในเอกสาร — ไม่งั้นคนอ่านเข้าใจว่านี่คือของทุกอย่างที่คนนั้นได้รับ */}
          <p className="text-2xs text-muted-foreground">
            * รายงานนี้นับเฉพาะการเบิก “ของสิ้นเปลืองจากคลัง” · อุปกรณ์ที่ขึ้นทะเบียนเป็นทรัพย์สินโดยตรง
            (เช่น คอมพิวเตอร์ที่จ่ายให้พนักงาน) ไม่ผ่านคลังจึงไม่อยู่ในรายงานนี้ — ดูได้ที่ประวัติเบิก-จ่ายอุปกรณ์
          </p>
```

- [ ] **Step 7: ใส่รายการธุรกรรมใน PDF เฉพาะตอนกรอง**

แก้บล็อก `pdfSpec` — เพิ่มบรรทัดต่อจาก `filterSummary` และเปลี่ยน `table`:

```tsx
    filterSummary: [
      `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`,
      activeFilter.dept ? `แผนก: ${activeFilter.dept}` : "",
      activeFilter.person ? `ผู้เบิก: ${activeFilter.person}` : "",
      "เฉพาะการเบิกใช้ในองค์กร",
    ].filter(Boolean).join(" · "),
```

และแทน `table: { … }` เดิมด้วย:

```tsx
    // กรองอยู่ = ใบสรุปของคน/แผนกนั้น ใส่รายการให้ครบ · ไม่กรอง = คงเอกสารเดิมทุกประการ
    // (ไม่กรองแล้วธุรกรรมเป็นร้อยบรรทัด ทำให้ PDF ยาวหลายหน้าโดยไม่มีใครอ่าน — มีปุ่ม Excel อยู่แล้ว)
    table: activeFilter.person || activeFilter.dept
      ? {
          heading: `รายการที่เบิก (${txnRows.length})`,
          columns: ["วันที่", "ผู้เบิก", "รายการ", "จำนวน", "มูลค่า"],
          colFlex: [1, 1.6, 2.4, 0.8, 1.2],
          rows: txnRows.map((r) => [r.dateLabel, r.person, r.itemName, `${r.quantity} ${r.unit}`.trim(), formatCurrency(r.value)]),
        }
      : {
          heading: `สรุปรายแผนก (${byDepartment.length})`,
          columns: ["แผนก", "ครั้ง", "จำนวน", "มูลค่า"],
          colFlex: [2.4, 0.8, 0.8, 1.2],
          rows: byDepartment.map((d) => [d.name, `${d.times}`, `${d.qty}`, formatCurrency(d.value)]),
        },
```

- [ ] **Step 8: typecheck + lint + เทสต์**

```bash
npx tsc --noEmit && npm run lint && npm test
```

Expected: `tsc` ไม่มี output · lint ไม่มีบรรทัดที่ขึ้นต้นด้วย `Error:` · `# fail 0`

- [ ] **Step 9: ตรวจของจริงในเบราว์เซอร์**

เปิด `http://localhost:3000/stock/report/by-department?period=year` แล้วยืนยันทีละข้อ:

1. การ์ด "ครั้งที่เบิก" ขึ้น **5** (เดิม 3) — บั๊กนับขาดหายแล้ว
2. แถวแฟลชไดร์ฟในตารางธุรกรรมโชว์ Asset ID `4239` และคลิกไปหน้าอุปกรณ์ได้
3. คลิกชื่อแผนก → เห็นชิป "กำลังกรอง" · ตาราง "เบิกรายคน" เหลือเฉพาะคนในแผนก · ตารางธุรกรรมกรองตาม
4. คลิกชื่อคนต่อ → กรองซ้อนได้ ชิปขึ้น 2 อัน
5. กดปุ่ม "ปีนี้" ตอนกรองอยู่ → **ตัวกรองยังอยู่** (Task 3)
6. กด ✕ ที่ชิป → เลิกกรองเฉพาะอันนั้น
7. กด "ดาวน์โหลด PDF" ตอนกรอง → หัวเอกสารมีชื่อคน/แผนก และมีตารางรายการที่เบิก
8. ล้างตัวกรองแล้วกด PDF → ได้ตาราง "สรุปรายแผนก" เหมือนเดิม

ตรวจความกว้าง 375 / 768 / 1024 / 1440px ว่าตาราง 9 คอลัมน์ไม่ล้นจอ และไม่มีเซลล์ทับกัน

- [ ] **Step 10: Commit**

```bash
git add "src/app/(main)/stock/report/by-department/page.tsx"
git commit -m "feat: คลิกคน/แผนกในรายงานเบิกเพื่อดูว่าเบิกอะไรไปบ้าง + ตารางธุรกรรม + Asset ID"
```

---

## Self-Review

**ครอบคลุม spec ครบ:** ตัวกรอง URL ฝั่ง server (T2) · คลิกชื่อกรอง (T5.5) · ชิปสถานะ (T5.4) · ตาราง DataTable ไม่เปิด urlState (T4) · คอลัมน์ Asset ID (T4+T5.1) · PDF เฉพาะตอนกรอง (T5.7) · `keepParams` (T3) · แก้บั๊ก null (T2.1) · เทสต์ pure function (T1) · หมายเหตุขอบเขตบนหน้าจอ (T5.6) · เกณฑ์ตรวจรับทั้ง 8 ข้อ (T5.9)

**ชื่อที่ต้องตรงกันข้ามงาน:** `filterIssueTxns` / `personKey` / `departmentKey` / `isInternalIssue` (T1 → T2, T5) · `IssueTxnRow` / `StockIssueTxnTable` (T4 → T5) · `keepParams` (T3 → T5.3) · `activeFilter` / `shown` / `lineValue` (T2 → T5)

**หมายเหตุ:** `isInternalIssue` มีเทสต์คุมไว้เป็นเอกสารของเจตนา "null = ใช้ในองค์กร" แต่หน้ารายงานกรองที่ระดับ DB แล้ว จึงไม่ได้เรียกใช้ในโค้ดหน้านั้น — ตั้งใจไว้ให้ที่อื่นที่ต้องกรองในหน่วยความจำเรียกใช้ ถ้าผู้ทำเห็นว่าไม่ควรมีโค้ดที่ไม่มีคนเรียก ให้ลบทั้งฟังก์ชันและเทสต์ของมันออก อย่าเก็บไว้ครึ่ง ๆ
