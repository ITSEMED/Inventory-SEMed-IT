# Repair Requests Master-Detail Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the full-width table in `/repairs/requests`' "รายการ" view with a master-detail layout (list left + sticky detail panel right, no page navigation on row click), backed by a `RequestDetailPanel` component shared with the existing full-page detail route so both stay in sync automatically.

**Architecture:** Extract the existing `RequestDetailView` (currently only rendered at `/repairs/requests/[requestId]`) into a reusable `RequestDetailPanel` client component with a `variant: "panel" | "full"` prop that only changes the outer wrapper. The desktop branch of `request-list.tsx` (≥1100px, the existing table/card breakpoint) renders the row table next to `<RequestDetailPanel variant="panel">`; clicking a row updates local `selectedId` state instead of navigating. The narrow-screen branch (<1100px) keeps using the existing `RequestCard` list unchanged — tapping a card still navigates to the full page, which now renders the same panel component full-width (`variant="full"`). This reuses the proven responsive card list instead of building a second mobile-only overlay from scratch, while still giving mobile users a full-screen detail view (via real navigation) with 100% identical content to the desktop panel.

**Tech Stack:** Next.js 14 App Router, React client components, Prisma, existing `shared.ts`/`list-logic.ts`/`ticket-labels.tsx` helpers in `src/app/(main)/repairs/requests/`.

## Global Constraints

- Do not change the Prisma schema or the `toRow()` mapper shape — `Row` already carries every field the panel needs.
- Do not touch the "บอร์ด" (Kanban) view (`request-board.tsx`, `request-card.tsx`) — out of scope.
- Reuse `EDITABLE_STATUSES`, `columnOf()`, `STATUS_META`, `PRIORITY_META`, `useTicketLabels()` from the existing `shared.ts`/`ticket-labels.tsx` — do not redefine status/priority label logic.
- Priority labels already correctly fall back to the short form (`ต่ำ`/`ปานกลาง`/`สูง`, no "ด่วน:" prefix) everywhere they're read via `useTicketLabels()` or `PRIORITY_META[key].short` — verified during design; no code changes needed for that requirement.
- Every mutation (`assignRequest`, `updateRequestStatus`, `deleteRequest`, etc.) already exists in `src/lib/actions/repair-requests.ts` — call them as-is, do not duplicate logic.
- The assign/status `<Select>`s inside the panel are uncontrolled (`defaultValue`) and, on a failed save, only show a `toast.error(...)` — they do not visually revert to the prior value. This is the existing behavior of `RequestDetailView` today (Task 4 moves this code as-is) and is **not** being changed by this plan; the design spec's "ค่าที่แสดงใน dropdown กลับไปเป็นค่าก่อนหน้า" requirement would need controlled `<Select value=...>` state, which is a larger change to existing, working code — treat as a follow-up if it becomes a real problem in practice, not part of this plan.
- All new/changed TypeScript must pass `npx tsc --noEmit -p .` with zero new errors before each commit.

---

## File Structure

```
src/app/(main)/repairs/requests/
  page.tsx                         MODIFY — fetch vendors + operator, pass new props
  requests-inbox.tsx                MODIFY — thread vendorNames/currentEmail down
  request-list.tsx                  MODIFY — desktop branch → master-detail + pagination
  request-detail-panel.tsx          CREATE — the shared panel (was request-detail-view.tsx)
  shared.ts                         MODIFY — add WORKFLOW_STEPS + stepIndexOf()
  list-logic.ts                     MODIFY — add paginate()
  list-logic.test.ts                MODIFY — test paginate()
  [requestId]/
    page.tsx                        MODIFY — render RequestDetailPanel variant="full"
    request-detail-view.tsx         DELETE — superseded by request-detail-panel.tsx

src/lib/actions/repair-requests.ts  MODIFY — add getRequestDetail(id)
```

---

### Task 1: `WORKFLOW_STEPS` + `stepIndexOf()` in `shared.ts`

**Files:**
- Modify: `src/app/(main)/repairs/requests/shared.ts`
- Test: `src/app/(main)/repairs/requests/list-logic.test.ts` (add a describe block — this file already covers `shared.ts`-adjacent pure functions)

**Interfaces:**
- Produces: `WORKFLOW_STEPS: { key: EditableStatus; label: string }[]` and `stepIndexOf(status: string): number`, both exported from `shared.ts`, consumed by Task 5 (`request-detail-panel.tsx`).

- [ ] **Step 1: Write the failing test**

Open `src/app/(main)/repairs/requests/list-logic.test.ts` and add at the end of the file:

```ts
import { WORKFLOW_STEPS, stepIndexOf } from "./shared";

describe("stepIndexOf", () => {
  it("maps each editable status to its stepper index in order", () => {
    expect(stepIndexOf("new")).toBe(0);
    expect(stepIndexOf("reviewing")).toBe(1);
    expect(stepIndexOf("on_hold")).toBe(2);
    expect(stepIndexOf("closed")).toBe(3);
  });

  it("treats converted the same as closed (last step)", () => {
    expect(stepIndexOf("converted")).toBe(3);
  });

  it("has exactly 4 steps matching EDITABLE_STATUSES order", () => {
    expect(WORKFLOW_STEPS.map((s) => s.key)).toEqual(["new", "reviewing", "on_hold", "closed"]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/app/(main)/repairs/requests/list-logic.test.ts`
Expected: FAIL — `stepIndexOf`/`WORKFLOW_STEPS` not exported from `./shared`

- [ ] **Step 3: Add the implementation**

In `src/app/(main)/repairs/requests/shared.ts`, add after the existing `EDITABLE_STATUSES` export (currently the line `export type EditableStatus = (typeof EDITABLE_STATUSES)[number];`):

```ts
/** ขั้นตอนงาน (stepper) — เรียงตรงกับ EDITABLE_STATUSES ทุกตัว ใช้แสดงในหน้ารายละเอียดคำร้อง */
export const WORKFLOW_STEPS: { key: EditableStatus; label: string }[] = [
  { key: "new", label: "ใหม่" },
  { key: "reviewing", label: "คัดกรอง" },
  { key: "on_hold", label: "พักไว้ / รอข้อมูล" },
  { key: "closed", label: "ปิด / แปลงเป็นใบซ่อม" },
];

/** สถานะปัจจุบัน → index ใน WORKFLOW_STEPS — "converted" นับเป็นขั้นสุดท้ายเหมือน "closed" */
export function stepIndexOf(status: string): number {
  if (status === "converted") return WORKFLOW_STEPS.length - 1;
  const idx = EDITABLE_STATUSES.indexOf(status as EditableStatus);
  return idx === -1 ? 0 : idx;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/app/(main)/repairs/requests/list-logic.test.ts`
