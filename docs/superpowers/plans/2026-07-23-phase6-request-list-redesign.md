# Phase 6 — Compact-Row Request List Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** แทนที่โหมด "รายการ" ของหน้า `/repairs/requests` ด้วยตารางแถวกระชับ (compact rows) ที่กรองด้วย tab, เปลี่ยนสถานะ/มอบหมายได้ในแถว และเลือกหลายรายการเพื่อสั่งงานพร้อมกัน

**Architecture:** แยก `requests-inbox.tsx` (222 บรรทัด) ออกเป็นชิ้นตามความรับผิดชอบ — inbox เหลือแค่ data + optimistic + ค้นหา + สลับมุมมอง แล้วส่ง rows ที่ค้นหาแล้วลงไปให้ `request-list.tsx` ซึ่งถือ state ของ tab / sort / selection เองทั้งหมด ตรรกะบริสุทธิ์ (กรอง, เรียง, ฟอร์แมตเวลา) แยกไว้ใน `list-logic.ts` เพื่อเขียน unit test ได้ · board ไม่ถูกแตะเลย

**Tech Stack:** Next.js 14 App Router, TypeScript, React 18 (`useOptimistic`, `useTransition`), Tailwind CSS, shadcn/ui, Radix DropdownMenu, Prisma, `tsx --test` (node test runner)

**Spec:** [docs/superpowers/specs/2026-07-23-phase6-request-list-redesign-design.md](../specs/2026-07-23-phase6-request-list-redesign-design.md)

## Global Constraints

- **ห้าม hardcode ป้ายสถานะ/ความเร่งด่วนเป็นภาษาไทยใน UI** — ผู้ใช้ตั้งค่าเองได้ที่ `/settings/ticket-system` ต้องอ่านผ่าน `useTicketLabels()` เสมอ (ยกเว้นป้าย tab คงที่ 3 ตัว: "ทั้งหมด", "เกินกำหนด", "ยังไม่มอบหมาย" ซึ่งไม่ใช่สถานะ)
- **ห้ามใช้ `prisma.updateMany` กับ `repairRequest`** — จะข้าม `logAudit` (ข้อกำหนดตรวจสอบย้อนหลังของโรงพยาบาล) และข้ามตรรกะ `closedAt` ที่ใช้คิด KPI
- **ห้ามใช้สี hex ตายตัวจาก prototype** — สีทั้งหมดมาจาก Tailwind token / `ACCENT` / `PRIORITY_META` ใน `shared.ts` เพื่อให้ทำงานทั้งโหมด light และ dark และให้ board กับ list สีตรงกัน · **แต่คงเอฟเฟกต์เรืองแสง** (`shadow-[0_0_8px_currentColor]`) ตาม prototype
- **ห้ามรัน `npm run build` ขณะที่ `next dev` ทำงานอยู่** — จะทำให้ `.next` เสียและทุก route กลายเป็น 404 · ใช้ `npx tsc --noEmit` และ `npm run lint` ตรวจแทน
- ขนาดตัวอักษรเล็กสุดที่ยอมให้ใช้คือ `text-2xs` (~11.7px) ตามคอมเมนต์ใน `tailwind.config.ts` — ห้ามสร้าง size เล็กกว่านี้
- ทุก server action ต้องผ่าน `requireCap("repair:write")` และเรียก `logAudit` ต่อ 1 คำร้อง
- Grid ของแถวและหัวตารางต้องใช้ template เดียวกันเสมอ (export ค่าคงที่ตัวเดียวใช้ร่วม)

---

## File Structure

| ไฟล์ | สถานะ | ความรับผิดชอบ |
|---|---|---|
| `src/app/(main)/repairs/requests/list-logic.ts` | สร้าง | ตรรกะบริสุทธิ์: `LIST_TABS`, `matchTab`, `tabCounts`, `listSort`, `fmtRelDue`, `initials`, `avatarTone` |
| `src/app/(main)/repairs/requests/list-logic.test.ts` | สร้าง | unit test ของไฟล์ข้างบน |
| `src/components/ui/dropdown-menu.tsx` | สร้าง | wrapper Radix DropdownMenu แบบ shadcn |
| `src/app/(main)/repairs/requests/board-filters.tsx` | สร้าง | ชิป/toggle ชุดเดิม ย้ายออกจาก inbox แสดงเฉพาะโหมด board |
| `src/app/(main)/repairs/requests/row-selects.tsx` | สร้าง | `StatusPill` / `AssigneePill` |
| `src/app/(main)/repairs/requests/request-row.tsx` | สร้าง | 1 แถว (memo) |
| `src/app/(main)/repairs/requests/request-list.tsx` | สร้าง | โหมดรายการทั้งก้อน: tab / sort / selection / bulk bar / ตาราง |
| `src/app/(main)/repairs/requests/shared.ts` | แก้ | เพิ่ม `tint` ใน `ACCENT`, `EDITABLE_STATUSES` |
| `src/app/(main)/repairs/requests/requests-inbox.tsx` | แก้ | ตัด toolbar ออก, รับ `serverNow`, optimistic รับ array |
| `src/app/(main)/repairs/requests/page.tsx` | แก้ | ส่ง `serverNow` |
| `src/lib/actions/repair-requests.ts` | แก้ | `bulkUpdateRequestStatus`, `bulkAssignRequests` |
| `src/lib/actions/repair-requests.test.ts` | สร้าง | test ตรรกะคัดกรองของ bulk |

---

### Task 1: ตรรกะบริสุทธิ์ของโหมดรายการ (`list-logic.ts`)

**Files:**
- Create: `src/app/(main)/repairs/requests/list-logic.ts`
- Test: `src/app/(main)/repairs/requests/list-logic.test.ts`

**Interfaces:**
- Consumes: `Row`, `ColumnKey`, `COLUMNS`, `ACCENT`, `columnOf`, `triageSort` จาก `./shared` (มีอยู่แล้ว)
- Produces:
  - `type ListTabKey = "all" | "overdue" | "unassigned" | ColumnKey`
  - `LIST_TABS: readonly { key: ListTabKey; label: string | null; dot: string | null }[]`
  - `matchTab(r: Row, tab: ListTabKey): boolean`
  - `tabCounts(rows: Row[]): Record<ListTabKey, number>`
  - `listSort(rows: Row[], sort: SortKey): Row[]` โดย `type SortKey = "prio" | "recent"`
  - `fmtRelDue(dueIso: string, nowMs: number, closed: boolean): { text: string; overdue: boolean }`
  - `initials(name: string | null): string`
  - `avatarTone(key: string | null): string`

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

สร้าง `src/app/(main)/repairs/requests/list-logic.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { LIST_TABS, matchTab, tabCounts, listSort, fmtRelDue, initials, avatarTone } from "./list-logic";
import type { Row } from "./shared";

/** สร้าง Row ปลอมสำหรับเทสต์ — ระบุเฉพาะฟิลด์ที่ตรรกะใช้ ที่เหลือใส่ค่าว่าง */
function row(p: Partial<Row> & { id: number }): Row {
  return {
    id: p.id, requestNo: p.requestNo ?? `RQ-${p.id}`, trackToken: null,
    reporterName: "ก", reporterPhone: null, departmentName: null, location: "",
    problemTypes: [], description: "", priority: p.priority ?? "medium",
    status: p.status ?? "new", incidentDate: null,
    createdAt: p.createdAt ?? "2026-07-01T00:00:00.000Z",
    dueDate: p.dueDate ?? "2026-07-02T00:00:00.000Z",
    overdue: p.overdue ?? false, assignedToEmail: p.assignedToEmail ?? null,
    resolutionNote: null, extraData: null, attachments: [],
    convertedTicketId: null, convertedTicket: p.convertedTicket ?? null,
  };
}

test("LIST_TABS มี 8 แท็บ เริ่มด้วย all/overdue/unassigned", () => {
  assert.equal(LIST_TABS.length, 8);
  assert.deepEqual(LIST_TABS.slice(0, 3).map((t) => t.key), ["all", "overdue", "unassigned"]);
});

test("matchTab: all รับทุกแถว", () => {
  assert.equal(matchTab(row({ id: 1, status: "closed" }), "all"), true);
});

test("matchTab: overdue/unassigned", () => {
  assert.equal(matchTab(row({ id: 1, overdue: true }), "overdue"), true);
  assert.equal(matchTab(row({ id: 2, overdue: false }), "overdue"), false);
  assert.equal(matchTab(row({ id: 3, assignedToEmail: null }), "unassigned"), true);
  assert.equal(matchTab(row({ id: 4, assignedToEmail: "a@b.c" }), "unassigned"), false);
});

test("matchTab: converted + ใบซ่อมยังเปิด → repairing ไม่ใช่ closed", () => {
  const r = row({ id: 1, status: "converted", convertedTicket: { ticketNo: "RP-1", status: "in_progress" } });
  assert.equal(matchTab(r, "repairing"), true);
  assert.equal(matchTab(r, "closed"), false);
});

test("matchTab: converted + ใบซ่อมคืนแล้ว → closed", () => {
  const r = row({ id: 1, status: "converted", convertedTicket: { ticketNo: "RP-1", status: "returned" } });
  assert.equal(matchTab(r, "closed"), true);
  assert.equal(matchTab(r, "repairing"), false);
});

test("tabCounts นับครบทุกแท็บ", () => {
  const rows = [
    row({ id: 1, status: "new", overdue: true }),
    row({ id: 2, status: "reviewing", assignedToEmail: "a@b.c" }),
    row({ id: 3, status: "converted", convertedTicket: { ticketNo: "RP-1", status: "open" } }),
  ];
  const c = tabCounts(rows);
  assert.equal(c.all, 3);
  assert.equal(c.overdue, 1);
  assert.equal(c.unassigned, 2);
  assert.equal(c.new, 1);
  assert.equal(c.repairing, 1);
  assert.equal(c.closed, 0);
});

test("listSort prio: เกินกำหนดขึ้นก่อน", () => {
  const rows = [row({ id: 1 }), row({ id: 2, overdue: true })];
  assert.deepEqual(listSort(rows, "prio").map((r) => r.id), [2, 1]);
});

test("listSort recent: แจ้งใหม่สุดขึ้นก่อน", () => {
  const rows = [
    row({ id: 1, createdAt: "2026-07-01T00:00:00.000Z" }),
    row({ id: 2, createdAt: "2026-07-05T00:00:00.000Z" }),
  ];
  assert.deepEqual(listSort(rows, "recent").map((r) => r.id), [2, 1]);
});

test("listSort ไม่แก้ array เดิม", () => {
  const rows = [row({ id: 1 }), row({ id: 2, overdue: true })];
  listSort(rows, "prio");
  assert.deepEqual(rows.map((r) => r.id), [1, 2]);
});

test("fmtRelDue: ปิดงานแล้ว", () => {
  assert.deepEqual(fmtRelDue("2026-07-02T00:00:00.000Z", 0, true), { text: "ปิดแล้ว", overdue: false });
});

test("fmtRelDue: หน่วยนาที / ชั่วโมง / วัน", () => {
  const due = new Date("2026-07-02T00:00:00.000Z").getTime();
  assert.deepEqual(fmtRelDue(new Date(due).toISOString(), due - 30 * 60000, false), { text: "เหลือ 30 นาที", overdue: false });
  assert.deepEqual(fmtRelDue(new Date(due).toISOString(), due - 4 * 3600000, false), { text: "เหลือ 4 ชม.", overdue: false });
  assert.deepEqual(fmtRelDue(new Date(due).toISOString(), due - 3 * 86400000, false), { text: "เหลือ 3 วัน", overdue: false });
});

test("fmtRelDue: เกินกำหนด", () => {
  const due = new Date("2026-07-02T00:00:00.000Z").getTime();
  assert.deepEqual(fmtRelDue(new Date(due).toISOString(), due + 4 * 3600000, false), { text: "เกิน 4 ชม.", overdue: true });
});

test("initials: ตัวอักษรแรกของชื่อ / ไม่มีชื่อ = +", () => {
  assert.equal(initials("ปรเมศวร์ พันธ์เรืองฤทธิ์"), "ป");
  assert.equal(initials(null), "+");
});

test("avatarTone: คีย์เดิมได้สีเดิมเสมอ", () => {
  assert.equal(avatarTone("a@b.c"), avatarTone("a@b.c"));
  assert.equal(typeof avatarTone(null), "string");
});
```

