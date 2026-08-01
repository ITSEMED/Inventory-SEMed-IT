# แผน 3/3: หน้า `/loans` — แท็บตามสถานะ + หน้าใบเต็ม + แยกปฏิทิน/ประวัติ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** รื้อหน้า `/loans` จาก "การ์ดกองเดียวไม่แยกสถานะ" เป็นคิวงานที่ใช้งานจริงได้ — แท็บตามสถานะ,
คลิกทั้งแถวไปหน้าใบเต็มที่มี URL แชร์ได้, แยกปฏิทิน/ประวัติออกเป็นหน้าของตัวเอง

**Architecture:** ใช้คอมโพเนนต์ที่มีอยู่แล้วทั้งหมด — `StatTile`/`StatDetailDialog`, `Fact`/`FactGrid`/
`LongTextCard`/`MetaFooter` (จาก `repair-timeline.tsx`), `DataTable` (พร้อม `dateRange`), `EventCalendar`,
`LoanCustodyDialog` (จาก Plan 2) — ไม่มีคอมโพเนนต์ layout ใหม่ให้สร้าง มีแค่คอมโพเนนต์นำเสนอเล็กๆ 1 ตัว
(`loan-timeline.tsx`) สำหรับไทม์ไลน์สถานะ 4 ขั้นในหน้าใบเต็ม

**Tech Stack:** Next.js 15 (App Router) · React 19 · Prisma · TypeScript · `node:test`

## Global Constraints

- **ห้ามรัน `npm run build` ขณะ `next dev` ทำงานอยู่**
- **ห้ามส่ง React component (ไอคอน lucide) เป็น prop จาก server component ไป client component**
  ส่งเป็น string key แล้วให้ client map เอง (`EventCalendar`'s `CalendarKindMeta` ไม่มี `Icon` อยู่แล้ว
  ตามบทเรียนจาก `/repairs/calendar` — ห้ามเพิ่มกลับเข้าไป)
  `Fact`/`FactGrid`/`LongTextCard`/`MetaFooter` รับ `Icon: LucideIcon` ได้ตรงๆ เพราะ**ไม่ใช่** `"use client"`
  และถูก render อยู่ในต้นไม้ server component เดียวกัน (แพตเทิร์นเดียวกับ `repairs/[ticketNo]/page.tsx`)
- แท็บในระบบนี้เป็น client-side `useState` ล้วน ไม่ sync กับ URL (ดูตัวอย่างจริงที่ `repair-detail-tabs.tsx`
  ที่ใช้ทั่วทั้งแอปแล้ว) — Plan นี้เดินตามแพตเทิร์นเดิม ไม่ใช่เบี่ยงจากมัน
- ข้อความ UI ทั้งหมดเป็นภาษาไทย
- เทสใหม่ทุกไฟล์ใช้ `node:test` + `node:assert/strict` วางคู่ไฟล์ที่เทส · รัน `npx tsx --test <path>`
- ตรวจ type: `npx tsc --noEmit` — มี error เดิม 1 จุดที่ไม่เกี่ยวข้อง (`src/lib/agent-computers/limits.test.ts`)
- `git commit` ทุก task ลงท้ายด้วย `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>`
- ไม่มีการแตะ schema/migration ในแผนนี้ — ฟิลด์ทั้งหมดที่ใช้ (`handoverAt`, `returnedAt`, `handoverByName`,
  ฯลฯ) มีอยู่แล้วจาก Plan 2 (migration `20260801000000_loan_handover_return`)
- `STAT_TILE_ACCENTS` มีแค่ `primary` / `emerald` / `amber` / `violet` / `red` — **ไม่มี `sky`**
  สเปกเดิมพูดถึงสี "sky" สำหรับการ์ด "รออนุมัติ" ซึ่งไม่มี token นี้จริง ในแผนนี้ใช้ `primary` แทน
  (ตัดสินใจแล้ว ไม่ต้องถามระหว่างทำ)

---

## File Structure

| ไฟล์ | หน้าที่ | Task |
|---|---|---|
| `src/app/(main)/loans/calendar/page.tsx` (ใหม่) | ปฏิทินการจอง แยกจากหน้าหลัก | 1 |
| `src/components/loans/loan-status-tabs.tsx` (ใหม่) | แถบแท็บสถานะ (client, filter ในตัว) ใช้ที่ `/loans` | 4 |
| `src/components/loans/loan-timeline.tsx` (ใหม่) | ไทม์ไลน์สถานะ 4 ขั้น (pure, render ฝั่ง server ได้) ใช้ที่ `/loans/[loanNo]` | 3 |
| `src/components/repairs/repair-history-table.tsx` | อ้างอิงแพตเทิร์นเท่านั้น ไม่แก้ | - |
| `src/components/loans/loan-history-table.tsx` (ใหม่) | ตารางประวัติ ใช้ `DataTable` + `dateRange` | 2 |
| `src/app/(main)/loans/history/page.tsx` (ใหม่) | หน้าประวัติ แยกจากหน้าหลัก | 2 |
| `src/app/(main)/loans/report/page.tsx` | แก้ 1 บรรทัด: ลบ caveat ที่ล้าสมัยเรื่อง "ยังไม่เก็บวันคืนจริง" | 2 |
| `src/app/(main)/loans/[loanNo]/page.tsx` (ใหม่) | หน้าใบเต็ม | 3 |
| `src/components/loans/loans-view.tsx` | ตัดปฏิทิน+ประวัติออก, เพิ่มแท็บสถานะ, ทั้งแถวกดได้, แสดง `purpose` | 4 |
| `src/app/(main)/loans/page.tsx` | ตัด query ปฏิทิน/ประวัติที่ไม่ใช้แล้ว, เพิ่มปุ่มลิงก์ปฏิทิน/ประวัติ | 4 |
| `src/components/loans/loan-stats.tsx` | เปลี่ยนจาก `StatCard` ภายในไฟล์เป็น `StatTile`, เพิ่ม `onSelect` ต่อการ์ด | 4 |
| `src/components/layout/sidebar.tsx` | เพิ่มเมนู "ประวัติการยืม" | 5 |

---

## Task 1: `/loans/calendar` — แยกปฏิทินออกจากหน้าหลัก

**Files:**
- Create: `src/app/(main)/loans/calendar/page.tsx`
- Modify: `src/components/loans/loans-view.tsx` (ลบส่วนปฏิทินออก — ทำใน Task 4 พร้อมกับงานอื่นของไฟล์นี้
  เพื่อไม่ให้ diff ของไฟล์นี้กระจายหลาย task; Task 1 สร้างแค่หน้าใหม่ที่ยืนได้เองก่อน)

**Interfaces:**
- Consumes: `EventCalendar`, `CalendarEvent`, `CalendarKindMeta` (มีอยู่แล้ว ไม่แก้)
- Produces: route `/loans/calendar` — ไม่มีอะไรให้ task อื่นต่อจากนี้

- [ ] **Step 1: สร้างหน้าปฏิทิน** — คัดลอกโครงจาก `src/app/(main)/repairs/calendar/page.tsx` ที่มีอยู่แล้ว
  (แพตเทิร์นเดียวกันเป๊ะ: ดึงข้อมูลช่วง ±2/+3 เดือน, map เป็น `CalendarEvent[]`, ไม่มี `Icon` ใน `CalendarKindMeta`)

```tsx
import { BackLink } from "@/components/ui/back-link";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { EventCalendar, type CalendarEvent, type CalendarKindMeta } from "@/components/shared/event-calendar";

const KIND_META: Record<string, CalendarKindMeta> = {
  approved: { cls: "border-l-4 border-l-primary bg-primary/5 text-primary", dotCls: "bg-primary", legendLabel: "อนุมัติแล้ว รอรับเครื่อง" },
  picked_up: { cls: "border-l-4 border-l-amber-500 bg-amber-500/5 text-amber-600 dark:text-amber-400", dotCls: "bg-amber-500", legendLabel: "กำลังยืม" },
};

export const dynamic = "force-dynamic";

/**
 * ปฏิทินการจองอุปกรณ์ยืม — แยกออกจากหน้า /loans หลัก เพราะตอบคำถามคนละคำถาม:
 * ปฏิทิน = "เครื่องว่างช่วงไหน" (วางแผน/จอง) ส่วนหน้าหลัก = "วันนี้ต้องอนุมัติ/ส่งมอบ/ทวงคืนใบไหน" (งานประจำวัน)
 * ดึงเฉพาะใบที่ยัง active (approved/picked_up) ในช่วง ±2/+3 เดือนจากวันนี้ — ปฏิทินเลื่อนดูเดือนอื่นได้เอง
 */
export default async function LoansCalendarPage() {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - 2, 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 3, 0);

  const loans = await prisma.assetLoan.findMany({
    where: {
      status: { in: ["approved", "picked_up"] },
      startDate: { lte: to },
      endDate: { gte: from },
    },
    include: { asset: { select: { assetId: true, deviceName: true, brand: true } } },
    orderBy: { startDate: "asc" },
  });

  const events: CalendarEvent[] = loans.map((l): CalendarEvent => ({
    key: `l${l.id}`,
    date: l.startDate.toISOString(),
    endDate: l.endDate.toISOString(),
    kind: l.status,
    label: `${l.asset.assetId} · ${[l.borrowerName, l.borrowerSurname].filter(Boolean).join(" ")}`,
    href: `/loans/${l.loanNo}`,
  }));

  return (
    <div className="flex flex-col">
      <TopBar title="ปฏิทินการจองยืม" subtitle="ใบที่อนุมัติแล้วและกำลังยืมอยู่ — เครื่องไหนว่างช่วงไหน" />
      <div className="flex-1 space-y-4 p-6">
        <BackLink href="/loans" label="กลับหน้ายืม-คืน" />
        <EventCalendar events={events} kindMeta={KIND_META} />
      </div>
    </div>
  );
}
```

