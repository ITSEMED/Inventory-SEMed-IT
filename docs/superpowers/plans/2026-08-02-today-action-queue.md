# `/today` — Action Queue Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เพิ่ม inline action ให้ `/today` ทำงานได้จริงในหน้าเดียว — มอบหมายเจ้าของเครื่องที่ไม่มีผู้ถือครอง,
รับเข้าสต๊อกด่วน, และเน้นใบแจ้งซ่อมที่ค้างรับเข้านานผิดปกติ

**Architecture:** ขยาย `Alerts` type ใน `src/lib/alerts.ts` เฉพาะ 4 field ที่ต้องใช้ข้อมูลเพิ่ม (เป็น
supertype ของ `AlertItem` เดิม จึงไม่กระทบ 4 หน้าที่ใช้ `Alerts` ร่วมกันอยู่แล้ว) เพิ่มคอมโพเนนต์แถว inline
action 2 ตัวใหม่ใน `src/components/today/` แล้วต่อเข้า `TodayCard` ที่มีอยู่แล้วแบบแยกเงื่อนไขตาม key

**Tech Stack:** Next.js 15 (App Router) · React 19 · Prisma · TypeScript · `node:test`

## Global Constraints

- **ห้ามรัน `npm run build` ขณะ `next dev` ทำงานอยู่**
- ข้อความ UI ทั้งหมดเป็นภาษาไทย
- ไม่มีการแตะ schema/migration ในแผนนี้ — ฟิลด์ทั้งหมดที่ใช้มีอยู่แล้วในฐานข้อมูล
- `git commit` ทุก task ลงท้ายด้วย `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>`
- ตรวจ type: `npx tsc --noEmit` — มี error เดิม 1 จุดที่ไม่เกี่ยวข้อง (`src/lib/agent-computers/limits.test.ts`)
- **ห้ามแก้ `Alerts` field อื่นนอกจาก `noOwner`/`outOfStock`/`lowStock`/`pendingRequests`** — field ที่เหลือ
  (`warranty`, `upsBattery`, `sim`, ฯลฯ) ต้องเป็น `AlertItem[]` เหมือนเดิมทุกประการ เพราะ `alert-bell.tsx`,
  `/alerts`, `/dashboard`, `/api/cron/notify` ยังใช้ type เดิมอยู่
- **เกณฑ์ค้างนาน:** `ageDays > 2` (ยืนยันแล้ว ไม่ใช่ `>= 2`)

---

## File Structure

| ไฟล์ | หน้าที่ | Task |
|---|---|---|
| `src/lib/utils/pending-request-age.ts` (ใหม่) | pure function คำนวณวันค้าง + เกณฑ์ | 1 |
| `src/lib/alerts.ts` | เพิ่ม 3 type ใหม่, แก้ 4 field ของ `Alerts`, แก้ 4 จุด mapping | 1 |
| `src/lib/actions/assets.ts` | เพิ่ม `revalidateTag("dashboard-alerts")` ใน `issueAsset` | 1 |
| `src/lib/actions/stock.ts` | เพิ่ม `revalidateTag("dashboard-alerts")` ใน `moveStock` | 1 |
| `src/components/today/assign-owner-row.tsx` (ใหม่) | แถวมอบหมายเจ้าของด่วน | 2 |
| `src/components/today/quick-receive-stock-row.tsx` (ใหม่) | แถวรับเข้าสต๊อกด่วน | 3 |
| `src/components/today/today-board.tsx` | ต่อ 2 คอมโพเนนต์ใหม่, เพิ่ม aging highlight | 2, 3, 4 |

---

## Task 1: ฐานข้อมูล — types, ageDays, แก้ cache ไม่ invalidate

**Files:**
- Create: `src/lib/utils/pending-request-age.ts`
- Test: `src/lib/utils/pending-request-age.test.ts`
- Modify: `src/lib/alerts.ts`
- Modify: `src/lib/actions/assets.ts`
- Modify: `src/lib/actions/stock.ts`

**Interfaces:**
- Consumes: ไม่มี
- Produces: `pendingRequestAgeDays(createdAt, now?): number`, `PENDING_REQUEST_STALE_DAYS`,
  `NoOwnerAlertItem`, `StockAlertItem`, `PendingRequestAlertItem` (ทั้งหมดจาก `@/lib/alerts`
  ยกเว้นสองตัวแรกจาก `@/lib/utils/pending-request-age`) — Task 2/3/4 ใช้ทั้งหมดนี้

- [ ] **Step 1: เขียนเทสที่ล้มเหลวก่อน**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { pendingRequestAgeDays, PENDING_REQUEST_STALE_DAYS } from "./pending-request-age";

const now = new Date("2026-08-02T10:00:00");

test("pendingRequestAgeDays: ยื่นวันนี้ → 0", () => {
  assert.equal(pendingRequestAgeDays(new Date("2026-08-02T03:00:00"), now), 0);
});

