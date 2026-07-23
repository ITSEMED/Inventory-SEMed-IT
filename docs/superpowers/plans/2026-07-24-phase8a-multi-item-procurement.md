# Phase 8a — Multi-Item Procurement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ทำให้คำขอเบิก 1 ใบมีได้หลายรายการ แต่ละรายการมีสถานะและปลายทางของตัวเอง (ออกเลขครุภัณฑ์ / ส่งมอบลูกค้า / ของสิ้นเปลือง / สร้างอุปกรณ์ตรงไม่ผ่านคลัง) โดย flow 8 สถานะเดิมของใบไม่เปลี่ยนแม้แต่บรรทัดเดียว

**Architecture:** เพิ่มตารางลูก `ProcurementRequestItem` แล้วย้ายฟิลด์ที่เป็น "ของชิ้น" ลงไป · สถานะใบยังเป็นขั้นของ flow เหมือนเดิม ส่วนสถานะรายการเป็นสถานะการจ่าย 4 ค่า · ใบปิดอัตโนมัติผ่านฟังก์ชันบริสุทธิ์ `rollupRequestStatus` · dialog เบิกของหน้าคลังกับหน้าคำขอยุบเหลือฟอร์มเดียวที่ผู้เรียกเป็นคนตัดสินใจว่าจะยิง action ไหน

**Tech Stack:** Next.js 14 App Router, TypeScript, Prisma + PostgreSQL (Supabase), Tailwind, shadcn/ui, `tsx --test`

**Spec:** [docs/superpowers/specs/2026-07-23-phase8a-multi-item-procurement-design.md](../specs/2026-07-23-phase8a-multi-item-procurement-design.md)

## Global Constraints

- **ห้ามแตะสถานะ 8 ค่าของใบ** — `PROC_STATUS_TH`, `PROC_STEPS`, `PROC_COLUMNS`, `procColumnOf` ใน `src/lib/procurement.ts` คงเดิมทุกบรรทัด และห้ามแก้ `verifyRequest` / `approveRequest` / `setProcStatus` / `markOrdered` / `rejectRequest` / `cancelRequest`
- **ห้ามลบคอลัมน์เดิมบนตาราง `procurement_requests`** ในรอบนี้ — เปลี่ยนเป็น nullable เท่านั้น (ลบใน migration แยกทีหลัง) แต่โค้ดต้องเลิกอ่านคอลัมน์เหล่านั้นทั้งหมด
- **ห้ามรัน `prisma migrate dev` / `migrate reset` ใส่ DB prod** — prod ใช้ `migrate deploy` ที่รันอัตโนมัติตอน build เท่านั้น
- **ห้ามรัน `npm run build` ขณะที่ `next dev` ทำงานอยู่** — `.next` จะเสียและทุก route กลายเป็น 404 · ใช้ `npx tsc --noEmit` และ `npm run lint` แทน
- ทุก server action ต้องผ่าน `requireCap("procurement:write")` (หรือ cap ที่ตรงกับโดเมนนั้น) และเรียก `auditReq` / `logAudit` ต่อ 1 การกระทำ — ข้อความ audit ของงานระดับรายการต้องระบุเลขบรรทัด เช่น `จ่ายรายการ #2 (Flashdrive ×1) → 11041234`
- **รายการที่ `issued` แล้ว ห้ามแก้และห้ามลบ** — ทุก action ที่แก้รายการต้องเช็คก่อน
- ขนาดตัวอักษรเล็กสุดที่ยอมให้ใช้คือ `text-2xs` · ป้ายภาษาไทยของสถานะใบอ่านจาก `PROC_STATUS_TH` เสมอ
- `parseDateInput` ใช้กับทุกช่องวันที่ (แปลง พ.ศ. → ค.ศ. และกันปีเพี้ยน)

---

## File Structure

| ไฟล์ | สถานะ | ความรับผิดชอบ |
|---|---|---|
| `prisma/schema.prisma` | แก้ | model `ProcurementRequestItem` + enum `ProcurementItemStatus` + back-relations |
| `prisma/migrations/<ts>_multi_item_procurement/migration.sql` | สร้าง | สร้างตาราง + backfill + ทำคอลัมน์เดิม nullable |
| `src/lib/procurement.ts` | แก้ | เพิ่มตรรกะบริสุทธิ์: `rollupRequestStatus`, `suggestIssueMode`, `nextLineNo`, `validateItems` |
| `src/lib/procurement.test.ts` | สร้าง | unit test ของตรรกะข้างบน |
| `src/lib/actions/procurement-requests.ts` | แก้ | `createProcurementRequest` รับ items[] · `addRequestItem` / `updateRequestItem` / `cancelRequestItem` / `issueRequestItem` / `receiveItemToStock` |
| `src/components/stock/issue-stock-form.tsx` | สร้าง | ฟอร์มเบิกตัวเดียวใช้ทั้งหน้าคลังและหน้าคำขอ (ไม่เรียก action เอง) |
| `src/components/stock/stock-row-actions.tsx` | แก้ | ใช้ `IssueStockForm` แทนฟอร์มเดิมที่ฝังอยู่ |
| `src/app/(main)/procurement/issue-item-dialog.tsx` | สร้าง | dialog จ่ายรายการ: เลือก 1 ใน 4 ทาง + ฟอร์มสร้างอุปกรณ์สั้น |
| `src/app/(main)/procurement/request-items-panel.tsx` | สร้าง | แผงรายการในใบ (สถานะรายชิ้น + ปุ่มจ่าย/ตัดออก) |
| `src/app/(main)/procurement/item-rows-editor.tsx` | สร้าง | ตัวแก้รายการซ้ำได้ ใช้ทั้ง dialog IT และฟอร์มพนักงาน |
| `src/app/(main)/procurement/procurement-inbox.tsx` | แก้ | ใช้ component ใหม่ · แสดงชิป + "จ่ายแล้ว n/m" |
| `src/app/(main)/procurement/procurement-board.tsx` | แก้ | การ์ดโชว์ชิปแรก + `+N` |
| `src/app/(main)/procurement/page.tsx` | แก้ | query ดึง items + batch-fetch ชื่อ asset/oldAsset |
| `src/app/procurement-request/procurement-request-form.tsx` | แก้ | ฟอร์มพนักงานหลายรายการ |
| `src/app/api/procurement-request/route.ts` | แก้ | รับ `items[]` · Discord ลิสต์ทุกรายการ |
| `src/components/procurement/procurement-status-view.tsx` | แก้ | หน้าติดตามแสดงสถานะรายชิ้น |
| `src/app/(main)/reports/page.tsx` · `src/app/(main)/stock/[id]/page.tsx` | แก้ | อ่านจากตารางลูก |

**การตัดสินใจเรื่อง relation:** ตารางลูกมี Prisma relation แค่ `request` / `stockItem` / `category`
ส่วน `oldAssetId` และ `createdAssetId` เก็บเป็น `Int?` เปล่า ๆ แล้ว batch-fetch ชื่อเอาทีหลัง
(แพทเทิร์นเดียวกับที่ `page.tsx` ทำกับ `createdAssetId` อยู่แล้ว) — ลดการแก้ back-relation บน `Asset` ซึ่งเป็นตารางที่มีอะไรผูกอยู่เยอะที่สุด

---

### Task 1: Schema + migration + backfill

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_multi_item_procurement/migration.sql`

**Interfaces:**
- Produces: model `ProcurementRequestItem`, enum `ProcurementItemStatus` — ทุก task ถัดไปใช้

- [ ] **Step 1: เพิ่ม enum + model ใน schema**

เพิ่มต่อจาก `enum ProcurementStatus` ใน `prisma/schema.prisma`:

```prisma
/// สถานะการจ่ายของ "รายการ" ในคำขอ — คนละเรื่องกับ ProcurementStatus ที่เป็นขั้นของ "ใบ"
enum ProcurementItemStatus {
  pending         // รอจ่าย — ของพร้อม รอ IT ดำเนินการ
  awaiting_stock  // รอของเข้า — ของหมด / ต้องสั่งก่อน
  issued          // จ่ายแล้ว
  cancelled       // ตัดออกจากใบ
}
```

เพิ่ม model ต่อจาก `model ProcurementRequest`:

```prisma
/// รายการที่ขอในคำขอหนึ่งใบ — 1 ใบมีได้หลายรายการ แต่ละรายการจ่ายแยกกันได้
/// oldAssetId / createdAssetId เก็บเป็น Int เปล่า (ไม่ทำ relation) แล้ว batch-fetch ชื่อทีหลัง
/// เพื่อไม่ต้องเพิ่ม back-relation บน Asset ซึ่งมีของผูกอยู่เยอะ
model ProcurementRequestItem {
  id                 Int      @id @default(autoincrement())
  requestId          Int      @map("request_id")
  lineNo             Int      @map("line_no")

  itemDescription    String   @map("item_description")
  stockItemId        Int?     @map("stock_item_id")
  quantity           Int      @default(1)
  categoryId         Int?     @map("category_id")
  requestKind        String   @default("new") @map("request_kind") @db.VarChar(20)
  oldAssetId         Int?     @map("old_asset_id")

  status             ProcurementItemStatus @default(pending)
  issueMode          String?   @map("issue_mode") @db.VarChar(20)
  createdStockItemId Int?      @map("created_stock_item_id")
  createdAssetId     Int?      @map("created_asset_id")
  issuedAt           DateTime? @map("issued_at")
  issuedByEmail      String?   @map("issued_by_email") @db.VarChar(120)
  resolutionNote     String?   @map("resolution_note")

  createdAt          DateTime @default(now()) @map("created_at")
  updatedAt          DateTime @updatedAt @map("updated_at")

  request   ProcurementRequest @relation(fields: [requestId], references: [id], onDelete: Cascade)
  stockItem StockItem?         @relation("StockItemProcItems", fields: [stockItemId], references: [id])
  category  AssetCategory?     @relation("CategoryProcItems", fields: [categoryId], references: [id])

  @@unique([requestId, lineNo])
  @@index([status])
  @@map("procurement_request_items")
}
```

เพิ่ม back-relation 3 จุด:
- ใน `model ProcurementRequest` เพิ่มบรรทัด `items ProcurementRequestItem[]`
- ใน `model StockItem` เพิ่มบรรทัด `procurementItems ProcurementRequestItem[] @relation("StockItemProcItems")`
- ใน `model AssetCategory` เพิ่มบรรทัด `procurementItems ProcurementRequestItem[] @relation("CategoryProcItems")`

แก้คอลัมน์เดิมใน `model ProcurementRequest` ให้เป็น optional (เติม `?` และคอมเมนต์กำกับ):

```prisma
  /// @deprecated ย้ายไป ProcurementRequestItem แล้ว — คงไว้ 1 รอบปล่อยเป็นตาข่ายกันพลาด ห้ามอ่านในโค้ดใหม่
  itemDescription  String?           @map("item_description")