- [ ] **Step 2: รันเทสต์ให้เห็นว่าไม่ผ่าน**

Run: `npx tsx --test "src/app/(main)/repairs/requests/list-logic.test.ts"`
Expected: FAIL — `Cannot find module './list-logic'`

- [ ] **Step 3: เขียน implementation**

สร้าง `src/app/(main)/repairs/requests/list-logic.ts`:

```ts
import { ACCENT, COLUMNS, columnOf, triageSort, type ColumnKey, type Row } from "./shared";

export type ListTabKey = "all" | "overdue" | "unassigned" | ColumnKey;
export type SortKey = "prio" | "recent";

/**
 * แท็บกรองของโหมดรายการ — เลือกได้ทีละอัน
 * `label: null` = ป้ายมาจาก useTicketLabels() (ผู้ใช้ตั้งเองได้) ห้าม hardcode
 */
export const LIST_TABS: readonly { key: ListTabKey; label: string | null; dot: string | null }[] = [
  { key: "all", label: "ทั้งหมด", dot: null },
  { key: "overdue", label: "เกินกำหนด", dot: "bg-red-500" },
  { key: "unassigned", label: "ยังไม่มอบหมาย", dot: "bg-slate-400" },
  ...COLUMNS.map((c) => ({ key: c.key as ListTabKey, label: null, dot: ACCENT[c.accent].dot })),
];

export function matchTab(r: Row, tab: ListTabKey): boolean {
  if (tab === "all") return true;
  if (tab === "overdue") return r.overdue;
  if (tab === "unassigned") return !r.assignedToEmail;
  return columnOf(r) === tab;
}

export function tabCounts(rows: Row[]): Record<ListTabKey, number> {
  const c = Object.fromEntries(LIST_TABS.map((t) => [t.key, 0])) as Record<ListTabKey, number>;
  for (const r of rows) for (const t of LIST_TABS) if (matchTab(r, t.key)) c[t.key]++;
  return c;
}

/** เรียงใหม่โดยไม่แตะ array เดิม (rows มาจาก useMemo ของผู้เรียก) */
export function listSort(rows: Row[], sort: SortKey): Row[] {
  const copy = [...rows];
  return sort === "prio"
    ? copy.sort(triageSort)
    : copy.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/** กำหนดส่งแบบสัมพัทธ์ — "เหลือ 2 ชม." / "เกิน 4 ชม." / "ปิดแล้ว" */
export function fmtRelDue(dueIso: string, nowMs: number, closed: boolean): { text: string; overdue: boolean } {
  if (closed) return { text: "ปิดแล้ว", overdue: false };
  const diff = new Date(dueIso).getTime() - nowMs;
  const overdue = diff < 0;
  const mins = Math.floor(Math.abs(diff) / 60000);
  const unit = mins < 60 ? `${mins} นาที` : mins < 1440 ? `${Math.floor(mins / 60)} ชม.` : `${Math.floor(mins / 1440)} วัน`;
  return { text: `${overdue ? "เกิน" : "เหลือ"} ${unit}`, overdue };
}

/** ตัวอักษรแรกของชื่อ (รองรับอักขระไทย/emoji ผ่าน spread) */
export function initials(name: string | null): string {
  const t = name?.trim();
  return t ? [...t][0] : "+";
}

const AVATAR_TONES = [
  "bg-primary/20 text-primary",
  "bg-violet-500/20 text-violet-600 dark:text-violet-300",
  "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300",
  "bg-amber-500/20 text-amber-600 dark:text-amber-300",
] as const;

/** สีวงกลม avatar ตามคีย์ (อีเมล) — คีย์เดิมได้สีเดิมทุกครั้ง ไม่ต้องเก็บลง DB */
export function avatarTone(key: string | null): string {
  if (!key) return "bg-muted text-muted-foreground";
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}
```

- [ ] **Step 4: รันเทสต์ให้ผ่าน**

Run: `npx tsx --test "src/app/(main)/repairs/requests/list-logic.test.ts"`
Expected: PASS ทั้ง 14 เทสต์ (`# pass 14`, `# fail 0`)

- [ ] **Step 5: ยืนยันว่า `npm test` เก็บไฟล์ใหม่นี้ด้วย**

Run: `npm test`
Expected: PASS และเห็นชื่อเทสต์จาก `list-logic.test.ts` อยู่ในผลลัพธ์
ถ้าไม่เห็น (glob ไม่จับ path ที่มีวงเล็บ `(main)`) ให้แก้ `package.json` บรรทัด `"test"` เป็น:
`"test": "tsx --test \"src/**/*.test.ts\" \"src/app/**/*.test.ts\""` แล้วรัน `npm test` ซ้ำ

- [ ] **Step 6: Commit**

```bash
git add "src/app/(main)/repairs/requests/list-logic.ts" "src/app/(main)/repairs/requests/list-logic.test.ts" package.json
git commit -m "feat: list-logic helpers for compact request list (tabs, sort, relative due)"
```

---

### Task 2: Radix DropdownMenu wrapper

**Files:**
- Create: `src/components/ui/dropdown-menu.tsx`

**Interfaces:**
- Consumes: `@radix-ui/react-dropdown-menu` (ติดตั้งอยู่แล้วใน `package.json`), `cn` จาก `@/lib/utils`
- Produces: `DropdownMenu`, `DropdownMenuTrigger`, `DropdownMenuContent`, `DropdownMenuItem` — ใช้ใน Task 5 และ Task 9

- [ ] **Step 1: สร้างไฟล์**

สร้าง `src/components/ui/dropdown-menu.tsx`:

```tsx
"use client";

import * as React from "react";
import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import { cn } from "@/lib/utils";

/**
 * DropdownMenu — เมนูลอยสำหรับ trigger ที่ "ไม่ได้อยู่ใน Dialog"
 *
 * ใช้ portal ได้ปลอดภัยเพราะไม่ชนกับ shard ของ Radix Dialog (ดูคอมเมนต์ยาวใน
 * ui/combobox.tsx ว่าทำไม dropdown ที่อยู่ "ใน" dialog ต้องเป็นแผง inline แทน)
 * ได้ฟรี: ลูกศรขึ้นลง, Escape, พิมพ์ค้นตัวอักษร, ปิดเมื่อคลิกนอก, เปิดได้ทีละอัน
 */
const DropdownMenu = DropdownMenuPrimitive.Root;
const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;

const DropdownMenuContent = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Content>
>(({ className, sideOffset = 6, ...props }, ref) => (
  <DropdownMenuPrimitive.Portal>
    <DropdownMenuPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      className={cn(
        "z-50 min-w-[11rem] overflow-hidden rounded-xl border border-border bg-popover p-1.5 text-popover-foreground",
        "shadow-[0_16px_40px_-8px_rgba(0,0,0,0.45)] backdrop-blur-xl",
        "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
        className
      )}
      {...props}
    />
  </DropdownMenuPrimitive.Portal>
));
DropdownMenuContent.displayName = DropdownMenuPrimitive.Content.displayName;

const DropdownMenuItem = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Item>
>(({ className, ...props }, ref) => (
  <DropdownMenuPrimitive.Item
    ref={ref}
    className={cn(
      "relative flex cursor-pointer select-none items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs outline-none transition-colors",
      "focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      className
    )}
    {...props}
  />
));
DropdownMenuItem.displayName = DropdownMenuPrimitive.Item.displayName;

export { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem };
```