test("pendingRequestAgeDays: ยื่นเมื่อวาน → 1", () => {
  assert.equal(pendingRequestAgeDays(new Date("2026-08-01T20:00:00"), now), 1);
});

test("pendingRequestAgeDays: ยื่นมา 3 วัน → 3 (เกินเกณฑ์)", () => {
  const days = pendingRequestAgeDays(new Date("2026-07-30T10:00:00"), now);
  assert.equal(days, 3);
  assert.ok(days > PENDING_REQUEST_STALE_DAYS);
});

test("pendingRequestAgeDays: ยื่นมาพอดี 2 วัน → ยังไม่เกินเกณฑ์ (> ไม่ใช่ >=)", () => {
  const days = pendingRequestAgeDays(new Date("2026-07-31T10:00:00"), now);
  assert.equal(days, 2);
  assert.ok(!(days > PENDING_REQUEST_STALE_DAYS));
});

test("pendingRequestAgeDays: รับ ISO string ได้เหมือน Date", () => {
  assert.equal(pendingRequestAgeDays("2026-08-01T20:00:00", now), 1);
});
```

- [ ] **Step 2: รันเทสยืนยันว่าล้มเหลว**

Run: `npx tsx --test src/lib/utils/pending-request-age.test.ts`
Expected: FAIL — หาไฟล์ `./pending-request-age` ไม่เจอ

- [ ] **Step 3: เขียน implementation**

```ts
/** จำนวนวันที่ค้างมาแล้วนับจากวันที่ยื่นคำร้อง (0 = วันนี้, เทียบกันที่เที่ยงคืนกันปัญหาเวลาในวัน) */
export function pendingRequestAgeDays(createdAt: Date | string, now: Date = new Date()): number {
  const created = typeof createdAt === "string" ? new Date(createdAt) : createdAt;
  const createdStart = new Date(created.getFullYear(), created.getMonth(), created.getDate());
  const nowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor((nowStart.getTime() - createdStart.getTime()) / 86400000);
}

/** ค้างเกินกี่วันถือว่าผิดปกติ ต้องเน้นเป็นพิเศษใน /today */
export const PENDING_REQUEST_STALE_DAYS = 2;
```

- [ ] **Step 4: รันเทสยืนยันว่าผ่าน**

Run: `npx tsx --test src/lib/utils/pending-request-age.test.ts`
Expected: PASS ทั้ง 5 เทส

- [ ] **Step 5: ขยาย type ใน `src/lib/alerts.ts`** — หา (บรรทัด 6 ปัจจุบัน):

```ts
export type AlertItem = { assetId?: string; name: string; sub: string; href: string; days?: number | null };
```
แก้เป็น (เพิ่ม 3 type ใหม่ต่อท้าย ไม่แก้ `AlertItem` เดิม):
```ts
export type AlertItem = { assetId?: string; name: string; sub: string; href: string; days?: number | null };
/** เครื่องไม่มีผู้ถือครอง — มี id จริงของ Asset เพื่อเรียก issueAsset() มอบหมายเจ้าของได้ทันทีจาก /today */
export type NoOwnerAlertItem = AlertItem & { id: number };
/** ของสิ้นเปลืองหมด/ใกล้หมด — มี id จริงของ StockItem + จำนวนคงเหลือ/หน่วย เพื่อรับเข้าด่วนได้ทันทีจาก /today */
export type StockAlertItem = AlertItem & { id: number; onHand: number; unit: string };
/** ใบแจ้งซ่อมรอรับเข้า — มีจำนวนวันที่ค้างมาแล้ว (คำนวณจาก createdAt จริง) เพื่อเน้นแถวที่ค้างนานผิดปกติ */
export type PendingRequestAlertItem = AlertItem & { ageDays: number };
```

- [ ] **Step 6: แก้ `Alerts` type** — หา (บรรทัด 13, 14, 15, 18 ปัจจุบัน):

```ts
  lowStock: AlertItem[];      // ของสิ้นเปลืองต่ำกว่า reorder
  outOfStock: AlertItem[];    // ของสิ้นเปลืองหมด (0)
  noOwner: AlertItem[];       // active แต่ไม่มีผู้ถือครอง (ผิดกฎ)
```
แก้เป็น:
```ts
  lowStock: StockAlertItem[];      // ของสิ้นเปลืองต่ำกว่า reorder
  outOfStock: StockAlertItem[];    // ของสิ้นเปลืองหมด (0)
  noOwner: NoOwnerAlertItem[];       // active แต่ไม่มีผู้ถือครอง (ผิดกฎ)
```
และหา (บรรทัด 18 ปัจจุบัน):
```ts
  pendingRequests: AlertItem[]; // ใบแจ้งซ่อมรอรับเข้า
```
แก้เป็น:
```ts
  pendingRequests: PendingRequestAlertItem[]; // ใบแจ้งซ่อมรอรับเข้า