```

(ทำแบบเดียวกันกับ `quantity` → `Int?`; `stockItemId`, `categoryId`, `requestKind`, `oldAssetId`, `createdStockItemId`, `createdAssetId` เป็น optional อยู่แล้ว ไม่ต้องแก้)

- [ ] **Step 2: สร้างไฟล์ migration แบบยังไม่ apply**

Run: `npx prisma migrate dev --create-only --name multi_item_procurement`
Expected: สร้างโฟลเดอร์ `prisma/migrations/<timestamp>_multi_item_procurement/` พร้อม `migration.sql` และข้อความ `You can now edit it`

- [ ] **Step 3: แทรก backfill ลงในไฟล์ migration**

เปิด `migration.sql` ที่เพิ่งสร้าง แล้ววาง SQL ก้อนนี้ **หลัง** คำสั่ง `CREATE TABLE "procurement_request_items"` และ **ก่อน** คำสั่ง `ALTER TABLE "procurement_requests" ALTER COLUMN ...`:

```sql
-- backfill: ทุกใบที่มีอยู่ → รายการลูก 1 แถว (lineNo = 1) คัดลอกค่าเดิมครบทุกช่อง
INSERT INTO "procurement_request_items"
  ("request_id", "line_no", "item_description", "stock_item_id", "quantity", "category_id",
   "request_kind", "old_asset_id", "status", "issue_mode",
   "created_stock_item_id", "created_asset_id", "issued_at", "created_at", "updated_at")
SELECT
  r."id", 1, r."item_description", r."stock_item_id", COALESCE(r."quantity", 1), r."category_id",
  COALESCE(r."request_kind", 'new'), r."old_asset_id",
  CASE
    WHEN r."status" = 'issued' THEN 'issued'::"ProcurementItemStatus"
    WHEN r."status" IN ('rejected', 'cancelled') THEN 'cancelled'::"ProcurementItemStatus"
    ELSE 'pending'::"ProcurementItemStatus"
  END,
  CASE WHEN r."status" = 'issued' THEN 'internal' ELSE NULL END,
  r."created_stock_item_id", r."created_asset_id",
  CASE WHEN r."status" = 'issued' THEN r."closed_at" ELSE NULL END,
  r."created_at", r."updated_at"
FROM "procurement_requests" r;
```

- [ ] **Step 4: apply migration**

Run: `npm run db:migrate`
Expected: `Already in sync` / `The following migration(s) have been applied` และ Prisma Client ถูก generate ใหม่

หมายเหตุ: ถ้ามี `next dev` ค้างอยู่ ให้ปิดก่อน generate (ไฟล์ client ถูกล็อกบน Windows) แล้วเปิดใหม่หลังเสร็จ

- [ ] **Step 5: ตรวจว่า backfill ครบ**

Run:
```bash
npx tsx -e "import{PrismaClient}from '@prisma/client';const p=new PrismaClient();(async()=>{const a=await p.procurementRequest.count();const b=await p.procurementRequestItem.count();console.log({requests:a,items:b,ok:a===b});await p.\$disconnect();})()"
```
Expected: `{ requests: N, items: N, ok: true }` — ตัวเลขต้องเท่ากันเป๊ะ

Run:
```bash
npx tsx -e "import{PrismaClient}from '@prisma/client';const p=new PrismaClient();(async()=>{const rs=await p.procurementRequest.findMany({take:5,orderBy:{id:'desc'},include:{items:true}});console.log(JSON.stringify(rs.map(r=>({no:r.requestNo,status:r.status,items:r.items.map(i=>({d:i.itemDescription,q:i.quantity,s:i.status,a:i.createdAssetId}))})),null,2));await p.\$disconnect();})()"
```
Expected: ทั้ง 5 ใบมีรายการลูก 1 แถว ชื่อของ/จำนวน/`createdAssetId` ตรงกับที่เห็นในหน้าเว็บ และสถานะลูกสอดคล้องกับสถานะใบ (ใบ `issued` → ลูก `issued`)

**หยุดตรงนี้ถ้าตัวเลขไม่ตรง** — อย่าไป task ถัดไปจนกว่าจะแก้ให้ตรง

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "feat(db): ProcurementRequestItem table with backfill from single-item requests"
```

---

### Task 2: ตรรกะบริสุทธิ์ใน `src/lib/procurement.ts`

**Files:**
- Modify: `src/lib/procurement.ts`
- Test: `src/lib/procurement.test.ts`

**Interfaces:**
- Produces:
  - `type ItemStatus = "pending" | "awaiting_stock" | "issued" | "cancelled"`
  - `type IssueMode = "internal" | "customer" | "consumable" | "direct_asset"`
  - `PROC_ITEM_TH: Record<ItemStatus, string>`
  - `rollupRequestStatus(items: { status: ItemStatus }[]): "issued" | "cancelled" | null` (null = คงสถานะเดิม)
  - `suggestIssueMode(item: { stockItemId: number | null }, stock: { canConvertToAsset: boolean; onHand: number } | null): IssueMode`
  - `nextLineNo(items: { lineNo: number }[]): number`
  - `validateItems(items: { itemDescription: string; quantity: number }[]): string | null` (null = ผ่าน)
  - `issuedProgress(items: { status: ItemStatus }[]): { done: number; total: number }`

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

สร้าง `src/lib/procurement.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { rollupRequestStatus, suggestIssueMode, nextLineNo, validateItems, issuedProgress } from "./procurement";

const it = (status: "pending" | "awaiting_stock" | "issued" | "cancelled") => ({ status });

test("rollupRequestStatus: ทุกอันจ่ายแล้ว → issued", () => {
  assert.equal(rollupRequestStatus([it("issued"), it("issued")]), "issued");
});

test("rollupRequestStatus: จ่าย + ตัดออก ปนกัน → issued", () => {
  assert.equal(rollupRequestStatus([it("issued"), it("cancelled")]), "issued");
});

test("rollupRequestStatus: ตัดออกล้วน → cancelled", () => {
  assert.equal(rollupRequestStatus([it("cancelled"), it("cancelled")]), "cancelled");
});

test("rollupRequestStatus: ยังมี pending → คงสถานะเดิม", () => {
  assert.equal(rollupRequestStatus([it("issued"), it("pending")]), null);
});

test("rollupRequestStatus: ยังมี awaiting_stock → คงสถานะเดิม", () => {
  assert.equal(rollupRequestStatus([it("issued"), it("awaiting_stock")]), null);
});

test("rollupRequestStatus: ใบว่าง → คงสถานะเดิม", () => {
  assert.equal(rollupRequestStatus([]), null);
});

test("suggestIssueMode: ไม่ผูกคลัง → direct_asset", () => {
  assert.equal(suggestIssueMode({ stockItemId: null }, null), "direct_asset");
});

test("suggestIssueMode: ผูกคลัง + แปลงเป็น asset ได้ → internal", () => {
  assert.equal(suggestIssueMode({ stockItemId: 5 }, { canConvertToAsset: true, onHand: 3 }), "internal");
});

test("suggestIssueMode: ผูกคลัง + ของหมด ยังเสนอ internal (dialog เตือนเอง)", () => {
  assert.equal(suggestIssueMode({ stockItemId: 5 }, { canConvertToAsset: true, onHand: 0 }), "internal");
});

test("suggestIssueMode: ผูกคลัง + แปลงเป็น asset ไม่ได้ → consumable", () => {
  assert.equal(suggestIssueMode({ stockItemId: 5 }, { canConvertToAsset: false, onHand: 9 }), "consumable");
});

test("nextLineNo: ต่อจากเลขสูงสุด ไม่ซ้ำแม้ลบตรงกลาง", () => {
  assert.equal(nextLineNo([]), 1);
  assert.equal(nextLineNo([{ lineNo: 1 }, { lineNo: 3 }]), 4);
});

test("validateItems: ต้องมีอย่างน้อย 1 รายการ", () => {
  assert.equal(typeof validateItems([]), "string");
});

test("validateItems: ชื่อของว่างไม่ผ่าน / จำนวน 0 ไม่ผ่าน", () => {
  assert.equal(typeof validateItems([{ itemDescription: "  ", quantity: 1 }]), "string");
  assert.equal(typeof validateItems([{ itemDescription: "เมาส์", quantity: 0 }]), "string");
});

test("validateItems: ข้อมูลครบ → null", () => {
  assert.equal(validateItems([{ itemDescription: "เมาส์", quantity: 2 }]), null);
});

test("issuedProgress: นับเฉพาะที่จ่ายแล้ว จากทั้งหมดที่ไม่ถูกตัดออก", () => {
  assert.deepEqual(issuedProgress([it("issued"), it("pending"), it("cancelled")]), { done: 1, total: 2 });
});
```

- [ ] **Step 2: รันเทสต์ให้เห็นว่าไม่ผ่าน**

Run: `npx tsx --test src/lib/procurement.test.ts`
Expected: FAIL — `rollupRequestStatus is not a function`

- [ ] **Step 3: เขียน implementation**

เพิ่มต่อท้าย `src/lib/procurement.ts` (อย่าแก้ของเดิมด้านบน):