- [ ] **Step 2: ตรวจ type + lint**

Run: `npx tsc --noEmit`
Expected: ไม่มี error

Run: `npm run lint`
Expected: ไม่มี error ใหม่จากไฟล์นี้

- [ ] **Step 3: Commit**

```bash
git add src/components/ui/dropdown-menu.tsx
git commit -m "feat: add shadcn DropdownMenu wrapper on Radix"
```

---

### Task 3: ส่ง `serverNow` แทนนาฬิกาที่เริ่มด้วย `null`

ตอนนี้ `nowMs` เริ่มที่ `null` เพื่อกัน hydration mismatch ทำให้ทุกที่ที่ใช้ต้องเช็ค `null` ก่อน · เวลาสัมพัทธ์ใน Task 6 ต้องมีตัวเลขเสมอ จึงส่งเวลาจาก server ลงมาเป็นค่าตั้งต้นแทน

**Files:**
- Modify: `src/app/(main)/repairs/requests/page.tsx`
- Modify: `src/app/(main)/repairs/requests/requests-inbox.tsx`

**Interfaces:**
- Produces: prop ใหม่ `serverNow: number` บน `<RequestsInbox>` · ตัวแปร `nowMs: number` (ไม่ใช่ `number | null` อีกต่อไป) ภายใน inbox — Task 6/7 จะใช้ค่านี้

- [ ] **Step 1: ส่ง `serverNow` จาก page**

ใน `src/app/(main)/repairs/requests/page.tsx` แก้บรรทัดที่เรนเดอร์ `<RequestsInbox>` (ท้ายไฟล์) จาก:

```tsx
<RequestsInbox requests={rows} staff={staff} vendorNames={vendorNames} labels={{ priority: cfg.priorityLabels, status: cfg.statusLabels }} />
```

เป็น (`now` เป็นตัวแปรที่ประกาศไว้แล้วในไฟล์นี้ ใช้ซ้ำได้เลย):

```tsx
<RequestsInbox requests={rows} staff={staff} vendorNames={vendorNames} serverNow={now} labels={{ priority: cfg.priorityLabels, status: cfg.statusLabels }} />
```

- [ ] **Step 2: รับ prop และเลิกใช้ `null` ใน inbox**

ใน `src/app/(main)/repairs/requests/requests-inbox.tsx`:

แก้ signature:

```tsx
export function RequestsInbox({ requests, staff, vendorNames, serverNow, labels }: { requests: Row[]; staff: Staff[]; vendorNames: string[]; serverNow: number; labels: TicketLabels }) {
```

แก้ state นาฬิกา จาก `const [nowMs, setNowMs] = useState<number | null>(null);` เป็น:

```tsx
  // นาฬิกาสำหรับคิด overdue ใหม่ — ตั้งต้นด้วยเวลาจาก server เพื่อให้ render แรกของ client
  // ตรงกับ HTML ที่ server ส่งมา (กัน hydration mismatch) แล้วค่อยเดินต่อเองหลัง mount
  const [nowMs, setNowMs] = useState(serverNow);
```

แก้ `useEffect` ของนาฬิกา — ลบ `setNowMs(Date.now());` บรรทัดแรกออก แล้วใส่แทนด้วยการตั้งเวลาหลัง mount ผ่าน effect เดิมที่เหลือ:

```tsx
  useEffect(() => {
    const tick = () => { if (!document.hidden) setNowMs(Date.now()); };
    tick();
    const id = setInterval(tick, TICK_MS);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, []);
```

แก้ `live` ให้เลิกเช็ค `null`:

```tsx
  // คิด overdue ใหม่จาก dueDate ที่ส่งมาแล้ว — ไม่ต้องยิง query เพิ่ม
  const live = useMemo(
    () => rows.map((r) => {
      const od = isOpenish(r.status) && nowMs > new Date(r.dueDate).getTime();
      return od === r.overdue ? r : { ...r, overdue: od };
    }),
    [rows, nowMs]
  );
```

- [ ] **Step 3: ตรวจ type**

Run: `npx tsc --noEmit`
Expected: ไม่มี error

- [ ] **Step 4: ตรวจด้วยตาในเบราว์เซอร์**

รัน `npm run dev` (ถ้ายังไม่ได้รัน) แล้วเปิด `http://localhost:3000/repairs/requests`
Expected: หน้าโหลดปกติ ไม่มี hydration warning ใน console ของเบราว์เซอร์ · การ์ดที่เกินกำหนดยังขึ้นแบดจ์แดงเหมือนเดิม

- [ ] **Step 5: Commit**

```bash
git add "src/app/(main)/repairs/requests/page.tsx" "src/app/(main)/repairs/requests/requests-inbox.tsx"
git commit -m "refactor: seed request inbox clock from server time"
```

---

### Task 4: แยกตัวกรองของ board ออกเป็น `board-filters.tsx`

ย้ายอย่างเดียว ไม่เปลี่ยนพฤติกรรม — เพื่อให้ Task 7 เอา toolbar ของ list มาแทนที่ตำแหน่งนี้ได้โดยไม่แตะ board

**Files:**
- Create: `src/app/(main)/repairs/requests/board-filters.tsx`
- Modify: `src/app/(main)/repairs/requests/requests-inbox.tsx`

**Interfaces:**
- Produces: `<BoardFilters>` รับ props: `{ overdueOnly: boolean; onOverdueOnly: (v: boolean) => void; unassignedOnly: boolean; onUnassignedOnly: (v: boolean) => void; columnFilter: ColumnKey | null; onColumnFilter: (k: ColumnKey | null) => void; colCounts: Record<ColumnKey, number>; overdueCount: number }`

- [ ] **Step 1: สร้างไฟล์ใหม่ด้วยโค้ดที่ย้ายมา**

สร้าง `src/app/(main)/repairs/requests/board-filters.tsx`:

```tsx
"use client";

import { Clock, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";
import { ACCENT, COLUMNS, type ColumnKey } from "./shared";
import { useTicketLabels } from "./ticket-labels";

interface Props {
  overdueOnly: boolean;
  onOverdueOnly: (v: boolean) => void;
  unassignedOnly: boolean;
  onUnassignedOnly: (v: boolean) => void;
  columnFilter: ColumnKey | null;
  onColumnFilter: (k: ColumnKey | null) => void;
  colCounts: Record<ColumnKey, number>;
  overdueCount: number;
}

/**
 * ตัวกรองของโหมดบอร์ด — toggle อิสระ ผสมเงื่อนไขกันได้
 * (โหมดรายการใช้ tab แบบเลือกทีละอันแทน ดู request-list.tsx)
 */
export function BoardFilters({ overdueOnly, onOverdueOnly, unassignedOnly, onUnassignedOnly, columnFilter, onColumnFilter, colCounts, overdueCount }: Props) {
  const { status: statusLabels } = useTicketLabels();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button onClick={() => onOverdueOnly(!overdueOnly)} aria-pressed={overdueOnly}
        className={cn("flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", overdueOnly ? "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400" : "border-border text-muted-foreground hover:text-foreground")}>
        <Clock className="h-3.5 w-3.5" /> เกินกำหนด ({overdueCount})
      </button>
      <button onClick={() => onUnassignedOnly(!unassignedOnly)} aria-pressed={unassignedOnly}
        className={cn("flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", unassignedOnly ? "neb-pill-active" : "neb-pill")}>
        <UserPlus className="h-3.5 w-3.5" /> ยังไม่มอบหมาย
      </button>

      {/* ชิปนับจำนวนต่อสถานะ — กดเพื่อกรองเฉพาะคอลัมน์นั้น กดซ้ำเพื่อยกเลิก */}
      {COLUMNS.map((c) => (
        <button key={c.key} type="button" onClick={() => onColumnFilter(columnFilter === c.key ? null : c.key)} aria-pressed={columnFilter === c.key}
          className={cn("flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
            columnFilter === c.key ? cn("border-transparent bg-primary/10 ring-2", ACCENT[c.accent].text, ACCENT[c.accent].ring) : "border-border text-muted-foreground hover:text-foreground")}>
          <span className={cn("h-1.5 w-1.5 rounded-full", ACCENT[c.accent].dot)} />
          {statusLabels[c.key] ?? c.label} <span className="tabular-nums opacity-70">({colCounts[c.key]})</span>
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: เรียกใช้จาก inbox แทนโค้ดเดิม**

ใน `requests-inbox.tsx` ลบทั้งบล็อก `{/* แถวที่ 2: ตัวกรอง … */}` (ตั้งแต่ `<div className="flex flex-wrap items-center gap-2">` จนถึง `</div>` ที่ปิดบล็อกนั้น รวมปุ่ม 2 ตัวและ `COLUMNS.map`) แล้วใส่แทน:

```tsx
        {view === "board" && (
          <BoardFilters
            overdueOnly={overdueOnly} onOverdueOnly={setOverdueOnly}
            unassignedOnly={unassignedOnly} onUnassignedOnly={setUnassignedOnly}
            columnFilter={columnFilter} onColumnFilter={setColumnFilter}
            colCounts={colCounts} overdueCount={overdueCount}
          />
        )}