> หมายเหตุ: `where` กรองด้วยช่วงวันที่ทับซ้อน (`startDate <= to && endDate >= from`) แทนการกรองแค่ `startDate`
> เหมือน `repairs/calendar` เพราะใบยืมมีทั้งวันเริ่มและวันสิ้นสุด (ยืมข้ามหลายวัน) ถ้ากรองแค่ `startDate`
> ในช่วง จะพลาดใบที่เริ่มยืมก่อนหน้าต่างแต่ยังไม่คืนในช่วงที่แสดง
>
> ลิงก์ `href` ชี้ไป `/loans/${l.loanNo}` (หน้าใบเต็มจาก Task 3) — ตอนนี้ยังไม่มีหน้านั้น กด 404 ชั่วคราว
> จนกว่า Task 3 จะเสร็จ ซึ่งเป็นเรื่องปกติสำหรับแผนที่ทำหลาย task ต่อเนื่องกัน

- [ ] **Step 2: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "loans/calendar"
```
คาดว่า: ไม่มี output

- [ ] **Step 3: ตรวจด้วยตา**

`npm run dev` → เปิด `/loans/calendar` → ต้องเห็นปฏิทินแสดงใบที่อนุมัติแล้ว/กำลังยืม (สีตรงกับ `KIND_META`)
กด "วันนี้"/ลูกศรเดือนทำงานปกติ · legend กดเปิด-ปิดได้ (ความสามารถนี้มีอยู่ใน `EventCalendar` แล้วจาก
แผนซ่อม/บำรุงก่อนหน้า ไม่ต้องทำอะไรเพิ่ม)

- [ ] **Step 4: Commit**

```bash
git add "src/app/(main)/loans/calendar/page.tsx"
git commit -m "$(cat <<'EOF'
feat(loans): add a dedicated /loans/calendar route

Mirrors /repairs/calendar exactly. Split out of the main /loans page in
Task 4 — the calendar answers "which device is free when" (planning),
the main page answers "what needs approving/handing over/chasing today"
(daily queue); cramming both into one page made each harder to read.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: `/loans/history` — แยกประวัติออกจากหน้าหลัก

**Files:**
- Create: `src/components/loans/loan-history-table.tsx`
- Create: `src/app/(main)/loans/history/page.tsx`
- Modify: `src/app/(main)/loans/report/page.tsx:130-135` (ลบ caveat ที่ล้าสมัย)

**Interfaces:**
- Consumes: `DataTable`, `Column<T>` (`src/components/ui/data-table.tsx`, มี `dateRange` prop แล้ว),
  `StatTile`/`STAT_TILE_ACCENTS` (`src/components/ui/stat-tile.tsx`),
  `StatDetailDialog`/`StatItem` (`src/components/dashboard/stat-detail-dialog.tsx`)
- Produces: route `/loans/history`, `LoanHistoryRow` type (ไม่มี task อื่นใช้ต่อ)

- [ ] **Step 1: สร้าง `LoanHistoryTable`**