```ts
// ─── รายการในคำขอ (Phase 8a) ────────────────────────────────────────────────
// NB: สถานะ "รายการ" คนละเรื่องกับสถานะ "ใบ" ข้างบน — ใบบอกว่าเรื่องนี้เดินไปถึงขั้นไหน
// รายการบอกว่าของชิ้นนี้จ่ายไปหรือยัง ใบเดียวจึงมีของที่จ่ายแล้วกับที่ยังค้างปนกันได้

export type ItemStatus = "pending" | "awaiting_stock" | "issued" | "cancelled";
export type IssueMode = "internal" | "customer" | "consumable" | "direct_asset";

export const PROC_ITEM_TH: Record<ItemStatus, string> = {
  pending: "รอจ่าย",
  awaiting_stock: "รอของเข้า",
  issued: "จ่ายแล้ว",
  cancelled: "ตัดออก",
};

export const ISSUE_MODE_TH: Record<IssueMode, { label: string; hint: string }> = {
  internal:     { label: "จ่ายให้พนักงาน (ออกเลขครุภัณฑ์)", hint: "ตัดจากคลัง แล้วสร้างอุปกรณ์ผูกกับผู้รับ" },
  customer:     { label: "ส่งมอบให้ลูกค้า",                  hint: "ตัดจากคลัง ไม่ออกเลขครุภัณฑ์ · บันทึกชื่อลูกค้าและประเภทข้อมูล (PDPA)" },
  consumable:   { label: "ของสิ้นเปลือง",                    hint: "ตัดจากคลังอย่างเดียว ไม่มีอุปกรณ์" },
  direct_asset: { label: "สร้างเป็นอุปกรณ์เลย (ไม่ผ่านคลัง)", hint: "ของที่ซื้อตรงจากจัดซื้อ — สร้างอุปกรณ์โดยไม่แตะคลัง" },
};

/**
 * สถานะใบที่ควรเป็นหลังรายการเปลี่ยน — null = ไม่ต้องแตะสถานะใบ
 * ต้องมีอย่างน้อย 1 รายการที่จ่ายจริงถึงจะถือว่า "จ่ายแล้ว"; ตัดออกล้วน = ยกเลิกทั้งใบ
 */
export function rollupRequestStatus(items: { status: ItemStatus }[]): "issued" | "cancelled" | null {
  if (items.length === 0) return null;
  if (items.some((i) => i.status === "pending" || i.status === "awaiting_stock")) return null;
  return items.some((i) => i.status === "issued") ? "issued" : "cancelled";
}

/** ทางจ่ายที่ระบบเสนอให้ก่อน — คนใช้กด "เปลี่ยน" เพื่อเลือกทางอื่นได้เสมอ */
export function suggestIssueMode(
  item: { stockItemId: number | null },
  stock: { canConvertToAsset: boolean; onHand: number } | null
): IssueMode {
  if (item.stockItemId == null || stock == null) return "direct_asset";
  return stock.canConvertToAsset ? "internal" : "consumable";
}

export function nextLineNo(items: { lineNo: number }[]): number {
  return items.reduce((max, i) => Math.max(max, i.lineNo), 0) + 1;
}

/** ตรวจรายการที่กรอกมาจากฟอร์ม — คืนข้อความผิดพลาดภาษาไทย หรือ null ถ้าผ่าน */
export function validateItems(items: { itemDescription: string; quantity: number }[]): string | null {
  if (items.length === 0) return "ต้องมีอย่างน้อย 1 รายการ";
  for (let i = 0; i < items.length; i++) {
    if (!items[i].itemDescription?.trim()) return `รายการที่ ${i + 1}: ต้องระบุอุปกรณ์`;
    if (!Number.isFinite(items[i].quantity) || items[i].quantity < 1) return `รายการที่ ${i + 1}: จำนวนต้องมากกว่า 0`;
  }
  return null;
}

/** "จ่ายแล้ว 2/3" — ตัวหารไม่นับรายการที่ถูกตัดออก */
export function issuedProgress(items: { status: ItemStatus }[]): { done: number; total: number } {
  const live = items.filter((i) => i.status !== "cancelled");
  return { done: live.filter((i) => i.status === "issued").length, total: live.length };
}
```

- [ ] **Step 4: รันเทสต์ให้ผ่าน**

Run: `npx tsx --test src/lib/procurement.test.ts`
Expected: PASS 15 เทสต์ (`# fail 0`)

Run: `npm test`
Expected: PASS ทั้งหมด

- [ ] **Step 5: Commit**

```bash
git add src/lib/procurement.ts src/lib/procurement.test.ts
git commit -m "feat: pure logic for multi-item procurement (rollup, suggest mode, validation)"
```

---

### Task 3: สร้างคำขอหลายรายการ + แก้/เพิ่ม/ตัดรายการ

**Files:**
- Modify: `src/lib/actions/procurement-requests.ts`

**Interfaces:**
- Consumes: `validateItems`, `nextLineNo`, `rollupRequestStatus` (Task 2)
- Produces:
  - `type ProcItemInput = { itemDescription: string; stockItemId?: number | null; quantity?: number; categoryId?: number | null; requestKind?: "new" | "replace_broken" | "replace_lost"; oldAssetId?: number | null }`
  - `createProcurementRequest(input: { …เดิม…, items: ProcItemInput[] })` — เลิกรับฟิลด์รายการเดี่ยว
  - `addRequestItem(requestId: number, input: ProcItemInput): Promise<ActionResult>`
  - `updateRequestItem(itemId: number, input: ProcItemInput): Promise<ActionResult>`
  - `cancelRequestItem(itemId: number, reason?: string | null): Promise<ActionResult>`
  - `applyRollup(requestId: number): Promise<void>` (ภายในไฟล์ ใช้ซ้ำใน Task 4)

- [ ] **Step 1: เพิ่ม helper + แก้ `createProcurementRequest`**

เพิ่ม import ที่หัวไฟล์:

```ts
import { nextLineNo, rollupRequestStatus, validateItems, type ItemStatus } from "@/lib/procurement";
```

เพิ่ม type + helper ก่อน `createProcurementRequest`:

```ts
export type ProcItemInput = {
  itemDescription: string;
  stockItemId?: number | null;
  quantity?: number;
  categoryId?: number | null;
  requestKind?: "new" | "replace_broken" | "replace_lost";
  oldAssetId?: number | null;
};

/** ปิดใบอัตโนมัติเมื่อทุกรายการจบแล้ว — เรียกหลังทุก action ที่แตะรายการ */
async function applyRollup(requestId: number): Promise<void> {
  const items = await prisma.procurementRequestItem.findMany({
    where: { requestId },
    select: { status: true },
  });
  const next = rollupRequestStatus(items as { status: ItemStatus }[]);
  if (!next) return;
  await prisma.procurementRequest.update({
    where: { id: requestId },
    data: { status: next, closedAt: new Date() },
  });
}
```

แก้ signature ของ `createProcurementRequest` — ลบ `itemDescription` / `stockItemId` / `quantity` / `categoryId` / `requestKind` / `oldAssetId` ออกจาก input แล้วเพิ่ม `items: ProcItemInput[]`:

```ts
export async function createProcurementRequest(input: {
  reporterName: string;
  reporterPhone?: string | null;
  requesterEmployeeId?: number | null;
  departmentId?: number | null;
  neededByDate?: string | null;
  reason?: string | null;
  priority?: RequestPriority;
  items: ProcItemInput[];
}): Promise<ActionResult & { requestNo?: string }> {
```

แก้ validation (แทนบรรทัด `if (!input.itemDescription?.trim()) …`):

```ts
    if (!input.reporterName?.trim()) return { success: false, error: "ต้องระบุชื่อผู้ขอ" };
    const bad = validateItems(input.items.map((i) => ({ itemDescription: i.itemDescription, quantity: i.quantity ?? 1 })));
    if (bad) return { success: false, error: bad };
```

แก้ `prisma.procurementRequest.create` — ลบฟิลด์รายการเดี่ยวทั้งหมดออกจาก `data` แล้วสร้างลูกพร้อมกันด้วย nested create:

```ts
        await prisma.procurementRequest.create({
          data: {
            requestNo,
            source: "internal",
            reporterName: input.reporterName.trim(),
            reporterPhone: input.reporterPhone?.trim() || null,
            requesterEmployeeId: input.requesterEmployeeId ?? null,
            departmentId: input.departmentId ?? null,
            neededByDate: input.neededByDate ? parseDateInput(input.neededByDate) : null,
            reason: input.reason?.trim() || null,
            priority: input.priority ?? "medium",
            items: {
              create: input.items.map((it, idx) => ({
                lineNo: idx + 1,
                itemDescription: it.itemDescription.trim(),
                stockItemId: it.stockItemId ?? null,
                quantity: it.quantity && it.quantity > 0 ? it.quantity : 1,
                categoryId: it.categoryId ?? null,
                requestKind: it.requestKind ?? "new",
                oldAssetId: it.oldAssetId ?? null,
              })),
            },
          },
        });
```

แก้บรรทัด audit ให้ลิสต์ทุกรายการ:

```ts
        if (row) await auditReq(row.id, "create", `สร้างคำร้องขอ ${input.items.length} รายการ: ${input.items.map((i) => i.itemDescription.trim()).join(", ").slice(0, 200)}`, op.email);
```

- [ ] **Step 2: เพิ่ม action จัดการรายการ**

เพิ่มต่อท้ายไฟล์:

```ts
// ── รายการในคำขอ ──────────────────────────────────────────────────────────────

export async function addRequestItem(requestId: number, input: ProcItemInput): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:write");
    if (!input.itemDescription?.trim()) return { success: false, error: "ต้องระบุอุปกรณ์" };
    const req = await prisma.procurementRequest.findUnique({ where: { id: requestId }, select: { status: true } });
    if (!req) return { success: false, error: "ไม่พบคำร้อง" };
    if (["issued", "rejected", "cancelled"].includes(req.status)) return { success: false, error: "คำขอนี้ปิดแล้ว เพิ่มรายการไม่ได้" };

    const items = await prisma.procurementRequestItem.findMany({ where: { requestId }, select: { lineNo: true } });
    const line = nextLineNo(items);
    await prisma.procurementRequestItem.create({
      data: {
        requestId, lineNo: line,
        itemDescription: input.itemDescription.trim(),
        stockItemId: input.stockItemId ?? null,
        quantity: input.quantity && input.quantity > 0 ? input.quantity : 1,
        categoryId: input.categoryId ?? null,
        requestKind: input.requestKind ?? "new",
        oldAssetId: input.oldAssetId ?? null,
      },
    });
    await auditReq(requestId, "update", `เพิ่มรายการ #${line} (${input.itemDescription.trim()})`, op.email);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function updateRequestItem(itemId: number, input: ProcItemInput): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:write");
    const item = await prisma.procurementRequestItem.findUnique({ where: { id: itemId } });
    if (!item) return { success: false, error: "ไม่พบรายการ" };
    if (item.status === "issued") return { success: false, error: "รายการที่จ่ายแล้วแก้ไม่ได้" };
    if (!input.itemDescription?.trim()) return { success: false, error: "ต้องระบุอุปกรณ์" };

    await prisma.procurementRequestItem.update({
      where: { id: itemId },
      data: {
        itemDescription: input.itemDescription.trim(),
        stockItemId: input.stockItemId ?? null,
        quantity: input.quantity && input.quantity > 0 ? input.quantity : 1,
        categoryId: input.categoryId ?? null,
        requestKind: input.requestKind ?? "new",
        oldAssetId: input.oldAssetId ?? null,
      },
    });
    await auditReq(item.requestId, "update", `แก้รายการ #${item.lineNo} → ${input.itemDescription.trim()}`, op.email);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function cancelRequestItem(itemId: number, reason?: string | null): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:write");
    const item = await prisma.procurementRequestItem.findUnique({ where: { id: itemId } });
    if (!item) return { success: false, error: "ไม่พบรายการ" };
    if (item.status === "issued") return { success: false, error: "รายการที่จ่ายแล้วตัดออกไม่ได้" };

    await prisma.procurementRequestItem.update({
      where: { id: itemId },
      data: { status: "cancelled", resolutionNote: reason?.trim() || null },
    });
    await auditReq(item.requestId, "update", `ตัดรายการ #${item.lineNo} (${item.itemDescription}) ออก${reason?.trim() ? `: ${reason.trim().slice(0, 120)}` : ""}`, op.email);
    await applyRollup(item.requestId);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ตั้งรายการเป็น "รอของเข้า" แล้วไปจ่ายรายการอื่นต่อ */