```

เพิ่ม import: `import { BoardFilters } from "./board-filters";`
ลบ import ที่ไม่ใช้แล้วออกจากบรรทัด lucide: `Clock`, `UserPlus` (เหลือ `Search`, `LayoutGrid`, `List`)
ลบตัวแปร `colLabel` ที่ไม่ถูกใช้แล้ว **เฉพาะเมื่อ** ไม่มีที่อื่นเรียกใช้ — ตรวจด้วย `grep -n "colLabel" "src/app/(main)/repairs/requests/requests-inbox.tsx"` ถ้ายังมีที่ใช้ในแท็บจอเล็กของ board ให้คงไว้

- [ ] **Step 3: ตรวจ type + lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: ไม่มี error

- [ ] **Step 4: ตรวจด้วยตา**

เปิด `http://localhost:3000/repairs/requests` โหมดบอร์ด
Expected: ชิปกรองทั้งหมดยังอยู่และทำงานเหมือนเดิมทุกประการ · สลับไปโหมดรายการแล้วแถวชิปหายไป (ยังไม่มี toolbar ใหม่ — จะมาใน Task 7)

- [ ] **Step 5: Commit**

```bash
git add "src/app/(main)/repairs/requests/board-filters.tsx" "src/app/(main)/repairs/requests/requests-inbox.tsx"
git commit -m "refactor: extract board filters out of requests inbox"
```

---

### Task 5: `StatusPill` / `AssigneePill`

**Files:**
- Modify: `src/app/(main)/repairs/requests/shared.ts`
- Create: `src/app/(main)/repairs/requests/row-selects.tsx`

**Interfaces:**
- Consumes: `DropdownMenu*` จาก Task 2, `initials`/`avatarTone` จาก Task 1
- Produces:
  - ใน `shared.ts`: field `tint: string` เพิ่มในทุก entry ของ `ACCENT` · `EDITABLE_STATUSES: readonly ["new","reviewing","on_hold","closed"]` · `type EditableStatus = (typeof EDITABLE_STATUSES)[number]`
  - `<StatusPill row staff? disabled onStatus />` props: `{ row: Row; disabled: boolean; onStatus: (s: EditableStatus) => void }`
  - `<AssigneePill row staff nameOf disabled onAssign />` props: `{ row: Row; staff: Staff[]; nameOf: (email: string | null) => string | null; disabled: boolean; onAssign: (email: string | null) => void }`

- [ ] **Step 1: เพิ่ม `tint` และ `EDITABLE_STATUSES` ใน `shared.ts`**

แทนที่ block `export const ACCENT` เดิมทั้งก้อนด้วย:

```ts
export const ACCENT: Record<string, { bar: string; dot: string; text: string; ring: string; tint: string }> = {
  sky:     { bar: "bg-sky-500",     dot: "bg-sky-500",     text: "text-sky-600 dark:text-sky-400",         ring: "ring-sky-500/30",     tint: "border-sky-500/30 bg-sky-500/10" },
  amber:   { bar: "bg-amber-500",   dot: "bg-amber-500",   text: "text-amber-600 dark:text-amber-400",     ring: "ring-amber-500/30",   tint: "border-amber-500/30 bg-amber-500/10" },
  violet:  { bar: "bg-violet-500",  dot: "bg-violet-500",  text: "text-violet-600 dark:text-violet-400",   ring: "ring-violet-500/30",  tint: "border-violet-500/30 bg-violet-500/10" },
  cyan:    { bar: "bg-cyan-500",    dot: "bg-cyan-500",    text: "text-cyan-600 dark:text-cyan-400",       ring: "ring-cyan-500/30",    tint: "border-cyan-500/30 bg-cyan-500/10" },
  emerald: { bar: "bg-emerald-500", dot: "bg-emerald-500", text: "text-emerald-600 dark:text-emerald-400", ring: "ring-emerald-500/30", tint: "border-emerald-500/30 bg-emerald-500/10" },
};
```

เพิ่มต่อท้ายไฟล์:

```ts
/** สถานะที่แก้จากหน้ารายการได้ — "converted" ต้องเลือกอุปกรณ์ จึงทำได้แค่ในหน้ารายละเอียด */
export const EDITABLE_STATUSES = ["new", "reviewing", "on_hold", "closed"] as const;
export type EditableStatus = (typeof EDITABLE_STATUSES)[number];

/** คอลัมน์ของสถานะหนึ่ง ๆ (ใช้หา accent/ป้าย) */
export const COLUMN_BY_KEY = Object.fromEntries(COLUMNS.map((c) => [c.key, c])) as Record<ColumnKey, (typeof COLUMNS)[number]>;
```

- [ ] **Step 2: สร้าง `row-selects.tsx`**

```tsx
"use client";

import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { ACCENT, COLUMN_BY_KEY, EDITABLE_STATUSES, columnOf, type EditableStatus, type Row, type Staff } from "./shared";
import { useTicketLabels } from "./ticket-labels";
import { avatarTone, initials } from "./list-logic";

const PILL = "flex h-[34px] w-full min-w-0 items-center gap-2 rounded-lg border px-2.5 text-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50";

/** จุดสถานะเรืองแสง — currentColor มาจากคลาสสีข้อความที่ใส่คู่กัน */
function Dot({ accent }: { accent: { dot: string; text: string } }) {
  return <span className={cn("h-2 w-2 shrink-0 rounded-full shadow-[0_0_8px_currentColor]", accent.dot, accent.text)} />;
}

export function StatusPill({ row, disabled, onStatus }: { row: Row; disabled: boolean; onStatus: (s: EditableStatus) => void }) {
  const { status: labels } = useTicketLabels();
  const col = columnOf(row);
  const accent = ACCENT[COLUMN_BY_KEY[col].accent];
  const label = (k: string) => labels[k] ?? COLUMN_BY_KEY[k as typeof col]?.label ?? k;

  // แปลงเป็นใบซ่อมแล้ว → แก้จากที่นี่ไม่ได้ (กติกาเดียวกับ Select ในการ์ด)
  if (row.status === "converted") {
    return (
      <span title="แปลงเป็นใบซ่อมแล้ว — เปลี่ยนสถานะจากหน้ารายละเอียด"
        className={cn(PILL, accent.tint, "cursor-default text-foreground/80")}>
        <Dot accent={accent} />
        <span className="truncate">{label(col)}</span>
      </span>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" disabled={disabled} aria-label={`สถานะคำร้อง ${row.requestNo}`}
          className={cn(PILL, accent.tint, "text-foreground")}>
          <Dot accent={accent} />
          <span className="truncate">{label(row.status)}</span>
          <ChevronDown className="ml-auto h-3 w-3 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {EDITABLE_STATUSES.map((k) => {
          const a = ACCENT[COLUMN_BY_KEY[k].accent];
          return (
            <DropdownMenuItem key={k} onSelect={() => onStatus(k)}>
              <Dot accent={a} />
              {label(k)}
              {row.status === k && <Check className="ml-auto h-3.5 w-3.5 text-primary" />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Avatar({ name, email }: { name: string | null; email: string | null }) {
  return (
    <span className={cn("flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
      avatarTone(email), !name && "border border-dashed border-muted-foreground/40")}>
      {initials(name)}
    </span>
  );
}

export function AssigneePill({ row, staff, nameOf, disabled, onAssign }: { row: Row; staff: Staff[]; nameOf: (email: string | null) => string | null; disabled: boolean; onAssign: (email: string | null) => void }) {
  const current = nameOf(row.assignedToEmail);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" disabled={disabled || row.status === "closed"} aria-label={`ผู้รับผิดชอบคำร้อง ${row.requestNo}`}
          className={cn(PILL, "border-border bg-card/50 hover:border-primary/35")}>
          <Avatar name={current} email={row.assignedToEmail} />
          <span className={cn("truncate", current ? "text-foreground" : "text-muted-foreground")}>{current ?? "มอบหมาย"}</span>
          <ChevronDown className="ml-auto h-3 w-3 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">
        <DropdownMenuItem onSelect={() => onAssign(null)}>
          <Avatar name={null} email={null} />
          ยังไม่มอบหมาย
          {!row.assignedToEmail && <Check className="ml-auto h-3.5 w-3.5 text-primary" />}
        </DropdownMenuItem>
        {staff.map((s) =>
          s.email ? (
            <DropdownMenuItem key={s.email} onSelect={() => onAssign(s.email)}>
              <Avatar name={s.fullName ?? s.email} email={s.email} />
              <span className="truncate">{s.fullName ?? s.email}</span>
              {row.assignedToEmail === s.email && <Check className="ml-auto h-3.5 w-3.5 text-primary" />}
            </DropdownMenuItem>
          ) : null
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
```

- [ ] **Step 3: ตรวจ type + lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: ไม่มี error (ยังไม่มีใครเรียกใช้ component นี้ — ปกติ)

- [ ] **Step 4: รันเทสต์เดิมให้แน่ใจว่า `shared.ts` ที่แก้ไม่พัง**

Run: `npm test`
Expected: PASS ทั้งหมด

- [ ] **Step 5: Commit**

```bash
git add "src/app/(main)/repairs/requests/shared.ts" "src/app/(main)/repairs/requests/row-selects.tsx"
git commit -m "feat: status + assignee dropdown pills for compact rows"
```

---

### Task 6: `request-row.tsx`

**Files:**
- Create: `src/app/(main)/repairs/requests/request-row.tsx`