```

- [ ] **Step 7: เพิ่ม import `pendingRequestAgeDays`** — หาบรรทัด import ต้นไฟล์:
```ts
import { currentFiscalYearBE } from "@/lib/utils";
```
แก้เป็น (เพิ่มบรรทัดใหม่ต่อ):
```ts
import { currentFiscalYearBE } from "@/lib/utils";
import { pendingRequestAgeDays } from "@/lib/utils/pending-request-age";
```

- [ ] **Step 8: แก้ 4 จุด mapping** — หา (บรรทัด 180-185 ปัจจุบัน):

```ts
  const lowStock: AlertItem[] = stockRows
    .filter((s) => s.reorderLevel > 0 && s.onHand > 0 && s.onHand <= s.reorderLevel)
    .map((s) => ({ name: s.name, sub: `คงเหลือ ${s.onHand}/${s.reorderLevel} ${s.unit}`, href: `/stock/${s.id}`, days: null }));
  const outOfStock: AlertItem[] = stockRows
    .filter((s) => s.onHand === 0)
    .map((s) => ({ name: s.name, sub: `หมด (0 ${s.unit})`, href: `/stock/${s.id}`, days: 0 }));
```
แก้เป็น:
```ts
  const lowStock: StockAlertItem[] = stockRows
    .filter((s) => s.reorderLevel > 0 && s.onHand > 0 && s.onHand <= s.reorderLevel)
    .map((s) => ({ id: s.id, onHand: s.onHand, unit: s.unit, name: s.name, sub: `คงเหลือ ${s.onHand}/${s.reorderLevel} ${s.unit}`, href: `/stock/${s.id}`, days: null }));
  const outOfStock: StockAlertItem[] = stockRows
    .filter((s) => s.onHand === 0)
    .map((s) => ({ id: s.id, onHand: s.onHand, unit: s.unit, name: s.name, sub: `หมด (0 ${s.unit})`, href: `/stock/${s.id}`, days: 0 }));
```

หา (บรรทัด 191-194 ปัจจุบัน):
```ts
  const noOwner: AlertItem[] = noOwnerRows.map((a) => ({
    assetId: a.assetId, name: `${a.assetId} · ${a.deviceName ?? a.brand ?? a.category.nameTh}`,
    sub: "ใช้งานอยู่แต่ไม่มีผู้ถือครอง", href: `/assets/item/${a.assetId}`, days: null,
  }));
```
แก้เป็น:
```ts
  const noOwner: NoOwnerAlertItem[] = noOwnerRows.map((a) => ({
    id: a.id, assetId: a.assetId, name: `${a.assetId} · ${a.deviceName ?? a.brand ?? a.category.nameTh}`,
    sub: "ใช้งานอยู่แต่ไม่มีผู้ถือครอง", href: `/assets/item/${a.assetId}`, days: null,
  }));
```

หา (บรรทัด 204-206 ปัจจุบัน):
```ts
  const pendingRequests: AlertItem[] = pendingRequestRows.map((r) => ({
    name: `${r.requestNo} · ${r.reporterName}`, sub: `${r.location} · รอรับเข้า`, href: `/repairs/requests`, days: null,
  }));
```
แก้เป็น:
```ts
  const pendingRequests: PendingRequestAlertItem[] = pendingRequestRows.map((r) => ({
    ageDays: pendingRequestAgeDays(r.createdAt, now),
    name: `${r.requestNo} · ${r.reporterName}`, sub: `${r.location} · รอรับเข้า`, href: `/repairs/requests`, days: null,
  }));