```tsx
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable, type Column } from "@/components/ui/data-table";
import { formatDate } from "@/lib/utils";
import type { LoanConditionGrade } from "@/lib/actions/loans";

export type LoanHistoryRow = {
  key: string;
  loanNo: string;
  assetId: string;
  assetLabel: string;
  borrowerFullName: string;
  departmentName: string | null;
  status: "returned" | "cancelled";
  handoverAt: Date | null;
  returnedAt: Date | null;
  returnedCondition: LoanConditionGrade | null;
  handoverByName: string | null;
  returnedByName: string | null;
};

const CONDITION_LABEL: Record<LoanConditionGrade, string> = {
  good: "สมบูรณ์", minor_flaw: "มีตำหนิเล็กน้อย", damaged: "ชำรุด",
};

const CONDITION_BADGE: Record<LoanConditionGrade, string> = {
  good: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  minor_flaw: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  damaged: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400",
};

export function LoanHistoryTable({ data }: { data: LoanHistoryRow[] }) {
  const columns: Column<LoanHistoryRow>[] = [
    {
      key: "loanNo", label: "เลขที่", fixed: true, sortable: true, sortValue: (r) => r.loanNo, filterText: (r) => r.loanNo,
      render: (r) => <Link href={`/loans/${r.loanNo}`} className="font-mono text-xs font-medium text-primary hover:underline">{r.loanNo}</Link>,
    },
    {
      key: "asset", label: "อุปกรณ์", sortable: true, sortValue: (r) => r.assetLabel, filterText: (r) => `${r.assetId} ${r.assetLabel}`,
      render: (r) => (
        <div className="min-w-0">
          <Link href={`/assets/item/${r.assetId}`} className="font-mono text-xs text-primary hover:underline">{r.assetId}</Link>
          <p className="max-w-[180px] truncate text-xs text-muted-foreground">{r.assetLabel}</p>
        </div>
      ),
    },
    {
      key: "borrower", label: "ผู้ยืม / แผนก", sortable: true, sortValue: (r) => r.borrowerFullName,
      filterText: (r) => [r.borrowerFullName, r.departmentName].filter(Boolean).join(" "),
      render: (r) => (
        <div className="min-w-0">
          <p className="text-xs text-foreground">{r.borrowerFullName}</p>
          {r.departmentName && <p className="text-2xs text-muted-foreground">{r.departmentName}</p>}
        </div>
      ),
    },
    {
      key: "handoverAt", label: "วันส่งมอบจริง", sortable: true, sortValue: (r) => r.handoverAt?.getTime() ?? 0, filterText: (r) => r.handoverAt ? formatDate(r.handoverAt) : "",
      render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{r.handoverAt ? formatDate(r.handoverAt) : "-"}</span>,
    },
    {
      key: "returnedAt", label: "วันรับคืนจริง", sortable: true, sortValue: (r) => r.returnedAt?.getTime() ?? 0, filterText: (r) => r.returnedAt ? formatDate(r.returnedAt) : "",
      render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{r.returnedAt ? formatDate(r.returnedAt) : "-"}</span>,
    },
    {
      key: "condition", label: "สภาพตอนคืน", sortable: true,
      sortValue: (r) => (r.returnedCondition ? CONDITION_LABEL[r.returnedCondition] : ""),
      filterText: (r) => (r.returnedCondition ? CONDITION_LABEL[r.returnedCondition] : ""),
      render: (r) => r.returnedCondition
        ? <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-semibold ${CONDITION_BADGE[r.returnedCondition]}`}>{CONDITION_LABEL[r.returnedCondition]}</span>
        : <span className="text-xs text-muted-foreground">-</span>,
    },
    {
      key: "handoverBy", label: "ผู้ส่งมอบ", sortable: true, sortValue: (r) => r.handoverByName ?? "", filterText: (r) => r.handoverByName ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.handoverByName ?? "-"}</span>,
    },
    {
      key: "returnedBy", label: "ผู้รับคืน", sortable: true, sortValue: (r) => r.returnedByName ?? "", filterText: (r) => r.returnedByName ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.returnedByName ?? "-"}</span>,
    },
    {
      key: "status", label: "สถานะ", sortable: true, sortValue: (r) => r.status, filterText: (r) => (r.status === "returned" ? "คืนแล้ว" : "ยกเลิก"),
      render: (r) => (
        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-semibold ${r.status === "returned" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "border-muted-foreground/30 bg-muted text-muted-foreground"}`}>
          {r.status === "returned" ? "คืนแล้ว" : "ยกเลิก"}
        </span>
      ),
    },
  ];

  const router = useRouter();

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => r.key}
      tableId="loan-history"
      exportName="loan-history"
      searchText={(r) => [r.loanNo, r.assetId, r.assetLabel, r.borrowerFullName, r.departmentName].filter(Boolean).join(" ")}
      searchPlaceholder="ค้นหาเลขที่ใบ, อุปกรณ์, ผู้ยืม…"
      onRowClick={(r) => router.push(`/loans/${r.loanNo}`)}
      statusOf={(r) => r.status}
      statusFilters={[
        { key: "all", label: "ทั้งหมด", count: data.length },
        { key: "returned", label: "คืนแล้ว", count: data.filter((r) => r.status === "returned").length },
        { key: "cancelled", label: "ยกเลิก", count: data.filter((r) => r.status === "cancelled").length },
      ]}
      dateRange={{ key: "returnedAt", label: "ช่วงวันที่คืน", valueOf: (r) => r.returnedAt }}
    />
  );
}
```

- [ ] **Step 2: สร้างหน้า `/loans/history`**

```tsx
import { CalendarRange, Undo2, AlertOctagon, CalendarDays } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { BackLink } from "@/components/ui/back-link";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { StatDetailDialog, type StatItem } from "@/components/dashboard/stat-detail-dialog";
import { LoanHistoryTable, type LoanHistoryRow } from "@/components/loans/loan-history-table";
import { formatDate, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * ประวัติการยืม-คืน — ใบที่ปิดจบแล้ว (คืนแล้ว/ยกเลิก) แยกออกจาก /loans หลัก
 * ซึ่งเป็นคิวงานที่ยังไม่จบ (รออนุมัติ/รอรับ/กำลังยืม) — สองหน้านี้ตอบคำถามคนละอย่าง
 */
export default async function LoansHistoryPage() {
  const loans = await prisma.assetLoan.findMany({
    where: { status: { in: ["returned", "cancelled"] } },
    include: { asset: { select: { assetId: true, deviceName: true, brand: true } }, department: { select: { name: true } } },
    orderBy: { returnedAt: "desc" },
    take: 500,
  });

  const rows: LoanHistoryRow[] = loans.map((l) => ({
    key: `${l.id}`,
    loanNo: l.loanNo,
    assetId: l.asset.assetId,
    assetLabel: l.asset.deviceName ?? l.asset.brand ?? "",
    borrowerFullName: [l.borrowerName, l.borrowerSurname].filter(Boolean).join(" "),
    departmentName: l.department?.name ?? null,
    status: l.status as "returned" | "cancelled",
    handoverAt: l.handoverAt,
    returnedAt: l.returnedAt,
    returnedCondition: l.returnedCondition,
    handoverByName: l.handoverByName,
    returnedByName: l.returnedByName,
  }));

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const returnedRows = rows.filter((r) => r.status === "returned");
  const damaged = returnedRows.filter((r) => r.returnedCondition === "damaged" || r.returnedCondition === "minor_flaw");
  const thisMonth = rows.filter((r) => (r.returnedAt ?? null) && r.returnedAt! >= monthStart);
  const cancelled = rows.filter((r) => r.status === "cancelled");

  const toItem = (r: LoanHistoryRow): StatItem => ({
    id: r.key, href: `/loans/${r.loanNo}`, primary: `${r.loanNo} · ${r.assetLabel}`,
    secondary: r.borrowerFullName, meta: r.returnedAt ? formatDate(r.returnedAt) : undefined,
  });

  return (
    <div className="flex flex-col">
      <TopBar title="ประวัติการยืม-คืน" subtitle="ใบที่คืนแล้วหรือยกเลิกแล้วทั้งหมด — เปรียบเทียบ เรียง กรอง ส่งออกได้" />
      <div className="flex-1 space-y-4 p-6">
        <BackLink href="/loans" label="กลับหน้ายืม-คืน" />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatDetailDialog title="คืนแล้วทั้งหมด" items={returnedRows.map(toItem)}>
            <StatTile
              label="คืนแล้วทั้งหมด" value={String(returnedRows.length)}
              sub={`ยกเลิก ${cancelled.length} ใบ`}
              icon={Undo2} accent={STAT_TILE_ACCENTS.emerald}
            />
          </StatDetailDialog>
          <StatDetailDialog title="คืนเดือนนี้" items={thisMonth.map(toItem)}>
            <StatTile
              label="คืนเดือนนี้" value={String(thisMonth.length)}
              sub={`นับจาก ${formatDate(monthStart)}`}
              icon={CalendarDays} accent={STAT_TILE_ACCENTS.primary}
            />
          </StatDetailDialog>
          <StatDetailDialog title="คืนแล้วมีตำหนิ/ชำรุด" items={damaged.map(toItem)}>
            <StatTile
              label="คืนแล้วมีตำหนิ/ชำรุด" value={String(damaged.length)}
              sub={damaged.length > 0 ? "ควรตรวจสอบเพิ่มเติม" : "ไม่มีเครื่องเสียหาย"}
              icon={AlertOctagon} accent={STAT_TILE_ACCENTS.red}
            />
          </StatDetailDialog>
          <StatDetailDialog title="ยกเลิกทั้งหมด" items={cancelled.map(toItem)}>
            <StatTile
              label="ยกเลิกทั้งหมด" value={String(cancelled.length)}
              sub="คำขอที่ไม่ได้ดำเนินการต่อ"
              icon={CalendarRange} accent={STAT_TILE_ACCENTS.violet}
            />
          </StatDetailDialog>
        </div>

        <p className="text-2xs text-muted-foreground">ดึงข้อมูลล่าสุด {formatDateTime(now)} · แสดง 500 รายการล่าสุด</p>

        <LoanHistoryTable data={rows} />
      </div>
    </div>
  );
}
```

> `damaged`/`thisMonth` คำนวณจาก `rows` ทั้งหมด (ไม่ใช่ที่กรองในตารางแล้ว) ตามแพตเทิร์นเดียวกับ
> `repairs/history/page.tsx` — การ์ดสรุปต้องนิ่ง ไม่ขยับตามตัวกรองที่ผู้ใช้ปรับในตาราง

- [ ] **Step 3: ลบ caveat ที่ล้าสมัยใน `/loans/report`** — Plan 2 เพิ่ม `returnedAt` จริงเข้าระบบแล้ว
  ข้อความนี้ผิดตั้งแต่ Plan 2 apply migration:

  หา (บรรทัด 130-135 ปัจจุบันใน `src/app/(main)/loans/report/page.tsx`):
```tsx
          <div className="mb-1.5 flex items-baseline gap-2">
            <h2 className="text-sm font-semibold">สรุป</h2>
            <span className="text-2xs text-muted-foreground">
              * นับตามวันที่ทำรายการยืมในช่วงที่เลือก · &quot;เกินกำหนดคืน&quot; คือสถานะ ณ ปัจจุบัน
              (ระบบยังไม่ได้เก็บวันคืนจริง จึงย้อนดูว่าคืนช้าหรือไม่ในอดีตไม่ได้)
            </span>
          </div>
```
  แก้เป็น:
```tsx
          <div className="mb-1.5 flex items-baseline gap-2">
            <h2 className="text-sm font-semibold">สรุป</h2>
            <span className="text-2xs text-muted-foreground">
              * นับตามวันที่ทำรายการยืมในช่วงที่เลือก · &quot;เกินกำหนดคืน&quot; คือสถานะ ณ ปัจจุบัน ·
              ดูวันส่งมอบ/รับคืนจริงและสภาพตอนคืนได้ที่{" "}
              <a href="/loans/history" className="text-primary hover:underline">ประวัติการยืม-คืน</a>
            </span>
          </div>
```

- [ ] **Step 4: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "loan-history-table|loans/history|loans/report"
```
คาดว่า: ไม่มี output

- [ ] **Step 5: ตรวจด้วยตา**

`/loans/history` → การ์ดสรุป 4 ใบกดได้ · ตารางมีคอลัมน์วันส่งมอบ/รับคืนจริงตรงกับที่บันทึกไว้ผ่าน
`LoanCustodyDialog` (ทดสอบด้วยใบที่ Plan 2 ทำ end-to-end ไว้ ถ้ามี) · กรองสถานะ/ช่วงวันที่ทำงาน ·
export xlsx ได้ · `/loans/report` แสดงข้อความใหม่แทนอันเก่าที่ผิด

- [ ] **Step 6: Commit**

```bash
git add src/components/loans/loan-history-table.tsx "src/app/(main)/loans/history/page.tsx" "src/app/(main)/loans/report/page.tsx"
git commit -m "$(cat <<'EOF'
feat(loans): add /loans/history with real handover/return dates

Split out of /loans (which is now the not-yet-done queue, Task 4) into
its own DataTable-backed page — search/sort/per-column filter/date-range/
export, matching /repairs/history's established pattern exactly.

Also fixes a stale caveat on /loans/report claiming the system doesn't
track real return dates — it has since Plan 2's migration; the report
page now points at this new history page instead of repeating the
now-false claim.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: `/loans/[loanNo]` — หน้าใบเต็ม

**Files:**
- Create: `src/components/loans/loan-timeline.tsx`
- Create: `src/app/(main)/loans/[loanNo]/page.tsx`

**Interfaces:**
- Consumes: `Fact`/`FactGrid`/`LongTextCard`/`MetaFooter` (`src/components/repairs/repair-timeline.tsx`),
  `LoanCustodyDialog`/`LoanCustodyDialogData` (`src/components/loans/loan-custody-dialog.tsx`),
  `LoanConditionGrade` (`src/lib/actions/loans.ts`), `getSignedUrls` (`src/lib/media.ts`),
  `getOperator` (`src/lib/actions/_session.ts`)
- Produces: route `/loans/[loanNo]` — ใช้เป็นปลายทางลิงก์จาก Task 1 (ปฏิทิน), Task 2 (ประวัติ),
  Task 4 (แถวในหน้าหลัก)

- [ ] **Step 1: สร้าง `LoanTimeline`** — ไทม์ไลน์ 4 ขั้น (ขอ → อนุมัติ → ส่งมอบ → คืน) คล้าย
  `RepairTimeline` ที่มีอยู่แล้ว แต่เรียบง่ายกว่า (ไม่มีสาขา cancelled พิเศษ — ใบที่ยกเลิกแสดงจุดที่หยุดแค่นั้น)

```tsx
import { FileText, CheckCircle2, Laptop, Undo2, XCircle, type LucideIcon } from "lucide-react";
import { formatDateTime } from "@/lib/utils";

export type LoanTimelineData = {
  status: "requested" | "approved" | "picked_up" | "returned" | "cancelled";
  createdAt: string;
  approvedAt: string | null;
  handoverAt: string | null;
  returnedAt: string | null;
};

type Step = { key: string; label: string; date: string | null; Icon: LucideIcon };

/** ไทม์ไลน์สถานะใบยืม — render ฝั่ง server ได้ (ไม่มี hook) เหมือน RepairTimeline */
export function LoanTimeline({ loan }: { loan: LoanTimelineData }) {
  if (loan.status === "cancelled") {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-muted-foreground/20 bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
        <XCircle className="h-4 w-4" aria-hidden="true" /> ใบนี้ถูกยกเลิกแล้ว
      </div>
    );
  }

  const steps: Step[] = [
    { key: "requested", label: "ขอยืม", date: loan.createdAt, Icon: FileText },
    { key: "approved", label: "อนุมัติ", date: loan.approvedAt, Icon: CheckCircle2 },
    { key: "picked_up", label: "ส่งมอบ", date: loan.handoverAt, Icon: Laptop },
    { key: "returned", label: "รับคืน", date: loan.returnedAt, Icon: Undo2 },
  ];

  return (
    <ol className="flex flex-col gap-0 sm:flex-row sm:items-start">
      {steps.map((s, i) => {
        const done = s.date != null;
        return (
          <li key={s.key} className="flex flex-1 items-start gap-2 sm:flex-col sm:items-center sm:text-center">
            <div className="flex flex-col items-center sm:w-full">
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 ${done ? "border-primary bg-primary/10 text-primary" : "border-border bg-muted text-muted-foreground"}`}>
                <s.Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              {i < steps.length - 1 && <span className={`hidden h-0.5 w-full sm:block ${done ? "bg-primary/40" : "bg-border"}`} />}
            </div>
            <div className="pt-1 sm:pt-0">
              <p className={`text-xs font-semibold ${done ? "text-foreground" : "text-muted-foreground"}`}>{s.label}</p>
              <p className="text-2xs text-muted-foreground">{s.date ? formatDateTime(s.date) : "ยังไม่ถึง"}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
```

> `approvedAt` **ไม่มีอยู่จริงในสคีมา** `AssetLoan` (สถานะเปลี่ยนเป็น `approved` ผ่าน `setStatus` ใน
> `loans.ts` โดยไม่บันทึกเวลา) — หน้าเรียกใช้ component นี้ (Step 2) จะส่ง `approvedAt: null` เสมอ
> ไทม์ไลน์จึงแสดงจุด "อนุมัติ" เป็น "ยังไม่ถึง" แม้อนุมัติแล้วจริง **นี่คือช่องว่างที่รู้อยู่แล้ว ไม่ใช่บั๊กที่ต้องแก้ในแผนนี้**
> (การเพิ่ม `approvedAt`/`approvedByEmployeeId` ต้องแตะ migration ใหม่ ซึ่งอยู่นอกขอบเขต "ไม่มีการแตะ
> schema" ของแผนนี้ — ปล่อยเป็น TODO สำหรับแผนถัดไปถ้าต้องการ) ใช้ `status !== "requested"` แทนเพื่อให้
> จุด "อนุมัติ" โชว์ว่า "ถึงแล้ว" โดยไม่มีวันที่กำกับ — ดู Step 2 ที่ map ฟิลด์นี้

- [ ] **Step 2: สร้างหน้าใบเต็ม**

```tsx
import Link from "next/link";
import { notFound } from "next/navigation";
import { Store, User2, Building2, CalendarClock, PackageCheck, Undo2, Copy } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { BackLink } from "@/components/ui/back-link";
import { Card } from "@/components/ui/card";
import { getSignedUrls } from "@/lib/media";
import { getOperator } from "@/lib/actions/_session";
import { formatDate, formatDateTime } from "@/lib/utils";
import { Fact, FactGrid, LongTextCard, MetaFooter } from "@/components/repairs/repair-timeline";
import { LoanTimeline } from "@/components/loans/loan-timeline";
import { LoanCustodyDialog, type LoanCustodyDialogData } from "@/components/loans/loan-custody-dialog";
import { CopyTrackLinkButton } from "@/components/loans/copy-track-link-button";
import type { LoanConditionGrade } from "@/lib/actions/loans";

export const dynamic = "force-dynamic";

const CONDITION_LABEL: Record<LoanConditionGrade, string> = {
  good: "สมบูรณ์", minor_flaw: "มีตำหนิเล็กน้อย", damaged: "ชำรุด",
};

const STATUS_LABEL: Record<string, string> = {
  requested: "รอตรวจ", approved: "อนุมัติแล้ว รอรับเครื่อง", picked_up: "กำลังยืม", returned: "คืนแล้ว", cancelled: "ยกเลิก",
};

function AccessoryList({ items }: { items: unknown }) {
  const names = Array.isArray(items) ? (items as { name: string }[]).map((a) => a.name) : [];
  if (names.length === 0) return <span className="text-xs text-muted-foreground">ไม่มีรายการ</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {names.map((n, i) => (
        <span key={`${n}-${i}`} className="rounded-lg border border-border bg-foreground/[0.03] px-2 py-1 text-xs text-foreground">{n}</span>
      ))}
    </div>
  );
}