Expected: PASS (all tests in the file, including the pre-existing ones)

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit -p .`
Expected: no new errors

- [ ] **Step 6: Commit**

```bash
git add src/app/(main)/repairs/requests/shared.ts src/app/(main)/repairs/requests/list-logic.test.ts
git commit -m "feat(repairs): add workflow-stepper mapping for repair requests"
```

---

### Task 2: `paginate()` helper in `list-logic.ts`

**Files:**
- Modify: `src/app/(main)/repairs/requests/list-logic.ts`
- Test: `src/app/(main)/repairs/requests/list-logic.test.ts`

**Interfaces:**
- Consumes: nothing new (generic function)
- Produces: `paginate<T>(items: T[], page: number, pageSize: number): { items: T[]; totalPages: number; page: number }` — consumed by Task 7 (`request-list.tsx`)

- [ ] **Step 1: Write the failing test**

Add to `src/app/(main)/repairs/requests/list-logic.test.ts`:

```ts
import { paginate } from "./list-logic";

describe("paginate", () => {
  const items = Array.from({ length: 25 }, (_, i) => i + 1);

  it("slices the requested page", () => {
    const p1 = paginate(items, 1, 12);
    expect(p1.items).toEqual(items.slice(0, 12));
    expect(p1.totalPages).toBe(3);
    expect(p1.page).toBe(1);

    const p3 = paginate(items, 3, 12);
    expect(p3.items).toEqual([25]);
  });

  it("clamps a page number beyond the last page down to the last page", () => {
    const p = paginate(items, 99, 12);
    expect(p.page).toBe(3);
    expect(p.items).toEqual([25]);
  });

  it("clamps page numbers below 1 up to 1", () => {
    const p = paginate(items, 0, 12);
    expect(p.page).toBe(1);
  });

  it("returns totalPages 1 (not 0) for an empty list", () => {
    const p = paginate([], 1, 12);
    expect(p.totalPages).toBe(1);
    expect(p.items).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/app/(main)/repairs/requests/list-logic.test.ts`
Expected: FAIL — `paginate` not exported from `./list-logic`

- [ ] **Step 3: Add the implementation**

In `src/app/(main)/repairs/requests/list-logic.ts`, add at the end of the file:

```ts
/** ตัดหน้า (client-side) — clamp page ให้อยู่ในช่วง [1, totalPages] เสมอ กันหน้าเดิมค้างตอน filter เปลี่ยนแล้วรายการเหลือน้อยลง */
export function paginate<T>(items: T[], page: number, pageSize: number): { items: T[]; totalPages: number; page: number } {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const clamped = Math.min(Math.max(1, page), totalPages);
  const start = (clamped - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), totalPages, page: clamped };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/app/(main)/repairs/requests/list-logic.test.ts`
Expected: PASS

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit -p .`
Expected: no new errors

- [ ] **Step 6: Commit**

```bash
git add src/app/(main)/repairs/requests/list-logic.ts src/app/(main)/repairs/requests/list-logic.test.ts
git commit -m "feat(repairs): add client-side pagination helper for request list"
```

---

### Task 3: `getRequestDetail` server action

**Files:**
- Modify: `src/lib/actions/repair-requests.ts`

**Interfaces:**
- Consumes: `prisma.repairRequest.findUnique`, `requireCap` (both already imported in the file); reuses the existing `RepairCommentItem` type from `@/components/repairs/repair-comments` (do not redefine it — `[requestId]/page.tsx` already builds this exact shape inline, and the component that renders comments already exports this type)
- Produces: `getRequestDetail(id: number): Promise<{ success: true; comments: RepairCommentItem[] } | { success: false; error: string }>` — consumed by Task 7 (`request-list.tsx`).

This action only fetches **comments** — `vendorNames` and `staff` are already loaded once at the page level and passed down as props (Task 9), and the row's own fields (status, priority, SLA, attachments, etc.) already live in the `Row[]` the list page holds in memory, so there's no need to re-fetch them per click.

- [ ] **Step 1: Add the action**

In `src/lib/actions/repair-requests.ts`, add an import at the top of the file (alongside the other imports):

```ts
import type { RepairCommentItem } from "@/components/repairs/repair-comments";
```

This is a read, not a mutation, so it gates on plain authentication (`requireAuth`) rather than the `"repair:write"` capability the mutation actions in this file use — matching how `[requestId]/page.tsx` already reads the same comments today (no capability check, just an authenticated session). Add the import next to the other `_session` import already at the top of the file:

```ts
import { requireCap, requireAuth } from "./_session";
```

(the file already imports `requireCap` from `"./_session"` — just add `requireAuth` to that same import line instead of adding a second import line)

Then add the action near the top (after the `auditRequest` helper, before `updateRequestStatus`):

```ts
/** ดึงความคิดเห็นของคำร้องหนึ่งใบ — ใช้โหลด panel รายละเอียดแบบ lazy ตอนคลิกเลือกแถวในมุมมอง "รายการ" */
export async function getRequestDetail(id: number): Promise<{ success: true; comments: RepairCommentItem[] } | { success: false; error: string }> {
  try {
    await requireAuth();
    const request = await prisma.repairRequest.findUnique({
      where: { id },
      select: { comments: { orderBy: { createdAt: "asc" } } },
    });
    if (!request) return { success: false, error: "ไม่พบคำร้อง" };
    const comments = request.comments.map((c) => ({
      id: c.id, body: c.body, authorEmail: c.authorEmail, createdAt: c.createdAt.toISOString(), internal: c.internal,
    }));
    return { success: true, comments };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit -p .`
Expected: no new errors

- [ ] **Step 3: Commit**

```bash
git add src/lib/actions/repair-requests.ts
git commit -m "feat(repairs): add getRequestDetail action for lazy comment loading"
```

---

### Task 4: `RequestDetailPanel` — extract from `RequestDetailView`

This is the biggest task. It moves `src/app/(main)/repairs/requests/[requestId]/request-detail-view.tsx` to `src/app/(main)/repairs/requests/request-detail-panel.tsx` (one level up, so both the inline panel and the `[requestId]` route can import it), renames the component, and applies the design changes agreed in the spec.

**Files:**
- Create: `src/app/(main)/repairs/requests/request-detail-panel.tsx`
- Delete (in Task 6, after the new file is wired up and verified): `src/app/(main)/repairs/requests/[requestId]/request-detail-view.tsx`

**Interfaces:**
- Consumes: `Row`, `Staff`, `PRIORITY_META`, `STATUS_META`, `REPAIR_STATUS`, `fmtDue`, `columnOf`, `WORKFLOW_STEPS`, `stepIndexOf` from `./shared`; `useTicketLabels` from `./ticket-labels`; `RepairCommentItem` from `@/lib/actions/repair-requests`; all existing server actions already used by `RequestDetailView`.
- Produces: `RequestDetailPanel(props: { request: Row; staff: Staff[]; vendorNames: string[]; comments: RepairCommentItem[]; currentEmail: string | null; variant: "panel" | "full" })` — consumed by Task 6 (`[requestId]/page.tsx`) and Task 7 (`request-list.tsx`).

- [ ] **Step 1: Copy the file**

```bash
git mv "src/app/(main)/repairs/requests/[requestId]/request-detail-view.tsx" "src/app/(main)/repairs/requests/request-detail-panel.tsx"
```

- [ ] **Step 2: Rename the component and add the `variant` prop**

In the new `request-detail-panel.tsx`, change the import path for `ticket-labels` (now a sibling, not one level up) and the `shared` import, then update the function signature. Find:

```tsx
import { PRIORITY_META, REPAIR_STATUS, STATUS_META, fmtDue, type Row, type Staff } from "../shared";
import { useTicketLabels } from "../ticket-labels";
import { formatTrackToken } from "@/lib/track-token";

export function RequestDetailView({ request, staff, vendorNames, comments, currentEmail }: {
  request: Row; staff: Staff[]; vendorNames: string[]; comments: RepairCommentItem[]; currentEmail: string | null;
}) {
```

Replace with:

```tsx
import { PRIORITY_META, REPAIR_STATUS, STATUS_META, WORKFLOW_STEPS, columnOf, fmtDue, stepIndexOf, type Row, type Staff } from "./shared";
import { useTicketLabels } from "./ticket-labels";
import { formatTrackToken } from "@/lib/track-token";

export function RequestDetailPanel({ request, staff, vendorNames, comments, currentEmail, variant }: {
  request: Row; staff: Staff[]; vendorNames: string[]; comments: RepairCommentItem[]; currentEmail: string | null;
  /** "panel" = ใช้ในมุมมอง "รายการ" (มีปุ่ม "ดูรายละเอียดเต็ม", ไม่มี BackLink) — "full" = หน้าเต็ม /repairs/requests/[id] */
  variant: "panel" | "full";
}) {
```

Also fix the import path for `../request-list.tsx`'s type re-export it relied on (`RepairCommentItem` was previously imported from `@/components/repairs/repair-comments` — leave that import line as-is, it doesn't change) and the `searchAssetsAny` import path `@/lib/actions/lookups` — leave as-is (still one level from `src/app`, unaffected by the file's own move since it's an absolute `@/` import).

- [ ] **Step 3: Replace the top-level `BackLink` with variant-aware header controls**

Find (near the top of the returned JSX):

```tsx
  return (
    <div className="space-y-4">
      <BackLink href="/repairs/requests" label="กลับ" className="w-fit" />

      <div className="flex flex-wrap items-center gap-2">
        <Settings2 className="h-4 w-4 shrink-0 text-primary" />
        <span className="font-mono text-sm text-primary">{request.requestNo}</span>
        <Badge variant={sm.variant}>{statusLabel(request.status)}</Badge>
        <Badge className={pm.className}>{prioLabel(request.priority)}</Badge>
        {request.overdue && <Badge className="border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400">เกินกำหนดแก้ไข</Badge>}
        {request.responseOverdue && <Badge className="border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400">เกินกำหนดตอบรับ</Badge>}
        <span className="text-xs text-muted-foreground">{request.problemTypes.join(" · ") || "ไม่ระบุประเภทปัญหา"}</span>
      </div>
```

Replace with:

```tsx
  return (
    <div className="space-y-4">
      {variant === "full" && <BackLink href="/repairs/requests" label="กลับ" className="w-fit" />}

      <div className="flex flex-wrap items-center gap-2">
        <Settings2 className="h-4 w-4 shrink-0 text-primary" />
        <span className="font-mono text-sm text-primary">{request.requestNo}</span>
        <Badge variant={sm.variant}>{statusLabel(request.status)}</Badge>
        <Badge className={pm.className}>{prioLabel(request.priority)}</Badge>
        {request.overdue && <Badge className="border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400">เกินกำหนดแก้ไข</Badge>}
        {request.responseOverdue && <Badge className="border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400">เกินกำหนดตอบรับ</Badge>}
        {variant === "panel" && (
          <Link href={`/repairs/requests/${request.id}`} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground">
            ดูรายละเอียดเต็ม →
          </Link>
        )}
        <span className="w-full text-xs text-muted-foreground">{request.problemTypes.join(" · ") || "ไม่ระบุประเภทปัญหา"}</span>
      </div>
```

(`Link` is already imported at the top of the file from `next/link`.)

- [ ] **Step 4: Add the workflow stepper and the 4 info boxes**

Find the start of the "ซ้าย" column:

```tsx
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.4fr_1fr]">
        {/* ── ซ้าย ── */}
        <div className="space-y-5">
          <Card className="space-y-3 p-5">
            <CardTitle className="text-sm">ข้อมูลผู้แจ้ง</CardTitle>
            <div className="grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2">
              <Info icon={<Building2 className="h-3.5 w-3.5" />} label="ผู้แจ้ง" value={`${request.reporterName}${request.departmentName ? ` · ${request.departmentName}` : ""}`} />
              {request.reporterPhone && <Info icon={<Phone className="h-3.5 w-3.5" />} label="เบอร์ติดต่อ" value={request.reporterPhone} />}
              <Info icon={<MapPin className="h-3.5 w-3.5" />} label="สถานที่" value={request.location} />
              <Info icon={<CalendarDays className="h-3.5 w-3.5" />} label="แจ้งเมื่อ" value={formatDate(request.createdAt)} />
              {request.incidentDate && <Info icon={<CalendarDays className="h-3.5 w-3.5" />} label="เริ่มมีปัญหา" value={formatDate(request.incidentDate)} />}
            </div>
```

Replace with (adds the stepper + the 4 info boxes as new sections before the existing reporter-info card, and drops the now-redundant "สถานที่" row from that card since it moves into the info-box grid):

```tsx
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.4fr_1fr]">
        {/* ── ซ้าย ── */}
        <div className="space-y-5">
          <Card className="space-y-3 p-5">
            <CardTitle className="text-sm">ขั้นตอนงาน</CardTitle>
            <div className="space-y-1.5">
              {WORKFLOW_STEPS.map((step, i) => {
                const current = stepIndexOf(request.status);
                const state = i < current ? "done" : i === current ? "current" : "future";
                const stateLabel = state === "done" ? "เสร็จแล้ว" : state === "current" ? "กำลังดำเนินการ" : "รอถึงคิว";
                return (
                  <div key={step.key} className={cn(
                    "flex items-center gap-2.5 rounded-xl border px-3 py-2",
                    state === "current" ? "border-primary/40 bg-primary/5" : state === "done" ? "border-emerald-500/30" : "border-border"
                  )}>
                    <span className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-2xs font-bold",
                      state === "done" ? "border-emerald-500 bg-emerald-500 text-white"
                        : state === "current" ? "border-primary bg-primary/15 text-primary"
                        : "border-border text-muted-foreground"
                    )}>
                      {state === "done" ? "✓" : i + 1}
                    </span>
                    <span className={cn("flex-1 text-xs font-medium", state === "future" ? "text-muted-foreground" : "text-foreground")}>{step.label}</span>
                    <span className={cn(
                      "rounded-full border px-2 py-0.5 text-2xs font-semibold",
                      state === "done" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                        : state === "current" ? "border-primary/30 bg-primary/10 text-primary"
                        : "border-border bg-muted/50 text-muted-foreground"
                    )}>
                      {stateLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card className="p-5">
            <CardTitle className="mb-3 text-sm">ข้อมูลงาน</CardTitle>
            <div className="grid grid-cols-2 gap-2.5">
              <InfoBox icon={<Building2 className="h-3.5 w-3.5" />} label="แผนก" value={request.departmentName ?? "ไม่ระบุแผนก"} />
              <InfoBox icon={<MapPin className="h-3.5 w-3.5" />} label="สถานที่" value={request.location} />
              <InfoBox icon={<UserRound className="h-3.5 w-3.5" />} label="ผู้รับผิดชอบงาน" value={nameOf(request.assignedToEmail) ?? "ยังไม่มอบหมาย"} />
              <InfoBox icon={<Timer className="h-3.5 w-3.5" />} label="ความสำคัญ" value={prioLabel(request.priority)} />
            </div>
          </Card>

          <Card className="space-y-3 p-5">
            <CardTitle className="text-sm">ข้อมูลผู้แจ้ง</CardTitle>
            <div className="grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2">
              <Info icon={<Building2 className="h-3.5 w-3.5" />} label="ผู้แจ้ง" value={request.reporterName} />
              {request.reporterPhone && <Info icon={<Phone className="h-3.5 w-3.5" />} label="เบอร์ติดต่อ" value={request.reporterPhone} />}
              <Info icon={<CalendarDays className="h-3.5 w-3.5" />} label="แจ้งเมื่อ" value={formatDate(request.createdAt)} />
              {request.incidentDate && <Info icon={<CalendarDays className="h-3.5 w-3.5" />} label="เริ่มมีปัญหา" value={formatDate(request.incidentDate)} />}
            </div>
```

This uses `nameOf(request.assignedToEmail)` — `RequestDetailView` didn't have a `nameOf` helper (it only shows the raw email in the assign `<Select>`). Add one right after the existing `const attachments = ...` / `const extras = ...` lines (find them and add below):

```tsx
  const extras = request.extraData ? Object.entries(request.extraData) : [];
  const nameOf = (email: string | null) => (email ? staff.find((s) => s.email === email)?.fullName ?? email : null);
```

(There's already a line `const extras = request.extraData ? Object.entries(request.extraData) : [];` in the file — add the `nameOf` line directly below it.)

- [ ] **Step 5: Wrap the description in its own labeled card**

Find (inside the "ข้อมูลผู้แจ้ง" card, now further down after Step 4's edit):

```tsx
            {request.trackToken && (
              <div className="flex items-center gap-2 border-t border-border/70 pt-2.5">
                <span className="text-xs text-muted-foreground">รหัสติดตามของผู้แจ้ง</span>
                <span className="font-mono text-xs font-semibold tracking-widest text-primary">{formatTrackToken(request.trackToken)}</span>
                <Button variant="outline" size="sm" className="ml-auto h-7" onClick={copyTrackLink}>
                  {linkCopied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Link2 className="h-3.5 w-3.5" />}
                  {linkCopied ? "คัดลอกแล้ว" : "คัดลอกลิงก์ติดตาม"}
                </Button>
              </div>
            )}
            <p className="whitespace-pre-wrap border-t border-border/70 pt-2.5 text-sm text-foreground">{request.description || "—"}</p>
            {extras.length > 0 && (
              <div className="space-y-0.5 border-t border-border/70 pt-2 text-xs">
                {extras.map(([k, v]) => (
                  <p key={k}><span className="text-muted-foreground">{v.label}:</span> <span className="text-foreground">{Array.isArray(v.value) ? v.value.join(", ") : String(v.value ?? "-")}</span></p>
                ))}
              </div>
            )}
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 border-t border-border/70 pt-2.5">
                {attachments.map((url, i) => (
                  <a key={i} href={url} target="_blank" rel="noopener noreferrer" title="เปิดรูปเต็ม"
                    className="block h-20 w-20 overflow-hidden rounded-lg border border-border transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt={`รูปแนบ ${i + 1}`} className="h-full w-full object-cover" />
                  </a>
                ))}
              </div>
            )}
          </Card>
```

Replace with (moves `trackToken`/description/extras/attachments out into their own labeled sections — trackToken copy button stays with the reporter-info card since it's about the reporter's link, description gets its own card, attachments get their own card):

```tsx
            {request.trackToken && (
              <div className="flex items-center gap-2 border-t border-border/70 pt-2.5">
                <span className="text-xs text-muted-foreground">รหัสติดตามของผู้แจ้ง</span>
                <span className="font-mono text-xs font-semibold tracking-widest text-primary">{formatTrackToken(request.trackToken)}</span>
                <Button variant="outline" size="sm" className="ml-auto h-7" onClick={copyTrackLink}>
                  {linkCopied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Link2 className="h-3.5 w-3.5" />}
                  {linkCopied ? "คัดลอกแล้ว" : "คัดลอกลิงก์ติดตาม"}
                </Button>
              </div>
            )}
            {extras.length > 0 && (
              <div className="space-y-0.5 border-t border-border/70 pt-2 text-xs">
                {extras.map(([k, v]) => (
                  <p key={k}><span className="text-muted-foreground">{v.label}:</span> <span className="text-foreground">{Array.isArray(v.value) ? v.value.join(", ") : String(v.value ?? "-")}</span></p>
                ))}
              </div>
            )}
          </Card>

          <Card className="space-y-2.5 p-5">
            <CardTitle className="text-sm">รายละเอียด / อาการ</CardTitle>
            <p className="whitespace-pre-wrap text-sm text-foreground">{request.description || "—"}</p>
          </Card>

          {attachments.length > 0 && (
            <Card className="space-y-2.5 p-5">
              <CardTitle className="text-sm">รูปแนบ</CardTitle>
              <div className="flex flex-wrap gap-2">
                {attachments.map((url, i) => (
                  <a key={i} href={url} target="_blank" rel="noopener noreferrer" title="เปิดรูปเต็ม"
                    className="block h-20 w-20 overflow-hidden rounded-lg border border-border transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt={`รูปแนบ ${i + 1}`} className="h-full w-full object-cover" />
                  </a>
                ))}
              </div>
            </Card>
          )}
```

- [ ] **Step 6: Restrict the status dropdown to the derived-status-aware view**

Find:

```tsx
            <Field label="สถานะ">
              {request.status === "closed" ? (
                <Button variant="outline" size="sm" className="w-full" loading={pending} onClick={() => apply(() => reopenRequest(request.id), "เปิดเคสใหม่แล้ว")}><RotateCcw className="h-3.5 w-3.5" /> เปิดเคสใหม่</Button>
              ) : (
                <Select defaultValue={request.status} disabled={request.status === "converted"} onChange={(e) => apply(() => updateRequestStatus(request.id, e.target.value as "new" | "reviewing" | "on_hold" | "closed"), "อัปเดตสถานะแล้ว")}>
                  <option value="new">{statusLabel("new")}</option><option value="reviewing">{statusLabel("reviewing")}</option><option value="on_hold">{statusLabel("on_hold")}</option><option value="closed">{statusLabel("closed")}</option>
                  {request.status === "converted" && <option value="converted">{statusLabel("converted")}</option>}
                </Select>
              )}
            </Field>
```

Replace with (adds a static explanatory line when the derived board column is `"repairing"` — i.e. converted with an active, not-yet-returned ticket — matching the design spec):

```tsx
            <Field label="สถานะ">
              {request.status === "closed" ? (
                <Button variant="outline" size="sm" className="w-full" loading={pending} onClick={() => apply(() => reopenRequest(request.id), "เปิดเคสใหม่แล้ว")}><RotateCcw className="h-3.5 w-3.5" /> เปิดเคสใหม่</Button>
              ) : columnOf(request) === "repairing" ? (
                <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">ส่งซ่อมอยู่ — เปลี่ยนสถานะได้จากหน้าใบซ่อม</p>
              ) : (
                <Select defaultValue={request.status} disabled={request.status === "converted"} onChange={(e) => apply(() => updateRequestStatus(request.id, e.target.value as "new" | "reviewing" | "on_hold" | "closed"), "อัปเดตสถานะแล้ว")}>
                  {EDITABLE_STATUSES.map((k) => <option key={k} value={k}>{statusLabel(k)}</option>)}
                </Select>
              )}
            </Field>
```

This needs `EDITABLE_STATUSES` imported — update the `shared` import line from Step 2 to also include it:

```tsx
import { EDITABLE_STATUSES, PRIORITY_META, REPAIR_STATUS, STATUS_META, WORKFLOW_STEPS, columnOf, fmtDue, stepIndexOf, type Row, type Staff } from "./shared";
```

- [ ] **Step 7: Add the `InfoBox` helper component**

At the bottom of the file, find the existing `Info` helper:

```tsx
function Info({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <p className="flex items-start gap-1.5">
      <span className="mt-0.5 shrink-0 text-muted-foreground">{icon}</span>
      <span className="text-muted-foreground">{label}:</span>
      <span className="min-w-0 flex-1 text-foreground">{value}</span>
    </p>
  );
}
```

Add a second helper directly below it:

```tsx
function InfoBox({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-border bg-foreground/[0.015] px-3 py-2.5">
      <span className="mt-0.5 shrink-0 text-primary/75">{icon}</span>
      <div className="min-w-0">
        <p className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="truncate text-sm font-semibold text-foreground">{value}</p>
      </div>
    </div>
  );
}
```

- [ ] **Step 8: Add missing icon imports**

Find the lucide-react import line:

```tsx
import { Settings2, Trash2, Wrench, Search, RotateCcw, Phone, MapPin, CalendarDays, Building2, Link2, Check, Timer } from "lucide-react";
```

Replace with (adds `UserRound`, used by the new "ผู้รับผิดชอบงาน" info box — `Timer` is already imported and reused for the "ความสำคัญ" box):

```tsx
import { Settings2, Trash2, Wrench, Search, RotateCcw, Phone, MapPin, CalendarDays, Building2, Link2, Check, Timer, UserRound } from "lucide-react";
```

Also add `Link` from `next/link` and `cn` from `@/lib/utils` if not already imported — find the top imports and confirm/add:

```tsx
import Link from "next/link";
import { cn, formatDate } from "@/lib/utils";
```

(`formatDate` is already imported alongside `cn` in the original file per the `cn, formatDate` import line — just add `Link` as a new top-level import if it's not already there.)

- [ ] **Step 9: Typecheck**

Run: `npx tsc --noEmit -p .`
Expected: errors only in `[requestId]/page.tsx` (still importing the old `RequestDetailView` — fixed in Task 5). No errors inside `request-detail-panel.tsx` itself.

- [ ] **Step 10: Commit**

```bash
git add "src/app/(main)/repairs/requests/request-detail-panel.tsx"
git commit -m "feat(repairs): extract RequestDetailPanel with stepper and info boxes"
```

---

### Task 5: Update `[requestId]/page.tsx` to use `RequestDetailPanel`

**Files:**
- Modify: `src/app/(main)/repairs/requests/[requestId]/page.tsx`

**Interfaces:**
- Consumes: `RequestDetailPanel` from Task 4 (`../request-detail-panel`)

- [ ] **Step 1: Swap the import and the component usage**

Find:

```tsx
import { RequestDetailView } from "./request-detail-view";
```

Replace with:

```tsx
import { RequestDetailPanel } from "../request-detail-panel";
```

Find:

```tsx
        <RequestDetailView
          request={row}
          staff={staff}
          vendorNames={vendors.map((v) => v.name)}
          comments={comments}
          currentEmail={operator.email}
        />
```

Replace with:

```tsx
        <RequestDetailPanel
          request={row}
          staff={staff}
          vendorNames={vendors.map((v) => v.name)}
          comments={comments}
          currentEmail={operator.email}
          variant="full"
        />
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit -p .`
Expected: no errors in `[requestId]/page.tsx`

- [ ] **Step 3: Manual check**

Run the dev server (`npm run dev`), open `/repairs/requests`, click into any request's full page (`/repairs/requests/<id>`). Confirm it renders exactly as before, plus the new "ขั้นตอนงาน" stepper and "ข้อมูลงาน" info-box grid.

- [ ] **Step 4: Commit**

```bash
git add "src/app/(main)/repairs/requests/[requestId]/page.tsx"
git commit -m "feat(repairs): wire full-page request detail route to RequestDetailPanel"
```

---

### Task 6: Delete the now-unused `request-detail-view.tsx`

**Files:**
- Delete: `src/app/(main)/repairs/requests/[requestId]/request-detail-view.tsx` (already `git mv`'d away in Task 4 Step 1 — this task just confirms nothing else references the old path)

- [ ] **Step 1: Confirm no remaining references**

Run: `grep -rn "request-detail-view" src/`
Expected: no matches (Task 4 Step 1 already moved the file; Task 5 already repointed the only importer)

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit -p .`
Expected: no new errors

- [ ] **Step 3: Commit** (only needed if Step 1 found and removed a stray reference — otherwise skip, nothing to commit)

---

### Task 7: `request-list.tsx` — master-detail layout + pagination

This is the second-biggest task. It changes the desktop (`min-[1100px]`) branch of `RequestList` from a plain table into a two-column master-detail layout with a paginated table on the left and `RequestDetailPanel` on the right. The mobile/card branch (`min-[1100px]:hidden`) is untouched.

**Files:**
- Modify: `src/app/(main)/repairs/requests/request-list.tsx`

**Interfaces:**
- Consumes: `paginate` (Task 2), `RequestDetailPanel` (Task 4), `getRequestDetail` (Task 3)
- Produces: `RequestList` gains two new required props: `vendorNames: string[]` and `currentEmail: string | null` — consumed by Task 9 (`requests-inbox.tsx`)

- [ ] **Step 1: Add the new props and imports**

Find:

```tsx
import { COLUMN_BY_KEY, EDITABLE_STATUSES, type ColumnKey, type EditableStatus, type Row, type Staff } from "./shared";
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
  onBulkStatus: (ids: number[], s: EditableStatus) => void;
  onBulkAssign: (ids: number[], email: string | null) => void;
}
```

Replace with:

```tsx
import { useState as useReactState, useTransition as useReactTransition } from "react";
import { COLUMN_BY_KEY, EDITABLE_STATUSES, type ColumnKey, type EditableStatus, type Row, type Staff } from "./shared";
import { useTicketLabels } from "./ticket-labels";
import { LIST_TABS, matchTab, tabCounts, listSort, paginate, type ListTabKey, type SortKey } from "./list-logic";
import { RequestRow, ROW_GRID } from "./request-row";
import { RequestCard } from "./request-card";
import { RequestDetailPanel } from "./request-detail-panel";
import { getRequestDetail } from "@/lib/actions/repair-requests";
import type { RepairCommentItem } from "@/components/repairs/repair-comments";

const PAGE_SIZE = 12;

interface Props {
  rows: Row[];
  staff: Staff[];
  nameOf: (email: string | null) => string | null;
  nowMs: number;
  busyIds: ReadonlySet<number>;
  onOpen: (r: Row) => void;
  onStatus: (r: Row, s: EditableStatus) => void;
  onAssign: (r: Row, email: string | null) => void;
  onBulkStatus: (ids: number[], s: EditableStatus) => void;
  onBulkAssign: (ids: number[], email: string | null) => void;
  /** สำหรับ RequestDetailPanel (แปลงเป็นใบซ่อม + คอมเมนต์) */
  vendorNames: string[];
  currentEmail: string | null;
}
```

(`useState`/`useTransition` are already imported at the top of the file as `useEffect, useMemo, useRef, useState` — this plan aliases a second import line only to be unambiguous in these instructions; in the actual edit, just reuse the existing `useState`/add `useTransition` to the existing React import line instead of introducing aliases. Concretely: find the existing line `import { useEffect, useMemo, useRef, useState } from "react";` and replace it with `import { useEffect, useMemo, useRef, useState, useTransition } from "react";`, and do **not** add the `useReactState`/`useReactTransition` aliases shown above — use plain `useState`/`useTransition`.)

- [ ] **Step 2: Add master-detail state to the component body**

Find the top of `export function RequestList({ rows, staff, nameOf, nowMs, busyIds, onOpen, onStatus, onAssign, onBulkStatus, onBulkAssign }: Props) {` and its first lines:

```tsx
export function RequestList({ rows, staff, nameOf, nowMs, busyIds, onOpen, onStatus, onAssign, onBulkStatus, onBulkAssign }: Props) {
  const { status: statusLabels } = useTicketLabels();
  const [tab, setTab] = useState<ListTabKey>("all");
  const [sort, setSort] = useState<SortKey>("prio");
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
```

Replace with:

```tsx
export function RequestList({ rows, staff, nameOf, nowMs, busyIds, onOpen, onStatus, onAssign, onBulkStatus, onBulkAssign, vendorNames, currentEmail }: Props) {
  const { status: statusLabels } = useTicketLabels();
  const [tab, setTab] = useState<ListTabKey>("all");
  const [sort, setSort] = useState<SortKey>("prio");
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [comments, setComments] = useState<RepairCommentItem[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [, startDetailLoad] = useTransition();

  function selectRow(r: Row) {
    setSelectedId(r.id);
    loadDetail(r.id);
  }

  function loadDetail(id: number) {
    setComments([]);
    setCommentsError(null);
    setCommentsLoading(true);
    startDetailLoad(async () => {
      const result = await getRequestDetail(id);
      setCommentsLoading(false);
      if (result.success) setComments(result.comments);
      else setCommentsError(result.error);
    });
  }
```

- [ ] **Step 3: Reset `page` (not just `selected`) when the tab or row count changes**

Find:

```tsx
  // เปลี่ยนแท็บหรือคำค้น (จำนวนแถวเปลี่ยน) → ล้างการเลือก กันสั่งงานใส่แถวที่มองไม่เห็นอยู่
  const rowsKey = rows.length;
  useEffect(() => { setSelected(new Set()); }, [tab, rowsKey]);
```

Replace with:

```tsx
  // เปลี่ยนแท็บหรือคำค้น (จำนวนแถวเปลี่ยน) → ล้างการเลือก + กลับไปหน้า 1 กันสั่งงานใส่แถวที่มองไม่เห็นอยู่
  const rowsKey = rows.length;
  useEffect(() => { setSelected(new Set()); setPage(1); }, [tab, rowsKey]);
```

- [ ] **Step 4: Compute the paginated slice and select-all scoped to the current page**

Find:

```tsx
  const visibleIds = useMemo(() => visible.map((r) => r.id), [visible]);
  const selectedIds = useMemo(() => visibleIds.filter((id) => selected.has(id)), [visibleIds, selected]);
  const allSelected = visibleIds.length > 0 && selectedIds.length === visibleIds.length;
```

Replace with:

```tsx
  const { items: pageItems, totalPages, page: clampedPage } = useMemo(() => paginate(visible, page, PAGE_SIZE), [visible, page]);
  useEffect(() => { if (clampedPage !== page) setPage(clampedPage); }, [clampedPage, page]);

  const pageIds = useMemo(() => pageItems.map((r) => r.id), [pageItems]);
  const selectedIds = useMemo(() => pageIds.filter((id) => selected.has(id)), [pageIds, selected]);
  const allSelected = pageIds.length > 0 && selectedIds.length === pageIds.length;
```

- [ ] **Step 5: Update `toggleAll` to use `pageIds`**

Find:

```tsx
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(visibleIds));
```

Replace with:

```tsx
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(pageIds));
```

- [ ] **Step 6: Replace the desktop table block with the master-detail layout**

Find the whole desktop block (starting at the comment `{/* ---------- ตาราง (จอกว้าง) ---------- */}` through its closing `</div>` right before the mobile block comment `{/* ---------- จอแคบ: กลับไปใช้การ์ดเดิม ... ---------- */}`):

```tsx
      {/* ---------- ตาราง (จอกว้าง) ---------- */}
      <div className="hidden min-[1100px]:block">
        {visible.length === 0 ? (
          <Card className="p-10 text-center text-sm text-muted-foreground">ไม่มีคำร้องในหมวดนี้</Card>
        ) : (
          <>
            <div className={cn(ROW_GRID, "border-b border-border px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground")}>
              <span className="flex items-center">
                <input ref={headRef} type="checkbox" checked={allSelected} onChange={toggleAll}
                  aria-label="เลือกทุกคำร้องที่แสดงอยู่"
                  className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
              </span>
              {HEAD.map((h) => <span key={h}>{h}</span>)}
            </div>
            <div>
              {visible.map((r) => (
                <RequestRow key={r.id} row={r} staff={staff} nameOf={nameOf} nowMs={nowMs}
                  busy={busyIds.has(r.id)} selected={selected.has(r.id)} onToggle={() => toggleRow(r.id)}
                  onOpen={() => onOpen(r)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)} />
              ))}
            </div>
          </>
        )}
      </div>
```

Replace with:

```tsx
      {/* ---------- master-detail (จอกว้าง) ---------- */}
      <div className="hidden min-[1100px]:grid min-[1100px]:grid-cols-[1.15fr_0.9fr] min-[1100px]:items-start min-[1100px]:gap-3.5">
        <Card className="overflow-hidden p-0">
          {visible.length === 0 ? (
            <p className="p-10 text-center text-sm text-muted-foreground">ไม่มีคำร้องในหมวดนี้</p>
          ) : (
            <>
              <div className={cn(ROW_GRID, "border-b border-border px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground")}>
                <span className="flex items-center">
                  <input ref={headRef} type="checkbox" checked={allSelected} onChange={toggleAll}
                    aria-label="เลือกทุกคำร้องในหน้านี้"
                    className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
                </span>
                {HEAD.map((h) => <span key={h}>{h}</span>)}
              </div>
              <div className="max-h-[calc(100dvh-22rem)] overflow-y-auto">
                {pageItems.map((r) => (
                  <div key={r.id} onClick={() => selectRow(r)} className={cn("cursor-pointer", selectedId === r.id && "bg-primary/[0.05]")}>
                    <RequestRow row={r} staff={staff} nameOf={nameOf} nowMs={nowMs}
                      busy={busyIds.has(r.id)} selected={selected.has(r.id)} onToggle={() => toggleRow(r.id)}
                      onOpen={() => { onOpen(r); }} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)} />
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2.5">
                <span className="text-2xs text-muted-foreground">
                  แสดง {pageItems.length === 0 ? 0 : (clampedPage - 1) * PAGE_SIZE + 1}–{(clampedPage - 1) * PAGE_SIZE + pageItems.length} จาก {visible.length} รายการ
                </span>
                <div className="flex items-center gap-1">
                  <button type="button" disabled={clampedPage === 1} onClick={() => setPage(clampedPage - 1)}
                    className="rounded-lg border border-border px-2.5 py-1 text-2xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40 disabled:hover:text-muted-foreground">
                    ‹ ก่อนหน้า
                  </button>
                  <span className="px-1.5 text-2xs tabular-nums text-muted-foreground">{clampedPage} / {totalPages}</span>
                  <button type="button" disabled={clampedPage === totalPages} onClick={() => setPage(clampedPage + 1)}
                    className="rounded-lg border border-border px-2.5 py-1 text-2xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40 disabled:hover:text-muted-foreground">
                    ถัดไป ›
                  </button>
                </div>
              </div>
            </>
          )}
        </Card>

        <div className="sticky top-4 max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-border bg-card">
          {selectedId == null ? (
            <p className="flex h-40 items-center justify-center p-6 text-center text-sm text-muted-foreground">เลือกคำร้องทางซ้ายเพื่อดูรายละเอียด</p>
          ) : commentsLoading ? (
            <p className="flex h-40 items-center justify-center p-6 text-center text-sm text-muted-foreground">กำลังโหลด…</p>
          ) : commentsError ? (
            <div className="flex h-40 flex-col items-center justify-center gap-2 p-6 text-center">
              <p className="text-sm text-destructive">โหลดรายละเอียดไม่สำเร็จ: {commentsError}</p>
              <button type="button" onClick={() => loadDetail(selectedId)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
                ลองใหม่
              </button>
            </div>
          ) : (
            (() => {
              const selectedRow = rows.find((r) => r.id === selectedId);
              return selectedRow ? (
                <div className="p-5">
                  <RequestDetailPanel request={selectedRow} staff={staff} vendorNames={vendorNames} comments={comments} currentEmail={currentEmail} variant="panel" />
                </div>
              ) : (
                <p className="flex h-40 items-center justify-center p-6 text-center text-sm text-muted-foreground">ไม่พบคำร้องนี้ (อาจถูกลบไปแล้ว)</p>
              );
            })()
          )}
        </div>
      </div>
```

Note: clicking a row now does two things — `selectRow(r)` (via the wrapping `onClick` on the new `<div>`) opens it in the right panel, while `RequestRow`'s own internal "เปิดรายละเอียด" button (`onOpen`) still calls the original `onOpen(r)` prop, which `RequestsInbox` wires to `router.push(...)` — leave that as a secondary way to jump straight to the full page (e.g. for opening in a new tab via ctrl-click) without changing `RequestRow` itself.

- [ ] **Step 7: Typecheck**

Run: `npx tsc --noEmit -p .`
Expected: errors only in `requests-inbox.tsx` (missing new `vendorNames`/`currentEmail` props passed to `<RequestList>` — fixed in Task 9)

- [ ] **Step 8: Commit**

```bash
git add "src/app/(main)/repairs/requests/request-list.tsx"
git commit -m "feat(repairs): master-detail layout with pagination in request list"
```

---

### Task 8: Restyle the tab row into a clickable stat bar

The list already has a fully-working filter mechanism (`LIST_TABS`, `tab`/`setTab`, `tabCounts(baseSearched)`) rendered as a row of small pill buttons at the top of `RequestList`. The design spec asks for a "stat bar" (big number, label below, card-style) that filters on click — this is the same mechanism, just restyled, so this task changes **only** the JSX/classNames of the existing tab row. No new state, no new component, no duplicate filtering logic.

**Files:**
- Modify: `src/app/(main)/repairs/requests/request-list.tsx`

**Interfaces:**
- Consumes: `LIST_TABS`, `tab`, `setTab`, `tabLabel`, `counts` (all already defined earlier in the same file — no changes to their definitions)

- [ ] **Step 1: Replace the toolbar JSX**

Find:

```tsx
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
```

Replace with:

```tsx
      {/* ---------- แถบสถิติ (คลิกกรอง — ใช้ LIST_TABS/tab/counts เดิม แค่เปลี่ยนหน้าตา) ---------- */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        {LIST_TABS.map((t) => {
          const active = tab === t.key;
          return (
            <button key={t.key} type="button" onClick={() => setTab(t.key)} aria-pressed={active}
              className={cn("flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                active ? "border-primary/50 bg-primary/[0.07]" : "border-border hover:border-primary/30")}>
              <span className="flex items-center gap-1.5">
                {t.dot && <span className={cn("h-1.5 w-1.5 rounded-full", t.dot)} />}
                <span className="text-2xs font-medium text-muted-foreground">{tabLabel(t)}</span>
              </span>
              <span className={cn("font-manrope text-lg font-bold tabular-nums", active ? "text-primary" : "text-foreground")}>{counts[t.key]}</span>
            </button>
          );
        })}
      </div>

      {/* ---------- ปุ่มเรียง ---------- */}
      <div className="flex justify-end">
        <button type="button" onClick={() => setSort((s) => (s === "prio" ? "recent" : "prio"))}
          className="flex h-8 items-center gap-1.5 rounded-xl border border-border px-3 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          <ArrowDownWideNarrow className="h-3.5 w-3.5" />
          เรียง: {sort === "prio" ? "ความเร่งด่วน" : "ล่าสุด"}
        </button>
      </div>
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit -p .`
Expected: no new errors

- [ ] **Step 3: Manual check**

Run `npm run dev`, open `/repairs/requests` → มุมมอง "รายการ". Confirm the stat cards render in a grid with a large number + label, clicking one filters the list (same as the old pill row did), and the active card is visually highlighted.

- [ ] **Step 4: Commit**

```bash
git add "src/app/(main)/repairs/requests/request-list.tsx"
git commit -m "feat(repairs): restyle request-list filter tabs as a clickable stat bar"
```

---

### Task 9: Thread `vendorNames`/`currentEmail` through `requests-inbox.tsx` and `page.tsx`

**Files:**
- Modify: `src/app/(main)/repairs/requests/requests-inbox.tsx`
- Modify: `src/app/(main)/repairs/requests/page.tsx`

**Interfaces:**
- Consumes: `getOperator` from `@/lib/actions/_session` (already used elsewhere, e.g. `[requestId]/page.tsx`), `prisma.vendor.findMany` (already used in `[requestId]/page.tsx`)

- [ ] **Step 1: `page.tsx` — fetch vendors + operator, pass down**

Open `src/app/(main)/repairs/requests/page.tsx`. Find:

```tsx
import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { getTicketConfig } from "@/lib/ticket-config";
import { RequestsInbox } from "./requests-inbox";
import { toRow } from "./row-mapper";

export const dynamic = "force-dynamic";

export default async function RepairRequestsPage() {
  const cfg = await getTicketConfig();

  // งานที่ยังค้าง = เอาหมด · งานที่จบแล้ว = เอาแค่ N วันล่าสุด (ตั้งค่าได้ที่ /settings/ticket-system)
  // (ถ้าดึงทุกใบตั้งแต่เปิดระบบ ทั้ง query และการ sign รูปจะโตไม่มีเพดาน)
  const closedCutoff = new Date(Date.now() - cfg.retentionDays * 86400000);

  const [requests, staff] = await Promise.all([
```

Replace with:

```tsx
import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { getTicketConfig } from "@/lib/ticket-config";
import { getOperator } from "@/lib/actions/_session";
import { RequestsInbox } from "./requests-inbox";
import { toRow } from "./row-mapper";

export const dynamic = "force-dynamic";

export default async function RepairRequestsPage() {
  const cfg = await getTicketConfig();

  // งานที่ยังค้าง = เอาหมด · งานที่จบแล้ว = เอาแค่ N วันล่าสุด (ตั้งค่าได้ที่ /settings/ticket-system)
  // (ถ้าดึงทุกใบตั้งแต่เปิดระบบ ทั้ง query และการ sign รูปจะโตไม่มีเพดาน)
  const closedCutoff = new Date(Date.now() - cfg.retentionDays * 86400000);

  const [requests, staff, vendors, operator] = await Promise.all([
```

Find (the `Promise.all` array's remaining entries, right after the `requests` query):

```tsx
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true, team: true, level: true } }),
  ]);
```

Replace with:

```tsx
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true, team: true, level: true } }),
    prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    getOperator(),
  ]);
```

Find:

```tsx
        <RequestsInbox requests={rows} staff={staff} serverNow={now} labels={{ priority: cfg.priorityLabels, status: cfg.statusLabels }} />
```

Replace with:

```tsx
        <RequestsInbox requests={rows} staff={staff} serverNow={now} labels={{ priority: cfg.priorityLabels, status: cfg.statusLabels }}
          vendorNames={vendors.map((v) => v.name)} currentEmail={operator.email} />
```

- [ ] **Step 2: `requests-inbox.tsx` — accept and forward the new props**

Open `src/app/(main)/repairs/requests/requests-inbox.tsx`. Find:

```tsx
export function RequestsInbox({ requests, staff, serverNow, labels }: { requests: Row[]; staff: Staff[]; serverNow: number; labels: TicketLabels }) {
```

Replace with:

```tsx
export function RequestsInbox({ requests, staff, serverNow, labels, vendorNames, currentEmail }: {
  requests: Row[]; staff: Staff[]; serverNow: number; labels: TicketLabels; vendorNames: string[]; currentEmail: string | null;
}) {
```

Find:

```tsx
        <RequestList rows={baseSearched} staff={staff} nameOf={nameOf} nowMs={nowMs} busyIds={busyIds}
          onOpen={openDetail} onStatus={onStatus} onAssign={onAssign}
          onBulkStatus={onBulkStatus} onBulkAssign={onBulkAssign} />
```

Replace with:

```tsx
        <RequestList rows={baseSearched} staff={staff} nameOf={nameOf} nowMs={nowMs} busyIds={busyIds}
          onOpen={openDetail} onStatus={onStatus} onAssign={onAssign}
          onBulkStatus={onBulkStatus} onBulkAssign={onBulkAssign}
          vendorNames={vendorNames} currentEmail={currentEmail} />
```

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit -p .`
Expected: zero errors anywhere under `src/app/(main)/repairs/requests/`

- [ ] **Step 4: Commit**

```bash
git add "src/app/(main)/repairs/requests/requests-inbox.tsx" "src/app/(main)/repairs/requests/page.tsx"
git commit -m "feat(repairs): thread vendorNames/currentEmail into request list for detail panel"
```

---

### Task 10: Manual verification pass

No code changes — this is a checklist to run through in the browser before considering the feature done.

**Files:** none

- [ ] **Step 1: Start the dev server**

Run: `npm run dev`

- [ ] **Step 2: Verify master-detail on desktop**

Open `/repairs/requests`, switch to มุมมอง "รายการ" on a window ≥1100px wide.
- Confirm the table (left) and an empty-state panel (right, "เลือกคำร้องทางซ้ายเพื่อดูรายละเอียด") render side by side.
- Click a row → panel populates without a full page navigation (URL stays `/repairs/requests`) and shows the stepper, info boxes, SLA card, description card, assign/status selects, convert-to-ticket section, comments, and footer actions.
- Click "ดูรายละเอียดเต็ม →" in the panel header → navigates to `/repairs/requests/<id>` and renders the identical content (minus the back-to-list button replaced by the full page's own `BackLink`).

- [ ] **Step 3: Verify pagination**

If there are more than 12 requests in the current tab, confirm page controls appear at the bottom of the list and clicking "ถัดไป ›" advances the page, updates the "แสดง X–Y จาก Z" text, and does not change `selectedId`/the open panel.

- [ ] **Step 4: Verify assign/status auto-apply + toast**

In the panel, change "มอบหมายผู้รับผิดชอบ" and "สถานะ" — confirm each change applies immediately (no separate "update" button), a success toast appears, and the corresponding row in the left list updates its badge/assignee without a manual refresh.

- [ ] **Step 5: Verify delete confirmation**

In the panel, click "ลบคำร้อง" → confirm it shows the inline warning + "ยกเลิก"/"ยืนยันลบ" buttons before actually deleting (do not confirm the delete on a real record during this check — use a disposable test request, or just confirm the UI state without pressing "ยืนยันลบ").

- [ ] **Step 6: Verify narrow-screen behavior is unchanged**

Resize below 1100px (or use device emulation). Confirm the "รายการ" view falls back to the existing `RequestCard` list (unchanged from before this feature), and tapping a card navigates to the full `/repairs/requests/<id>` page as before.

- [ ] **Step 7: Verify the Kanban board is untouched**

Switch to มุมมอง "บอร์ด" — confirm drag-and-drop, filters, and card actions behave exactly as before this feature (no code in `request-board.tsx`/`request-card.tsx` changed).

- [ ] **Step 8: Run the full test suite**

Run: `npx vitest run` and `npx tsc --noEmit -p .`
Expected: all green, zero type errors.