**Interfaces:**
- Consumes: `StatusPill`/`AssigneePill` (Task 5), `fmtRelDue` (Task 1)
- Produces:
  - `ROW_GRID: string` — คลาส grid ที่หัวตารางใน Task 7 ต้องใช้ตัวเดียวกัน
  - `<RequestRow>` props: `{ row: Row; staff: Staff[]; nameOf: (email: string | null) => string | null; nowMs: number; busy: boolean; selected: boolean; onToggle: () => void; onOpen: () => void; onStatus: (s: EditableStatus) => void; onAssign: (email: string | null) => void }`

- [ ] **Step 1: สร้างไฟล์**

```tsx
"use client";

import { memo } from "react";
import { Badge } from "@/components/ui/badge";
import { cn, formatDate } from "@/lib/utils";
import { Clock, Paperclip, MapPin, Wrench } from "lucide-react";
import { PRIORITY_META, REPAIR_STATUS, isOpenish, type EditableStatus, type Row, type Staff } from "./shared";
import { useTicketLabels } from "./ticket-labels";
import { fmtRelDue } from "./list-logic";
import { StatusPill, AssigneePill } from "./row-selects";

/** หัวตารางกับแถวต้องใช้ template เดียวกันเสมอ — export ไว้ใช้ร่วม */
export const ROW_GRID = "grid grid-cols-[34px_3.1fr_1.05fr_1.55fr_1.5fr_1.6fr_1.1fr] items-center gap-3";

/** แถบความเร่งด่วนซ้ายมือ — สีชุดเดียวกับการ์ดบนบอร์ด (text-* ทำให้ currentColor เรืองแสงตรงสี) */
const PRIO_BAR: Record<string, string> = {
  high: "bg-red-500 text-red-500",
  medium: "bg-sky-500 text-sky-500",
  low: "bg-slate-400 text-slate-400",
};

interface Props {
  row: Row;
  staff: Staff[];
  nameOf: (email: string | null) => string | null;
  nowMs: number;
  busy: boolean;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onStatus: (s: EditableStatus) => void;
  onAssign: (email: string | null) => void;
}

function RequestRowInner({ row: r, staff, nameOf, nowMs, busy, selected, onToggle, onOpen, onStatus, onAssign }: Props) {
  const { priority: prioLabels } = useTicketLabels();
  const pm = PRIORITY_META[r.priority] ?? PRIORITY_META.medium;
  const attachments = r.attachments.filter(Boolean).length;
  const due = fmtRelDue(r.dueDate, nowMs, !isOpenish(r.status));
  const types = r.problemTypes;

  return (
    <div
      className={cn(ROW_GRID, "relative rounded-xl border-b border-border/50 px-3 py-3 transition-colors",
        selected ? "bg-primary/[0.06]" : "hover:bg-muted/40", busy && "pointer-events-none opacity-60")}
    >
      {/*
        ปุ่มโปร่งใสทับทั้งแถว = คลิกที่ไหนก็เปิดรายละเอียด และ Tab เข้าถึงได้
        โดยไม่ต้องซ้อน <button> ไว้ในของที่เป็นปุ่มอยู่แล้ว (ซึ่งผิดหลัก a11y)
        ตัวควบคุมจริงวางทับด้วย relative z-10
      */}
      <button type="button" data-request-card={r.id} onClick={onOpen}
        aria-label={`เปิดรายละเอียดคำร้อง ${r.requestNo}`}
        className="absolute inset-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/45" />

      {/* 1. เลือก */}
      <span className="relative z-10 flex items-center">
        <input type="checkbox" checked={selected} onChange={onToggle} aria-label={`เลือกคำร้อง ${r.requestNo}`}
          className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
      </span>

      {/* 2. คำร้อง / รายละเอียด */}
      <div className="pointer-events-none relative flex min-w-0 items-stretch gap-3">
        <span className={cn("w-[3px] shrink-0 rounded-full shadow-[0_0_8px_currentColor]", PRIO_BAR[r.priority] ?? PRIO_BAR.medium)} />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-2xs text-primary">{r.requestNo}</span>
            <Badge className={cn("shrink-0", pm.className)}>{prioLabels[r.priority] ?? pm.short}</Badge>
            {r.overdue && (
              <span className="inline-flex shrink-0 items-center rounded-md border border-red-500/30 bg-red-500/10 px-1.5 text-2xs font-semibold text-red-600 dark:text-red-400">
                เกินกำหนด
              </span>
            )}
          </div>
          <div className="mt-0.5 truncate text-xs font-medium text-foreground">{r.description || "—"}</div>
          <div className="mt-0.5 flex items-center gap-2 truncate text-2xs text-muted-foreground/80">
            {r.location && <span className="inline-flex items-center gap-0.5"><MapPin className="h-3 w-3" />{r.location}</span>}
            {attachments > 0 && <span className="inline-flex items-center gap-0.5"><Paperclip className="h-3 w-3" />{attachments}</span>}
            {r.convertedTicket && (
              <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                <Wrench className="h-3 w-3" />{r.convertedTicket.ticketNo} · {REPAIR_STATUS[r.convertedTicket.status] ?? r.convertedTicket.status}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 3. ประเภท */}
      <div className="pointer-events-none relative min-w-0">
        {types.length === 0 ? (
          <span className="text-2xs text-muted-foreground">—</span>
        ) : (
          <span className="inline-flex max-w-full items-center gap-1">
            <Badge variant="secondary" className="truncate">{types[0]}</Badge>
            {types.length > 1 && <span className="shrink-0 text-2xs text-muted-foreground">+{types.length - 1}</span>}
          </span>
        )}
      </div>

      {/* 4. ผู้แจ้ง */}
      <div className="pointer-events-none relative min-w-0">
        <div className="truncate text-xs text-foreground">{r.reporterName}</div>
        <div className="truncate text-2xs text-muted-foreground">
          {[r.departmentName, formatDate(r.createdAt)].filter(Boolean).join(" · ")}
        </div>
      </div>

      {/* 5. สถานะ */}
      <div className="relative z-10 min-w-0">
        <StatusPill row={r} disabled={busy} onStatus={onStatus} />
      </div>

      {/* 6. ผู้รับผิดชอบ */}
      <div className="relative z-10 min-w-0">
        <AssigneePill row={r} staff={staff} nameOf={nameOf} disabled={busy} onAssign={onAssign} />
      </div>

      {/* 7. กำหนด */}
      <div className={cn("pointer-events-none relative inline-flex items-center gap-1.5 text-2xs font-semibold",
        due.overdue ? "text-red-600 dark:text-red-400" : isOpenish(r.status) ? "text-muted-foreground" : "text-muted-foreground/60")}>
        <Clock className="h-3 w-3 shrink-0" />{due.text}
      </div>
    </div>
  );
}

export const RequestRow = memo(RequestRowInner);
```

- [ ] **Step 2: ตรวจ type + lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: ไม่มี error

- [ ] **Step 3: Commit**

```bash
git add "src/app/(main)/repairs/requests/request-row.tsx"
git commit -m "feat: compact request row component"
```

---

### Task 7: `request-list.tsx` + ต่อเข้ากับ inbox (ยังไม่มี bulk)

**Files:**
- Create: `src/app/(main)/repairs/requests/request-list.tsx`
- Modify: `src/app/(main)/repairs/requests/requests-inbox.tsx`

**Interfaces:**
- Consumes: `RequestRow`, `ROW_GRID` (Task 6), `LIST_TABS`/`matchTab`/`tabCounts`/`listSort` (Task 1)
- Produces: `<RequestList>` props: `{ rows: Row[]; staff: Staff[]; nameOf: (email: string | null) => string | null; nowMs: number; busyIds: ReadonlySet<number>; onOpen: (r: Row) => void; onStatus: (r: Row, s: EditableStatus) => void; onAssign: (r: Row, email: string | null) => void }`
  (Task 9 จะเพิ่ม prop `onBulkStatus` / `onBulkAssign` เข้ามาอีก 2 ตัว)

- [ ] **Step 1: สร้าง `request-list.tsx`**