export async function markItemAwaitingStock(itemId: number): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:write");
    const item = await prisma.procurementRequestItem.findUnique({ where: { id: itemId } });
    if (!item) return { success: false, error: "ไม่พบรายการ" };
    if (item.status === "issued") return { success: false, error: "รายการที่จ่ายแล้วเปลี่ยนไม่ได้" };
    await prisma.procurementRequestItem.update({ where: { id: itemId }, data: { status: "awaiting_stock" } });
    await auditReq(item.requestId, "update", `รายการ #${item.lineNo} → รอของเข้า`, op.email);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
```

- [ ] **Step 3: ตรวจ type**

Run: `npx tsc --noEmit`
Expected: มี error เฉพาะที่จุดเรียก `createProcurementRequest` เดิม (`procurement-inbox.tsx`) และที่ `issueFromRequest` / `receiveToStock` ซึ่งจะแก้ใน Task 4–7 — **จดรายการ error ไว้แล้วไปต่อ**

- [ ] **Step 4: Commit**

```bash
git add src/lib/actions/procurement-requests.ts
git commit -m "feat: create requests with multiple items + add/update/cancel item actions"
```

---

### Task 4: `issueRequestItem` 4 ทาง + `receiveItemToStock`

**Files:**
- Modify: `src/lib/actions/procurement-requests.ts`

**Interfaces:**
- Consumes: `applyRollup` (Task 3), `issueStockToInternal` / `issueStockToCustomer` / `issueStock` / `receiveStock` / `createStockItem` จาก `./stock`, `createAsset` / `issueAsset` จาก `./assets`
- Produces:
  - `issueRequestItem(itemId: number, input: IssueItemInput): Promise<ActionResult & { createdAssetId?: string }>`
  - `receiveItemToStock(itemId: number, input: { stockItemId?: number | null; newItemName?: string | null; categoryId?: number | null; documentNo?: string | null; note?: string | null }): Promise<ActionResult & { stockItemId?: number }>`
  - `issueFromRequest` / `receiveToStock` เดิมถูกลบทิ้ง

- [ ] **Step 1: เพิ่ม import ที่ขาด**

แก้บรรทัด import ของ `./stock` ให้ครบ และเพิ่ม import ของ `./assets`:

```ts
import { issueStockToInternal, issueStockToCustomer, issueStock, receiveStock, createStockItem } from "./stock";
import { createAsset, issueAsset } from "./assets";
import type { IssueMode } from "@/lib/procurement";
```

- [ ] **Step 2: เขียน `issueRequestItem`**

ลบฟังก์ชัน `issueFromRequest` เดิมทั้งก้อน แล้วใส่แทนด้วย:

```ts
export type IssueItemInput = {
  mode: IssueMode;
  // ร่วมทุกโหมดที่ตัดคลัง
  stockItemId?: number | null;
  receiveQty?: number | null;                 // ของหมด → รับเข้าก่อน N หน่วยแล้วค่อยจ่าย
  note?: string | null;
  // internal
  employeeId?: number | null;
  departmentId?: number | null;
  siteId?: number | null;
  approverName?: string | null;
  serialNo?: string | null;
  vendorName?: string | null;
  warrantyEnd?: string | null;
  pieces?: { label?: string | null; serialNo?: string | null; warrantyAdvice?: string | null }[];
  oldAssetId?: number | null;
  oldDisposition?: "retired" | "lost" | "none";
  // customer
  recipientOrg?: string | null;
  dataCategory?: string | null;
  // direct_asset
  asset?: {
    categoryCode: string;
    assetId: string;
    brand?: string | null;
    series?: string | null;
    serialNo?: string | null;
    deviceName?: string | null;
    warrantyEnd?: string | null;
    purchasePrice?: number | null;
    vendorName?: string | null;
  };
};

/**
 * จ่าย 1 รายการในคำขอ — 4 ทางตามปลายทางของของชิ้นนั้น
 * ทางที่ตัดคลัง (internal/customer/consumable) ใช้ action ของโมดูลคลังเดิมทั้งหมด
 * ทาง direct_asset ไม่แตะคลังเลย (ของที่ซื้อตรงจากจัดซื้อ)
 */