function CustodyBlock({ title, Icon, at, byName, toName, condition, note, accessories, attachments }: {
  title: string; Icon: typeof PackageCheck; at: Date | null; byName: string | null; toName: string | null;
  condition: LoanConditionGrade | null; note: string | null; accessories: unknown;
  attachments: { id: number; url: string | null; contentType: string | null; fileName: string | null }[];
}) {
  if (!at) {
    return (
      <Card className="p-4">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> {title}</h3>
        <p className="mt-2 text-xs text-muted-foreground">ยังไม่ถึงขั้นตอนนี้</p>
      </Card>
    );
  }
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><Icon className="h-4 w-4 text-primary" aria-hidden="true" /> {title}</h3>
        <span className="text-xs tabular-nums text-muted-foreground">{formatDate(at)}</span>
      </div>
      <FactGrid>
        <Fact Icon={User2} label="ผู้ดำเนินการ (IT)" value={byName} />
        <Fact Icon={User2} label="ผู้รับ/ผู้คืน" value={toName} />
        <Fact Icon={PackageCheck} label="สภาพเครื่อง" value={condition ? CONDITION_LABEL[condition] : "-"} />
      </FactGrid>
      <div>
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">ของที่ส่งไปด้วย ณ ตอนนั้น</p>
        <AccessoryList items={accessories} />
      </div>
      {note && <LongTextCard Icon={CalendarClock} title="หมายเหตุ" body={note} emptyText="-" accent="border-l-amber-500/60" />}
      {attachments.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">รูปสภาพเครื่อง ({attachments.length})</p>
          <div className="flex flex-wrap gap-2">
            {attachments.map((a) => (
              <a key={a.id} href={a.url ?? "#"} target="_blank" rel="noopener noreferrer" className="block h-16 w-16 overflow-hidden rounded-lg border border-border bg-muted">
                {a.contentType === "application/pdf" || !a.url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <div className="flex h-full w-full items-center justify-center text-2xs text-muted-foreground">{a.contentType === "application/pdf" ? "PDF" : "ไฟล์"}</div>
                  // eslint-disable-next-line @next/next/no-img-element
                  : <img src={a.url} alt={a.fileName ?? "รูปสภาพเครื่อง"} className="h-full w-full object-cover" />}
              </a>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

export default async function LoanDetailPage({ params }: { params: Promise<{ loanNo: string }> }) {
  const { loanNo } = await params;

  const loan = await prisma.assetLoan.findUnique({
    where: { loanNo },
    include: {
      asset: { select: { assetId: true, deviceName: true, brand: true, loanAccessories: true } },
      department: { select: { name: true } },
      attachments: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!loan) notFound();

  const [signed, operator] = await Promise.all([
    getSignedUrls(loan.attachments.map((a) => a.filePath)),
    getOperator(),
  ]);
  const operatorEmployee = operator.email
    ? await prisma.employee.findUnique({ where: { email: operator.email }, select: { id: true } })
    : null;

  const attachmentsOf = (phase: "handover" | "returned") =>
    loan.attachments.filter((a) => a.phase === phase).map((a) => ({ id: a.id, url: signed[a.filePath] ?? null, contentType: a.contentType, fileName: a.fileName }));

  const borrowerFullName = [loan.borrowerName, loan.borrowerSurname].filter(Boolean).join(" ");
  const assetLabel = loan.asset.deviceName ?? loan.asset.brand ?? "";

  const custodyData: LoanCustodyDialogData = {
    id: loan.id, loanNo: loan.loanNo, assetLabel: `${loan.asset.assetId} · ${assetLabel}`,
    borrowerFullName,
    defaultAccessories: loan.status === "approved"
      ? loan.asset.loanAccessories
      : (Array.isArray(loan.handoverAccessories) ? (loan.handoverAccessories as { name: string }[]).map((a) => a.name) : []),
    attachments: attachmentsOf(loan.status === "approved" ? "handover" : "returned").map((a) => ({ ...a, phase: (loan.status === "approved" ? "handover" : "returned") as "handover" | "returned" })),
  };

  return (
    <div className="flex flex-col">
      <TopBar title={`ใบยืม ${loan.loanNo}`} subtitle={assetLabel} />
      <div className="flex-1 space-y-4 p-6">
        <BackLink href="/loans" label="กลับหน้ายืม-คืน" />

        <div className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-primary/12 via-card to-card p-5">
          <div className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-primary/10 blur-3xl" />
          <div className="relative flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-lg tracking-tight text-primary">{loan.loanNo}</span>
                <span className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-2xs font-semibold text-primary">{STATUS_LABEL[loan.status] ?? loan.status}</span>
              </div>
              <p className="mt-1.5 text-sm text-foreground">
                <Link href={`/assets/item/${loan.asset.assetId}`} className="font-mono text-primary/90 hover:underline">{loan.asset.assetId}</Link>
                <span className="mx-1.5 text-muted-foreground">·</span>
                <span className="text-muted-foreground">{assetLabel}</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {loan.status === "approved" && (
                <LoanCustodyDialog
                  loan={custodyData} phase="handover" currentUser={{ id: operatorEmployee?.id ?? null, fullName: operator.name ?? operator.email ?? "" }}
                  trigger={<button className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-600 hover:bg-amber-500/15 dark:text-amber-400"><PackageCheck className="h-3.5 w-3.5" aria-hidden="true" /> รับเครื่องแล้ว</button>}
                />
              )}
              {loan.status === "picked_up" && (
                <LoanCustodyDialog
                  loan={custodyData} phase="returned" currentUser={{ id: operatorEmployee?.id ?? null, fullName: operator.name ?? operator.email ?? "" }}
                  trigger={<button className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-600 hover:bg-emerald-500/15 dark:text-emerald-400"><Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> คืนแล้ว</button>}
                />
              )}
              {loan.trackToken && <CopyTrackLinkButton token={loan.trackToken} />}
            </div>
          </div>
        </div>

        <Card className="p-4">
          <LoanTimeline loan={{ status: loan.status, createdAt: loan.createdAt.toISOString(), approvedAt: loan.status === "requested" ? null : loan.createdAt.toISOString(), handoverAt: loan.handoverAt?.toISOString() ?? null, returnedAt: loan.returnedAt?.toISOString() ?? null }} />
        </Card>

        <FactGrid>
          <Fact Icon={User2} label="ผู้ยืม" value={borrowerFullName} />
          <Fact Icon={Building2} label="แผนก" value={loan.department?.name} />
          <Fact Icon={CalendarClock} label="ช่วงที่ขอยืม" value={`${formatDate(loan.startDate)} – ${formatDate(loan.endDate)}`} />
          <Fact Icon={Store} label="เบอร์ติดต่อ" value={loan.borrowerPhone} />
        </FactGrid>

        <LongTextCard Icon={CalendarClock} title="วัตถุประสงค์การยืม" body={loan.purpose} emptyText="ไม่ได้ระบุ" accent="border-l-primary/60" />

        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">ของที่ต้องส่งไปด้วย (ค่าตั้งต้นของเครื่อง)</p>
          <AccessoryList items={loan.asset.loanAccessories.map((name) => ({ name }))} />
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          <CustodyBlock title="ส่งมอบ" Icon={PackageCheck} at={loan.handoverAt} byName={loan.handoverByName} toName={loan.handoverToName} condition={loan.handoverCondition} note={loan.handoverNote} accessories={loan.handoverAccessories} attachments={attachmentsOf("handover")} />
          <CustodyBlock title="รับคืน" Icon={Undo2} at={loan.returnedAt} byName={loan.returnedByName} toName={loan.returnedToName} condition={loan.returnedCondition} note={loan.returnedNote} accessories={loan.returnedAccessories} attachments={attachmentsOf("returned")} />
        </div>

        <MetaFooter Icon={Copy} name={borrowerFullName} email={loan.createdByEmail} date={loan.createdAt.toISOString()} />
      </div>
    </div>
  );
}
```

> **`AccessoryList` แก้ไม่ได้ในหน้านี้ (read-only)** — ตั้งใจ: ของแถมค่าตั้งต้นของเครื่องแก้ที่หน้าเครื่อง
> (`/assets/item/[assetId]`, Plan 2 Task 6) ส่วนเช็คลิสต์รายใบแก้ได้ผ่าน `LoanCustodyDialog` ตอนส่งมอบ/รับคืน
> เท่านั้น — หน้านี้แค่แสดงผล ไม่ใช่จุดแก้ไข

- [ ] **Step 3: สร้างปุ่มคัดลอกลิงก์ติดตาม** — `loans-view.tsx` มี `CopyTrackLink` เป็น local function
  ที่ไม่ export ให้ใช้ซ้ำได้ (ดู `src/components/loans/loans-view.tsx:48-66` ปัจจุบัน) ดึงออกมาเป็นไฟล์ใหม่
  แยก แล้วให้ Task 4 เปลี่ยน `loans-view.tsx` ไป import ตัวนี้แทนของเดิม (ลบโค้ดซ้ำ)

```tsx
"use client";

import { toast } from "sonner";
import { Copy } from "lucide-react";
import { formatTrackToken } from "@/lib/track-token";

/** คัดลอกลิงก์ติดตามให้ผู้ยืม — ลิงก์เปิดได้โดยไม่ต้องล็อกอิน ใช้ทั้งใน /loans และ /loans/[loanNo] */
export function CopyTrackLinkButton({ token }: { token: string }) {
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
      className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
      title={`รหัสติดตาม ${formatTrackToken(token)}`}
    >
      <Copy className="h-3.5 w-3.5" aria-hidden="true" /> ลิงก์ติดตาม
    </button>
  );
}
```

  **ไฟล์นี้อยู่ที่:** `src/components/loans/copy-track-link-button.tsx` (new)

- [ ] **Step 4: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "loan-timeline|loans/\[loanNo\]|copy-track-link-button"
```
คาดว่า: ไม่มี output

- [ ] **Step 5: ตรวจด้วยตา**

เปิด `/loans/{loanNo}` ของใบที่มีอยู่จริงในแต่ละสถานะ (`requested`/`approved`/`picked_up`/`returned`/
`cancelled` ถ้ามีครบ) → ไทม์ไลน์แสดงจุดที่ถึงแล้วถูกต้อง · บล็อกส่งมอบ/รับคืนแสดง "ยังไม่ถึงขั้นตอนนี้"
ก่อนเกิดขึ้นจริง · กด "รับเครื่องแล้ว"/"คืนแล้ว" จากหน้านี้เปิด dialog เดียวกับที่ `/loans` ใช้ (component
เดียวกัน ต้องพฤติกรรมเหมือนกันทุกอย่าง) · `/loans/LN-9999-9999` (เลขที่ไม่มีจริง) → 404

- [ ] **Step 6: Commit**

```bash
git add src/components/loans/loan-timeline.tsx src/components/loans/copy-track-link-button.tsx "src/app/(main)/loans/[loanNo]/page.tsx"
git commit -m "$(cat <<'EOF'
feat(loans): add a full-page, shareable /loans/[loanNo] detail route

Reuses Fact/FactGrid/LongTextCard/MetaFooter from repair-timeline.tsx
(hook-free, server-renderable) rather than inventing new layout
components — same pattern already established for /repairs/[ticketNo]
and /maintenance/[visitNo]. Reuses LoanCustodyDialog as-is so the
handover/return flow behaves identically whether opened from a row on
/loans or from this full page.

Extracts CopyTrackLinkButton out of loans-view.tsx into its own file so
both pages can use it without duplication.

Known gap, out of scope here: AssetLoan has no approvedAt timestamp, so
the timeline's "approved" step shows as reached (any status past
"requested") but without a date — adding that column is a schema change,
left for a future plan.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: `/loans` — แท็บตามสถานะ + ทั้งแถวกดได้

**Files:**
- Modify: `src/components/loans/loan-stats.tsx` (เปลี่ยนเป็น `StatTile`, เพิ่ม `onSelect`)
- Create: `src/components/loans/loan-status-tabs.tsx`
- Modify: `src/components/loans/loans-view.tsx` (ตัดปฏิทิน+ประวัติออก, ใช้แท็บ, ทั้งแถวกดได้, แสดง `purpose`)
- Modify: `src/app/(main)/loans/page.tsx` (ตัด query ที่ไม่ใช้แล้ว, เพิ่มปุ่มลิงก์ปฏิทิน/ประวัติ)

**Interfaces:**
- Consumes: `StatTile`/`STAT_TILE_ACCENTS`, `CopyTrackLinkButton` (Task 3), `LoanCustodyDialog` (Plan 2, ไม่แก้)
- Produces: ไม่มี task อื่นต่อจากนี้ (task สุดท้ายของ UI)

- [ ] **Step 1: เปลี่ยน `LoanStatsCards` เป็น `StatTile` ที่กดสลับแท็บได้** — แทนที่ทั้งไฟล์
  `src/components/loans/loan-stats.tsx`:

```tsx
import { AlertTriangle, Inbox, PackageCheck, Laptop } from "lucide-react";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import type { LoanStatusTab } from "@/components/loans/loan-status-tabs";

export type LoanStats = {
  outstanding: number; // รับเครื่องไปแล้ว ยังไม่คืน และยังไม่เกินกำหนด
  overdue: number;     // รับเครื่องไปแล้ว เลยกำหนดคืน
  requested: number;   // คำขอจากฟอร์มสาธารณะ รออนุมัติ
  approved: number;    // อนุมัติแล้ว รอมารับเครื่อง
};

/**
 * การ์ดสรุป 4 ใบ — กดแล้วสลับแท็บในตารางด้านล่างไปที่สถานะนั้นเลย ไม่ต้องเปิด dialog แยก
 * (ต่างจาก /repairs/history ที่การ์ดเปิด StatDetailDialog เพราะหน้านั้นไม่มีแท็บอยู่แล้ว)
 * "เกินกำหนดคืน" ไม่มีแท็บของตัวเอง (เป็นเซตย่อยของ "กำลังยืม") กดแล้วพาไปแท็บ picked_up เหมือนกัน
 */
export function LoanStatsCards({ stats, onSelectTab }: { stats: LoanStats; onSelectTab: (tab: LoanStatusTab) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <button type="button" onClick={() => onSelectTab("requested")} className="text-left">
        <StatTile label="รออนุมัติ" value={`${stats.requested}`} sub="จากฟอร์มสาธารณะ" icon={Inbox} accent={STAT_TILE_ACCENTS.primary} />
      </button>
      <button type="button" onClick={() => onSelectTab("approved")} className="text-left">
        <StatTile label="รอมารับ" value={`${stats.approved}`} sub="อนุมัติแล้ว รอรับเครื่อง" icon={PackageCheck} accent={STAT_TILE_ACCENTS.violet} />
      </button>
      <button type="button" onClick={() => onSelectTab("picked_up")} className="text-left">
        <StatTile label="กำลังยืม" value={`${stats.outstanding + stats.overdue}`} sub="ยังไม่คืน" icon={Laptop} accent={STAT_TILE_ACCENTS.amber} />
      </button>
      <button type="button" onClick={() => onSelectTab("picked_up")} className="text-left">
        <StatTile label="เกินกำหนดคืน" value={`${stats.overdue}`} sub={stats.overdue > 0 ? "ต้องตามคืนด่วน" : "ไม่มีของค้าง"} icon={AlertTriangle} accent={STAT_TILE_ACCENTS.red} />
      </button>
    </div>
  );
}
```

- [ ] **Step 2: สร้างแถบแท็บสถานะ**

```tsx
"use client";

import { cn } from "@/lib/utils";

export type LoanStatusTab = "requested" | "approved" | "picked_up";

const TAB_LABEL: Record<LoanStatusTab, string> = {
  requested: "รออนุมัติ", approved: "รอมารับ", picked_up: "กำลังยืม",
};

/** แท็บกรองตามสถานะ — client-side useState ล้วน ไม่ sync URL ตามแพตเทิร์นเดียวกับ RepairDetailTabs ที่ใช้ทั่วแอปแล้ว */
export function LoanStatusTabs({ active, counts, onChange }: {
  active: LoanStatusTab; counts: Record<LoanStatusTab, number>; onChange: (tab: LoanStatusTab) => void;
}) {
  const tabs: LoanStatusTab[] = ["requested", "approved", "picked_up"];
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map((t) => (
        <button
          key={t}
          role="tab"
          aria-selected={active === t}
          onClick={() => onChange(t)}
          className={cn(
            "relative shrink-0 px-3.5 py-2.5 text-xs font-medium transition-colors",
            active === t ? "text-primary" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {TAB_LABEL[t]}
          <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-2xs">{counts[t]}</span>
          {active === t && <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-primary" />}
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 3: แทนที่ `loans-view.tsx` ทั้งไฟล์** — ตัดปฏิทิน (ย้ายไป Task 1), ตารางประวัติแบบ bare
  (ย้ายไป Task 2), เปลี่ยนเป็นแท็บ, ทั้งแถวกดได้ไป `/loans/[loanNo]`, แสดง `purpose`, ตัวหนังสือใหญ่ขึ้น:

```tsx
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { CalendarDays, History as HistoryIcon, Laptop, PackageCheck, Undo2, X, Clock } from "lucide-react";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/utils";
import { approveLoan, cancelLoan } from "@/lib/actions/loans";
import type { LoanStatus } from "@prisma/client";
import { LoanCustodyDialog, type LoanCustodyDialogData } from "@/components/loans/loan-custody-dialog";
import { CopyTrackLinkButton } from "@/components/loans/copy-track-link-button";
import { LoanStatusTabs, type LoanStatusTab } from "@/components/loans/loan-status-tabs";

export type LoanRow = {
  id: number;
  loanNo: string;
  assetId: string;
  assetLabel: string;
  borrowerFullName: string;
  borrowerPhone: string | null;
  departmentName: string | null;
  purpose: string;
  startDate: string;
  endDate: string;
  status: LoanStatus;
  trackToken: string | null;
  assetLoanAccessories: string[];
  handoverAccessories: string[];
  attachments: { id: number; phase: "handover" | "returned"; fileName: string | null; contentType: string | null; url: string | null }[];
};

const STATUS_META: Record<LoanStatus, { label: string; cls: string }> = {
  requested: { label: "รอตรวจ", cls: "border-sky-500/30 bg-sky-500/10 text-sky-500" },
  approved: { label: "อนุมัติแล้ว รอรับเครื่อง", cls: "border-primary/30 bg-primary/10 text-primary" },
  picked_up: { label: "กำลังยืม", cls: "border-amber-500/30 bg-amber-500/10 text-amber-500" },
  returned: { label: "คืนแล้ว", cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-500" },
  cancelled: { label: "ยกเลิก", cls: "border-muted-foreground/30 bg-muted text-muted-foreground" },
};

function timeAgo(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return "วันนี้";
  if (days === 1) return "เมื่อวาน";
  return `${days} วันที่แล้ว`;
}

function ActiveActions({ loan, pending, currentUser, onApprove, onCancel }: {
  loan: LoanRow; pending: boolean; currentUser: { id: number | null; fullName: string };
  onApprove: () => void; onCancel: () => void;
}) {
  const custodyData: LoanCustodyDialogData = {
    id: loan.id, loanNo: loan.loanNo, assetLabel: `${loan.assetId} · ${loan.assetLabel}`,
    borrowerFullName: loan.borrowerFullName,
    defaultAccessories: loan.status === "approved" ? loan.assetLoanAccessories : loan.handoverAccessories,
    // กรองซ้ำโดยตั้งใจ — loan-custody-dialog เองก็กรองซ้ำอีกชั้นด้วย attachments ที่ส่งเข้าไปตรงๆ กันรูป handover/return ปนกัน
    attachments: loan.attachments.filter((a) => a.phase === (loan.status === "approved" ? "handover" : "returned")),
  };
  // stopPropagation ทุกปุ่ม — แถวทั้งแถวกดได้แล้ว (นำทางไปหน้าใบเต็ม) ปุ่ม action ต้องไม่ทำให้คลิกซ้อนกัน
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  return (
    <div className="flex flex-wrap gap-1.5" onClick={stop}>
      {loan.status === "requested" && (
        <button onClick={onApprove} disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/15 disabled:opacity-50">
          <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" /> อนุมัติ
        </button>
      )}
      {loan.status === "approved" && (
        <LoanCustodyDialog
          loan={custodyData} phase="handover" currentUser={currentUser}
          trigger={
            <button disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-600 hover:bg-amber-500/15 disabled:opacity-50 dark:text-amber-400">
              <Laptop className="h-3.5 w-3.5" aria-hidden="true" /> รับเครื่องแล้ว
            </button>
          }
        />
      )}
      {loan.status === "picked_up" && (
        <LoanCustodyDialog
          loan={custodyData} phase="returned" currentUser={currentUser}
          trigger={
            <button disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-600 hover:bg-emerald-500/15 disabled:opacity-50 dark:text-emerald-400">
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> คืนแล้ว
            </button>
          }
        />
      )}
      {(loan.status === "requested" || loan.status === "approved") && (
        <button onClick={onCancel} disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/15 disabled:opacity-50">
          <X className="h-3.5 w-3.5" aria-hidden="true" /> ยกเลิก
        </button>
      )}
    </div>
  );
}

export function LoansView({ loans, currentUser }: { loans: LoanRow[]; currentUser: { id: number | null; fullName: string } }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [tab, setTab] = useState<LoanStatusTab>("requested");

  const active = loans.filter((l) => l.status !== "returned" && l.status !== "cancelled");
  const counts: Record<LoanStatusTab, number> = {
    requested: active.filter((l) => l.status === "requested").length,
    approved: active.filter((l) => l.status === "approved").length,
    picked_up: active.filter((l) => l.status === "picked_up").length,
  };
  const shown = active.filter((l) => l.status === tab);

  function act(fn: (id: number) => Promise<{ success: boolean; error?: string }>, id: number, successMsg: string) {
    start(async () => {
      const r = await fn(id);
      if (r.success) { toast.success(successMsg); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <LoanStatusTabs active={tab} counts={counts} onChange={setTab} />
        <div className="flex items-center gap-2">
          <Link href="/loans/calendar" className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/70 px-3 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:text-foreground">
            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" /> ปฏิทิน
          </Link>
          <Link href="/loans/history" className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/70 px-3 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:text-foreground">
            <HistoryIcon className="h-3.5 w-3.5" aria-hidden="true" /> ประวัติ
          </Link>
        </div>
      </div>

      {shown.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">ไม่มีรายการในสถานะนี้</Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {shown.map((l) => (
            <Card
              key={l.id}
              className="cursor-pointer space-y-2.5 p-4 transition-colors hover:border-primary/40"
              onClick={() => router.push(`/loans/${l.loanNo}`)}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-xs text-primary">{l.loanNo}</p>
                  <Link href={`/assets/item/${l.assetId}`} onClick={(e) => e.stopPropagation()} className="text-base font-semibold text-foreground hover:underline">{l.assetId} · {l.assetLabel}</Link>
                </div>
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_META[l.status].cls}`}>{STATUS_META[l.status].label}</span>
              </div>
              <p className="text-sm text-foreground">{l.borrowerFullName}{l.borrowerPhone ? ` · ${l.borrowerPhone}` : ""}{l.departmentName ? ` · ${l.departmentName}` : ""}</p>
              <p className="text-sm text-muted-foreground">{l.purpose}</p>
              <p className="flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
                <span>{formatDate(l.startDate)} – {formatDate(l.endDate)}</span>
                <span className="flex items-center gap-0.5 text-muted-foreground/70"><Clock className="h-3 w-3" aria-hidden="true" /> {timeAgo(l.startDate)}</span>
              </p>
              <ActiveActions
                loan={l} pending={pending} currentUser={currentUser}
                onApprove={() => act(approveLoan, l.id, "อนุมัติแล้ว")}
                onCancel={() => act(cancelLoan, l.id, "ยกเลิกแล้ว")}
              />
              {l.trackToken && <div onClick={(e) => e.stopPropagation()}><CopyTrackLinkButton token={l.trackToken} /></div>}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
```

  **ตัวหนังสือ:** ชื่ออุปกรณ์เปลี่ยนจาก `text-sm` → `text-base`, ผู้ยืม/`purpose` จาก `text-xs` → `text-sm`
  (ตรงตามข้อ 3.1 ของสเปก "ชื่ออุปกรณ์ ≥ 14px, รายละเอียด ≥ 12px" — `text-sm` = 14px, `text-xs` = 12px
  ในสเกลของโปรเจกต์นี้)

  **`purpose` แสดงแล้ว** (บรรทัดใหม่ `<p className="text-sm text-muted-foreground">{l.purpose}</p>`) —
  ก่อนหน้านี้ query ดึงมาอยู่แล้วแต่ไม่เคยเอามาแสดงในการ์ด

  **ทั้งแถวกดได้จริง:** `onClick` อยู่ที่ `<Card>` เอง navigate ไป `/loans/${l.loanNo}` ทุกปุ่ม/ลิงก์ภายใน
  การ์ด (asset link, action buttons, copy-track-link) ต้อง `stopPropagation` ไม่งั้นจะ trigger การนำทาง
  ซ้อนกัน — ตรวจครบทุกจุดคลิกได้ในการ์ดแล้วในโค้ดข้างต้น

- [ ] **Step 4: แก้ `loans/page.tsx`** — ตัด `getLoanableAssetsWithBookings` ที่ยังต้องใช้ (สำหรับ
  `CreateLoanDialog`, ไม่ตัด), เปลี่ยนวิธีเรียก `LoanStatsCards` ให้ส่ง `onSelectTab` — **แต่ `onSelectTab`
  เป็น client callback ที่ page.tsx (server component) ส่งตรงไม่ได้** จึงต้องยก `tab` state ขึ้นมาที่
  `LoansView` แทน (ที่ทำไปแล้วใน Step 3) แล้วให้ `LoanStatsCards` ถูกวางไว้ "ข้างใน" `LoansView`
  ไม่ใช่ในหน้า page.tsx ตรงๆ — **ทบทวนโครง:** ย้ายการเรียก `<LoanStatsCards>` เข้าไปอยู่ใน `LoansView`
  เอง (แก้ต่อจาก Step 3 ในไฟล์เดียวกัน) แทนที่จะอยู่ใน `page.tsx`

  **แก้ `loans-view.tsx` เพิ่มเติมจาก Step 3** — เพิ่ม import และวาง `<LoanStatsCards>` ไว้บนสุดของ
  `return` ก่อนแถบแท็บ โดยส่ง `stats` เข้ามาเป็น prop ใหม่:

  หา (จาก Step 3):
```tsx
export function LoansView({ loans, currentUser }: { loans: LoanRow[]; currentUser: { id: number | null; fullName: string } }) {
```
  แก้เป็น:
```tsx
export function LoansView({ loans, currentUser, stats }: { loans: LoanRow[]; currentUser: { id: number | null; fullName: string }; stats: LoanStats }) {
```
  เพิ่ม import ต่อจาก import อื่นๆ:
```tsx
import { LoanStatsCards, type LoanStats } from "@/components/loans/loan-stats";
```
  หา (จาก Step 3):
```tsx
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
```
  แก้เป็น:
```tsx
    <div className="space-y-4">
      <LoanStatsCards stats={stats} onSelectTab={setTab} />
      <div className="flex flex-wrap items-center justify-between gap-2">
```

  **แก้ `src/app/(main)/loans/page.tsx`** — แทนที่ทั้งไฟล์:

```tsx
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { getLoanableAssetsWithBookings } from "@/lib/queries/loan-conflicts";
import { CreateLoanDialog } from "@/components/loans/create-loan-dialog";
import { LoansView, type LoanRow } from "@/components/loans/loans-view";
import type { LoanStats } from "@/components/loans/loan-stats";
import { LoanRequestLink } from "@/components/loans/loan-request-link";
import { getSignedUrls } from "@/lib/media";
import { getOperator } from "@/lib/actions/_session";

export const dynamic = "force-dynamic";

export default async function LoansPage() {
  const [loans, assets, departments, operator] = await Promise.all([
    prisma.assetLoan.findMany({
      where: { status: { not: "returned" } }, // ประวัติ (returned/cancelled) ย้ายไป /loans/history แล้ว — cancelled ยังอยู่เผื่อยกเลิกจากที่นี่
      include: {
        asset: { select: { assetId: true, deviceName: true, brand: true, loanAccessories: true } },
        department: { select: { name: true } },
        attachments: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { startDate: "desc" },
    }),
    getLoanableAssetsWithBookings(),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    getOperator(),
  ]);

  const operatorEmployee = operator.email
    ? await prisma.employee.findUnique({ where: { email: operator.email }, select: { id: true } })
    : null;

  const signed = await getSignedUrls(loans.flatMap((l) => l.attachments.map((a) => a.filePath)));

  const rows: LoanRow[] = loans.map((l) => ({
    id: l.id, loanNo: l.loanNo, assetId: l.asset.assetId, assetLabel: l.asset.deviceName ?? l.asset.brand ?? "",
    borrowerFullName: [l.borrowerName, l.borrowerSurname].filter(Boolean).join(" "),
    borrowerPhone: l.borrowerPhone, departmentName: l.department?.name ?? null,
    purpose: l.purpose, startDate: l.startDate.toISOString(), endDate: l.endDate.toISOString(), status: l.status,
    trackToken: l.trackToken,
    assetLoanAccessories: l.asset.loanAccessories,
    handoverAccessories: Array.isArray(l.handoverAccessories) ? (l.handoverAccessories as { name: string; included: boolean }[]).map((a) => a.name) : [],
    attachments: l.attachments.map((a) => ({ id: a.id, phase: a.phase, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null })),
  }));

  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const stats: LoanStats = {
    overdue: loans.filter((l) => l.status === "picked_up" && l.endDate < todayStart).length,
    outstanding: loans.filter((l) => l.status === "picked_up" && l.endDate >= todayStart).length,
    requested: loans.filter((l) => l.status === "requested").length,
    approved: loans.filter((l) => l.status === "approved").length,
  };

  return (
    <div className="flex flex-col">
      <TopBar title="ยืม-คืนอุปกรณ์ชั่วคราว" subtitle="คิวงานวันนี้ — อนุมัติ ส่งมอบ ทวงคืน" />
      <div className="flex-1 space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <LoanRequestLink publicUrl={`${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/loan-request`} />
          <CreateLoanDialog assets={assets} departments={departments} />
        </div>
        <LoansView loans={rows} currentUser={{ id: operatorEmployee?.id ?? null, fullName: operator.name ?? operator.email ?? "" }} stats={stats} />
      </div>
    </div>
  );
}
```

  > `where: { status: { not: "returned" } }` — เดิม query ดึงทุกใบ (รวม `cancelled`ด้วยเพื่อ "ประวัติ"
  > ในแบบเก่า) ตอนนี้ history ย้ายไปหน้าแยกแล้ว หน้านี้ต้องการแค่ใบที่ **ยังไม่จบ** (`requested`/`approved`/
  > `picked_up`) เพื่อคำนวณสถิติ/แท็บ — **ไม่กรอง `cancelled` ออกด้วย** เพราะ `stats`/`counts` ไม่นับ
  > `cancelled` อยู่แล้ว (ไม่ปรากฏใน `active` array ของ `loans-view.tsx`) ถ้ากรอง `cancelled` ออกจาก query
  > ด้วยจะยิ่งลด payload แต่ทำให้ query ซับซ้อนขึ้นโดยไม่ได้อะไรเพิ่ม (`cancelled` ไม่เคยถูกใช้ในหน้านี้เลย
  > ทั้งก่อนและหลังแก้) จึงกรองแค่ `returned` พอ — เขียนแบบง่ายที่สุดที่ยังถูกต้อง

- [ ] **Step 5: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "loan-stats|loan-status-tabs|loans-view|loans/page"
```
คาดว่า: ไม่มี output

- [ ] **Step 6: ตรวจด้วยตา**

`/loans` → การ์ดสรุป 4 ใบกดแล้วสลับแท็บถูกต้อง (การ์ด "เกินกำหนดคืน" พาไปแท็บ "กำลังยืม") · แท็บ 3 อัน
แสดงตัวเลขนับถูก · คลิกที่ไหนก็ได้ในการ์ดที่ไม่ใช่ปุ่ม/ลิงก์ → ไปหน้าใบเต็ม · คลิกลิงก์อุปกรณ์/ปุ่ม action/
ปุ่มคัดลอกลิงก์ → **ไม่** navigate ไปหน้าใบเต็มซ้อน (ทำงานของตัวเองแทน) · ปุ่ม "ปฏิทิน"/"ประวัติ" มุมขวาบน
ไปถูกหน้า · `purpose` แสดงในการ์ดแล้ว

- [ ] **Step 7: Commit**

```bash
git add src/components/loans/loan-stats.tsx src/components/loans/loan-status-tabs.tsx src/components/loans/loans-view.tsx "src/app/(main)/loans/page.tsx"
git commit -m "$(cat <<'EOF'
feat(loans): rework /loans into a status-tabbed queue with clickable rows

Splits the old single card-pile view into 3 tabs (requested/approved/
picked_up) with counts; stat cards now switch tabs instead of just
displaying numbers. Whole cards navigate to /loans/[loanNo] (Task 3);
every interactive element inside a card stops propagation so nested
clicks don't double-navigate. purpose (already fetched, never shown) is
now visible on each row. Text sizes bumped to meet the 14px/12px floor.

Calendar and bare history table are gone from this page — they moved to
/loans/calendar (Task 1) and /loans/history (Task 2) in earlier tasks;
this task removes the now-dead code paths from loans-view.tsx and wires
the two new nav pills instead.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 5: เมนู sidebar + ตรวจรวม

**Files:**
- Modify: `src/components/layout/sidebar.tsx`

- [ ] **Step 1: เพิ่มเมนู "ประวัติการยืม"** — หา (บรรทัด 56-62 ปัจจุบัน):

```tsx
  {
    label: "ยืม-คืนอุปกรณ์",
    items: [
      { href: "/loans",        label: "จัดการยืม-คืน",     icon: CalendarRange },
      { href: "/loans/report", label: "รายงานการยืม",      icon: FileBarChart },
    ],
  },
```
  แก้เป็น:
```tsx
  {
    label: "ยืม-คืนอุปกรณ์",
    items: [
      { href: "/loans",         label: "จัดการยืม-คืน",     icon: CalendarRange },
      { href: "/loans/history", label: "ประวัติการยืม",     icon: History },
      { href: "/loans/report",  label: "รายงานการยืม",      icon: FileBarChart },
    ],
  },
```
  > `History` icon import มีอยู่แล้วในไฟล์นี้ (ใช้กับ `/movements` และ `/repairs/history` อยู่ก่อนแล้ว
  > บรรทัด 13 ของ import list) ไม่ต้องเพิ่ม import ใหม่ · `/loans/calendar` **ไม่ใส่ในเมนู sidebar**
  > เจตนา — `/repairs/calendar` ก็ไม่มีใน sidebar เหมือนกัน (เข้าถึงผ่านปุ่มลิงก์ในหน้าแม่เท่านั้น)
  > ยึดแพตเทิร์นเดียวกัน

- [ ] **Step 2: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "sidebar"
```
คาดว่า: ไม่มี output

- [ ] **Step 3: รันเทสทั้งชุด**

```bash
npm test
```
คาดว่า: PASS ทั้งหมด — ไม่มีเทสใหม่ในแผนนี้ (ทุก task เป็น UI wiring/routing ล้วน ไม่มี pure function ใหม่
ที่แยกเทสได้ — `loanDeviceLabel`/`loanReportWhere` ฯลฯ ที่มีเทสอยู่แล้วจาก Plan 1/2 ไม่ถูกแตะในแผนนี้)

- [ ] **Step 4: ตรวจ type ทั้งโปรเจกต์**

```bash
npx tsc --noEmit 2>&1 | grep -iE "loan" || echo "ไม่มี error ในไฟล์ของแผนนี้"
```
คาดว่า: `ไม่มี error ในไฟล์ของแผนนี้`

- [ ] **Step 5: ทดสอบ flow เต็มด้วยตา**

| # | สิ่งที่ต้องเห็น |
|---|---|
| 1 | Sidebar กลุ่ม "ยืม-คืนอุปกรณ์" มี 3 เมนู: จัดการยืม-คืน / ประวัติการยืม / รายงานการยืม |
| 2 | `/loans` → แท็บ 3 อัน + การ์ดสรุป 4 ใบที่กดสลับแท็บได้ → คลิกการ์ดยืม → ไปหน้าใบเต็ม |
| 3 | ในหน้าใบเต็ม กด "รับเครื่องแล้ว"/"คืนแล้ว" ได้เหมือนตอนกดจากแถวใน `/loans` |
| 4 | `/loans/calendar` เข้าได้จากปุ่มใน `/loans` มุมขวาบน แสดงใบที่ approved/picked_up |
| 5 | `/loans/history` เข้าได้จากปุ่มใน `/loans` มุมขวาบน หรือจาก sidebar แสดงใบที่ returned/cancelled พร้อม
  คอลัมน์วันส่งมอบ/รับคืนจริง กรอง/เรียง/export ได้ |
| 6 | `/loans/report` ไม่มีข้อความ "ระบบยังไม่ได้เก็บวันคืนจริง" ที่ผิดแล้ว มีลิงก์ไปหน้าประวัติแทน |
| 7 | ตรวจทั้ง **light และ dark mode** — โดยเฉพาะ badge สภาพเครื่อง (`good`/`minor_flaw`/`damaged`) ใน
  `/loans/history` และการ์ดสถิติที่กดได้ใน `/loans` |
| 8 | มือถือ 375px — แท็บสถานะ scroll แนวนอนได้ไม่ล้นจอ, การ์ดยืมกดง่าย (ทั้งการ์ดเป็น target ไม่ใช่แค่ตัวหนังสือ
  บางเส้น), ปุ่ม action ในการ์ดไม่โดนคลิกทะลุไปหน้าใบเต็มโดยไม่ตั้งใจ |
| 9 | Regression: สร้างใบยืมใหม่ผ่าน `CreateLoanDialog` (ปุ่ม "สร้างรายการยืม") ยังทำงานปกติ, อนุมัติ/ยกเลิก
  จากแถวยังทำงานปกติ (ไม่ trigger การนำทางไปหน้าใบเต็มโดยไม่ตั้งใจ) |

---

## หมายเหตุส่งท้ายแผน

**ช่องว่างที่รู้อยู่แล้ว ไม่อยู่ในขอบเขตแผนนี้:**
- `AssetLoan.approvedAt` ไม่มีในสคีมา — ไทม์ไลน์ในหน้าใบเต็มแสดงจุด "อนุมัติ" แบบไม่มีวันที่กำกับ
  (ดูหมายเหตุใน Task 3) ถ้าต้องการวันที่จริง ต้องมี migration ใหม่ — เสนอเป็นแผนถัดไปถ้าผู้ใช้ต้องการ
- `LoanAccessoryItem.included` เป็นค่าคงที่ `true` เสมอ (ดูบันทึกจาก final review ของ Plan 2 — ยังไม่มี
  UI ให้ติ๊กว่า "ของชิ้นนี้ไม่ได้คืน") ยังคงเป็นแค่รายชื่อของที่ส่งมา ไม่ใช่เช็คลิสต์ครบ/ไม่ครบจริง