```

> `now` เป็นตัวแปรที่มีอยู่แล้วในฟังก์ชัน `getAlerts()` (ประกาศต้นฟังก์ชัน `const now = new Date();`)
> ใช้ตัวเดียวกันแทนสร้างใหม่ — กันปัญหา "ตอนคำนวณ vs ตอน query ข้ามเที่ยงคืนพอดี" แม้จะเกิดยากมากก็ตาม
>
> `noOwnerRows`/`stockRows`/`pendingRequestRows` มีฟิลด์ `id`/`onHand`/`unit`/`createdAt` อยู่แล้วในผลลัพธ์
> query เดิม (ดูได้จาก `include`/`select` ของแต่ละ query ในไฟล์นี้) **ไม่ต้องแก้ query ใดๆ ทั้งสิ้น**
> แค่ดึงฟิลด์ที่มีอยู่แล้วมาใส่ใน object ที่ map ออกมาเพิ่ม

- [ ] **Step 9: แก้ปัญหา cache ไม่ invalidate หลัง action สำเร็จ** — **สำคัญมาก**: `getCachedAlerts()` ห่อ
  ด้วย `unstable_cache(..., { tags: ["dashboard-alerts"] })` (บรรทัดท้ายไฟล์ `alerts.ts`) จะ invalidate
  ได้ก็ต่อเมื่อมีใครเรียก `revalidateTag("dashboard-alerts")` เท่านั้น — `revalidatePath()` เฉยๆ
  **ไม่ทำให้ cache นี้สดใหม่** ตรวจโค้ดแล้วพบว่า `issueAsset()` และ `receiveStock()` (ผ่าน `moveStock()`)
  **ไม่เคย** เรียก `revalidateTag("dashboard-alerts")` เลย — แปลว่าถ้าไม่แก้ ตอน Task 2/3 เรียก action
  สำเร็จแล้ว `router.refresh()` แถวที่เพิ่งจัดการไปจะ**ยังค้างอยู่บนหน้าจอสูงสุด 2 นาที** (ตาม
  `revalidate: 120` ที่ตั้งไว้) ขัดกับสิ่งที่แผนนี้ต้องทำ — **นี่เป็นบั๊กเดิมที่มีอยู่แล้วในระบบ**
  (มอบหมายเจ้าของผ่านหน้า `/assets/item/...` ปกติก็เจอปัญหาเดียวกัน อัลเลิร์ตไม่อัปเดตทันที) แผนนี้แก้ที่
  ต้นเหตุแทนที่จะ workaround เฉพาะจุดใหม่

  แก้ `src/lib/actions/assets.ts` — หา (บรรทัด 3 ปัจจุบัน):
```ts
import { revalidatePath } from "next/cache";
```
  แก้เป็น:
```ts
import { revalidatePath, revalidateTag } from "next/cache";
```
  หา (ภายใน `issueAsset`, ปัจจุบัน):
```ts
    revalidate(input.revalidatePaths ?? []);
    return { ok: true };
```
  แก้เป็น:
```ts
    revalidate(input.revalidatePaths ?? []);
    revalidateTag("dashboard-alerts");
    return { ok: true };
```

  แก้ `src/lib/actions/stock.ts` — หา (บรรทัด 3 ปัจจุบัน):
```ts
import { revalidatePath } from "next/cache";
```
  แก้เป็น:
```ts
import { revalidatePath, revalidateTag } from "next/cache";
```
  หา (ภายใน `moveStock`, ปัจจุบัน):
```ts
    await syncLowStockAlert(input.stockItemId);
    revalidateStock(input.stockItemId);
```
  แก้เป็น:
```ts
    await syncLowStockAlert(input.stockItemId);
    revalidateStock(input.stockItemId);
    revalidateTag("dashboard-alerts");
```

- [ ] **Step 10: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "alerts|actions/assets|actions/stock"
```
คาดว่า: ไม่มี output

- [ ] **Step 11: รันเทสทั้งชุด**

```bash
npm test
```
คาดว่า: PASS ทั้งหมด รวมเทสใหม่ 5 ตัว

- [ ] **Step 12: Commit**

```bash
git add src/lib/utils/pending-request-age.ts src/lib/utils/pending-request-age.test.ts src/lib/alerts.ts src/lib/actions/assets.ts src/lib/actions/stock.ts
git commit -m "$(cat <<'EOF'
feat(today): extend Alerts types for noOwner/stock/pendingRequests + fix stale alert cache

Adds NoOwnerAlertItem/StockAlertItem/PendingRequestAlertItem — each an
AlertItem superset carrying the extra field an inline action or aging
badge needs (id, onHand/unit, ageDays). Structurally compatible with
plain AlertItem[], so alert-bell.tsx/dashboard/alerts/cron-notify (the
other 4 consumers of Alerts) need no changes.

Also fixes a real, pre-existing gap: issueAsset() and moveStock() never
called revalidateTag("dashboard-alerts"), so getCachedAlerts()'s
unstable_cache entry could stay stale for up to 2 minutes after either
action — not just for the new /today inline actions this plan adds, but
for the existing "assign owner" flow on /assets/item/... too.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: มอบหมายเจ้าของด่วน (`noOwner`)

**Files:**
- Create: `src/components/today/assign-owner-row.tsx`
- Modify: `src/components/today/today-board.tsx`

**Interfaces:**
- Consumes: `NoOwnerAlertItem` (Task 1), `issueAsset` (`@/lib/actions/assets.ts`, มีอยู่แล้ว),
  `EmployeeCombobox`/`Emp` (`@/components/assets/employee-combobox.tsx`, มีอยู่แล้ว)
- Produces: `<AssignOwnerRow item={NoOwnerAlertItem} />` — Task 3/4 ไม่ใช้ต่อ (คนละหมวด)

- [ ] **Step 1: สร้าง `AssignOwnerRow`**

```tsx
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { UserPlus2 } from "lucide-react";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { issueAsset } from "@/lib/actions/assets";
import { sessionErrorToast } from "@/lib/session-error";
import type { NoOwnerAlertItem } from "@/lib/alerts";