export async function issueRequestItem(itemId: number, input: IssueItemInput): Promise<ActionResult & { createdAssetId?: string }> {
  try {
    const op = await requireCap("procurement:write");
    const item = await prisma.procurementRequestItem.findUnique({
      where: { id: itemId },
      include: { request: { select: { id: true, requestNo: true, poNumber: true, departmentId: true, status: true } } },
    });
    if (!item) return { success: false, error: "ไม่พบรายการ" };
    if (item.status === "issued") return { success: false, error: "รายการนี้จ่ายไปแล้ว" };
    if (item.status === "cancelled") return { success: false, error: "รายการนี้ถูกตัดออกแล้ว" };
    const req = item.request;

    let createdAssetIdStr: string | undefined;
    let createdAssetNumericId: number | null = null;
    let usedStockItemId: number | null = null;

    if (input.mode === "direct_asset") {
      const a = input.asset;
      if (!a?.assetId?.trim() || !a.categoryCode) return { success: false, error: "ต้องระบุหมวดและเลขครุภัณฑ์" };
      const r = await createAsset({
        assetId: a.assetId.trim(),
        categoryCode: a.categoryCode,
        data: {
          deviceName: a.deviceName ?? null, brand: a.brand ?? null, series: a.series ?? null,
          serialNo: a.serialNo ?? null, departmentId: input.departmentId ?? req.departmentId ?? null,
          dateAdded: new Date().toISOString().slice(0, 10),
          warrantyEnd: a.warrantyEnd ?? null, purchasePrice: a.purchasePrice ?? null,
          vendorName: a.vendorName ?? null,
          status: input.employeeId ? "active" : "spare",
          remark: `จัดซื้อตามคำขอ ${req.requestNo}`,
        },
        revalidatePaths: ["/procurement"],
      });
      if (!r.ok || !r.id || !r.assetId) return { success: false, error: r.error ?? "สร้างอุปกรณ์ไม่สำเร็จ" };
      createdAssetIdStr = r.assetId;
      createdAssetNumericId = r.id;
      // มีผู้รับ → ผูกอุปกรณ์กับพนักงานทันที (บันทึก movement ให้ครบ)
      if (input.employeeId) {
        const ir = await issueAsset({
          assetId: r.id, toEmployeeId: input.employeeId,
          toDepartmentId: input.departmentId ?? req.departmentId ?? null,
          documentNo: req.poNumber, note: `เบิกตามคำขอ ${req.requestNo}`,
        });
        if (!ir.ok) return { success: false, error: ir.error ?? "ผูกผู้ใช้งานไม่สำเร็จ" };
      }
    } else {
      const stockItemId = input.stockItemId ?? item.stockItemId ?? item.createdStockItemId ?? null;
      if (!stockItemId) return { success: false, error: "ต้องเลือกรายการคลังที่จะจ่าย" };
      usedStockItemId = stockItemId;

      if (input.receiveQty && input.receiveQty > 0) {
        const rr = await receiveStock({ stockItemId, quantity: input.receiveQty, note: `รับเข้าก่อนจ่ายตามคำขอ ${req.requestNo}` });
        if (!rr.ok) return { success: false, error: rr.error ?? "รับเข้าไม่สำเร็จ" };
      }

      if (input.mode === "internal") {
        if (!input.employeeId) return { success: false, error: "ต้องระบุผู้เบิก" };
        const oldAssetId = input.oldAssetId ?? item.oldAssetId ?? null;
        const disposition = input.oldDisposition ?? "retired";
        const useOld = oldAssetId != null && disposition !== "none";
        const r = await issueStockToInternal({
          stockItemId, employeeId: input.employeeId,
          departmentId: input.departmentId ?? req.departmentId ?? null,
          siteId: input.siteId ?? null,
          approverName: input.approverName ?? null,
          documentNo: req.poNumber,
          note: input.note ?? `เบิกตามคำขอ ${req.requestNo} รายการ #${item.lineNo}`,
          serialNo: input.serialNo ?? null,
          vendorName: input.vendorName ?? null,
          warrantyEnd: input.warrantyEnd ?? null,
          pieces: input.pieces && input.pieces.length > 0 ? input.pieces : undefined,
          returnedOldAssetId: useOld ? oldAssetId : null,
          returnedOldNote: useOld ? `แทนที่ตามคำร้อง ${req.requestNo}` : null,
          returnedOldDisposition: disposition === "lost" ? "lost" : "retired",
        });
        if (!r.ok || !r.createdAssetId) return { success: false, error: r.error ?? "เบิกจ่ายไม่สำเร็จ" };
        createdAssetIdStr = r.createdAssetId;
        const asset = await prisma.asset.findUnique({ where: { assetId: r.createdAssetId }, select: { id: true } });
        createdAssetNumericId = asset?.id ?? null;
      } else if (input.mode === "customer") {
        if (!input.recipientOrg?.trim()) return { success: false, error: "ต้องระบุชื่อบริษัท/ลูกค้าที่รับ" };
        const r = await issueStockToCustomer({
          stockItemId, quantity: item.quantity,
          recipientOrg: input.recipientOrg.trim(),
          dataCategory: input.dataCategory ?? null,
          employeeId: input.employeeId ?? null,
          departmentId: input.departmentId ?? req.departmentId ?? null,
          approverName: input.approverName ?? null,
          documentNo: req.poNumber,
          note: input.note ?? `ส่งมอบตามคำขอ ${req.requestNo} รายการ #${item.lineNo}`,
        });
        if (!r.ok) return { success: false, error: r.error ?? "ส่งมอบไม่สำเร็จ" };
      } else {
        const r = await issueStock({
          stockItemId, quantity: item.quantity,
          employeeId: input.employeeId ?? null,
          departmentId: input.departmentId ?? req.departmentId ?? null,
          documentNo: req.poNumber,
          note: input.note ?? `เบิกตามคำขอ ${req.requestNo} รายการ #${item.lineNo}`,
        });
        if (!r.ok) return { success: false, error: r.error ?? "เบิกไม่สำเร็จ" };
      }
    }

    await prisma.procurementRequestItem.update({
      where: { id: itemId },
      data: {
        status: "issued",
        issueMode: input.mode,
        createdStockItemId: usedStockItemId,
        createdAssetId: createdAssetNumericId,
        issuedAt: new Date(),
        issuedByEmail: op.email ?? null,
      },
    });
    await auditReq(req.id, "update", `จ่ายรายการ #${item.lineNo} (${item.itemDescription} ×${item.quantity}) · ${input.mode}${createdAssetIdStr ? ` → ${createdAssetIdStr}` : ""}`, op.email);
    await applyRollup(req.id);
    revalidate();
    return { success: true, createdAssetId: createdAssetIdStr };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
```

- [ ] **Step 3: แทน `receiveToStock` ด้วยรุ่นระดับรายการ**

ลบ `receiveToStock` เดิมทั้งก้อน แล้วใส่แทน:

```ts
/** รับของเข้าคลังตามรายการ — แต่ละรายการผูกคลังคนละตัว จึงต้องทำระดับรายการ */
export async function receiveItemToStock(itemId: number, input: {
  stockItemId?: number | null;
  newItemName?: string | null;
  categoryId?: number | null;
  documentNo?: string | null;
  note?: string | null;
}): Promise<ActionResult & { stockItemId?: number }> {
  try {
    const op = await requireCap("procurement:write");
    const item = await prisma.procurementRequestItem.findUnique({
      where: { id: itemId },
      include: { request: { select: { id: true, requestNo: true, status: true, poNumber: true } } },
    });
    if (!item) return { success: false, error: "ไม่พบรายการ" };
    if (item.status === "issued" || item.status === "cancelled") return { success: false, error: "รายการนี้ปิดแล้ว" };

    let stockItemId = input.stockItemId ?? item.stockItemId ?? null;
    if (stockItemId) {
      const r = await receiveStock({ stockItemId, quantity: item.quantity, documentNo: input.documentNo ?? item.request.poNumber, note: input.note ?? null });
      if (!r.ok) return { success: false, error: r.error };
    } else {
      const r = await createStockItem({
        name: input.newItemName?.trim() || item.itemDescription,
        categoryId: input.categoryId ?? item.categoryId ?? null,
        initialQty: item.quantity,
        canConvertToAsset: true,
      });
      if (!r.ok || !r.id) return { success: false, error: r.error ?? "สร้างรายการคลังไม่สำเร็จ" };
      stockItemId = r.id;
    }

    await prisma.procurementRequestItem.update({
      where: { id: itemId },
      data: { createdStockItemId: stockItemId, status: "pending" },
    });
    await auditReq(item.request.id, "update", `รับเข้าคลังรายการ #${item.lineNo} ${item.quantity} หน่วย (stock #${stockItemId})`, op.email);
    revalidate();
    return { success: true, stockItemId: stockItemId ?? undefined };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
```

- [ ] **Step 4: ตรวจ type**

Run: `npx tsc --noEmit`
Expected: error ที่เหลือมีเฉพาะฝั่ง UI (`procurement-inbox.tsx`, `page.tsx`) ที่ยังเรียกของเก่า — จะแก้ใน Task 6–9

- [ ] **Step 5: Commit**

```bash
git add src/lib/actions/procurement-requests.ts
git commit -m "feat: issueRequestItem with 4 issue paths + per-item stock receiving"
```

---

### Task 5: แยก `IssueStockForm` ออกมาใช้ร่วมกัน

**Files:**
- Create: `src/components/stock/issue-stock-form.tsx`
- Modify: `src/components/stock/stock-row-actions.tsx`

**Interfaces:**
- Produces:
  - `type IssueFormValue = { mode: "internal" | "customer"; employeeId: number | null; departmentId: number | null; siteId: number | null; approverName: string; serialNo: string; recipientOrg: string; dataCategory: string; documentNo: string; note: string; receiveQty: string; extras: IssueExtrasValue }`
  - `EMPTY_ISSUE_FORM: IssueFormValue`
  - `<IssueStockForm value onChange departments sites employees? onHand unit allowCustomer showReceiveQty />` — เรนเดอร์เฉพาะฟอร์ม ไม่มีปุ่มยืนยัน ไม่เรียก action
  - `validateIssueForm(v: IssueFormValue): string | null`

- [ ] **Step 1: สร้าง `issue-stock-form.tsx`**

ย้ายมาร์กอัปของ dialog "เบิกของออกจากคลัง" (บรรทัด ~95–247 ของ `stock-row-actions.tsx`) มาเป็น component ใหม่ โดย:
- ยกเลิกการถือ state ภายใน — รับ `value` + `onChange` แทน (controlled)
- ตัดปุ่ม `DialogFooter` และการเรียก `issueStockToCustomer` / `issueStockToInternal` ออกทั้งหมด
- เพิ่มช่อง "รับเข้าก่อนจ่าย" ใต้ยอดคงเหลือ แสดงเมื่อ `showReceiveQty && onHand < 1`:

```tsx
      {showReceiveQty && onHand <= 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
          <p className="font-medium text-amber-600 dark:text-amber-400">คงเหลือ {onHand} {unit} — ไม่พอจ่าย</p>
          <label className="mt-2 flex items-center gap-2">
            รับเข้าก่อน
            <Input value={value.receiveQty} onChange={(e) => onChange({ ...value, receiveQty: e.target.value })}
              inputMode="numeric" className="h-8 w-24" aria-label="จำนวนที่รับเข้าก่อนจ่าย" />
            {unit}
          </label>
        </div>
      )}
```

เพิ่ม validate:

```tsx
export function validateIssueForm(v: IssueFormValue): string | null {
  if (v.mode === "customer" && !v.recipientOrg.trim()) return "ต้องระบุชื่อบริษัท/ลูกค้าที่รับ";
  if (v.mode === "internal" && !v.employeeId) return "ต้องระบุผู้เบิก";
  return null;
}
```

- [ ] **Step 2: ให้ `stock-row-actions.tsx` ใช้ component ใหม่**

ใน `stock-row-actions.tsx`:
- ลบ state ย่อยของฟอร์มเบิก (`issueMode`, `emp`, `deptId`, `recipientOrg`, `dataCategory`, `approverName`, `siteId`, `extras`, `serialNo`) แล้วเหลือตัวเดียว:

```tsx
  const [issueForm, setIssueForm] = useState<IssueFormValue>(EMPTY_ISSUE_FORM);
```

- แทนที่เนื้อใน `<DialogContent>` ของ dialog `issue` ด้วย:

```tsx
          <IssueStockForm value={issueForm} onChange={setIssueForm} departments={departments} sites={sites}
            onHand={onHand} unit={unit} allowCustomer={canConvertToAsset} showReceiveQty />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(null)}>ยกเลิก</Button>
            <Button disabled={pending} onClick={() => {
              const bad = validateIssueForm(issueForm);
              if (bad) { toast.error(bad); return; }
              const qty = Number(issueForm.receiveQty) || 0;
              if (issueForm.mode === "customer") {
                run(() => issueStockToCustomer({
                  stockItemId, quantity: Number(qty || 1),
                  recipientOrg: issueForm.recipientOrg, dataCategory: issueForm.dataCategory || null,
                  employeeId: issueForm.employeeId, departmentId: issueForm.departmentId,
                  approverName: issueForm.approverName || null,
                  documentNo: issueForm.documentNo || null, note: issueForm.note || null,
                }), "เบิกให้ลูกค้าแล้ว");
              } else {
                run(() => issueStockToInternal({
                  stockItemId, employeeId: issueForm.employeeId!,
                  departmentId: issueForm.departmentId, siteId: issueForm.siteId,
                  approverName: issueForm.approverName || null,
                  documentNo: issueForm.documentNo || null, note: issueForm.note || null,
                  serialNo: issueForm.serialNo || null,
                  pieces: issueForm.extras.pieces.length > 0 ? issueForm.extras.pieces : undefined,
                }), "เบิกใช้ในองค์กรแล้ว");
              }
            }}>ยืนยันเบิก</Button>
          </DialogFooter>
```

- [ ] **Step 3: ตรวจ type + lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: ไม่มี error ในสองไฟล์นี้

- [ ] **Step 4: ตรวจด้วยตา**

เปิด `http://localhost:3000/stock` กด "เบิก" ที่รายการหนึ่ง
Expected: ฟอร์มหน้าตาเหมือนเดิมทุกอย่าง · สลับ ใช้ในองค์กร ↔ ให้ลูกค้า ได้ · ของที่คงเหลือ 0 มีกล่อง "รับเข้าก่อนจ่าย" โผล่ · เบิกจริงได้ทั้งสองโหมด

- [ ] **Step 5: Commit**

```bash
git add src/components/stock/issue-stock-form.tsx src/components/stock/stock-row-actions.tsx
git commit -m "refactor: extract shared IssueStockForm from stock row actions"
```

---

### Task 6: Dialog จ่ายรายการ (4 ทาง + ฟอร์มสร้างอุปกรณ์สั้น)

**Files:**
- Create: `src/app/(main)/procurement/issue-item-dialog.tsx`

**Interfaces:**
- Consumes: `IssueStockForm` (Task 5), `issueRequestItem` (Task 4), `ISSUE_MODE_TH` / `suggestIssueMode` (Task 2), `nextAssetId` / `getAssetFieldOptions` จาก `@/lib/actions/assets`
- Produces: `<IssueItemDialog item stockPick departments sites categories vendorNames onClose onDone />`
  โดย `item: { id: number; lineNo: number; itemDescription: string; quantity: number; stockItemId: number | null; categoryId: number | null; categoryCode: string | null }`

- [ ] **Step 1: สร้าง dialog**

โครงหลัก (ส่วนที่ต้องมีครบ):

```tsx
"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { Combobox } from "@/components/ui/combobox";
import { IssueStockForm, EMPTY_ISSUE_FORM, validateIssueForm, type IssueFormValue } from "@/components/stock/issue-stock-form";
import { issueRequestItem } from "@/lib/actions/procurement-requests";
import { nextAssetId } from "@/lib/actions/assets";
import { ISSUE_MODE_TH, suggestIssueMode, type IssueMode } from "@/lib/procurement";
import { cn } from "@/lib/utils";

const MODES: IssueMode[] = ["internal", "customer", "consumable", "direct_asset"];
```

พฤติกรรมที่ต้องได้:

1. **เลือกโหมดตั้งต้นอัตโนมัติ** — เมื่อเปิด dialog เรียก `suggestIssueMode({ stockItemId: item.stockItemId }, stock)` โดย `stock` คือรายการใน `stockPick` ที่ id ตรงกับ `item.stockItemId` (ถ้าไม่เจอ = `null`)
2. **หัว dialog แสดงบรรทัดเดียว** ว่าจะจ่ายแบบไหน + ปุ่ม "เปลี่ยน":

```tsx
        <div className="flex items-center gap-2 rounded-xl border border-border bg-card/50 px-3 py-2">
          <span className="text-2xs text-muted-foreground">วิธีจ่าย</span>
          <span className="text-xs font-medium text-foreground">{ISSUE_MODE_TH[mode].label}</span>
          <button type="button" onClick={() => setPickerOpen((v) => !v)} aria-expanded={pickerOpen}
            className="ml-auto text-2xs text-primary hover:underline">
            {pickerOpen ? "ปิด" : "เปลี่ยน"}
          </button>
        </div>

        {pickerOpen && (
          <div className="space-y-1.5" role="radiogroup" aria-label="วิธีจ่าย">
            {MODES.map((m) => {
              const suggested = m === suggestion;
              return (
                <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => { setMode(m); setPickerOpen(false); }}
                  className={cn("w-full rounded-xl border p-2.5 text-left transition-colors",
                    mode === m ? "border-primary/45 bg-primary/10" : "border-border hover:border-primary/30",
                    !suggested && mode !== m && "opacity-60")}>
                  <p className="text-xs font-medium text-foreground">{ISSUE_MODE_TH[m].label}{suggested && <span className="ml-1.5 text-2xs text-primary">แนะนำ</span>}</p>
                  <p className="text-2xs text-muted-foreground">{ISSUE_MODE_TH[m].hint}</p>
                  {!suggested && reasonNotSuggested(m) && <p className="mt-0.5 text-2xs text-amber-600 dark:text-amber-400">{reasonNotSuggested(m)}</p>}
                </button>
              );
            })}
          </div>
        )}
```

โดย `reasonNotSuggested` อธิบายว่าทำไมไม่แนะนำ:

```tsx
  const reasonNotSuggested = (m: IssueMode): string | null => {
    if (m === "internal" && stock && !stock.canConvertToAsset) return "ของนี้ไม่ได้ตั้งค่าให้ออกเลขครุภัณฑ์";
    if ((m === "internal" || m === "customer" || m === "consumable") && item.stockItemId == null) return "รายการนี้ไม่ได้ผูกกับคลัง";
    if (m === "direct_asset" && item.stockItemId != null) return "รายการนี้ผูกกับคลังอยู่ — ปกติจ่ายจากคลัง";
    return null;
  };
```

3. **โหมด internal / customer** → เรนเดอร์ `<IssueStockForm>` โดยล็อก `mode` ให้ตรงกับที่เลือก
4. **โหมด consumable** → แสดงแค่ยอดคงเหลือ + ช่องหมายเหตุ
5. **โหมด direct_asset** → ฟอร์มสั้น:

```tsx
          <div className="grid grid-cols-2 gap-3">
            <Field id="cat" label="หมวดอุปกรณ์" required>
              <Select value={catCode} onChange={(e) => setCatCode(e.target.value)}>
                {categories.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.nameTh}</option>)}
              </Select>
            </Field>
            <Field id="aid" label="เลขครุภัณฑ์" required hint="เติมเลขถัดไปของหมวดให้อัตโนมัติ">
              <Input value={assetId} onChange={(e) => setAssetId(e.target.value)} className="font-mono" />
            </Field>
            <Field id="brand" label="ยี่ห้อ"><Combobox value={brand} onChange={setBrand} options={opts.brands} /></Field>
            <Field id="series" label="รุ่น"><Input value={series} onChange={(e) => setSeries(e.target.value)} /></Field>
            <Field id="sn" label="S/N"><Input value={serialNo} onChange={(e) => setSerialNo(e.target.value)} className="font-mono" /></Field>
            <Field id="war" label="วันหมดประกัน"><DatePicker value={warrantyEnd} onChange={setWarrantyEnd} /></Field>
            <Field id="price" label="ราคา"><Input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" /></Field>
            <Field id="vendor" label="ผู้ขาย"><Combobox value={vendor} onChange={setVendor} options={vendorNames} /></Field>
          </div>
          <Field id="emp" label="ผู้ใช้งาน" hint="เว้นว่างได้ — อุปกรณ์จะเป็นสถานะสำรอง">
            <EmployeeCombobox value={emp} onChange={setEmp} />
          </Field>
```

6. **เลขครุภัณฑ์เติมอัตโนมัติและคำนวณใหม่เมื่อเปลี่ยนหมวด**:

```tsx
  useEffect(() => {
    if (mode !== "direct_asset" || !catCode) return;
    let active = true;
    nextAssetId(catCode).then((id) => { if (active && id) setAssetId(id); });
    return () => { active = false; };
  }, [mode, catCode]);
```

7. **ปุ่มยืนยัน** เรียก `issueRequestItem(item.id, {...})` ตามโหมด แล้ว:

```tsx
              const r = await issueRequestItem(item.id, payload);
              if (!r.success) { toast.error(r.error ?? "จ่ายไม่สำเร็จ"); return; }
              if (r.createdAssetId) {
                toast.success(`สร้าง ${r.createdAssetId} แล้ว`, {
                  action: { label: "กรอกสเปคเพิ่ม", onClick: () => window.open(`/assets/item/${r.createdAssetId}`, "_blank") },
                });
              } else {
                toast.success("จ่ายรายการแล้ว");
              }
              onDone();   // ปิด dialog แต่ยังอยู่หน้าคำขอ เพื่อจ่ายรายการถัดไปต่อได้
```

- [ ] **Step 2: ตรวจ type + lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: ไม่มี error ในไฟล์นี้

- [ ] **Step 3: Commit**

```bash
git add "src/app/(main)/procurement/issue-item-dialog.tsx"
git commit -m "feat: issue-item dialog with 4 issue paths and short direct-asset form"
```

---

### Task 7: แผงรายการในใบ + ตัวแก้รายการซ้ำได้

**Files:**
- Create: `src/app/(main)/procurement/request-items-panel.tsx`
- Create: `src/app/(main)/procurement/item-rows-editor.tsx`

**Interfaces:**
- Produces:
  - `<RequestItemsPanel items requestClosed onIssue onCancelItem onAwaitStock />`
  - `<ItemRowsEditor value onChange stockPick categories showCategory maxRows />` โดย
    `value: ProcItemDraft[]`, `ProcItemDraft = { key: string; pick: PickValue; quantity: string; requestKind: "new" | "replace_broken" | "replace_lost"; categoryId: string; oldAsset: OldAssetHit | null }`
  - `BLANK_ITEM_ROW: () => ProcItemDraft`

- [ ] **Step 1: สร้าง `request-items-panel.tsx`**

แสดงรายการทั้งหมดในใบ พร้อมสถานะรายชิ้นและปุ่มตามสถานะ:

```tsx
{items.map((it) => (
  <div key={it.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-border px-3 py-2">
    <span className="text-2xs text-muted-foreground">#{it.lineNo}</span>
    <span className="text-xs font-medium text-foreground">{it.itemDescription}</span>
    <span className="text-2xs text-muted-foreground">× {it.quantity}</span>
    <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", ITEM_CLASS[it.status])}>{PROC_ITEM_TH[it.status]}</span>
    {it.createdAssetLabel && (
      <a href={`/assets/item/${it.createdAssetLabel}`} className="font-mono text-2xs text-primary hover:underline">{it.createdAssetLabel}</a>
    )}
    {it.status !== "issued" && it.status !== "cancelled" && !requestClosed && (
      <div className="ml-auto flex items-center gap-1.5">
        <Button size="sm" onClick={() => onIssue(it)}>จ่าย</Button>
        <Button size="sm" variant="ghost" onClick={() => onAwaitStock(it)}>รอของเข้า</Button>
        <Button size="sm" variant="ghost" onClick={() => onCancelItem(it)}>ตัดออก</Button>
      </div>
    )}
  </div>
))}
```

`ITEM_CLASS` ใช้โทนเดียวกับ `STATUS_CLASS` ที่มีอยู่ใน `procurement-inbox.tsx`:

```tsx
const ITEM_CLASS: Record<ItemStatus, string> = {
  pending:        "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  awaiting_stock: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  issued:         "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  cancelled:      "bg-muted text-muted-foreground",
};
```

- [ ] **Step 2: สร้าง `item-rows-editor.tsx`**

แถวซ้ำได้ ใช้ `StockItemPicker` เดิมต่อแถว:

```tsx
{value.map((row, i) => (
  <div key={row.key} className="grid grid-cols-[1fr_5rem_9rem_auto] items-end gap-2">
    <Field id={`item-${i}`} label={i === 0 ? "อุปกรณ์ที่ต้องการ" : ""} required>
      <StockItemPicker value={row.pick} onChange={(v) => patch(i, { pick: v })} options={stockPick} />
    </Field>
    <Field id={`qty-${i}`} label={i === 0 ? "จำนวน" : ""}>
      <Input value={row.quantity} onChange={(e) => patch(i, { quantity: e.target.value })} inputMode="numeric" />
    </Field>
    <Field id={`kind-${i}`} label={i === 0 ? "ประเภท" : ""}>
      <Select value={row.requestKind} onChange={(e) => patch(i, { requestKind: e.target.value as ProcItemDraft["requestKind"] })}>
        <option value="new">เบิกใหม่</option>
        <option value="replace_broken">ทดแทนของเสีย</option>
        <option value="replace_lost">ทดแทนของหาย</option>
      </Select>
    </Field>
    <Button type="button" variant="ghost" size="icon" aria-label={`ลบรายการที่ ${i + 1}`}
      disabled={value.length === 1} onClick={() => remove(i)}><Trash2 className="h-4 w-4" /></Button>

    {row.requestKind !== "new" && (
      <div className="col-span-4">
        <Field id={`old-${i}`} label="อุปกรณ์เดิมที่จะถูกแทน" hint="เว้นว่างได้ — IT เลือกตอนจ่ายได้">
          <OldAssetPicker value={row.oldAsset} onChange={(v) => patch(i, { oldAsset: v })} />
        </Field>
      </div>
    )}
  </div>
))}

<Button type="button" variant="ghost" onClick={add} disabled={value.length >= maxRows}>
  <Plus className="h-4 w-4" /> เพิ่มรายการ{maxRows > 1 ? " (ขอหลายอย่างในใบเดียวได้)" : ""}
</Button>
```

`showCategory` = true (ฝั่ง IT) จึงเพิ่มคอลัมน์ `หมวด` เข้าไปใน grid; ฝั่งพนักงานส่ง `showCategory={false}`
`OldAssetPicker` = ตัวค้นหาอุปกรณ์เดิมที่มีอยู่แล้วใน `procurement-inbox.tsx` — ย้ายมาไว้ไฟล์นี้แล้ว export ออกไปให้ inbox ใช้ต่อ

- [ ] **Step 3: ตรวจ type + lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: ไม่มี error ในสองไฟล์นี้

- [ ] **Step 4: Commit**

```bash
git add "src/app/(main)/procurement/request-items-panel.tsx" "src/app/(main)/procurement/item-rows-editor.tsx"
git commit -m "feat: per-item panel + repeatable item rows editor"
```

---

### Task 8: query + หน้า inbox + บอร์ด

**Files:**
- Modify: `src/app/(main)/procurement/page.tsx`
- Modify: `src/app/(main)/procurement/procurement-inbox.tsx`
- Modify: `src/app/(main)/procurement/procurement-board.tsx`

**Interfaces:**
- Produces: `ProcRow` มีฟิลด์ใหม่ `items: ProcItemRow[]` แทน `itemDescription` / `quantity` / `stockItemId` / `categoryId` / `categoryLabel` / `oldAsset` เดิม
  โดย `ProcItemRow = { id: number; lineNo: number; itemDescription: string; quantity: number; stockItemId: number | null; categoryId: number | null; categoryCode: string | null; categoryLabel: string | null; status: ItemStatus; issueMode: string | null; createdAssetLabel: string | null; oldAssetLabel: string | null }`

- [ ] **Step 1: แก้ query ใน `page.tsx`**

เปลี่ยน `include` ของ `procurementRequest.findMany`:

```ts
      include: {
        department: { select: { name: true } },
        items: {
          orderBy: { lineNo: "asc" },
          include: { category: { select: { code: true, nameTh: true } } },
        },
      },
```

เปลี่ยนการ batch-fetch asset ให้ดึงจาก **รายการ** แทนจากใบ:

```ts
  // เลข asset ที่จ่ายไปแล้ว + อุปกรณ์เดิมที่ถูกแทน — อยู่ที่ระดับรายการแล้ว
  const assetIds = [
    ...requests.flatMap((r) => r.items.map((i) => i.createdAssetId)),
    ...requests.flatMap((r) => r.items.map((i) => i.oldAssetId)),
  ].filter((x): x is number => x != null);
  const assets = assetIds.length
    ? await prisma.asset.findMany({ where: { id: { in: assetIds } }, select: { id: true, assetId: true, deviceName: true, serialNo: true, warrantyEnd: true, warrantyAdvice: true, vendor: { select: { name: true } } } })
    : [];
  const assetById = new Map(assets.map((a) => [a.id, a]));
```

ใน `rows.map` ลบฟิลด์ `itemDescription` / `quantity` / `categoryId` / `categoryLabel` / `stockItemId` / `oldAsset` ออก แล้วเพิ่ม:

```ts
    items: r.items.map((i) => ({
      id: i.id, lineNo: i.lineNo,
      itemDescription: i.itemDescription, quantity: i.quantity,
      stockItemId: i.stockItemId, categoryId: i.categoryId,
      categoryCode: i.category?.code ?? null,
      categoryLabel: i.category ? `${i.category.code} · ${i.category.nameTh}` : null,
      status: i.status, issueMode: i.issueMode,
      createdAssetLabel: i.createdAssetId ? assetById.get(i.createdAssetId)?.assetId ?? null : null,
      oldAssetLabel: i.oldAssetId ? assetById.get(i.oldAssetId)?.assetId ?? null : null,
    })),
```

- [ ] **Step 2: แก้ `procurement-inbox.tsx`**

- แก้ type `ProcRow` ตาม Interfaces ข้างบน
- แก้ตัวกรองค้นหาให้ค้นทุกรายการ:

```ts
    if (q && ![r.requestNo, r.reporterName, r.departmentName, ...r.items.map((i) => i.itemDescription)].some((s) => (s ?? "").toLowerCase().includes(q))) return false;
```

- แทนที่ทุกจุดที่แสดง `{r.itemDescription} × {r.quantity}` ด้วยชิปแรก + `+N` และความคืบหน้า:

```tsx
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-foreground">{r.items[0]?.itemDescription ?? "—"} <span className="text-muted-foreground">× {r.items[0]?.quantity ?? 0}</span></span>
                    {r.items.length > 1 && <span className="text-2xs text-muted-foreground">+{r.items.length - 1}</span>}
                    {(() => { const p = issuedProgress(r.items); return p.total > 1 ? <span className="text-2xs text-emerald-600 dark:text-emerald-400">จ่ายแล้ว {p.done}/{p.total}</span> : null; })()}
                  </div>
```

- แทน dialog สร้างคำขอเดิม: เปลี่ยน state `cItem` / `cQty` / `cKind` / `cOldAsset` เป็น `cItems: ProcItemDraft[]` แล้วเรนเดอร์ `<ItemRowsEditor value={cItems} onChange={setCItems} stockPick={stockPick} categories={categories} showCategory maxRows={20} />` และส่งเข้า `createProcurementRequest({ …, items: cItems.map(toInput) })`
- แทน dialog "จ่าย" เดิมด้วย `<RequestItemsPanel>` ในหน้ารายละเอียด + `<IssueItemDialog>` ที่เปิดจากปุ่ม "จ่าย" ของแต่ละรายการ
- ลบการเรียก `issueFromRequest` / `receiveToStock` ที่ไม่มีแล้วออกให้หมด (ใช้ `receiveItemToStock` แทนในปุ่มรับเข้า)

- [ ] **Step 3: แก้ `procurement-board.tsx`**

แทนบรรทัด 145:

```tsx
        {r.items[0]?.itemDescription ?? "—"} <span className="text-muted-foreground">× {r.items[0]?.quantity ?? 0}</span>
        {r.items.length > 1 && <span className="ml-1 text-2xs text-muted-foreground">+{r.items.length - 1}</span>}
```

- [ ] **Step 4: ตรวจ type + lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: ไม่มี error เหลือในโฟลเดอร์ `procurement`

- [ ] **Step 5: ตรวจด้วยตา**

เปิด `http://localhost:3000/procurement`
Expected: ใบเก่าทุกใบยังแสดงของครบ (ชิปเดียว) · สร้างคำขอใหม่ที่มี 3 รายการได้ · เปิดใบเห็นรายการทั้ง 3 พร้อมสถานะ · จ่ายทีละรายการได้ · จ่ายครบแล้วใบปิดเป็น "จ่ายแล้ว" อัตโนมัติ · บอร์ด kanban ยังทำงานเหมือนเดิม

- [ ] **Step 6: Commit**

```bash
git add "src/app/(main)/procurement"
git commit -m "feat: procurement inbox and board read items from child table"
```

---

### Task 9: ฟอร์มพนักงาน + API + Discord

**Files:**
- Modify: `src/app/procurement-request/procurement-request-form.tsx`
- Modify: `src/app/api/procurement-request/route.ts`

**Interfaces:**
- Consumes: `ItemRowsEditor` (Task 7), `validateItems` (Task 2)
- Produces: request body ใหม่ `{ …เดิม…, items: { itemDescription: string; stockItemId?: number | null; quantity?: number; requestKind?: string }[] }`

- [ ] **Step 1: แก้ API route**

แก้ type ของ body — ลบ `itemDescription` / `quantity` / `stockItemId` / `requestKind` เดี่ยว แล้วเพิ่ม:

```ts
  items?: { itemDescription?: string; stockItemId?: number | null; quantity?: number; requestKind?: string }[];
```

แทน validation เดิมของรายการ:

```ts
    const items = (body.items ?? []).map((i) => ({
      itemDescription: (i.itemDescription ?? "").trim(),
      stockItemId: i.stockItemId ?? null,
      quantity: i.quantity && i.quantity > 0 ? Math.floor(i.quantity) : 1,
      requestKind: i.requestKind && VALID_KINDS.includes(i.requestKind as (typeof VALID_KINDS)[number]) ? i.requestKind : "new",
    }));
    if (items.length > 10) errors.push("ขอได้ไม่เกิน 10 รายการต่อ 1 คำขอ");
    const itemErr = validateItems(items);
    if (itemErr) errors.push(itemErr);
```

แก้ `data` — ลบฟิลด์รายการเดี่ยวทั้งหมด แล้วเพิ่ม nested create:

```ts
      items: {
        create: items.map((i, idx) => ({
          lineNo: idx + 1,
          itemDescription: i.itemDescription,
          stockItemId: i.stockItemId,
          quantity: i.quantity,
          requestKind: i.requestKind,
        })),
      },
```

(ลบ `...(body.stockItemId ? { stockItem: { connect: … } } : {})` ออกด้วย เพราะย้ายไปที่รายการแล้ว)

แก้ข้อความ Discord:

```ts
      content: `🛒 **คำขอเบิกอุปกรณ์** ${requestNo}\n👤 ${body.reporterName!.trim()}\n${items.map((i) => `📦 ${i.itemDescription} × ${i.quantity}`).join("\n")}\n⚡ ${priority}${body.reason?.trim() ? `\n📝 ${body.reason.trim().slice(0, 300)}` : ""}`,
```

- [ ] **Step 2: แก้ฟอร์มพนักงาน**

แทน state `item` / `qty` / `kind` เดี่ยว ด้วย `items: ProcItemDraft[]` (เริ่มต้น 1 แถว) แล้วเรนเดอร์:

```tsx
      <ItemRowsEditor value={items} onChange={setItems} stockPick={stockPick} showCategory={false} maxRows={10} />
```

แก้ validate ก่อนส่ง — แทนบรรทัด `if (!(item.stockItemId != null || item.custom)) …`:

```tsx
    const itemErr = validateItems(items.map((r) => ({ itemDescription: r.pick.itemDescription, quantity: Number(r.quantity) || 0 })));
    if (itemErr) next.items = itemErr;
```

แก้ payload ที่ส่งไป API ให้ส่ง `items` แทนฟิลด์เดี่ยว

- [ ] **Step 3: ตรวจ type + lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: ไม่มี error

- [ ] **Step 4: ตรวจด้วยตา**

เปิด `http://localhost:3000/procurement-request` (ไม่ต้องล็อกอิน)
Expected: กด "เพิ่มรายการ" ได้ถึง 10 แถว · ส่งฟอร์มที่มี 2 รายการสำเร็จ ได้เลขคำขอ + รหัสติดตาม · เปิด `/procurement` เห็นใบใหม่พร้อม 2 รายการ · ถ้าตั้ง `DISCORD_WEBHOOK_URL` ไว้ ข้อความแจ้งเตือนลิสต์ครบทั้ง 2 รายการ

- [ ] **Step 5: Commit**

```bash
git add src/app/procurement-request src/app/api/procurement-request
git commit -m "feat: public requisition form and API accept multiple items"
```

---

### Task 10: หน้าติดตาม + รายงาน + หน้ารายการคลัง

**Files:**
- Modify: `src/components/procurement/procurement-status-view.tsx`
- Modify: `src/app/track-request/[token]/page.tsx` (ส่วนที่ query คำขอเบิก)
- Modify: `src/app/(main)/reports/page.tsx`
- Modify: `src/app/(main)/stock/[id]/page.tsx`

- [ ] **Step 1: หน้าติดตามของผู้ขอ**

แก้ type `req` — ลบ `itemDescription` / `quantity` เดี่ยว เพิ่ม `items: { lineNo: number; itemDescription: string; quantity: number; status: ItemStatus; createdAssetLabel: string | null }[]`

แทนบรรทัด `<Row label="อุปกรณ์" value={…} />` ด้วยรายการทั้งหมดพร้อมสถานะรายชิ้น:

```tsx
      <div className="space-y-1.5">
        <p className="text-2xs font-medium text-muted-foreground">อุปกรณ์ที่ขอ</p>
        {req.items.map((i) => (
          <div key={i.lineNo} className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-2.5 py-1.5">
            <span className="text-xs text-foreground">{i.itemDescription}</span>
            <span className="text-2xs text-muted-foreground">× {i.quantity}</span>
            <span className="ml-auto text-2xs text-muted-foreground">{PROC_ITEM_TH[i.status]}</span>
            {i.createdAssetLabel && <span className="font-mono text-2xs text-primary">{i.createdAssetLabel}</span>}
          </div>
        ))}
      </div>
```

แก้ query ในหน้า `[token]` ให้ `include: { items: { orderBy: { lineNo: "asc" } } }` และ batch-fetch เลข asset แบบเดียวกับ Task 8

- [ ] **Step 2: รายงาน + หน้ารายการคลัง**

ทั้งสองไฟล์อ่าน `itemDescription` จากใบ — เปลี่ยนไปอ่านจาก `items`
`stock/[id]/page.tsx` ที่ query คำขอที่ผูกกับรายการคลังนี้ ให้เปลี่ยนเงื่อนไขจาก `where: { stockItemId: id }` เป็น:

```ts
    where: { items: { some: { stockItemId: id } } },
    include: { items: { where: { stockItemId: id }, orderBy: { lineNo: "asc" } } },
```

- [ ] **Step 3: ตรวจ type + lint + เทสต์**

Run: `npx tsc --noEmit && npm run lint && npm test`
Expected: ผ่านทั้งหมด ไม่มี error เหลือทั้งโปรเจกต์

- [ ] **Step 4: ตรวจด้วยตา**

- เปิดลิงก์ติดตามของคำขอที่มี 2 รายการ → เห็นทั้ง 2 รายการพร้อมสถานะรายชิ้น
- เปิด `/reports` และหน้ารายการคลังที่เคยมีคำขอผูกอยู่ → แสดงข้อมูลได้ ไม่ error

- [ ] **Step 5: Commit**

```bash
git add src/components/procurement src/app/track-request "src/app/(main)/reports/page.tsx" "src/app/(main)/stock/[id]/page.tsx"
git commit -m "feat: tracking view, reports and stock page read procurement items"
```

---

### Task 11: ตรวจรับงาน

- [ ] **Step 1: รันชุดตรวจทั้งหมด**

Run: `npm test`
Expected: PASS ทุกไฟล์

Run: `npx tsc --noEmit`
Expected: ไม่มี output

Run: `npm run lint`
Expected: `✔ No ESLint warnings or errors`

- [ ] **Step 2: ยืนยันว่าไม่มีโค้ดไหนอ่านคอลัมน์เดิมแล้ว**

Run: `grep -rn "\.itemDescription\|\.quantity" src/ --include=*.ts --include=*.tsx | grep -v "items\." | grep -v node_modules`
Expected: ไม่มีบรรทัดที่อ่านจาก object ของ `procurementRequest` โดยตรง (ที่เหลือต้องเป็นการอ่านจากรายการหรือจากโดเมนอื่น เช่น stock)

- [ ] **Step 3: ไล่เกณฑ์ว่าเสร็จตาม spec ทีละข้อ**

1. ใบเก่าทุกใบเปิดดูได้ปกติ ข้อมูลครบ สถานะเดิม ไม่มีใบไหนกลายเป็นว่าง
2. IT สร้างคำขอ 3 รายการได้ · พนักงานกรอกฟอร์มหลายรายการได้ · Discord ลิสต์ครบ
3. จ่ายทีละรายการได้ · ใบแสดง "จ่ายแล้ว 2/3" · จ่ายครบแล้วใบปิดเป็น `issued` อัตโนมัติ
4. จ่ายได้ครบทั้ง 4 ทาง — โดยเฉพาะ **direct_asset**: เลขครุภัณฑ์เป็นเลขถัดจากล่าสุดของหมวดนั้น และเปลี่ยนหมวดแล้วเลขคำนวณใหม่
5. ตัดรายการออกได้พร้อมเหตุผล · ตัดออกครบทุกรายการ → ใบเป็น `cancelled`
6. ตั้ง "รอของเข้า" ได้ แล้วไปจ่ายรายการอื่นต่อได้
7. หน้าติดตามของผู้ขอเห็นสถานะรายชิ้นครบ
8. dialog "เบิก" หน้าคลังยังทำงานเหมือนเดิม + มี "รับเข้าก่อนจ่าย" เพิ่มมา
9. flow เดิม (ตรวจของชำรุด → รอสั่งของ → ปิด), บอร์ด kanban, รายงาน ทำงานเหมือนเดิม

- [ ] **Step 4: ตรวจ audit log**

หลังจ่าย 2 รายการในใบเดียว เปิดหน้าประวัติการแก้ไข (หรือ query `audit_logs`)
Expected: มี record ของ `procurement_request` 2 รายการ แต่ละอันระบุเลขบรรทัดและโหมด เช่น
`จ่ายรายการ #2 (Flashdrive ×1) · internal → 11041234`

- [ ] **Step 5: Commit ถ้ามีแก้เพิ่ม**

```bash
git status
git add -A
git commit -m "fix: polish multi-item procurement after verification pass"
```

- [ ] **Step 6: รวมงาน**

ใช้ skill `superpowers:finishing-a-development-branch` เพื่อเลือกวิธีรวมงาน

---

## Self-Review

**Spec coverage:**

| ข้อกำหนดใน spec | Task |
|---|---|
| ตารางลูก + enum + relation | 1 |
| backfill ครบทุกช่อง + คอลัมน์เดิม nullable ไม่ลบ | 1 |
| `rollupRequestStatus` + ปิดใบอัตโนมัติ | 2, 3 |
| `suggestIssueMode` | 2, 6 |
| `createProcurementRequest` รับ items[] | 3 |
| add / update / cancel / awaiting_stock item | 3 |
| `issueRequestItem` 4 ทาง | 4 |
| `receiveItemToStock` | 4 |
| ห้ามแตะ 6 action ของ flow เดิม | Global Constraints |
| ยุบ dialog เบิกเป็น `IssueStockForm` | 5 |
| dialog จ่าย + "เปลี่ยนวิธีจ่าย" + เหตุผลที่ไม่แนะนำ | 6 |
| ฟอร์มสร้างอุปกรณ์สั้น + เลขถัดไปตามหมวด + คำนวณใหม่เมื่อเปลี่ยนหมวด | 6 |
| toast + ลิงก์ "กรอกสเปคเพิ่ม" โดยไม่ออกจากหน้า | 6 |
| ฟอร์มหลายรายการ IT | 7, 8 |
| ฟอร์มหลายรายการพนักงาน (จำกัด 10, ไม่มีช่องหมวด) | 7, 9 |
| API + Discord ลิสต์ทุกรายการ | 9 |
| inbox / board / ค้นหาทุกรายการ | 8 |
| หน้าติดตาม / รายงาน / หน้าคลัง | 10 |
| unit tests | 2 |
| เกณฑ์ว่าเสร็จ 10 ข้อ | 11 |

ครบทุกข้อ

**Placeholder scan:** ไม่มี TBD/TODO · ทุก step ที่แก้โค้ดมีโค้ดจริง · ไม่มี "เหมือน Task N"

**Type consistency:** `ItemStatus` / `IssueMode` (Task 2) ใช้ตรงกันใน 3–10 · `ProcItemInput` (Task 3) ใช้ใน 7–9 · `IssueItemInput` (Task 4) ตรงกับ payload ที่ Task 6 ส่ง · `IssueFormValue` (Task 5) ใช้ใน 5 และ 6 · `ProcItemDraft` (Task 7) ใช้ใน 8 และ 9 · `ProcItemRow` (Task 8) ใช้ใน 8 และ 10 · `applyRollup` นิยามใน Task 3 และถูกเรียกใน Task 4