```tsx
"use client";

import { useMemo, useState } from "react";
import { ArrowDownWideNarrow } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { COLUMN_BY_KEY, type EditableStatus, type Row, type Staff } from "./shared";
import { useTicketLabels } from "./ticket-labels";
import { LIST_TABS, matchTab, tabCounts, listSort, type ListTabKey, type SortKey } from "./list-logic";
import { RequestRow, ROW_GRID } from "./request-row";
import { RequestCard } from "./request-card";

interface Props {
  rows: Row[];
  staff: Staff[];
  nameOf: (email: string | null) => string | null;
  nowMs: number;
  busyIds: ReadonlySet<number>;
  onOpen: (r: Row) => void;
  onStatus: (r: Row, s: EditableStatus) => void;
  onAssign: (r: Row, email: string | null) => void;
}

const HEAD = ["คำร้อง / รายละเอียด", "ประเภท", "ผู้แจ้ง", "สถานะ", "ผู้รับผิดชอบ", "กำหนด"];

export function RequestList({ rows, staff, nameOf, nowMs, busyIds, onOpen, onStatus, onAssign }: Props) {
  const { status: statusLabels } = useTicketLabels();
  const [tab, setTab] = useState<ListTabKey>("all");
  const [sort, setSort] = useState<SortKey>("prio");

  const counts = useMemo(() => tabCounts(rows), [rows]);
  const visible = useMemo(() => listSort(rows.filter((r) => matchTab(r, tab)), sort), [rows, tab, sort]);

  const tabLabel = (t: (typeof LIST_TABS)[number]) =>
    t.label ?? statusLabels[t.key] ?? COLUMN_BY_KEY[t.key as never]?.label ?? t.key;

  return (
    <div className="space-y-3">
      {/* ---------- toolbar: แท็บกรอง (เลือกทีละอัน) + ปุ่มเรียง ---------- */}
      <div className="flex flex-wrap items-center gap-2">
        {LIST_TABS.map((t) => {
          const active = tab === t.key;
          return (
            <button key={t.key} type="button" onClick={() => setTab(t.key)} aria-pressed={active}
              className={cn("flex h-8 items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                active ? "neb-pill-active" : "neb-pill")}>
              {!active && t.dot && <span className={cn("h-1.5 w-1.5 rounded-full", t.dot)} />}
              {tabLabel(t)}
              <span className={cn("rounded-full px-1.5 text-2xs font-semibold tabular-nums", active ? "bg-primary/20" : "bg-muted text-muted-foreground")}>
                {counts[t.key]}
              </span>
            </button>
          );
        })}

        <button type="button" onClick={() => setSort((s) => (s === "prio" ? "recent" : "prio"))}
          className="ml-auto flex h-8 items-center gap-1.5 rounded-xl border border-border px-3 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          <ArrowDownWideNarrow className="h-3.5 w-3.5" />
          เรียง: {sort === "prio" ? "ความเร่งด่วน" : "ล่าสุด"}
        </button>
      </div>

      {/* ---------- ตาราง (จอกว้าง) ---------- */}
      <div className="hidden min-[1100px]:block">
        {visible.length === 0 ? (
          <Card className="p-10 text-center text-sm text-muted-foreground">ไม่มีคำร้องในหมวดนี้</Card>
        ) : (
          <>
            <div className={cn(ROW_GRID, "px-3 pb-2 text-2xs font-semibold uppercase tracking-wide text-muted-foreground/70")}>
              <span />
              {HEAD.map((h) => <span key={h}>{h}</span>)}
            </div>
            <div>
              {visible.map((r) => (
                <RequestRow key={r.id} row={r} staff={staff} nameOf={nameOf} nowMs={nowMs}
                  busy={busyIds.has(r.id)} selected={false} onToggle={() => {}}
                  onOpen={() => onOpen(r)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)} />
              ))}
            </div>
          </>
        )}
      </div>

      {/* ---------- จอแคบ: กลับไปใช้การ์ดเดิม (grid 7 คอลัมน์แคบเกินไป) ---------- */}
      <div className="space-y-2 min-[1100px]:hidden">
        {visible.length === 0 ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">ไม่มีคำร้องในหมวดนี้</Card>
        ) : (
          visible.map((r) => (
            <RequestCard key={r.id} row={r} staff={staff} nameOf={nameOf} busy={busyIds.has(r.id)} wide
              onOpen={() => onOpen(r)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)} />
          ))
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: ต่อเข้ากับ inbox**

ใน `requests-inbox.tsx`:

เพิ่ม import: `import { RequestList } from "./request-list";`

แทนที่บล็อกเรนเดอร์เนื้อหาเดิม (ตั้งแต่ `{filtered.length === 0 ? (` จนถึงก่อน `{detailRow && …}`) ด้วย:

```tsx
      {view === "board" ? (
        filtered.length === 0 ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">ไม่มีรายการที่ตรงเงื่อนไข</Card>
        ) : (
          <RequestBoard rows={filtered} staff={staff} nameOf={nameOf} busyIds={busyIds}
            onOpen={(r) => setDetailId(r.id)} onStatus={onStatus} onAssign={onAssign} onDropCard={onDropCard} mobileColumn={mobileColumn} />
        )
      ) : (
        <RequestList rows={baseSearched} staff={staff} nameOf={nameOf} nowMs={nowMs} busyIds={busyIds}
          onOpen={(r) => setDetailId(r.id)} onStatus={onStatus} onAssign={onAssign} />
      )}
```

โหมดรายการต้องได้ rows ที่ผ่าน "ค้นหา" อย่างเดียว (ตัวกรอง overdue/unassigned/column เป็นของ board) — แก้ `baseFiltered` โดยแยกขั้นค้นหาออกมาเป็น `baseSearched`:

```tsx
  // ผ่านช่องค้นหาอย่างเดียว — โหมดรายการใช้ชุดนี้ (มีแท็บกรองของตัวเอง)
  const baseSearched = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return live;
    return live.filter((r) =>
      [r.requestNo, r.reporterName, r.departmentName, r.location, r.description].filter(Boolean).join(" ").toLowerCase().includes(q)
    );
  }, [live, search]);

  // + ตัวกรองของบอร์ด แต่ยังไม่กรองตามคอลัมน์ — ใช้คำนวณ colCounts ให้ตัวเลขบนชิปนิ่ง
  const baseFiltered = useMemo(
    () => baseSearched.filter((r) => (!overdueOnly || r.overdue) && (!unassignedOnly || !r.assignedToEmail)),
    [baseSearched, overdueOnly, unassignedOnly]
  );
```

`RequestCard` ยังถูกใช้ใน `request-list.tsx` แล้ว — ลบ import `RequestCard` ออกจาก `requests-inbox.tsx` ถ้าไม่มีที่ใช้เหลือ (ตรวจด้วย `grep -n "RequestCard" "src/app/(main)/repairs/requests/requests-inbox.tsx"`)

- [ ] **Step 3: ตรวจ type + lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: ไม่มี error

- [ ] **Step 4: ตรวจด้วยตาในเบราว์เซอร์**

เปิด `http://localhost:3000/repairs/requests` → กดโหมด "รายการ"
Expected:
- เห็นแถบแท็บ 8 อัน พร้อมตัวเลข · กดแล้วรายการเปลี่ยนตาม · ตัวเลขตรงกับจำนวนแถวที่แสดง
- แถวเป็น compact rows 7 คอลัมน์ · แถบสีความเร่งด่วนเรืองแสงด้านซ้าย
- กด pill สถานะ → เมนูเปิด เลือกแล้วสถานะเปลี่ยนทันทีและตัวเลขบนแท็บอัปเดต
- กด pill ผู้รับผิดชอบ → เลือกคนได้
- คลิกที่ตัวแถว (ไม่ใช่ pill) → เปิด dialog รายละเอียด · กด pill แล้ว dialog **ไม่**เปิด
- กดปุ่ม "เรียง:" สลับลำดับได้
- สลับธีม light/dark แล้วอ่านออกทั้งคู่
- ย่อหน้าต่างให้แคบกว่า 1100px → เปลี่ยนเป็นการ์ดเดิมอัตโนมัติ
- สลับกลับไปโหมดบอร์ด → ทุกอย่างเหมือนเดิม

- [ ] **Step 5: Commit**

```bash
git add "src/app/(main)/repairs/requests/request-list.tsx" "src/app/(main)/repairs/requests/requests-inbox.tsx"
git commit -m "feat: compact-row list view with filter tabs and sort"
```

---

### Task 8: Bulk server actions

**Files:**
- Modify: `src/lib/actions/repair-requests.ts`
- Create: `src/lib/actions/repair-requests.test.ts`

**Interfaces:**
- Produces:
  - `type BulkResult = { success: boolean; done: number; skipped: number; error?: string }`
  - `bulkUpdateRequestStatus(ids: number[], status: "new" | "reviewing" | "on_hold" | "closed"): Promise<BulkResult>`
  - `bulkAssignRequests(ids: number[], email: string | null): Promise<BulkResult>`
  - `pickBulkTargets(rows: { id: number; status: string }[], op: "status" | "assign"): number[]` (export ไว้เพื่อเทสต์)

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

สร้าง `src/lib/actions/repair-requests.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickBulkTargets } from "./repair-requests";

test("เปลี่ยนสถานะ: ข้ามใบที่แปลงเป็นใบซ่อมแล้ว", () => {
  const rows = [
    { id: 1, status: "new" },
    { id: 2, status: "converted" },
    { id: 3, status: "closed" },
  ];
  assert.deepEqual(pickBulkTargets(rows, "status"), [1, 3]);
});

test("มอบหมาย: ข้ามใบที่ปิดแล้ว", () => {
  const rows = [
    { id: 1, status: "new" },
    { id: 2, status: "closed" },
    { id: 3, status: "converted" },
  ];
  assert.deepEqual(pickBulkTargets(rows, "assign"), [1, 3]);
});

test("ไม่มีอะไรให้ทำ → array ว่าง", () => {
  assert.deepEqual(pickBulkTargets([], "status"), []);
});
```

- [ ] **Step 2: รันเทสต์ให้เห็นว่าไม่ผ่าน**

Run: `npx tsx --test src/lib/actions/repair-requests.test.ts`
Expected: FAIL — `pickBulkTargets` ไม่มีอยู่จริง (`is not a function` หรือ export error)

- [ ] **Step 3: เขียน implementation**

เพิ่มต่อท้าย `src/lib/actions/repair-requests.ts`:

```ts
export type BulkResult = { success: boolean; done: number; skipped: number; error?: string };

/** จำกัดจำนวนต่อครั้ง — กันคนกด "เลือกทั้งหมด" แล้วยิงทั้งฐานในทีเดียว */
const BULK_MAX = 200;

/**
 * คัดว่าแถวไหน "ทำได้จริง" — กติกาเดียวกับที่ pill ในหน้ารายการถูก disable
 * - เปลี่ยนสถานะ: ข้าม converted (ต้องเลือกอุปกรณ์ ทำได้แค่ในหน้ารายละเอียด)
 * - มอบหมาย: ข้าม closed (งานจบแล้ว)
 * แยกเป็นฟังก์ชันบริสุทธิ์เพื่อเทสต์ได้โดยไม่ต้องต่อฐานข้อมูล
 */
export function pickBulkTargets(rows: { id: number; status: string }[], op: "status" | "assign"): number[] {
  const blocked = op === "status" ? "converted" : "closed";
  return rows.filter((r) => r.status !== blocked).map((r) => r.id);
}

export async function bulkUpdateRequestStatus(ids: number[], status: Exclude<RequestStatusValue, "converted">): Promise<BulkResult> {
  try {
    const op = await requireCap("repair:write");
    if (ids.length === 0) return { success: true, done: 0, skipped: 0 };
    if (ids.length > BULK_MAX) return { success: false, done: 0, skipped: 0, error: `เลือกได้ไม่เกิน ${BULK_MAX} รายการต่อครั้ง` };

    const rows = await prisma.repairRequest.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true, status: true, requestNo: true },
    });
    const targets = new Set(pickBulkTargets(rows, "status"));

    // ตรรกะ closedAt ต้องตรงกับ updateRequestStatus เป๊ะ (ใช้คิด KPI เวลาปิดงาน)
    const closedAt = status === "closed" ? new Date() : status === "reviewing" || status === "new" ? null : undefined;

    for (const r of rows) {
      if (!targets.has(r.id)) continue;
      await prisma.repairRequest.update({
        where: { id: r.id },
        data: { status, ...(closedAt !== undefined ? { closedAt } : {}) },
      });
      // logAudit ต่อ 1 คำร้อง — updateMany จะข้ามตรงนี้ ทำให้ตอบผู้ตรวจไม่ได้ว่าใครปิดเรื่องไหน
      await logAudit({
        entity: "repair_request", entityId: r.id, entityRef: r.requestNo, action: "update",
        summary: `เปลี่ยนสถานะ ${STATUS_TH[r.status as RequestStatusValue] ?? r.status} → ${STATUS_TH[status]} (แก้หลายรายการ)`,
        byEmail: op.email,
      });
    }

    revalidatePath("/repairs/requests");
    return { success: true, done: targets.size, skipped: ids.length - targets.size };
  } catch (e) {
    return { success: false, done: 0, skipped: 0, error: (e as Error).message };
  }
}

export async function bulkAssignRequests(ids: number[], email: string | null): Promise<BulkResult> {
  try {
    const op = await requireCap("repair:write");
    if (ids.length === 0) return { success: true, done: 0, skipped: 0 };
    if (ids.length > BULK_MAX) return { success: false, done: 0, skipped: 0, error: `เลือกได้ไม่เกิน ${BULK_MAX} รายการต่อครั้ง` };

    const to = email?.trim() || null;
    const rows = await prisma.repairRequest.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true, status: true, requestNo: true },
    });
    const targets = new Set(pickBulkTargets(rows, "assign"));

    for (const r of rows) {
      if (!targets.has(r.id)) continue;
      await prisma.repairRequest.update({ where: { id: r.id }, data: { assignedToEmail: to } });
      await logAudit({
        entity: "repair_request", entityId: r.id, entityRef: r.requestNo, action: "update",
        summary: to ? `มอบหมายให้ ${to} (แก้หลายรายการ)` : "ยกเลิกการมอบหมาย (แก้หลายรายการ)",
        byEmail: op.email,
      });
    }

    revalidatePath("/repairs/requests");
    return { success: true, done: targets.size, skipped: ids.length - targets.size };
  } catch (e) {
    return { success: false, done: 0, skipped: 0, error: (e as Error).message };
  }
}
```

- [ ] **Step 4: รันเทสต์ให้ผ่าน**

Run: `npx tsx --test src/lib/actions/repair-requests.test.ts`
Expected: PASS ทั้ง 3 เทสต์

หมายเหตุ: ไฟล์นี้มี `"use server"` อยู่บนสุด — Next.js บังคับให้ทุก export เป็น async function
`pickBulkTargets` เป็น sync จึงจะทำให้ build พัง **ถ้า** ปล่อยไว้ในไฟล์นี้ ให้ย้ายไปไฟล์ใหม่
`src/lib/actions/repair-requests.pure.ts` (ไม่มี `"use server"`) แล้วให้ `repair-requests.ts`
`import { pickBulkTargets } from "./repair-requests.pure"` และเทสต์ import จากไฟล์ pure แทน:

```ts
import { pickBulkTargets } from "./repair-requests.pure";
```

ทำขั้นนี้เสมอ (ไม่ใช่ทางเลือก) — `"use server"` ไม่ยอมให้ export ค่าที่ไม่ใช่ async function

- [ ] **Step 5: รันเทสต์ทั้งหมด + ตรวจ type**

Run: `npm test && npx tsc --noEmit`
Expected: PASS ทั้งหมด ไม่มี type error

- [ ] **Step 6: Commit**

```bash
git add src/lib/actions/repair-requests.ts src/lib/actions/repair-requests.pure.ts src/lib/actions/repair-requests.test.ts
git commit -m "feat: bulk assign + bulk status server actions with per-row audit"
```

---

### Task 9: เลือกหลายรายการ + แถบ bulk

**Files:**
- Modify: `src/app/(main)/repairs/requests/requests-inbox.tsx`
- Modify: `src/app/(main)/repairs/requests/request-list.tsx`

**Interfaces:**
- Consumes: `bulkUpdateRequestStatus`, `bulkAssignRequests` (Task 8)
- Produces: prop ใหม่บน `<RequestList>`: `onBulkStatus: (ids: number[], s: EditableStatus) => void` และ `onBulkAssign: (ids: number[], email: string | null) => void`

- [ ] **Step 1: ให้ optimistic reducer รับหลายรายการ + เพิ่ม `actBulk` ใน inbox**

ใน `requests-inbox.tsx` แทนที่ `useOptimistic` เดิมด้วย:

```tsx
  // การ์ด/แถวขยับทันทีที่กด ไม่ต้องรอ server — รับได้ทั้งใบเดียวและหลายใบพร้อมกัน
  const [rows, applyPatch] = useOptimistic(requests, (state: Row[], patch: Patch | Patch[]) => {
    const list = Array.isArray(patch) ? patch : [patch];
    const byId = new Map(list.map((p) => [p.id, p]));
    return state.map((r) => (byId.has(r.id) ? { ...r, ...byId.get(r.id)! } : r));
  });
```

เพิ่ม import: `import { assignRequest, updateRequestStatus, bulkAssignRequests, bulkUpdateRequestStatus } from "@/lib/actions/repair-requests";`

เพิ่มฟังก์ชันถัดจาก `act`:

```tsx
  // สั่งงานหลายใบพร้อมกัน — optimistic ทั้งชุด แล้วรายงานตามจริงว่าทำได้กี่ใบ ข้ามกี่ใบ
  const actBulk = (
    ids: number[],
    patch: Omit<Patch, "id">,
    fn: () => Promise<{ success: boolean; done: number; skipped: number; error?: string }>,
    verb: string
  ) => {
    if (ids.length === 0) return;
    setBusyIds((s) => { const n = new Set(s); ids.forEach((i) => n.add(i)); return n; });
    startRow(async () => {
      applyPatch(ids.map((id) => ({ id, ...patch })));
      try {
        const r = await fn();
        if (r.success) {
          toast.success(`${verb} ${r.done} รายการ${r.skipped > 0 ? ` · ข้าม ${r.skipped} (แก้จากหน้ารายการไม่ได้)` : ""}`);
          router.refresh();
        } else {
          toast.error(r.error ?? "ผิดพลาด");
        }
      } finally {
        setBusyIds((s) => { const n = new Set(s); ids.forEach((i) => n.delete(i)); return n; });
      }
    });
  };

  const onBulkStatus = (ids: number[], status: EditableStatus) =>
    actBulk(ids, { status }, () => bulkUpdateRequestStatus(ids, status), "อัปเดตสถานะ");
  const onBulkAssign = (ids: number[], email: string | null) =>
    actBulk(ids, { assignedToEmail: email }, () => bulkAssignRequests(ids, email), email ? "มอบหมาย" : "ยกเลิกการมอบหมาย");
```

เพิ่ม `EditableStatus` เข้าไปใน import จาก `./shared`

ส่ง prop ใหม่ให้ `<RequestList>`:

```tsx
        <RequestList rows={baseSearched} staff={staff} nameOf={nameOf} nowMs={nowMs} busyIds={busyIds}
          onOpen={(r) => setDetailId(r.id)} onStatus={onStatus} onAssign={onAssign}
          onBulkStatus={onBulkStatus} onBulkAssign={onBulkAssign} />
```

- [ ] **Step 2: เพิ่ม state การเลือก + แถบ bulk ใน `request-list.tsx`**

เพิ่ม import:

```tsx
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ArrowDownWideNarrow } from "lucide-react";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { EDITABLE_STATUSES } from "./shared";
```

เพิ่ม 2 props ใน `interface Props`:

```tsx
  onBulkStatus: (ids: number[], s: EditableStatus) => void;
  onBulkAssign: (ids: number[], email: string | null) => void;
```

เพิ่ม state และ derived ใต้ `const [sort, setSort] = …`:

```tsx
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());

  // เปลี่ยนแท็บหรือคำค้น → ล้างการเลือก กันสั่งงานใส่แถวที่มองไม่เห็นอยู่
  const rowsKey = rows.length;
  useEffect(() => { setSelected(new Set()); }, [tab, rowsKey]);

  const visibleIds = useMemo(() => visible.map((r) => r.id), [visible]);
  const selectedIds = useMemo(() => visibleIds.filter((id) => selected.has(id)), [visibleIds, selected]);
  const allSelected = visibleIds.length > 0 && selectedIds.length === visibleIds.length;

  const toggleRow = (id: number) =>
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(visibleIds));
  const clearSelection = () => setSelected(new Set());

  // checkbox หัวตาราง: indeterminate ตั้งผ่าน DOM ได้อย่างเดียว (ไม่มี attribute ใน React)
  const headRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (headRef.current) headRef.current.indeterminate = selectedIds.length > 0 && !allSelected;
  }, [selectedIds.length, allSelected]);
```