/** แถวมอบหมายเจ้าของด่วนจากหน้า /today — เลือกพนักงานแล้วกดปุ่มเดียว ไม่ต้องออกจากหน้านี้ */
export function AssignOwnerRow({ item }: { item: NoOwnerAlertItem }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [emp, setEmp] = useState<Emp | null>(null);

  function assign() {
    if (!emp?.id) { toast.error("กรุณาเลือกพนักงาน"); return; }
    const toEmployeeId = emp.id;
    startTransition(async () => {
      try {
        const res = await issueAsset({ assetId: item.id, toEmployeeId });
        if (res.ok) { toast.success("มอบหมายเจ้าของแล้ว"); router.refresh(); }
        else toast.error(res.error ?? "มอบหมายไม่สำเร็จ");
      } catch {
        sessionErrorToast();
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg px-2 py-2">
      <Link href={item.href} className="min-w-0 flex-1 truncate text-xs text-foreground hover:underline">{item.name}</Link>
      <div className="flex shrink-0 items-center gap-1.5">
        <div className="w-40">
          <EmployeeCombobox value={emp} onChange={setEmp} placeholder="เลือกพนักงาน..." allowCustom={false} />
        </div>
        <button
          type="button" onClick={assign} disabled={pending || !emp?.id}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15 disabled:opacity-50"
        >
          <UserPlus2 className="h-3.5 w-3.5" aria-hidden="true" /> มอบหมาย
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: ต่อเข้า `today-board.tsx`** — หา (import ต้นไฟล์ปัจจุบัน):
```tsx
import type { AlertItem } from "@/lib/alerts";
```
  แก้เป็น:
```tsx
import type { AlertItem, NoOwnerAlertItem } from "@/lib/alerts";
import { AssignOwnerRow } from "@/components/today/assign-owner-row";
```

  หา `TodayData` type (ปัจจุบัน):
```tsx
export type TodayData = {
  overdueRepair: AlertItem[];
  dueTodayRepair: AlertItem[];
  pendingRequests: AlertItem[];
  pmOverdue: AlertItem[];
  pmDueToday: AlertItem[];
  outOfStock: AlertItem[];
  lowStock: AlertItem[];
  noOwner: AlertItem[];
};
```
  แก้เฉพาะบรรทัด `noOwner`:
```tsx
export type TodayData = {
  overdueRepair: AlertItem[];
  dueTodayRepair: AlertItem[];
  pendingRequests: AlertItem[];
  pmOverdue: AlertItem[];
  pmDueToday: AlertItem[];
  outOfStock: AlertItem[];
  lowStock: AlertItem[];
  noOwner: NoOwnerAlertItem[];
};
```

  หาส่วน render แถวใน `TodayCard` (ปัจจุบัน):
```tsx
        <div className="-mx-2 divide-y divide-border/60">
          {items.map((it, i) => (
            <Link
              key={`${it.href}-${i}`}
              href={it.href}
              className="group/row flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <span className="hidden shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground/50 sm:inline">{String(i + 1).padStart(2, "0")}</span>
              <span className="min-w-0 flex-1 truncate text-xs text-foreground">{it.name}</span>
              <span className="shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-muted-foreground">{it.sub}</span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 -translate-x-1 text-muted-foreground/0 transition-[transform,color] group-hover/row:translate-x-0 group-hover/row:text-muted-foreground" aria-hidden="true" />
            </Link>
          ))}
        </div>
```
  แก้เป็น (เพิ่มเงื่อนไข `noOwner` ก่อน default):
```tsx
        <div className="-mx-2 divide-y divide-border/60">
          {items.map((it, i) => {
            if (m.key === "noOwner") {
              return <AssignOwnerRow key={`${it.href}-${i}`} item={it as NoOwnerAlertItem} />;
            }
            return (
              <Link
                key={`${it.href}-${i}`}
                href={it.href}
                className="group/row flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <span className="hidden shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground/50 sm:inline">{String(i + 1).padStart(2, "0")}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-foreground">{it.name}</span>
                <span className="shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-muted-foreground">{it.sub}</span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 -translate-x-1 text-muted-foreground/0 transition-[transform,color] group-hover/row:translate-x-0 group-hover/row:text-muted-foreground" aria-hidden="true" />
              </Link>
            );
          })}
        </div>
```

  > `items: AlertItem[]` (พารามิเตอร์ของ `TodayCard`) ไม่ต้องแก้ type — `NoOwnerAlertItem[]`/`StockAlertItem[]`/
  > `PendingRequestAlertItem[]` ทุกตัวเป็น subtype ของ `AlertItem[]` (มีฟิลด์ครบตาม `AlertItem` บวกเพิ่ม)
  > TypeScript structural typing ยอมให้ส่งเข้าพารามิเตอร์ที่กว้างกว่าได้เสมอ — ใช้ `as NoOwnerAlertItem`
  > ตอนอ่านฟิลด์เพิ่มเติมเฉพาะ branch ที่รู้แน่ชัดว่า key คืออะไร (`m.key === "noOwner"` การันตีรูปร่างจริง)

- [ ] **Step 3: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "today"
```
คาดว่า: ไม่มี output

- [ ] **Step 4: ตรวจด้วยตา**

`npm run dev` → `/today` → หาการ์ด "เครื่องไม่มีผู้ถือครอง" (ถ้าไม่มีข้อมูลจริง ให้สร้างเครื่องทดสอบที่
`status: active, assignedTo: null` ชั่วคราว) → แถวมีช่องเลือกพนักงาน + ปุ่ม "มอบหมาย" → เลือกพนักงาน →
กดมอบหมาย → toast สำเร็จ → รีเฟรชหน้าแล้วแถวหายไปจากการ์ด (ไม่ค้างเกิน 2 นาทีแบบเดิม เพราะ Task 1 แก้ cache
แล้ว) → ไปดูที่ `/assets/item/{assetId}` ยืนยันว่ามีเจ้าของจริงและมี `AssetMovement` บันทึกไว้

- [ ] **Step 5: Commit**

```bash
git add src/components/today/assign-owner-row.tsx src/components/today/today-board.tsx
git commit -m "$(cat <<'EOF'
feat(today): inline "assign owner" action for unowned assets

Adds a compact employee-picker + button row for the noOwner category,
calling the existing issueAsset() action (same one /assets/item/... uses
— records a real AssetMovement, no shortcut). Other 7 categories keep
their plain link-row rendering, branched by module key inside TodayCard.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: รับเข้าสต๊อกด่วน (`outOfStock`, `lowStock`)

**Files:**
- Create: `src/components/today/quick-receive-stock-row.tsx`
- Modify: `src/components/today/today-board.tsx`

**Interfaces:**
- Consumes: `StockAlertItem` (Task 1), `receiveStock` (`@/lib/actions/stock.ts`, มีอยู่แล้ว)
- Produces: `<QuickReceiveStockRow item={StockAlertItem} />` — ไม่มี task อื่นใช้ต่อ

- [ ] **Step 1: สร้าง `QuickReceiveStockRow`**

```tsx
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { PackagePlus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { receiveStock } from "@/lib/actions/stock";
import { sessionErrorToast } from "@/lib/session-error";
import type { StockAlertItem } from "@/lib/alerts";

/** แถวรับเข้าสต๊อกด่วนจากหน้า /today — กรอกจำนวนที่รับเข้าแล้วกดปุ่มเดียว ไม่ต้องไปหน้าคลัง */
export function QuickReceiveStockRow({ item }: { item: StockAlertItem }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [qty, setQty] = useState("");

  function receive() {
    const quantity = Number(qty);
    if (!quantity || quantity <= 0) { toast.error("กรุณากรอกจำนวนที่รับเข้า"); return; }
    startTransition(async () => {
      try {
        const res = await receiveStock({ stockItemId: item.id, quantity });
        if (res.ok) { toast.success(`รับเข้า ${item.name} แล้ว ${quantity} ${item.unit}`); setQty(""); router.refresh(); }
        else toast.error(res.error ?? "รับเข้าไม่สำเร็จ");
      } catch {
        sessionErrorToast();
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg px-2 py-2">
      <Link href={item.href} className="min-w-0 flex-1 truncate text-xs text-foreground hover:underline">{item.name}</Link>
      <span className="shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-muted-foreground">{item.sub}</span>
      <div className="flex shrink-0 items-center gap-1.5">
        <Input
          type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)}
          placeholder="จำนวน" className="h-8 w-20 text-xs"
        />
        <button
          type="button" onClick={receive} disabled={pending || !qty}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15 disabled:opacity-50"
        >
          <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" /> รับเข้า
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: ต่อเข้า `today-board.tsx`** — หา (import ต้นไฟล์ ปัจจุบันหลัง Task 2):
```tsx
import type { AlertItem, NoOwnerAlertItem } from "@/lib/alerts";
import { AssignOwnerRow } from "@/components/today/assign-owner-row";
```
  แก้เป็น:
```tsx
import type { AlertItem, NoOwnerAlertItem, StockAlertItem } from "@/lib/alerts";
import { AssignOwnerRow } from "@/components/today/assign-owner-row";
import { QuickReceiveStockRow } from "@/components/today/quick-receive-stock-row";
```

  หา `TodayData` type (ปัจจุบันหลัง Task 2):
```tsx
  outOfStock: AlertItem[];
  lowStock: AlertItem[];
  noOwner: NoOwnerAlertItem[];
```
  แก้เป็น:
```tsx
  outOfStock: StockAlertItem[];
  lowStock: StockAlertItem[];
  noOwner: NoOwnerAlertItem[];
```

  หาเงื่อนไขใน `TodayCard` (ปัจจุบันหลัง Task 2):
```tsx
            if (m.key === "noOwner") {
              return <AssignOwnerRow key={`${it.href}-${i}`} item={it as NoOwnerAlertItem} />;
            }
            return (
```
  แก้เป็น (เพิ่มเงื่อนไขใหม่ต่อจาก `noOwner`):
```tsx
            if (m.key === "noOwner") {
              return <AssignOwnerRow key={`${it.href}-${i}`} item={it as NoOwnerAlertItem} />;
            }
            if (m.key === "outOfStock" || m.key === "lowStock") {
              return <QuickReceiveStockRow key={`${it.href}-${i}`} item={it as StockAlertItem} />;
            }
            return (
```

- [ ] **Step 3: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "today"
```
คาดว่า: ไม่มี output

- [ ] **Step 4: ตรวจด้วยตา**

`/today` → การ์ด "ของสิ้นเปลืองหมด"/"ของสิ้นเปลืองใกล้หมด" → แถวมีช่องกรอกจำนวน + ปุ่ม "รับเข้า" → กรอก
จำนวน → กด → toast สำเร็จ → รีเฟรชแล้วเลขคงเหลือที่ `/stock/{id}` อัปเดตถูกต้อง + มี `StockTransaction`
ชนิด `receive` บันทึกไว้ → ถ้ารับเข้าจนพ้นเกณฑ์ต่ำกว่า reorder แล้ว แถวควรหายจาก `/today` หลังรีเฟรช

- [ ] **Step 5: Commit**

```bash
git add src/components/today/quick-receive-stock-row.tsx src/components/today/today-board.tsx
git commit -m "$(cat <<'EOF'
feat(today): inline "quick receive stock" action for out-of-stock/low-stock items

Same pattern as Task 2's assign-owner row — a compact number input +
button calling the existing receiveStock() action, no new business logic.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: เน้นใบแจ้งซ่อมที่ค้างนานผิดปกติ (`pendingRequests`)

**Files:**
- Modify: `src/components/today/today-board.tsx`

**Interfaces:**
- Consumes: `PendingRequestAlertItem`/`PENDING_REQUEST_STALE_DAYS` (Task 1)
- Produces: ไม่มี task อื่นใช้ต่อ (task สุดท้ายของ UI)

- [ ] **Step 1: ต่อเข้า `today-board.tsx`** — หา (import ต้นไฟล์ ปัจจุบันหลัง Task 3):
```tsx
import type { AlertItem, NoOwnerAlertItem, StockAlertItem } from "@/lib/alerts";
import { AssignOwnerRow } from "@/components/today/assign-owner-row";
import { QuickReceiveStockRow } from "@/components/today/quick-receive-stock-row";
```
  แก้เป็น:
```tsx
import type { AlertItem, NoOwnerAlertItem, StockAlertItem, PendingRequestAlertItem } from "@/lib/alerts";
import { AssignOwnerRow } from "@/components/today/assign-owner-row";
import { QuickReceiveStockRow } from "@/components/today/quick-receive-stock-row";
import { PENDING_REQUEST_STALE_DAYS } from "@/lib/utils/pending-request-age";
import { cn } from "@/lib/utils";
```

  หา `TodayData` type (ปัจจุบันหลัง Task 3):
```tsx
  pendingRequests: AlertItem[];
```
  แก้เป็น:
```tsx
  pendingRequests: PendingRequestAlertItem[];
```

  หาเงื่อนไขและ default row ใน `TodayCard` (ปัจจุบันหลัง Task 3):
```tsx
            if (m.key === "outOfStock" || m.key === "lowStock") {
              return <QuickReceiveStockRow key={`${it.href}-${i}`} item={it as StockAlertItem} />;
            }
            return (
              <Link
                key={`${it.href}-${i}`}
                href={it.href}
                className="group/row flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <span className="hidden shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground/50 sm:inline">{String(i + 1).padStart(2, "0")}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-foreground">{it.name}</span>
                <span className="shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-muted-foreground">{it.sub}</span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 -translate-x-1 text-muted-foreground/0 transition-[transform,color] group-hover/row:translate-x-0 group-hover/row:text-muted-foreground" aria-hidden="true" />
              </Link>
            );
          })}
```
  แก้เป็น:
```tsx
            if (m.key === "outOfStock" || m.key === "lowStock") {
              return <QuickReceiveStockRow key={`${it.href}-${i}`} item={it as StockAlertItem} />;
            }
            const stale = m.key === "pendingRequests" && (it as PendingRequestAlertItem).ageDays > PENDING_REQUEST_STALE_DAYS;
            return (
              <Link
                key={`${it.href}-${i}`}
                href={it.href}
                className={cn(
                  "group/row flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                  stale && "bg-rose-500/[0.06]"
                )}
              >
                <span className="hidden shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground/50 sm:inline">{String(i + 1).padStart(2, "0")}</span>
                <span className={cn("min-w-0 flex-1 truncate text-xs", stale ? "font-semibold text-rose-400" : "text-foreground")}>{it.name}</span>
                <span className={cn("shrink-0 whitespace-nowrap text-right text-xs tabular-nums", stale ? "text-rose-400" : "text-muted-foreground")}>
                  {stale ? `ค้าง ${(it as PendingRequestAlertItem).ageDays} วัน` : it.sub}
                </span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 -translate-x-1 text-muted-foreground/0 transition-[transform,color] group-hover/row:translate-x-0 group-hover/row:text-muted-foreground" aria-hidden="true" />
              </Link>
            );
          })}
```

  > เงื่อนไข `stale` ใช้ `it as PendingRequestAlertItem` เฉพาะตอน `m.key === "pendingRequests"` เท่านั้น
  > (short-circuit ของ `&&` การันตีว่าไม่ evaluate ฝั่งขวาถ้า key ไม่ตรง) รายการที่ `stale` ยังอยู่ใน
  > section "งานค้าง" เดิม ไม่ย้ายไปไหน แค่พื้นหลัง/สี/ข้อความ `sub` เปลี่ยนเป็นเน้นพิเศษ

- [ ] **Step 2: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "today"
```
คาดว่า: ไม่มี output

- [ ] **Step 3: ตรวจด้วยตา**

`/today` → การ์ด "ใบแจ้งซ่อมรอรับเข้า" → แถวที่ยื่นมาไม่เกิน 2 วันแสดงปกติ (ตัวหนังสือ/สีเดิม, sub เป็นที่ตั้ง
เดิม) → แถวที่ยื่นมาเกิน 2 วันมีพื้นหลังแดงจาง ตัวหนังสือชื่อเป็นตัวหนา สีแดง และ sub เปลี่ยนเป็น "ค้าง N วัน"
แทนที่ตั้ง → คลิกแถว (ทั้ง stale และไม่ stale) ยังพาไปหน้า `/repairs/requests` เหมือนเดิม (ไม่ใช่ inline
action — หมวดนี้ไม่ได้ทำ action)

- [ ] **Step 4: Commit**

```bash
git add src/components/today/today-board.tsx
git commit -m "$(cat <<'EOF'
feat(today): highlight pending repair requests stuck longer than 2 days

The only backlog category with a reliable "since when" timestamp
(RepairRequest.createdAt) — the other backlog categories (noOwner,
stock) have no equivalent field, so they're intentionally left out of
this aging treatment per the spec.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 5: ตรวจรวม

**Files:** ไม่แก้ไฟล์ — ตรวจอย่างเดียว

- [ ] **Step 1: รันเทสทั้งชุด**

```bash
npm test
```
คาดว่า: PASS ทั้งหมด (243+ เทสเดิม + 5 เทสใหม่จาก Task 1)

- [ ] **Step 2: ตรวจ type ทั้งโปรเจกต์**

```bash
npx tsc --noEmit 2>&1 | grep -iE "today|alerts|actions/assets|actions/stock" || echo "ไม่มี error ในไฟล์ของแผนนี้"
```
คาดว่า: `ไม่มี error ในไฟล์ของแผนนี้`

- [ ] **Step 3: ทดสอบ flow เต็มด้วยตา**

| # | สิ่งที่ต้องเห็น |
|---|---|
| 1 | `/today` แสดงผลปกติเหมือนเดิมสำหรับ 5 หมวดที่ไม่แตะ (ซ่อมเกินกำหนด/ครบกำหนดวันนี้×2, PM×2) |
| 2 | มอบหมายเจ้าของสำเร็จ → แถวหายจาก `/today` **ภายในไม่กี่วินาที** (ไม่ใช่รอ 2 นาที) → เช็ค `/dashboard`
  และกระดิ่งแจ้งเตือนก็อัปเดตเร็วขึ้นเหมือนกัน (ผลพลอยได้จาก Task 1 Step 9) |
| 3 | รับเข้าสต๊อกสำเร็จ → ยอดคงเหลืออัปเดตถูก, แถวหายไปถ้าพ้นเกณฑ์ |
| 4 | ใบแจ้งซ่อมค้างเกิน 2 วันเน้นสีแดงถูกต้อง |
| 5 | ตรวจทั้ง **light และ dark mode** โดยเฉพาะสีพื้นหลังแดงจางของแถว stale และปุ่ม action ใหม่ 2 แบบ |
| 6 | มือถือ 375px — แถว inline action (combobox+ปุ่ม, number input+ปุ่ม) ไม่ล้นจอ, ปุ่มกดง่าย |
| 7 | Regression: `/alerts`, `/dashboard`, กระดิ่งแจ้งเตือน, `/api/cron/notify` ยังทำงานปกติ — ไม่มี type
  error หรือพฤติกรรมเปลี่ยนในหน้าที่ไม่ได้แก้ |
| 8 | หน้าว่าง (ไม่มีงานค้างเลย) ยังแสดงข้อความ "ไม่มีงานค้างวันนี้ 🎉" เหมือนเดิม |
