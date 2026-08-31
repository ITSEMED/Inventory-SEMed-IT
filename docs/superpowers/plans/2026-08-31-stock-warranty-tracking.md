# Stock Warranty Tracking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let staff record a "วันหมดประกัน" (warranty end date) once, at the moment stock is received, and have it auto-fill the two places the system already asks for it at issue time (converting stock to an Asset, and issuing spare parts into a repair ticket) — instead of forcing manual re-entry from memory/old receipts every time.

**Architecture:** `StockItem.warrantyEnd` and `StockTransaction.warrantyEnd` are added, mirroring the existing `unitPrice` pattern exactly: `StockTransaction.warrantyEnd` is a per-receive-transaction snapshot (history), `StockItem.warrantyEnd` is "the latest known value" used purely as a prefill default. No lot/batch tracking — this is an intentional simplification confirmed with the user. Two independent consumption points read `StockItem.warrantyEnd` to seed their existing (already-editable) warranty-date inputs: `IssueAssetExtras` (convert-to-Asset flow) and `repair-parts-card.tsx` (repair-ticket parts flow).

**Tech Stack:** Next.js App Router (Server Components + Server Actions), Prisma/PostgreSQL, Node's built-in test runner (`node --test` via `tsx`, run through `npm test`).

**Reference spec:** `docs/superpowers/specs/2026-08-31-stock-warranty-tracking-design.md`

## Global Constraints

- **No jest/vitest in this repo.** Tests are plain `node:test` + `node:assert/strict` files named `*.test.ts`, run via `npm test` (`node scripts/run-tests.mjs`, which walks `src/` for `*.test.ts`). Do not invent a different test command.
- **Server actions can't be unit-tested directly** — every exported action calls `requireCap()`/`requireAuth()`, which call `next/headers()`, which throws outside a real Next.js request. This feature's server-layer change (Task 2) is a small conditional write that exactly mirrors the existing, also-untested `unitPrice` conditional already in `moveStock()` — there is no new separable pure logic worth extracting into a `.pure.ts` module (would be manufactured complexity for a one-line mirror of an established pattern). Task 2's verification is a type-check; the code gets its first real exercise once wired into UI in Tasks 3–5.
- **Schema changes use the hand-written migration workaround, not `prisma migrate dev`.** `DATABASE_URL` points at the production Supabase Postgres — there is no separate dev DB, and `migrate dev` needs a shadow DB and can reset data. Workflow (Task 1): edit `schema.prisma` → `prisma validate` → `prisma migrate diff` (read-only, generates SQL) → hand-write the migration folder → `prisma migrate deploy` (apply-only) → `prisma generate`.
- **Env vars live in `.env.local`, not `.env`.** Always `set -a && . ./.env.local && set +a` before any `prisma`/`node` command that touches the database.
- **Stop `next dev` before `prisma generate`** — the running dev server locks the query-engine DLL on Windows and `generate` fails with `EPERM`.
- **Write files with the Write tool, not PowerShell `Set-Content`** for the migration `.sql` file — PS 5.1 adds a UTF-8 BOM that makes Postgres reject the file with `syntax error at or near "﻿"` (P3018).
- All new/modified server actions keep their existing capability gates (`requireCap("stock:write")` in `stock.ts`, `requireAuth()` in `lookups.ts`) — no new capability is introduced.
- **Date-string convention:** `DatePicker` (`src/components/ui/date-picker.tsx`) and the plain `<input type="date">` in `repair-parts-card.tsx` both take/emit `yyyy-mm-dd` strings, never `Date` objects. Converting a Prisma `Date | null` to that string for a prop passed into a Client Component uses `d.toISOString().slice(0, 10)` — this is the established pattern used throughout this codebase (40+ call sites); do not invent a different formatter.
- **Responsive layout:** every UI field added in this plan reuses the exact Tailwind classes of the field immediately next to it in the same file (no new breakpoint/grid structure is introduced) — this repo has an automated check (`src/lib/ui-conventions.test.ts`) that fails the build if a responsive grid is missing its base `grid-cols-N`, or if a `truncate` is added without `min-w-0`, so `npm test` at the end of every UI task is a real regression gate, not just a formality — run it and confirm it passes before considering a task done. In addition, manually resize the browser (or devtools responsive mode) to ~375px and ~1280px on any page you touch to visually confirm nothing overflows or breaks — do not skip this even though the automated check passed, since it only catches specific known patterns, not everything.
- All prefill values seeded from `StockItem.warrantyEnd` must remain freely editable in their existing form fields — never render them read-only.

---

### Task 1: Prisma schema — `StockItem.warrantyEnd` / `StockTransaction.warrantyEnd`

**Files:**
- Modify: `prisma/schema.prisma` (`model StockItem` around line 2612, `model StockTransaction` around line 2660)
- Create: `prisma/migrations/20260831100000_stock_warranty_end/migration.sql`

**Interfaces:**
- Produces: Prisma fields `StockItem.warrantyEnd: DateTime?` (db column `warranty_end`, `@db.Date`) and `StockTransaction.warrantyEnd: DateTime?` (db column `warranty_end`, `@db.Date`). Task 2 reads/writes both by these exact field names.

- [ ] **Step 1: Add `warrantyEnd` to `model StockItem`**

In `prisma/schema.prisma`, find this line inside `model StockItem` (currently line 2612):

```prisma
  unitPrice         Decimal? @map("unit_price") @db.Decimal(12, 2)
  isActive          Boolean  @default(true) @map("is_active")
```

Replace with:

```prisma
  unitPrice         Decimal?  @map("unit_price") @db.Decimal(12, 2)
  /// วันหมดประกันล่าสุดที่รับเข้า (pattern เดียวกับ unitPrice) — ใช้เป็นค่าเริ่มต้นตอนเบิกออกเท่านั้น
  /// ไม่ใช่ per-lot เป๊ะ ถ้ารับเข้าหลายรอบแล้วประกันไม่เท่ากัน ค่านี้จะเป็นของรอบล่าสุดที่กรอกมา
  warrantyEnd       DateTime? @map("warranty_end") @db.Date
  isActive          Boolean   @default(true) @map("is_active")
```