วางแถบ bulk ไว้ระหว่าง toolbar กับตาราง:

```tsx
      {/* ---------- แถบสั่งงานหลายรายการ ---------- */}
      {selectedIds.length > 0 && (
        <div role="status" aria-live="polite"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/25 bg-primary/[0.07] px-4 py-2.5">
          <span className="text-xs font-semibold text-primary">เลือก {selectedIds.length} รายการ</span>
          <span className="h-4 w-px bg-border" />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="flex items-center gap-1.5 rounded-lg border border-border bg-card/60 px-3 py-1.5 text-2xs text-foreground transition-colors hover:border-primary/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                มอบหมาย <ChevronDown className="h-3 w-3" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">
              <DropdownMenuItem onSelect={() => { onBulkAssign(selectedIds, null); clearSelection(); }}>ยังไม่มอบหมาย</DropdownMenuItem>
              {staff.map((s) => s.email ? (
                <DropdownMenuItem key={s.email} onSelect={() => { onBulkAssign(selectedIds, s.email); clearSelection(); }}>
                  <span className="truncate">{s.fullName ?? s.email}</span>
                </DropdownMenuItem>
              ) : null)}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="flex items-center gap-1.5 rounded-lg border border-border bg-card/60 px-3 py-1.5 text-2xs text-foreground transition-colors hover:border-primary/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                เปลี่ยนสถานะ <ChevronDown className="h-3 w-3" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {EDITABLE_STATUSES.map((k) => (
                <DropdownMenuItem key={k} onSelect={() => { onBulkStatus(selectedIds, k); clearSelection(); }}>
                  {statusLabels[k] ?? COLUMN_BY_KEY[k].label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <button type="button" onClick={clearSelection}
            className="ml-auto text-2xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
            ยกเลิก
          </button>
        </div>
      )}
```

แก้หัวตาราง: เปลี่ยน `<span />` ตัวแรกเป็น checkbox เลือกทั้งหมด

```tsx
              <span className="flex items-center">
                <input ref={headRef} type="checkbox" checked={allSelected} onChange={toggleAll}
                  aria-label="เลือกทุกคำร้องที่แสดงอยู่"
                  className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
              </span>
```

แก้การเรนเดอร์แถวให้ต่อ selection จริง:

```tsx
                <RequestRow key={r.id} row={r} staff={staff} nameOf={nameOf} nowMs={nowMs}
                  busy={busyIds.has(r.id)} selected={selected.has(r.id)} onToggle={() => toggleRow(r.id)}
                  onOpen={() => onOpen(r)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)} />
```

- [ ] **Step 3: ตรวจ type + lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: ไม่มี error

- [ ] **Step 4: ตรวจด้วยตาในเบราว์เซอร์**

เปิดโหมดรายการที่จอกว้างกว่า 1100px
Expected:
- ติ๊ก checkbox 1 แถว → แถบ bulk โผล่ พื้นหลังแถวเปลี่ยนสี
- ติ๊กหัวตาราง → เลือกทุกแถวที่แสดง · ติ๊กบางส่วน → checkbox หัวตารางเป็นขีดกลาง (indeterminate)
- เลือกหลายแถว → "เปลี่ยนสถานะ" → เลือกสถานะ → ทุกแถวขยับพร้อมกัน และมี toast บอกจำนวน
- ถ้าในชุดที่เลือกมีใบที่แปลงเป็นใบซ่อมแล้ว → toast บอก "ข้าม N"
- "มอบหมาย" ทำงานเช่นเดียวกัน
- กด "ยกเลิก" → แถบหาย การเลือกหมด
- เปลี่ยนแท็บ → การเลือกถูกล้างอัตโนมัติ

- [ ] **Step 5: Commit**

```bash
git add "src/app/(main)/repairs/requests/requests-inbox.tsx" "src/app/(main)/repairs/requests/request-list.tsx"
git commit -m "feat: multi-select rows with bulk assign + bulk status bar"
```

---

### Task 10: ตรวจรับงานและเก็บกวาด

**Files:**
- Modify: (เท่าที่จำเป็นจากผลตรวจ)

- [ ] **Step 1: รันชุดตรวจทั้งหมด**

Run: `npm test`
Expected: PASS ทุกไฟล์ ไม่มี fail

Run: `npx tsc --noEmit`
Expected: ไม่มี output (ไม่มี error)

Run: `npm run lint`
Expected: `✔ No ESLint warnings or errors`

- [ ] **Step 2: ไล่เช็กเกณฑ์ว่าเสร็จตาม spec ทีละข้อในเบราว์เซอร์**

เปิด `http://localhost:3000/repairs/requests` แล้วยืนยันทีละข้อ:

1. โหมดรายการแสดง compact rows 7 คอลัมน์ ทั้งธีม light และ dark
2. แท็บกรองได้ถูกต้อง ตัวเลขบนแท็บตรงกับจำนวนแถวที่แสดงจริง
3. คำร้องที่แปลงเป็นใบซ่อมแล้วและใบซ่อมยังไม่ปิด อยู่ในแท็บ "ส่งซ่อมอยู่" ไม่ใช่ "ปิดแล้ว"
4. เปลี่ยนสถานะ/มอบหมายจาก pill ในแถวได้ ผลขึ้นทันที
5. เลือกหลายแถวแล้วสั่งงานพร้อมกันได้ ใบที่ `converted` ถูกข้ามและรายงานใน toast
6. คลิกแถวเปิด dialog ได้ · กด pill แล้ว dialog ไม่เปิด · ปิด dialog แล้วโฟกัสกลับมาที่แถวเดิม
7. กด Tab ไล่ทั้งแถวได้: ปุ่มเปิดรายละเอียด → checkbox → pill สถานะ → pill ผู้รับผิดชอบ · กด Escape ปิดเมนูได้
8. โหมดบอร์ดทำงานเหมือนเดิมทุกอย่าง (ลากการ์ด, ชิปกรอง, แท็บจอเล็ก)
9. ย่อหน้าต่างต่ำกว่า 1100px → กลับเป็นการ์ดเดิม

- [ ] **Step 3: ตรวจว่า audit log ถูกเขียนจริง**

หลังสั่ง bulk เปลี่ยนสถานะ 2 รายการ ให้เปิดหน้าประวัติการแก้ไข (หรือ query ตาราง `audit_logs`)
Expected: มี record ของ `repair_request` เท่ากับจำนวนใบที่แก้จริง แต่ละ record มี `entityRef` เป็นเลข `RQ-…`
และ summary ลงท้ายด้วย "(แก้หลายรายการ)"

- [ ] **Step 4: Commit ถ้ามีการแก้เพิ่ม**

```bash
git status
# ถ้ามีไฟล์ค้าง:
git add -A
git commit -m "fix: polish compact request list after verification pass"
```

- [ ] **Step 5: รวมงานเข้า main**

ใช้ skill `superpowers:finishing-a-development-branch` เพื่อเลือกวิธีรวมงาน (merge / PR / cleanup)

---

## Self-Review

**Spec coverage:**

| ข้อกำหนดใน spec | Task |
|---|---|
| แทนเฉพาะ list view, board คงเดิม | 4, 7 |
| ป้ายจาก `useTicketLabels()` | 5, 7 (constraint ทั่วทั้งแผน) |
| tab pills 8 อัน เลือกทีละอัน มี count | 1, 7 |
| ปุ่มเรียง 2 แบบ | 1, 7 |
| grid 7 คอลัมน์ template เดียวกับหัวตาราง | 6 (`ROW_GRID`), 7 |
| แถบ priority เรืองแสง | 6 |
| บรรทัดที่ 3: สถานที่ · รูปแนบ · เลขใบซ่อม | 6 |
| StatusPill + ล็อกเมื่อ converted | 5 |
| AssigneePill + ปิดเมื่อ closed | 5 |
| เวลาสัมพัทธ์ + `serverNow` | 1, 3, 6 |
| คลิกทั้งแถวเปิด dialog ด้วยปุ่มทับ | 6 |
| เลือกหลายรายการ + indeterminate + ล้างเมื่อเปลี่ยนแท็บ | 9 |
| แถบ bulk + `aria-live` | 9 |
| bulk actions ไม่ใช้ updateMany, audit ต่อใบ, จำกัด 200 | 8 |
| optimistic รับ array + rollback + busyIds | 9 |
| จอเล็ก fallback การ์ดเดิม | 7 |
| unit tests | 1, 8 |
| เกณฑ์ว่าเสร็จ 7 ข้อ | 10 |

ครบทุกข้อ ไม่มีช่องว่าง

**Placeholder scan:** ไม่มี TBD/TODO · ทุก step ที่แก้โค้ดมีโค้ดจริง · ไม่มี "เหมือน Task N"

**Type consistency:** `EditableStatus` (Task 5) ใช้ตรงกันใน 6/7/9 · `ROW_GRID` (Task 6) ใช้ใน 7 · `BulkResult` (Task 8) ตรงกับ signature ของ `actBulk` ใน Task 9 · `pickBulkTargets` ย้ายไป `repair-requests.pure.ts` ทั้งใน implementation และไฟล์เทสต์ · `serverNow` (Task 3) → `nowMs: number` ส่งต่อถึง `RequestRow` ใน Task 6/7