(Only the `unitPrice`/`isActive` lines' alignment spacing changes to stay column-aligned with the new longer type — every other line in the model block is untouched.)

- [ ] **Step 2: Add `warrantyEnd` to `model StockTransaction`**

In the same file, find this block inside `model StockTransaction` (currently lines 2658–2665):

```prisma
  /// ราคา/หน่วย ณ ครั้งที่ทำรายการนี้ (เฉพาะ txnType=receive) — ผูกกับ "ครั้งที่ซื้อ" ไม่ใช่กับสินค้า
  /// เพื่อเก็บประวัติราคาที่แท้จริงต่อร้าน/ต่อรอบ ราคาปัจจุบันของ StockItem.unitPrice อัปเดตตามค่าล่าสุดนี้
  unitPrice                Decimal?        @map("unit_price") @db.Decimal(12, 2)
  /// อะไหล่ที่เบิกให้ใบซ่อมนี้โดยตรง — ไม่บังคับ (การเบิกทั่วไปไม่ผูกกับใบซ่อม)
  repairTicketId           Int?            @map("repair_ticket_id")
  /// วันหมดประกันของอะไหล่ล็อตนี้ — ไม่บังคับ, มีความหมายเฉพาะตอนเบิกเข้าใบซ่อม (repairTicketId ไม่ null)
  /// ผูกกับ "ครั้งที่เบิก" ไม่ใช่ตัว StockItem เพราะอะไหล่ต่างล็อต/ต่างร้านรับประกันไม่เท่ากัน (เหมือน unitPrice)
  partWarrantyEnd          DateTime?       @map("part_warranty_end") @db.Date
```

Replace with:

```prisma
  /// ราคา/หน่วย ณ ครั้งที่ทำรายการนี้ (เฉพาะ txnType=receive) — ผูกกับ "ครั้งที่ซื้อ" ไม่ใช่กับสินค้า
  /// เพื่อเก็บประวัติราคาที่แท้จริงต่อร้าน/ต่อรอบ ราคาปัจจุบันของ StockItem.unitPrice อัปเดตตามค่าล่าสุดนี้
  unitPrice                Decimal?        @map("unit_price") @db.Decimal(12, 2)
  /// วันหมดประกันของ "ล็อตที่รับเข้า" ครั้งนี้ (เฉพาะ txnType=receive) — เก็บไว้เป็นประวัติ เหมือน unitPrice
  /// คนละฟิลด์กับ partWarrantyEnd ด้านล่าง (partWarrantyEnd = ตอนเบิกอะไหล่เข้าใบซ่อม, ฟิลด์นี้ = ตอนรับเข้า)
  warrantyEnd              DateTime?       @map("warranty_end") @db.Date
  /// อะไหล่ที่เบิกให้ใบซ่อมนี้โดยตรง — ไม่บังคับ (การเบิกทั่วไปไม่ผูกกับใบซ่อม)
  repairTicketId           Int?            @map("repair_ticket_id")
  /// วันหมดประกันของอะไหล่ล็อตนี้ — ไม่บังคับ, มีความหมายเฉพาะตอนเบิกเข้าใบซ่อม (repairTicketId ไม่ null)
  /// ผูกกับ "ครั้งที่เบิก" ไม่ใช่ตัว StockItem เพราะอะไหล่ต่างล็อต/ต่างร้านรับประกันไม่เท่ากัน (เหมือน unitPrice)
  partWarrantyEnd          DateTime?       @map("part_warranty_end") @db.Date
```

- [ ] **Step 3: Validate the schema**

Run: `npx prisma validate`
Expected: `The schema at prisma/schema.prisma is valid 🚀`

- [ ] **Step 4: Generate the migration DDL against the real DB (do not use `migrate dev`)**

```bash
set -a && . ./.env.local && set +a
npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script > /tmp/diff.sql
cat /tmp/diff.sql
```

Expected output: only two `ALTER TABLE ... ADD COLUMN "warranty_end" DATE;` statements (one for `stock_items`, one for `stock_transactions`) — nothing else. If you see unrelated drift (an index/default on some other table), leave it out of the migration file in the next step.

- [ ] **Step 5: Write the migration file**

Create `prisma/migrations/20260831100000_stock_warranty_end/migration.sql`:

```sql
-- AlterTable
ALTER TABLE "stock_items" ADD COLUMN     "warranty_end" DATE;

-- AlterTable
ALTER TABLE "stock_transactions" ADD COLUMN     "warranty_end" DATE;
```

(If Step 4's diff output differs, use the diff's actual output instead of this snippet — it should match exactly, matching the format of the existing `20260824151443_stock_txn_part_warranty_end/migration.sql`.)

- [ ] **Step 6: Apply the migration and regenerate the client**

```bash
# make sure `next dev` is NOT running (DLL lock) before generate
set -a && . ./.env.local && set +a
npx prisma migrate deploy
npx prisma generate
```

Expected: `1 migration found ... Applied` then `✔ Generated Prisma Client`.

- [ ] **Step 7: Verify with a throwaway script**

Create `scratch-verify-migration.mjs` at the repo root:

```js
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

const item = await prisma.stockItem.findFirst();
if (!item) throw new Error("Need at least one StockItem in the DB to verify against");

const updated = await prisma.stockItem.update({
  where: { id: item.id },
  data: { warrantyEnd: new Date("2027-01-15") },
});
console.log("StockItem.warrantyEnd set to", updated.warrantyEnd?.toISOString());

const txn = await prisma.stockTransaction.create({
  data: {
    stockItemId: item.id, txnType: "adjust", quantity: 0, balanceAfter: item.onHand,
    performedByEmail: "verify@script.local", note: "migration verify — safe to delete",
    warrantyEnd: new Date("2027-01-15"),
  },
});
console.log("StockTransaction.warrantyEnd set to", txn.warrantyEnd?.toISOString());

// cleanup — restore StockItem, remove the throwaway transaction
await prisma.stockItem.update({ where: { id: item.id }, data: { warrantyEnd: null } });
await prisma.stockTransaction.delete({ where: { id: txn.id } });
console.log("cleaned up OK");
await prisma.$disconnect();
```

Run: `set -a && . ./.env.local && set +a && node scratch-verify-migration.mjs`
Expected: both `set to 2027-01-15T00:00:00.000Z` lines, then `cleaned up OK`, no errors.

- [ ] **Step 8: Delete the throwaway script and commit**

```bash
rm scratch-verify-migration.mjs
git add prisma/schema.prisma prisma/migrations/20260831100000_stock_warranty_end
git commit -m "feat: add StockItem/StockTransaction.warrantyEnd schema"
```

---

### Task 2: Server actions — `receiveStock`/`moveStock` in `stock.ts` + `searchStockItems` in `lookups.ts`

**Files:**
- Modify: `src/lib/actions/stock.ts` (`receiveStock` function, `moveStock` function)
- Modify: `src/lib/actions/lookups.ts` (`searchStockItems` function)

**Interfaces:**
- Consumes: `parseDateInput` from `@/lib/utils` (already imported in `stock.ts`); Prisma fields from Task 1.
- Produces: `receiveStock(input)` accepts an added `warrantyEnd?: string | null`; `moveStock(input)` accepts an added `warrantyEnd?: string | null` and writes it to `StockTransaction.warrantyEnd` (receive only) and conditionally to `StockItem.warrantyEnd`; `searchStockItems()`'s return array items gain `warrantyEnd: string | null` (formatted `yyyy-mm-dd`). Tasks 3, 4, 5 depend on these exact shapes.

- [ ] **Step 1: Add `warrantyEnd` to `receiveStock`'s input and pass it through**

In `src/lib/actions/stock.ts`, find:

```ts
export async function receiveStock(input: {
  stockItemId: number; quantity: number; documentNo?: string | null; note?: string | null; vendorName?: string | null;
  /** ราคา/หน่วยของครั้งนี้ — ผูกกับ "ครั้งที่ซื้อ" (เก็บประวัติราคา+ร้านต่อรอบ) และอัปเดต StockItem.unitPrice เป็นราคาล่าสุดให้อัตโนมัติ */
  unitPrice?: number | null;
  /** รายการในคำขอเบิกที่ทำให้เกิดการรับเข้านี้ — ไม่บังคับ (รับเข้าทั่วไปไม่ผูกคำขอ) */
  procurementRequestItemId?: number | null;
}): Promise<ActionResult> {
  const vendorId = await resolveVendorId(input.vendorName);
  return moveStock({
    stockItemId: input.stockItemId, quantity: input.quantity,
    documentNo: input.documentNo, note: input.note, vendorId,
    txnType: "receive", delta: Math.abs(input.quantity),
    unitPrice: input.unitPrice ?? null,
    procurementRequestItemId: input.procurementRequestItemId ?? null,
  });
}
```

Replace with:

```ts
export async function receiveStock(input: {
  stockItemId: number; quantity: number; documentNo?: string | null; note?: string | null; vendorName?: string | null;
  /** ราคา/หน่วยของครั้งนี้ — ผูกกับ "ครั้งที่ซื้อ" (เก็บประวัติราคา+ร้านต่อรอบ) และอัปเดต StockItem.unitPrice เป็นราคาล่าสุดให้อัตโนมัติ */
  unitPrice?: number | null;
  /** วันหมดประกันของล็อตที่รับเข้าครั้งนี้ — ไม่บังคับ ผูกกับ "ครั้งที่ซื้อ" เหมือน unitPrice และอัปเดต
   *  StockItem.warrantyEnd เป็นค่าล่าสุดให้อัตโนมัติ ใช้เติมค่าเริ่มต้นตอนเบิกออก (แปลงเป็น Asset / เข้าใบซ่อม) */
  warrantyEnd?: string | null;
  /** รายการในคำขอเบิกที่ทำให้เกิดการรับเข้านี้ — ไม่บังคับ (รับเข้าทั่วไปไม่ผูกคำขอ) */
  procurementRequestItemId?: number | null;
}): Promise<ActionResult> {
  const vendorId = await resolveVendorId(input.vendorName);
  return moveStock({
    stockItemId: input.stockItemId, quantity: input.quantity,
    documentNo: input.documentNo, note: input.note, vendorId,
    txnType: "receive", delta: Math.abs(input.quantity),
    unitPrice: input.unitPrice ?? null,
    warrantyEnd: input.warrantyEnd ?? null,
    procurementRequestItemId: input.procurementRequestItemId ?? null,
  });
}
```

- [ ] **Step 2: Add `warrantyEnd` to `moveStock`'s input type**

In the same file, find:

```ts
async function moveStock(input: {
  stockItemId: number; quantity: number; delta: number;
  txnType: "receive" | "issue" | "return";
  employeeId?: number | null; recipientName?: string | null; departmentId?: number | null;
  documentNo?: string | null; txnDate?: string | null; note?: string | null; vendorId?: number | null;
  unitPrice?: number | null;
  repairTicketId?: number | null;
```

Replace with:

```ts
async function moveStock(input: {
  stockItemId: number; quantity: number; delta: number;
  txnType: "receive" | "issue" | "return";
  employeeId?: number | null; recipientName?: string | null; departmentId?: number | null;
  documentNo?: string | null; txnDate?: string | null; note?: string | null; vendorId?: number | null;
  unitPrice?: number | null;
  /** วันหมดประกันของล็อตที่รับเข้าครั้งนี้ — มีความหมายเฉพาะตอน txnType="receive" (pattern เดียวกับ unitPrice) */
  warrantyEnd?: string | null;
  repairTicketId?: number | null;
```

- [ ] **Step 3: Write `warrantyEnd` to `StockItem` on receive**

In the same file, find:

```ts
      } else {
        // รับเข้า/คืน (delta บวก) ไม่มีความเสี่ยง oversell — อัปเดตตรงๆ ได้
        newOnHand = item.onHand + input.delta;
        await tx.stockItem.update({
          where: { id: item.id },
          // ราคาล่าสุดที่รับเข้า = ราคาปัจจุบันของสินค้า (ผูกกับครั้งที่ซื้อ ไม่ใช่ค่าคงที่ตายตัว)
          data: { onHand: newOnHand, ...(input.unitPrice != null ? { unitPrice: input.unitPrice } : {}) },
        });
      }
```

Replace with:

```ts
      } else {
        // รับเข้า/คืน (delta บวก) ไม่มีความเสี่ยง oversell — อัปเดตตรงๆ ได้
        newOnHand = item.onHand + input.delta;
        await tx.stockItem.update({
          where: { id: item.id },
          // ราคา/วันหมดประกันล่าสุด = ค่าปัจจุบันของสินค้า (ผูกกับครั้งที่ซื้อ ไม่ใช่ค่าคงที่ตายตัว) — warrantyEnd
          // อัปเดตเฉพาะตอน receive จริง (คืนของ/return ไม่มีความหมายเรื่องประกัน จึงไม่แตะฟิลด์นี้)
          data: {
            onHand: newOnHand,
            ...(input.unitPrice != null ? { unitPrice: input.unitPrice } : {}),
            ...(input.txnType === "receive" && input.warrantyEnd != null ? { warrantyEnd: parseDateInput(input.warrantyEnd) } : {}),
          },
        });
      }
```

- [ ] **Step 4: Write `warrantyEnd` onto the `StockTransaction` row**

In the same file, find:

```ts
          vendorId: input.vendorId ?? null,
          unitPrice: txnUnitPrice,
          repairTicketId: input.repairTicketId ?? null,
          partWarrantyEnd: input.partWarrantyEnd ? parseDateInput(input.partWarrantyEnd) : null,
```

Replace with:

```ts
          vendorId: input.vendorId ?? null,
          unitPrice: txnUnitPrice,
          warrantyEnd: input.txnType === "receive" && input.warrantyEnd ? parseDateInput(input.warrantyEnd) : null,
          repairTicketId: input.repairTicketId ?? null,
          partWarrantyEnd: input.partWarrantyEnd ? parseDateInput(input.partWarrantyEnd) : null,
```

- [ ] **Step 5: Add `warrantyEnd` to `searchStockItems`'s return shape**

In `src/lib/actions/lookups.ts`, find:

```ts
export async function searchStockItems(query: string, opts?: { allCategories?: boolean }): Promise<
  { id: number; name: string; sku: string | null; onHand: number; unit: string; unitPrice: number | null }[]
> {
  await requireAuth();
  const rows = await prisma.stockItem.findMany({
    where: {
      isActive: true,
      ...(opts?.allCategories ? {} : { category: { code: SPARE_PARTS_CATEGORY_CODE } }),
      OR: query
        ? [
            { name: { contains: query, mode: "insensitive" } },
            { sku: { contains: query, mode: "insensitive" } },
            { brand: { contains: query, mode: "insensitive" } },
            { model: { contains: query, mode: "insensitive" } },
          ]
        : undefined,
    },
    orderBy: { name: "asc" },
    take: 25,
  });
  return rows.map((r) => ({ id: r.id, name: r.name, sku: r.sku, onHand: r.onHand, unit: r.unit, unitPrice: r.unitPrice != null ? Number(r.unitPrice) : null }));
```

Replace with:

```ts
export async function searchStockItems(query: string, opts?: { allCategories?: boolean }): Promise<
  { id: number; name: string; sku: string | null; onHand: number; unit: string; unitPrice: number | null; warrantyEnd: string | null }[]
> {
  await requireAuth();
  const rows = await prisma.stockItem.findMany({
    where: {
      isActive: true,
      ...(opts?.allCategories ? {} : { category: { code: SPARE_PARTS_CATEGORY_CODE } }),
      OR: query
        ? [
            { name: { contains: query, mode: "insensitive" } },
            { sku: { contains: query, mode: "insensitive" } },
            { brand: { contains: query, mode: "insensitive" } },
            { model: { contains: query, mode: "insensitive" } },
          ]
        : undefined,
    },
    orderBy: { name: "asc" },
    take: 25,
  });
  return rows.map((r) => ({
    id: r.id, name: r.name, sku: r.sku, onHand: r.onHand, unit: r.unit,
    unitPrice: r.unitPrice != null ? Number(r.unitPrice) : null,
    warrantyEnd: r.warrantyEnd ? r.warrantyEnd.toISOString().slice(0, 10) : null,
  }));
```

- [ ] **Step 6: Type-check**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: no errors.

- [ ] **Step 7: Run the full test suite**

Run: `npm test`
Expected: exit code 0.

- [ ] **Step 8: Commit**

```bash
git add src/lib/actions/stock.ts src/lib/actions/lookups.ts
git commit -m "feat: capture warrantyEnd on stock receive, expose it from searchStockItems"
```

---

### Task 3: Capture at receive + passive display (dialog, item page, ledger)

**Files:**
- Modify: `src/components/stock/receive-stock-dialog.tsx` (new field + state)
- Modify: `src/app/(main)/stock/[id]/page.tsx` (spec chip + ledger row mapping)
- Modify: `src/components/stock/stock-ledger.tsx` (`LedgerTxn` type + docSub rendering, both desktop and mobile)

**Interfaces:**
- Consumes: `receiveStock` (Task 2) now accepting `warrantyEnd`; `DatePicker` from `@/components/ui/date-picker`; `formatDate` from `@/lib/utils`.
- Produces: nothing new consumed by later tasks (this task is the "capture + show" half of the feature; Tasks 4/5 are the "prefill on issue" half and only depend on Task 2).

- [ ] **Step 1: Add the warranty field to `ReceiveStockDialog`**

In `src/components/stock/receive-stock-dialog.tsx`, add the import:

```tsx
import { DatePicker } from "@/components/ui/date-picker";
```

right after the existing `import { Combobox } from "@/components/ui/combobox";` line.

Find:

```tsx
  const [receiveVendor, setReceiveVendor] = useState("");
  const [receiveUnitPrice, setReceiveUnitPrice] = useState("");

  function reset() {
    setQty(""); setDocumentNo(""); setNote(""); setReceiveVendor(""); setReceiveUnitPrice("");
  }

  const isDirty = open && (qty !== "" || documentNo !== "" || note !== "" || receiveVendor !== "" || receiveUnitPrice !== "");
```

Replace with:

```tsx
  const [receiveVendor, setReceiveVendor] = useState("");
  const [receiveUnitPrice, setReceiveUnitPrice] = useState("");
  const [receiveWarrantyEnd, setReceiveWarrantyEnd] = useState("");

  function reset() {
    setQty(""); setDocumentNo(""); setNote(""); setReceiveVendor(""); setReceiveUnitPrice(""); setReceiveWarrantyEnd("");
  }

  const isDirty = open && (qty !== "" || documentNo !== "" || note !== "" || receiveVendor !== "" || receiveUnitPrice !== "" || receiveWarrantyEnd !== "");
```

Find:

```tsx
      const res = await receiveStock({
        stockItemId, quantity: Number(qty), documentNo: documentNo || null, note: note || null,
        vendorName: receiveVendor || null,
        unitPrice: receiveUnitPrice ? Number(receiveUnitPrice) : null,
      });
```

Replace with:

```tsx
      const res = await receiveStock({
        stockItemId, quantity: Number(qty), documentNo: documentNo || null, note: note || null,
        vendorName: receiveVendor || null,
        unitPrice: receiveUnitPrice ? Number(receiveUnitPrice) : null,
        warrantyEnd: receiveWarrantyEnd || null,
      });
```

Find:

```tsx
          <Field label="ราคา/หน่วย (ไม่บังคับ — เว้นว่างถ้าราคาเท่าเดิม)">
            <Input type="number" min={0} value={receiveUnitPrice} onChange={(e) => setReceiveUnitPrice(e.target.value)} placeholder="เช่น 90" />
          </Field>
          <Field label="เลขที่เอกสาร">
```

Replace with:

```tsx
          <Field label="ราคา/หน่วย (ไม่บังคับ — เว้นว่างถ้าราคาเท่าเดิม)">
            <Input type="number" min={0} value={receiveUnitPrice} onChange={(e) => setReceiveUnitPrice(e.target.value)} placeholder="เช่น 90" />
          </Field>
          <Field label="วันหมดประกัน (ไม่บังคับ)">
            <DatePicker value={receiveWarrantyEnd} onChange={setReceiveWarrantyEnd} placeholder="วันหมดประกันของล็อตนี้" />
          </Field>
          <Field label="เลขที่เอกสาร">
```

(This new `Field` is a standalone full-width row, matching the existing "ราคา/หน่วย" and "เลขที่เอกสาร" fields immediately above/below it — not inside the `grid-cols-2` pair above, so no grid classes need to change.)

- [ ] **Step 2: Show the latest warranty date on the item detail page**

In `src/app/(main)/stock/[id]/page.tsx`, find the import line:

```tsx
import { formatCurrency } from "@/lib/utils";
```

Replace with:

```tsx
import { formatCurrency, formatDate } from "@/lib/utils";
```

Find:

```tsx
  const ledger: LedgerTxn[] = item.transactions.map((t) => ({
    id: t.id,
    txnType: t.txnType,
    quantity: t.quantity,
    balanceAfter: t.balanceAfter,
    createdAt: t.createdAt,
    employeeName: t.employee?.fullName ?? null,
    departmentName: t.department?.name ?? null,
    vendorName: t.vendor?.name ?? null,
    unitPrice: t.unitPrice != null ? Number(t.unitPrice) : null,
    issueType: t.issueType,
    recipientOrg: t.recipientOrg,
    dataCategory: t.dataCategory,
    approverName: t.approver?.fullName ?? null,
    createdAssetId: t.createdAsset?.assetId ?? null,
    repairTicketNo: t.repairTicket?.ticketNo ?? null,
    partWarrantyEnd: t.partWarrantyEnd,
    documentNo: t.documentNo,
    note: t.note,
    performedByEmail: t.performedByEmail,
  }));
```

Replace with:

```tsx
  const ledger: LedgerTxn[] = item.transactions.map((t) => ({
    id: t.id,
    txnType: t.txnType,
    quantity: t.quantity,
    balanceAfter: t.balanceAfter,
    createdAt: t.createdAt,
    employeeName: t.employee?.fullName ?? null,
    departmentName: t.department?.name ?? null,
    vendorName: t.vendor?.name ?? null,
    unitPrice: t.unitPrice != null ? Number(t.unitPrice) : null,
    issueType: t.issueType,
    recipientOrg: t.recipientOrg,
    dataCategory: t.dataCategory,
    approverName: t.approver?.fullName ?? null,
    createdAssetId: t.createdAsset?.assetId ?? null,
    repairTicketNo: t.repairTicket?.ticketNo ?? null,
    warrantyEnd: t.warrantyEnd,
    partWarrantyEnd: t.partWarrantyEnd,
    documentNo: t.documentNo,
    note: t.note,
    performedByEmail: t.performedByEmail,
  }));
```

Find:

```tsx
    { label: "จุดสั่งซื้อ", value: item.reorderLevel > 0 ? `${item.reorderLevel} ${item.unit}` : "ไม่ได้ตั้งไว้" },
    { label: "บาร์โค้ด", value: item.barcode ?? "-" },
  ];
```

Replace with:

```tsx
    { label: "จุดสั่งซื้อ", value: item.reorderLevel > 0 ? `${item.reorderLevel} ${item.unit}` : "ไม่ได้ตั้งไว้" },
    { label: "บาร์โค้ด", value: item.barcode ?? "-" },
  ];
  // โชว์เฉพาะเมื่อมีค่าจริง — ไม่ใช่ของทุกชิ้นที่มีประกัน ต่างจาก chip อื่นด้านบนที่โชว์ "-" เสมอ
  if (item.warrantyEnd) specChips.push({ label: "วันหมดประกัน (ล่าสุด)", value: formatDate(item.warrantyEnd) });
```

- [ ] **Step 3: Fix `StockLedger`'s warranty display — add the new field and stop it being mobile-only**

In `src/components/stock/stock-ledger.tsx`, find:

```ts
export type LedgerTxn = {
  id: number;
  txnType: string;
  quantity: number;
  balanceAfter: number;
  createdAt: string | Date;
  employeeName: string | null;
  departmentName: string | null;
  vendorName: string | null;
  unitPrice: number | null;
  issueType: "customer" | "internal" | null;
  recipientOrg: string | null;
  dataCategory: string | null;
  approverName: string | null;
  createdAssetId: string | null;
  repairTicketNo: string | null;
  partWarrantyEnd: string | Date | null;
  documentNo: string | null;
  note: string | null;
  performedByEmail: string | null;
};
```

Replace with:

```ts
export type LedgerTxn = {
  id: number;
  txnType: string;
  quantity: number;
  balanceAfter: number;
  createdAt: string | Date;
  employeeName: string | null;
  departmentName: string | null;
  vendorName: string | null;
  unitPrice: number | null;
  issueType: "customer" | "internal" | null;
  recipientOrg: string | null;
  dataCategory: string | null;
  approverName: string | null;
  createdAssetId: string | null;
  repairTicketNo: string | null;
  /** วันหมดประกันของล็อตที่รับเข้าครั้งนี้ (เฉพาะแถว txnType=receive) */
  warrantyEnd: string | Date | null;
  /** วันหมดประกันของอะไหล่ที่เบิกครั้งนี้ (เฉพาะแถว txnType=issue ที่ผูกใบซ่อม) */
  partWarrantyEnd: string | Date | null;
  documentNo: string | null;
  note: string | null;
  performedByEmail: string | null;
};
```

Now find (the **desktop table** row, currently missing warranty entirely — this is a pre-existing asymmetry with the mobile card below it):

```tsx
                  const docSub = [
                    t.txnType === "receive" ? [t.vendorName, t.unitPrice != null ? formatCurrency(t.unitPrice) : null].filter(Boolean).join(" · ") : null,
                    t.note,
                  ].filter(Boolean).join(" · ");
                  return (
                    <tr key={t.id} className="hover:bg-foreground/[0.02]">
```

Replace with:

```tsx
                  const docSub = [
                    t.txnType === "receive" ? [t.vendorName, t.unitPrice != null ? formatCurrency(t.unitPrice) : null].filter(Boolean).join(" · ") : null,
                    t.note,
                    (t.warrantyEnd || t.partWarrantyEnd) ? `รับประกันถึง ${formatDate(t.warrantyEnd ?? t.partWarrantyEnd)}` : null,
                  ].filter(Boolean).join(" · ");
                  return (
                    <tr key={t.id} className="hover:bg-foreground/[0.02]">
```

Now find the **mobile card** version (currently only has `partWarrantyEnd`, not the new `warrantyEnd`):

```tsx
              const docSub = [
                t.txnType === "receive" ? [t.vendorName, t.unitPrice != null ? formatCurrency(t.unitPrice) : null].filter(Boolean).join(" · ") : null,
                t.note,
                t.partWarrantyEnd ? `รับประกันถึง ${formatDate(t.partWarrantyEnd)}` : null,
              ].filter(Boolean).join(" · ");
```

Replace with:

```tsx
              const docSub = [
                t.txnType === "receive" ? [t.vendorName, t.unitPrice != null ? formatCurrency(t.unitPrice) : null].filter(Boolean).join(" · ") : null,
                t.note,
                (t.warrantyEnd || t.partWarrantyEnd) ? `รับประกันถึง ${formatDate(t.warrantyEnd ?? t.partWarrantyEnd)}` : null,
              ].filter(Boolean).join(" · ");
```

Desktop and mobile now build `docSub` identically — a receive row with a warranty date and an issue-into-repair row with a warranty date both show "รับประกันถึง …" on both layouts (a transaction is never both `receive` and repair-linked at once, so `t.warrantyEnd ?? t.partWarrantyEnd` never picks the wrong one).

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: no errors.

- [ ] **Step 5: Manual verification**

With the dev server running (`npm run dev`):

1. Go to any `/stock/<id>` page → click "รับเข้า" → fill quantity + a warranty date → confirm.
2. Confirm the "รายละเอียดอุปกรณ์" card now shows a "วันหมดประกัน (ล่าสุด)" chip with that date.
3. In "ประวัติการเคลื่อนไหว (Ledger)" below, confirm the new receive row shows "รับประกันถึง …" — check this **both** on a desktop-width window (≥768px, table view) and a narrow window/devtools responsive mode at ~375px (card view) — both must show the same warranty text.
4. Resize the browser between ~375px and ~1280px on this page and confirm nothing overflows horizontally, the new "วันหมดประกัน" field in the receive dialog doesn't push other fields off-frame on mobile, and the ledger table/cards don't clip text or break layout at either width.
5. Open "รับเข้า" again and leave the warranty field blank → confirm the chip on the page still shows the previous date (not blank) — this checks the "don't overwrite with null" behavior from Task 2 Step 3.

- [ ] **Step 6: Run the full test suite**

Run: `npm test`
Expected: exit code 0.

- [ ] **Step 7: Commit**

```bash
git add src/components/stock/receive-stock-dialog.tsx src/app/"(main)"/stock/"[id]"/page.tsx src/components/stock/stock-ledger.tsx
git commit -m "feat: capture warranty end on stock receive, show it on item page + ledger"
```

---

### Task 4: Prefill warranty when issuing stock as an Asset

**Files:**
- Modify: `src/components/procurement/issue-asset-extras.tsx` (`emptyIssueExtras`)
- Modify: `src/components/stock/stock-row-actions.tsx` (new `warrantyEnd` prop, seeded issue-form default)
- Modify: `src/components/stock/stock-table.tsx` (`StockRow` type + prop passthrough)
- Modify: `src/app/(main)/stock/page.tsx` (map `warrantyEnd` into rows)
- Modify: `src/app/(main)/stock/[id]/page.tsx` (pass `warrantyEnd` into `StockRowActions`)

**Interfaces:**
- Consumes: `StockItem.warrantyEnd` (Task 1/3, as a `yyyy-mm-dd` string converted server-side).
- Produces: `emptyIssueExtras(mode?: IssueMode, warrantyEnd?: string): IssueExtrasValue` (2nd param, default `""`, backward compatible); `StockRowActions` gains an optional `warrantyEnd?: string | null` prop.

- [ ] **Step 1: `emptyIssueExtras` accepts a warranty default**

In `src/components/procurement/issue-asset-extras.tsx`, find:

```ts
export const emptyIssueExtras = (mode: IssueMode = "new"): IssueExtrasValue => ({
  vendorName: "",
  warrantyEnd: "",
  pieces: [{ label: "", serialNo: "", warrantyAdvice: "" }],
  mode,
  oldAsset: null,
});
```

Replace with:

```ts
export const emptyIssueExtras = (mode: IssueMode = "new", warrantyEnd: string = ""): IssueExtrasValue => ({
  vendorName: "",
  warrantyEnd,
  pieces: [{ label: "", serialNo: "", warrantyAdvice: "" }],
  mode,
  oldAsset: null,
});
```

(`src/app/(main)/procurement/issue-item-dialog.tsx` also calls `emptyIssueExtras(extrasMode)` with one argument — that call keeps working unchanged since the new parameter defaults to `""`; wiring a warranty prefill into that dialog too is out of scope for this plan per the approved spec, which only covers the stock-page issue flow.)

- [ ] **Step 2: `StockRowActions` seeds the issue form from `warrantyEnd`**

In `src/components/stock/stock-row-actions.tsx`, find the import lines:

```tsx
import { useState, useTransition, type ReactNode } from "react";
```

Replace with:

```tsx
import { useState, useTransition, useMemo, type ReactNode } from "react";
```

Find:

```tsx
import { buildIssuePayload } from "@/components/procurement/issue-asset-extras";
```

Replace with:

```tsx
import { buildIssuePayload, emptyIssueExtras } from "@/components/procurement/issue-asset-extras";
```

Find:

```tsx
export function StockRowActions({
  stockItemId,
  unit,
  onHand,
  departments,
  canConvertToAsset = false,
  employees = [],
  sites = [],
  vendorNames = [],
  itemName,
  variant = "compact",
  extraMenuItems,
}: {
  stockItemId: number;
  unit: string;
  onHand: number;
  departments: Dept[];
  canConvertToAsset?: boolean;
  employees?: { id: number; fullName: string; department: string | null }[];
  sites?: SiteOpt[];
  vendorNames?: string[];
  /** ชื่อรายการ — ใส่เมื่ออยากให้มีเมนู "ลบ" (ต้องเอ่ยชื่อในกล่องยืนยัน ไม่งั้นผู้ใช้ไม่รู้ว่ากำลังลบแถวไหน) */
  itemName?: string;
  /** compact = แถวปุ่มเล็กในตาราง/แถบล่างมือถือ (ของเดิม) · grid = การ์ดปุ่มใหญ่ 2x2 สำหรับ "การจัดการด่วน" หน้ารายละเอียด */
  variant?: "compact" | "grid";
  /**
   * รายการเมนูเพิ่มเติม (เช่นปุ่ม "แก้ไข") ที่อยากรวมเข้าเมนู "⋮ เพิ่มเติม" เดียวกัน — ใช้ในตาราง /stock
   * ที่เดิมปุ่ม "แก้ไข" แยกอยู่นอกกลุ่มเป็นไอคอนที่ 6 ท้ายแถว ทำให้แถวปุ่มยาวและแยกไอคอนยากขึ้นไปอีก
   * (ผู้ใช้แจ้งว่าปุ่มท้ายแถวเยอะเกินไปจนสับสน โดยเฉพาะ "รับเข้า"/"คืนของ" ที่หน้าตาคล้ายกัน)
   */
  extraMenuItems?: ReactNode;
}) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [open, setOpen] = useState<null | "receive" | "return" | "issue" | "adjust">(null);
  const [pending, startTransition] = useTransition();
  const [newOnHand, setNewOnHand] = useState("");
  const [note, setNote] = useState("");
  // ฟอร์มเบิก (ใช้ร่วมกับ procurement)
  const [issueForm, setIssueForm] = useState<IssueFormValue>(EMPTY_ISSUE_FORM);

  function reset() {
    setNewOnHand(""); setNote("");
    setIssueForm(EMPTY_ISSUE_FORM);
  }
```

Replace with:

```tsx
export function StockRowActions({
  stockItemId,
  unit,
  onHand,
  departments,
  canConvertToAsset = false,
  employees = [],
  sites = [],
  vendorNames = [],
  itemName,
  /** วันหมดประกันล่าสุดที่รับเข้า (yyyy-mm-dd) — เติมค่าเริ่มต้นให้ช่อง "วันหมดประกัน" ตอนเบิกแปลงเป็น Asset
   *  แก้ไขในฟอร์มได้ตามปกติ ไม่ใช่ read-only (docs/superpowers/specs/2026-08-31-stock-warranty-tracking-design.md) */
  warrantyEnd = null,
  variant = "compact",
  extraMenuItems,
}: {
  stockItemId: number;
  unit: string;
  onHand: number;
  departments: Dept[];
  canConvertToAsset?: boolean;
  employees?: { id: number; fullName: string; department: string | null }[];
  sites?: SiteOpt[];
  vendorNames?: string[];
  /** ชื่อรายการ — ใส่เมื่ออยากให้มีเมนู "ลบ" (ต้องเอ่ยชื่อในกล่องยืนยัน ไม่งั้นผู้ใช้ไม่รู้ว่ากำลังลบแถวไหน) */
  itemName?: string;
  warrantyEnd?: string | null;
  /** compact = แถวปุ่มเล็กในตาราง/แถบล่างมือถือ (ของเดิม) · grid = การ์ดปุ่มใหญ่ 2x2 สำหรับ "การจัดการด่วน" หน้ารายละเอียด */
  variant?: "compact" | "grid";
  /**
   * รายการเมนูเพิ่มเติม (เช่นปุ่ม "แก้ไข") ที่อยากรวมเข้าเมนู "⋮ เพิ่มเติม" เดียวกัน — ใช้ในตาราง /stock
   * ที่เดิมปุ่ม "แก้ไข" แยกอยู่นอกกลุ่มเป็นไอคอนที่ 6 ท้ายแถว ทำให้แถวปุ่มยาวและแยกไอคอนยากขึ้นไปอีก
   * (ผู้ใช้แจ้งว่าปุ่มท้ายแถวเยอะเกินไปจนสับสน โดยเฉพาะ "รับเข้า"/"คืนของ" ที่หน้าตาคล้ายกัน)
   */
  extraMenuItems?: ReactNode;
}) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [open, setOpen] = useState<null | "receive" | "return" | "issue" | "adjust">(null);
  const [pending, startTransition] = useTransition();
  const [newOnHand, setNewOnHand] = useState("");
  const [note, setNote] = useState("");
  // ฟอร์มเบิก (ใช้ร่วมกับ procurement) — เติมวันหมดประกันล่าสุดที่รับเข้าให้ตั้งแต่แรก แทนช่องว่างเปล่าเดิม
  const emptyIssueForm = useMemo<IssueFormValue>(
    () => ({ ...EMPTY_ISSUE_FORM, extras: emptyIssueExtras("new", warrantyEnd ?? "") }),
    [warrantyEnd]
  );
  const [issueForm, setIssueForm] = useState<IssueFormValue>(emptyIssueForm);

  function reset() {
    setNewOnHand(""); setNote("");
    setIssueForm(emptyIssueForm);
  }
```

- [ ] **Step 3: Fix the dirty-check to compare against the seeded default, not the static empty form**

In the same file, find:

```tsx
  const isDirtyIssue = open === "issue" && JSON.stringify(issueForm) !== JSON.stringify(EMPTY_ISSUE_FORM);
```

Replace with:

```tsx
  const isDirtyIssue = open === "issue" && JSON.stringify(issueForm) !== JSON.stringify(emptyIssueForm);
```

(Without this fix, opening the "เบิก" dialog on an item that has a prefilled warranty date would immediately count as "dirty" — since `issueForm` would differ from the still-static `EMPTY_ISSUE_FORM` — and clicking "ยกเลิก" would wrongly prompt an "unsaved changes" confirmation even though the user hasn't typed anything.)

- [ ] **Step 4: Add `warrantyEnd` to `StockRow` and pass it through**

In `src/components/stock/stock-table.tsx`, find:

```ts
  unitPrice: number | null;
  canConvertToAsset: boolean;
  /** ร้านที่ซื้อครั้งล่าสุด (จากประวัติ receive) — ไม่ใช่ผู้ขายคงที่ของสินค้า อาจเปลี่ยนร้านได้ทุกครั้งที่ซื้อ */
  latestVendor: string | null;
```

Replace with:

```ts
  unitPrice: number | null;
  /** วันหมดประกันล่าสุดที่รับเข้า (yyyy-mm-dd) — ใช้เติมค่าเริ่มต้นให้ฟอร์มเบิกแปลงเป็น Asset */
  warrantyEnd: string | null;
  canConvertToAsset: boolean;
  /** ร้านที่ซื้อครั้งล่าสุด (จากประวัติ receive) — ไม่ใช่ผู้ขายคงที่ของสินค้า อาจเปลี่ยนร้านได้ทุกครั้งที่ซื้อ */
  latestVendor: string | null;
```

Find:

```tsx
          <StockRowActions
            stockItemId={r.id}
            unit={r.unit}
            onHand={r.onHand}
            departments={departments}
            canConvertToAsset={r.canConvertToAsset}
            employees={employees}
            sites={sites}
            vendorNames={vendorNames}
            itemName={r.name}
```

Replace with:

```tsx
          <StockRowActions
            stockItemId={r.id}
            unit={r.unit}
            onHand={r.onHand}
            departments={departments}
            canConvertToAsset={r.canConvertToAsset}
            employees={employees}
            sites={sites}
            vendorNames={vendorNames}
            itemName={r.name}
            warrantyEnd={r.warrantyEnd}
```

- [ ] **Step 5: Map `warrantyEnd` into the `/stock` list rows**

In `src/app/(main)/stock/page.tsx`, find:

```tsx
    unitPrice: i.unitPrice ? Number(i.unitPrice) : null,
    canConvertToAsset: i.canConvertToAsset,
```

Replace with:

```tsx
    unitPrice: i.unitPrice ? Number(i.unitPrice) : null,
    warrantyEnd: i.warrantyEnd ? i.warrantyEnd.toISOString().slice(0, 10) : null,
    canConvertToAsset: i.canConvertToAsset,
```

- [ ] **Step 6: Pass `warrantyEnd` into `StockRowActions` on the item detail page**

In `src/app/(main)/stock/[id]/page.tsx`, find:

```tsx
  const rowActionsBase = {
    stockItemId: item.id,
    unit: item.unit,
    onHand: item.onHand,
    departments,
    canConvertToAsset: item.canConvertToAsset,
    employees: employees.map((e) => ({ id: e.id, fullName: e.fullName, department: e.department?.name ?? null })),
    sites,
    itemName: item.name,
  };
```

Replace with:

```tsx
  const rowActionsBase = {
    stockItemId: item.id,
    unit: item.unit,
    onHand: item.onHand,
    departments,
    canConvertToAsset: item.canConvertToAsset,
    employees: employees.map((e) => ({ id: e.id, fullName: e.fullName, department: e.department?.name ?? null })),
    sites,
    itemName: item.name,
    warrantyEnd: item.warrantyEnd ? item.warrantyEnd.toISOString().slice(0, 10) : null,
  };
```

- [ ] **Step 7: Type-check**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: no errors.

- [ ] **Step 8: Manual verification**

With the dev server running:

1. Pick a `StockItem` that has both `canConvertToAsset = true` and a `warrantyEnd` set (use the one from Task 3's manual test, or receive a fresh one with a warranty date and check "แปลงเป็นทรัพย์สินได้" is on).
2. On `/stock` (list page) or `/stock/<id>`, click "เบิก" → switch to "ใช้ในองค์กร" mode → confirm the "วันหมดประกัน" field under SN/เลขประกัน is **pre-filled** with the item's latest warranty date.
3. Change the prefilled date to something else, then click "ยกเลิก" → confirm the unsaved-changes prompt appears (proves the dirty-check still works for real edits).
4. Reopen "เบิก" without changing anything, click "ยกเลิก" → confirm **no** unsaved-changes prompt appears this time (proves Step 3's dirty-check fix).
5. Complete an issue with the prefilled date → open the newly created Asset (`/assets/item/<assetId>`) → confirm its "วันหมดประกัน" matches.
6. Resize to ~375px width and confirm the "เบิก" dialog's fields (including the prefilled date) still lay out cleanly with no overflow.

- [ ] **Step 9: Run the full test suite**

Run: `npm test`
Expected: exit code 0.

- [ ] **Step 10: Commit**

```bash
git add src/components/procurement/issue-asset-extras.tsx src/components/stock/stock-row-actions.tsx src/components/stock/stock-table.tsx src/app/"(main)"/stock/page.tsx src/app/"(main)"/stock/"[id]"/page.tsx
git commit -m "feat: prefill warranty end when issuing stock as an Asset"
```

---

### Task 5: Prefill warranty when issuing stock as a repair part

**Files:**
- Modify: `src/components/repairs/repair-parts-card.tsx` (`StockOption` type + `pick()`)

**Interfaces:**
- Consumes: `searchStockItems()`'s `warrantyEnd` field (Task 2).
- Produces: nothing new consumed elsewhere — this is the last consumption point.

- [ ] **Step 1: Seed the warranty input from the picked stock item**

In `src/components/repairs/repair-parts-card.tsx`, find:

```tsx
type StockOption = { id: number; name: string; sku: string | null; onHand: number; unit: string; unitPrice: number | null };
```

Replace with:

```tsx
type StockOption = { id: number; name: string; sku: string | null; onHand: number; unit: string; unitPrice: number | null; warrantyEnd: string | null };
```

Find:

```tsx
  function pick(item: StockOption) { setStaged(item); setQty("1"); setNote(""); setWarrantyEnd(""); }
```

Replace with:

```tsx
  // เติมวันหมดประกันล่าสุดที่รับเข้าให้อัตโนมัติ (ยังแก้ไขในช่องได้ตามปกติ) แทนบังคับพิมพ์มือใหม่ทุกครั้ง
  function pick(item: StockOption) { setStaged(item); setQty("1"); setNote(""); setWarrantyEnd(item.warrantyEnd ?? ""); }
```

(`searchStockItems()` already returns `warrantyEnd` as a `yyyy-mm-dd` string — matching exactly what the existing plain `<input type="date">` for this field expects, so no conversion is needed here.)

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: no errors.

- [ ] **Step 3: Manual verification**

With the dev server running:

1. Open any repair ticket at `/repairs/<ticketNo>` (or create one) that's still open.
2. In "อะไหล่ที่เบิก", pick a stock item that has a `warrantyEnd` set (from Task 3's test data) from the หมวดอะไหล่ list.
3. Confirm the "วันหมดประกันอะไหล่ (ไม่บังคับ)" date input is **pre-filled** with that item's warranty date, not blank.
4. Pick a different stock item that has **no** `warrantyEnd` set → confirm the field is blank (no stale value left over from the previous pick).
5. Confirm the field is still editable — change it, then confirm "เบิกอะไหล่" → open the ticket page again → confirm the issued-part row shows your edited date, not the original prefill.
6. Resize to ~375px width and confirm the part picker + staged-part card still lay out cleanly with no overflow.

- [ ] **Step 4: Run the full test suite**

Run: `npm test`
Expected: exit code 0.

- [ ] **Step 5: Commit**

```bash
git add src/components/repairs/repair-parts-card.tsx
git commit -m "feat: prefill warranty end when issuing stock as a repair part"
```
