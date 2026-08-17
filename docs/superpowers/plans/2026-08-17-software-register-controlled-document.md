# ทะเบียนซอฟต์แวร์ — Controlled Document Redesign — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redress `/software/register` (list, detail, print) as an ISO "controlled document" — document band, summary stats, and a 5-state derived status (active/near-expiry/pending-renewal/expired/cancelled) replacing today's flat active/cancelled — without rewriting the existing `DataTable`/`PageShell`/`generateFormPdf` plumbing.

**Architecture:** One new pure-logic util (`deriveRegisterStatus`) computes the display status server-side from `expiryDate`/`isPerpetual`/`renewalRequested`/`status`. A new `renewalRequested` boolean column carries the one bit of state that can't be derived from dates. Everything downstream (badge, filters, print) consumes the same derived value — no duplicate status logic.

**Tech Stack:** Next.js 16 App Router (server components), Prisma/PostgreSQL, `node:test`, existing `DataTable`/`Badge`/`StatTile`/`Card` components.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-08-17-software-register-controlled-document-design.md`
- Do **not** run `prisma migrate dev` or `prisma migrate reset` against this project's DB — shadow-DB replay is broken (see migration task for the exact workaround).
- Do **not** run `npm run build` while `next dev` is running (corrupts `.next`).
- No `Date.now()`/`new Date()` inside client components — `now` is computed in the server component and passed down as a prop/ISO string.
- Status must never be color-only — every pill keeps its text label.
- Reuse existing Tailwind tones in `badge.tsx` for new variants; no new hex values anywhere in this feature.
- Follow existing file conventions: pure logic in `src/lib/utils/`, page-scoped React bits colocated in `src/app/(main)/software/register/`.
- Every task ends green on `npx tsc --noEmit`, `npm run lint`, `npm test` — **except** Tasks 6–9, which add a required field (`renewalRequested`) to the shared `RegisterRow` type consumed by four different files across separate tasks. Each of those tasks' steps says exactly which remaining `tsc` failures are expected and in which file; confirm the failure list matches before moving on. Task 10 is the one that closes out the last consumer and must be fully green, and Task 11 re-confirms everything is green as a final gate.

---

## File Map

| File | Change |
|---|---|
| `prisma/schema.prisma` | add `renewalRequested Boolean @default(false)` to `SoftwareRegisterEntry` |
| `prisma/migrations/<ts>_add_software_register_renewal_requested/migration.sql` | new — hand-written `ALTER TABLE` |
| `src/lib/utils/software-register-status.ts` | new — `deriveRegisterStatus`, `REGISTER_STATUS_LABEL`, `REGISTER_STATUS_BADGE_VARIANT` |
| `src/lib/utils/software-register-status.test.ts` | new — unit tests for the priority order |
| `src/lib/utils/software-register-doc-meta.ts` | new — shared `formCode`/`revision`/`effectiveDate` constants |
| `src/components/ui/badge.tsx` | add `nearExpiry`/`pendingRenewal`/`expired`/`cancelled` variants |
| `src/app/(main)/software/register/register-status-badge.tsx` | new — dot + `Badge` wrapper |
| `src/lib/actions/software-register.ts` | `SoftwareRegisterInput` + `toData` gain `renewalRequested` |
| `src/app/(main)/software/register/register-form-dialog.tsx` | add "แจ้งขอต่ออายุแล้ว" checkbox |
| `src/app/(main)/software/register/register-table.tsx` | `RegisterRow` gains `renewalRequested`; status column/filters use derived status |
| `src/app/(main)/software/register/page.tsx` | document band + summary strip; pass `renewalRequested`/`now` |
| `src/app/(main)/software/register/[registrationNo]/page.tsx` | status badge + expiry countdown card; pass `renewalRequested`/`now` |
| `src/app/(main)/software/register/register-print.tsx` | status column uses derived label; doc meta from shared constants |

---

### Task 1: Schema migration — `renewalRequested` column

**Files:**
- Modify: `prisma/schema.prisma` (in `model SoftwareRegisterEntry`, after `cancelledReason`)
- Create: `prisma/migrations/20260817120000_add_software_register_renewal_requested/migration.sql`

**Interfaces:**
- Produces: `SoftwareRegisterEntry.renewalRequested: boolean` (Prisma Client field, DB column `renewal_requested`), default `false`, `NOT NULL`.

- [ ] **Step 1: Edit the schema**

In `prisma/schema.prisma`, find the `SoftwareRegisterEntry` model (currently ends its scalar fields at `cancelledReason`). Add the new field right after `cancelledReason`:

```prisma
  cancelledReason     String?                   @map("cancelled_reason")
  renewalRequested    Boolean                   @default(false) @map("renewal_requested")
    // แจ้งขอต่ออายุแล้ว (ติ๊กเอง ไม่ auto) — แยก "รอต่ออายุ" ออกจาก "ใกล้หมดอายุ" ใน deriveRegisterStatus
  softwareLicenseId   Int?                      @unique @map("software_license_id")
```

(i.e. insert the `renewalRequested` line between the existing `cancelledReason` and `softwareLicenseId` lines — do not reorder anything else.)

- [ ] **Step 2: Generate the diff, following this project's known-working migration workflow (`migrate dev` is broken here)**

```bash
source .env.local
npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script > /tmp/register-renewal-diff.sql
cat /tmp/register-renewal-diff.sql
```

Expected: the output contains one `ALTER TABLE "software_register_entries" ADD COLUMN "renewal_requested" BOOLEAN NOT NULL DEFAULT false;` statement. If it also contains unrelated statements (drift from other tables), that means the live DB has pre-existing drift unrelated to this change — copy out **only** the `software_register_entries` statement for the next step; do not apply the rest.

- [ ] **Step 3: Hand-write the migration file**

```bash
mkdir -p prisma/migrations/20260817120000_add_software_register_renewal_requested
```

Create `prisma/migrations/20260817120000_add_software_register_renewal_requested/migration.sql`:

```sql
-- เพิ่ม renewal_requested (แยก "รอต่ออายุ" ออกจาก "ใกล้หมดอายุ" ที่คำนวณจาก expiry_date)
ALTER TABLE "software_register_entries" ADD COLUMN "renewal_requested" BOOLEAN NOT NULL DEFAULT false;
```

- [ ] **Step 4: Apply and regenerate the client**

```bash
npx prisma migrate deploy
npx prisma generate
```

Expected: `migrate deploy` reports `1 migration found ... Applied`; `prisma generate` completes with no errors.

- [ ] **Step 5: Verify the column exists**

```bash
npx tsc --noEmit
```

Expected: PASS (this confirms the regenerated Prisma Client's types include `renewalRequested` and nothing else in the codebase broke from the schema change yet — later tasks will start using it).

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260817120000_add_software_register_renewal_requested
git commit -m "feat(software-register): add renewalRequested column"
```

---

### Task 2: `deriveRegisterStatus` util + tests

**Files:**
- Create: `src/lib/utils/software-register-status.ts`
- Test: `src/lib/utils/software-register-status.test.ts`

**Interfaces:**
- Consumes: nothing from other tasks (pure function over plain data).
- Produces:
  - `type DerivedRegisterStatus = "active" | "nearExpiry" | "pendingRenewal" | "expired" | "cancelled"`
  - `deriveRegisterStatus(entry: { status: "active" | "cancelled"; expiryDate: Date | null; isPerpetual: boolean; renewalRequested: boolean }, now: Date): DerivedRegisterStatus`
  - `REGISTER_STATUS_LABEL: Record<DerivedRegisterStatus, string>`
  - `REGISTER_STATUS_BADGE_VARIANT: Record<DerivedRegisterStatus, DerivedRegisterStatus>` (variant name === status key, mirrors `ASSET_STATUS_BADGE_VARIANT` pattern)

- [ ] **Step 1: Write the failing tests**

Create `src/lib/utils/software-register-status.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveRegisterStatus, REGISTER_STATUS_LABEL } from "./software-register-status";

const NOW = new Date("2026-08-17T00:00:00Z");
const base = { status: "active" as const, expiryDate: null as Date | null, isPerpetual: false, renewalRequested: false };

test("cancelled ชนะทุกเงื่อนไข", () => {
  assert.equal(
    deriveRegisterStatus({ ...base, status: "cancelled", expiryDate: new Date("2020-01-01"), renewalRequested: true }, NOW),
    "cancelled",
  );
});

test("หมดอายุแล้ว (expiryDate < now) → expired", () => {
  assert.equal(deriveRegisterStatus({ ...base, expiryDate: new Date("2026-08-01") }, NOW), "expired");
});

test("renewalRequested=true และยังไม่หมดอายุ → pendingRenewal แม้เหลือมากกว่า 90 วัน", () => {
  assert.equal(
    deriveRegisterStatus({ ...base, expiryDate: new Date("2027-08-17"), renewalRequested: true }, NOW),
    "pendingRenewal",
  );
});

test("เหลือ ≤90 วัน ไม่ได้ renewalRequested → nearExpiry", () => {
  assert.equal(deriveRegisterStatus({ ...base, expiryDate: new Date("2026-10-01") }, NOW), "nearExpiry");
});

test("เหลือ >90 วัน → active", () => {
  assert.equal(deriveRegisterStatus({ ...base, expiryDate: new Date("2027-01-01") }, NOW), "active");
});

test("isPerpetual=true → active ไม่ว่า expiryDate จะเป็นอะไร", () => {
  assert.equal(deriveRegisterStatus({ ...base, isPerpetual: true, expiryDate: new Date("2020-01-01") }, NOW), "active");
});

test("expiryDate เป็น null และไม่ perpetual → active (ไม่ถือว่าหมดอายุ)", () => {
  assert.equal(deriveRegisterStatus({ ...base, expiryDate: null }, NOW), "active");
});

test("expiryDate ตรงกับวันนี้พอดี (0 วันเหลือ) → nearExpiry ไม่ใช่ expired", () => {
  assert.equal(deriveRegisterStatus({ ...base, expiryDate: NOW }, NOW), "nearExpiry");
});

test("REGISTER_STATUS_LABEL ครบทั้ง 5 สถานะเป็นภาษาไทย", () => {
  assert.equal(REGISTER_STATUS_LABEL.active, "ใช้งานอยู่");
  assert.equal(REGISTER_STATUS_LABEL.nearExpiry, "ใกล้หมดอายุ");
  assert.equal(REGISTER_STATUS_LABEL.pendingRenewal, "รอต่ออายุ");
  assert.equal(REGISTER_STATUS_LABEL.expired, "หมดอายุแล้ว");
  assert.equal(REGISTER_STATUS_LABEL.cancelled, "ยกเลิกใช้งาน");
});
```

- [ ] **Step 2: Run to verify it fails**

```bash
node scripts/run-tests.mjs src/lib/utils/software-register-status.test.ts
```

Expected: FAIL — `Cannot find module './software-register-status'`.

- [ ] **Step 3: Implement**

Create `src/lib/utils/software-register-status.ts`:

```ts
/**
 * สถานะแสดงผลของทะเบียนซอฟต์แวร์ — คำนวณจาก expiryDate เทียบกับวันนี้ ไม่ได้เก็บใน DB โดยตรง
 * (DB เก็บแค่ status active/cancelled + renewalRequested flag) ยึดตามรูปแบบ src/lib/asset-status.ts
 */
export type DerivedRegisterStatus = "active" | "nearExpiry" | "pendingRenewal" | "expired" | "cancelled";

const MS_PER_DAY = 86_400_000;

export function deriveRegisterStatus(
  entry: { status: "active" | "cancelled"; expiryDate: Date | null; isPerpetual: boolean; renewalRequested: boolean },
  now: Date,
): DerivedRegisterStatus {
  if (entry.status === "cancelled") return "cancelled";
  if (entry.isPerpetual || !entry.expiryDate) return "active";
  const daysLeft = Math.floor((entry.expiryDate.getTime() - now.getTime()) / MS_PER_DAY);
  if (daysLeft < 0) return "expired";
  if (entry.renewalRequested) return "pendingRenewal";
  if (daysLeft <= 90) return "nearExpiry";
  return "active";
}

export const REGISTER_STATUS_LABEL: Record<DerivedRegisterStatus, string> = {
  active: "ใช้งานอยู่",
  nearExpiry: "ใกล้หมดอายุ",
  pendingRenewal: "รอต่ออายุ",
  expired: "หมดอายุแล้ว",
  cancelled: "ยกเลิกใช้งาน",
};

/** ชื่อ variant ของ <Badge> ตรงกับ key ของ DerivedRegisterStatus พอดี (ดู badge.tsx) */
export const REGISTER_STATUS_BADGE_VARIANT: Record<DerivedRegisterStatus, DerivedRegisterStatus> = {
  active: "active", nearExpiry: "nearExpiry", pendingRenewal: "pendingRenewal", expired: "expired", cancelled: "cancelled",
};
```

- [ ] **Step 4: Run to verify it passes**

```bash
node scripts/run-tests.mjs src/lib/utils/software-register-status.test.ts
```

Expected: PASS, all 9 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/utils/software-register-status.ts src/lib/utils/software-register-status.test.ts
git commit -m "feat(software-register): add deriveRegisterStatus util"
```

---

### Task 3: New `Badge` variants

**Files:**
- Modify: `src/components/ui/badge.tsx:11-21`

**Interfaces:**
- Consumes: nothing (this task only adds CVA variant strings; wiring happens in Task 4).
- Produces: `badgeVariants` accepts `variant: "nearExpiry" | "pendingRenewal" | "expired" | "cancelled"` in addition to the existing set (`active` already exists and is reused as-is).

- [ ] **Step 1: Add the variants**

In `src/components/ui/badge.tsx`, inside the `variants.variant` object, add four new lines after the existing `lost` line (before the closing `},`):

```ts
        lost:        "border-red-500/30 bg-gradient-to-b from-red-500/18 to-red-500/5 text-red-600 dark:text-red-400 dark:shadow-[0_0_10px_-3px_rgba(239,68,68,0.6)]",
        nearExpiry:     "border-amber-500/30 bg-gradient-to-b from-amber-500/18 to-amber-500/5 text-amber-600 dark:text-amber-400 dark:shadow-[0_0_10px_-3px_rgba(245,158,11,0.55)]",
        pendingRenewal: "border-sky-500/30 bg-gradient-to-b from-sky-500/18 to-sky-500/5 text-sky-600 dark:text-sky-400 dark:shadow-[0_0_10px_-3px_rgba(56,189,248,0.6)]",
        expired:        "border-red-500/30 bg-gradient-to-b from-red-500/18 to-red-500/5 text-red-600 dark:text-red-400 dark:shadow-[0_0_10px_-3px_rgba(239,68,68,0.6)]",
        cancelled:      "border-zinc-500/30 bg-gradient-to-b from-zinc-500/15 to-zinc-500/5 text-zinc-600 dark:text-zinc-400",
```

(`nearExpiry`/`expired` reuse the exact class strings from `repair`/`lost`; `pendingRenewal` reuses `spare`; `cancelled` reuses `retired` — no new colors introduced.)

- [ ] **Step 2: Verify it compiles**

```bash
npx tsc --noEmit
```

Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add src/components/ui/badge.tsx
git commit -m "feat(ui): add nearExpiry/pendingRenewal/expired/cancelled badge variants"
```

---

### Task 4: `<RegisterStatusBadge>` component

**Files:**
- Create: `src/app/(main)/software/register/register-status-badge.tsx`

**Interfaces:**
- Consumes: `DerivedRegisterStatus`, `REGISTER_STATUS_LABEL`, `REGISTER_STATUS_BADGE_VARIANT` from `@/lib/utils/software-register-status` (Task 2); `Badge` from `@/components/ui/badge` (Task 3).
- Produces: `<RegisterStatusBadge status={DerivedRegisterStatus} />` — used by Tasks 6, 7, 8.

- [ ] **Step 1: Implement**

Create `src/app/(main)/software/register/register-status-badge.tsx`:

```tsx
import { Badge } from "@/components/ui/badge";
import { REGISTER_STATUS_LABEL, REGISTER_STATUS_BADGE_VARIANT, type DerivedRegisterStatus } from "@/lib/utils/software-register-status";

const DOT_COLOR: Record<DerivedRegisterStatus, string> = {
  active: "bg-emerald-500",
  nearExpiry: "bg-amber-500",
  pendingRenewal: "bg-sky-500",
  expired: "bg-red-500",
  cancelled: "bg-zinc-400",
};

/** ป้ายสถานะทะเบียนซอฟต์แวร์ — จุดกลม + ข้อความเสมอ (ห้ามสื่อด้วยสีอย่างเดียว) */
export function RegisterStatusBadge({ status }: { status: DerivedRegisterStatus }) {
  return (
    <Badge variant={REGISTER_STATUS_BADGE_VARIANT[status]} className="gap-1.5">
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_COLOR[status]}`} aria-hidden="true" />
      {REGISTER_STATUS_LABEL[status]}
    </Badge>
  );
}
```

- [ ] **Step 2: Verify it compiles**

```bash
npx tsc --noEmit
```

Expected: PASS (component isn't used anywhere yet, but must type-check standalone).

- [ ] **Step 3: Commit**

```bash
git add "src/app/(main)/software/register/register-status-badge.tsx"
git commit -m "feat(software-register): add RegisterStatusBadge component"
```

---

### Task 5: Shared document-metadata constants

**Files:**
- Create: `src/lib/utils/software-register-doc-meta.ts`

**Interfaces:**
- Produces: `SOFTWARE_REGISTER_DOC_META: { formCode: string; revision: string; effectiveDate: string }` — `effectiveDate` is an ISO date string, formatted with `formatDate()` by consumers.

- [ ] **Step 1: Implement**

Create `src/lib/utils/software-register-doc-meta.ts`:

```ts
/**
 * เมทาดาทาเอกสารควบคุม FM-IT-14 — แหล่งเดียวที่ทั้ง document band บนหน้า list
 * และหัวกระดาษของ register-print.tsx ต้อง import (กันเลข/วันที่เพี้ยนกันระหว่างจอกับกระดาษ)
 */
export const SOFTWARE_REGISTER_DOC_META = {
  formCode: "FM-IT-14",
  revision: "03",
  effectiveDate: "2024-10-01", // 01 ต.ค. 2567
} as const;
```

- [ ] **Step 2: Verify it compiles**

```bash
npx tsc --noEmit
```

Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add src/lib/utils/software-register-doc-meta.ts
git commit -m "feat(software-register): add shared document metadata constants"
```

---

### Task 6: Wire `renewalRequested` through actions and form

**Files:**
- Modify: `src/lib/actions/software-register.ts:15-52`
- Modify: `src/app/(main)/software/register/register-form-dialog.tsx`

**Interfaces:**
- Consumes: nothing new from other tasks.
- Produces: `SoftwareRegisterInput.renewalRequested?: boolean`; form dialog now submits it.

- [ ] **Step 1: Extend `SoftwareRegisterInput` and `toData`**

In `src/lib/actions/software-register.ts`, add the field to the type (after `notes`):

```ts
  notes?: string | null;
  renewalRequested?: boolean;
  departmentIds: number[];
```

And in `toData`, add the mapping (after `notes`):

```ts
    notes: input.notes?.trim() || null,
    renewalRequested: input.renewalRequested ?? false,
  };
}
```

- [ ] **Step 2: Wire the form dialog**

In `src/app/(main)/software/register/register-form-dialog.tsx`:

Add `renewalRequested: false` to `EMPTY` (after `notes: "",`):

```ts
const EMPTY: SoftwareRegisterInput & { installedDate: string; expiryDate: string } = {
  type: "external", category: "APP", name: "", description: "", licenseType: "",
  installedDate: "", installedDateApprox: false, expiryDate: "", isPerpetual: false,
  priceNote: "", onPc: false, onCloud: false, onServer: false, softwareLicenseId: null,
  notes: "", renewalRequested: false, departmentIds: [],
};
```

Add `renewalRequested: init.renewalRequested` to the `init ? {...}` branch of the `useState` initializer (after `notes: init.notes ?? "",`):

```ts
    onServer: init.onServer, softwareLicenseId: init.softwareLicenseId, notes: init.notes ?? "",
    renewalRequested: init.renewalRequested, departmentIds: init.departmentIds,
  } : EMPTY);
```

Add a checkbox in the JSX, right after the existing "ใช้งานบน" block and before "ผูกกับ License ที่มีอยู่":

```tsx
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm">
            <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={f.renewalRequested} onChange={(e) => set("renewalRequested", e.target.checked)} />
            แจ้งขอต่ออายุแล้ว
          </label>
```

- [ ] **Step 3: Verify it compiles**

```bash
npx tsc --noEmit
```

Expected: FAIL at this point — `RegisterRow` (in `register-table.tsx`, Task 8) doesn't have `renewalRequested` yet, so `init.renewalRequested` and `init!.renewalRequested` won't type-check. This is expected; Task 8 fixes it. Note the exact error for your own sanity check, then continue — do not attempt to fix `register-table.tsx` from this task.

- [ ] **Step 4: Commit**

```bash
git add src/lib/actions/software-register.ts "src/app/(main)/software/register/register-form-dialog.tsx"
git commit -m "feat(software-register): wire renewalRequested through create/update actions and form"
```

---

### Task 7: `RegisterRow` gains `renewalRequested`; table status column/filters use derived status

**Files:**
- Modify: `src/app/(main)/software/register/register-table.tsx`

**Interfaces:**
- Consumes: `deriveRegisterStatus`, `DerivedRegisterStatus`, `REGISTER_STATUS_LABEL` (Task 2); `<RegisterStatusBadge>` (Task 4).
- Produces: `RegisterRow.renewalRequested: boolean`; `RegisterTable` now requires a `now: Date` prop.

- [ ] **Step 1: Add the field to `RegisterRow`**

In `register-table.tsx`, add to the `RegisterRow` type (after `notes`):

```ts
  notes: string | null;
  renewalRequested: boolean;
  softwareLicenseId: number | null;
```

- [ ] **Step 2: Add a `now` prop and swap the status column**

Replace the `RegisterTable` function signature:

```ts
export function RegisterTable({
  rows, departments, licenses, now,
}: {
  rows: RegisterRow[];
  departments: { id: number; name: string }[];
  licenses: RegisterLicenseOption[];
  now: Date;
}) {
```

Import the new pieces at the top (add to existing imports):

```ts
import { deriveRegisterStatus, REGISTER_STATUS_LABEL, type DerivedRegisterStatus } from "@/lib/utils/software-register-status";
import { RegisterStatusBadge } from "./register-status-badge";
```

Replace `const statusOf = useCallback((r: RegisterRow) => r.status, []);` with (note `RegisterRow.expiryDate` is an ISO string, but `deriveRegisterStatus` takes a `Date` — convert it):

```ts
  const statusOf = useCallback((r: RegisterRow): DerivedRegisterStatus =>
    deriveRegisterStatus({ status: r.status, expiryDate: r.expiryDate ? new Date(r.expiryDate) : null, isPerpetual: r.isPerpetual, renewalRequested: r.renewalRequested }, now),
    [now]);
```

Replace the `statusFilters` block:

```ts
  const statusFilters = useMemo(() => (["active", "nearExpiry", "pendingRenewal", "expired", "cancelled"] as const)
    .filter((s) => filtered.some((r) => statusOf(r) === s))
    .map((s) => ({ key: s, label: REGISTER_STATUS_LABEL[s], count: filtered.filter((r) => statusOf(r) === s).length })),
    [filtered, statusOf]);
```

Replace the `status` column's `render`:

```ts
    {
      key: "status", label: "สถานะ", sortable: true, sortValue: (r) => statusOf(r),
      render: (r) => <RegisterStatusBadge status={statusOf(r)} />,
    },
```

- [ ] **Step 3: Verify it compiles**

```bash
npx tsc --noEmit
```

Expected: still FAIL — `page.tsx` and `[registrationNo]/page.tsx` don't pass `now`/`renewalRequested` yet (Tasks 8–9). Confirm the failures are only in those two files, then continue.

- [ ] **Step 4: Commit**

```bash
git add "src/app/(main)/software/register/register-table.tsx"
git commit -m "feat(software-register): derive 5-state status in RegisterTable"
```

---

### Task 8: List page — document band, summary strip, wire `now`/`renewalRequested`

**Files:**
- Modify: `src/app/(main)/software/register/page.tsx`

**Interfaces:**
- Consumes: `deriveRegisterStatus` (Task 2), `SOFTWARE_REGISTER_DOC_META` (Task 5), `RegisterTable` now requiring `now` (Task 7).
- Produces: nothing new consumed elsewhere.

- [ ] **Step 1: Rewrite `page.tsx`**

Replace the full contents of `src/app/(main)/software/register/page.tsx`:

```tsx
export const dynamic = "force-dynamic";

import { ListChecks, CheckCircle2, Clock3, Ban } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { Card } from "@/components/ui/card";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { RegisterTable } from "./register-table";
import type { RegisterRow } from "./register-table";
import { deriveRegisterStatus } from "@/lib/utils/software-register-status";
import { SOFTWARE_REGISTER_DOC_META } from "@/lib/utils/software-register-doc-meta";
import { formatDate } from "@/lib/utils";

export default async function SoftwareRegisterPage() {
  const now = new Date();
  const [entries, departments, licenses] = await Promise.all([
    prisma.softwareRegisterEntry.findMany({
      include: { departments: { include: { department: { select: { id: true, name: true } } } }, softwareLicense: { select: { id: true, softwareName: true, totalSeats: true, expiryDate: true } } },
      orderBy: { registrationNo: "asc" },
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.softwareLicense.findMany({
      where: { deletedAt: null },
      select: { id: true, softwareName: true, totalSeats: true, expiryDate: true, _count: { select: { installations: true } } },
      orderBy: { softwareName: "asc" },
    }),
  ]);

  const licenseOptions = licenses.map((l) => ({
    id: l.id,
    softwareName: l.softwareName,
    totalSeats: l.totalSeats,
    expiryDate: l.expiryDate ? l.expiryDate.toISOString() : null,
    installedCount: l._count.installations,
  }));

  const rows: RegisterRow[] = entries.map((e) => ({
    id: e.id,
    registrationNo: e.registrationNo,
    type: e.type,
    category: e.category,
    name: e.name,
    description: e.description,
    licenseType: e.licenseType,
    installedDate: e.installedDate ? e.installedDate.toISOString() : null,
    installedDateApprox: e.installedDateApprox,
    expiryDate: e.expiryDate ? e.expiryDate.toISOString() : null,
    isPerpetual: e.isPerpetual,
    priceNote: e.priceNote,
    onPc: e.onPc,
    onCloud: e.onCloud,
    onServer: e.onServer,
    status: e.status,
    cancelledAt: e.cancelledAt ? e.cancelledAt.toISOString() : null,
    cancelledReason: e.cancelledReason,
    notes: e.notes,
    renewalRequested: e.renewalRequested,
    softwareLicenseId: e.softwareLicenseId,
    softwareLicenseName: e.softwareLicense?.softwareName ?? null,
    departmentIds: e.departments.map((d) => d.department.id),
    departmentNames: e.departments.map((d) => d.department.name),
  }));

  const derived = rows.map((r) => deriveRegisterStatus({ status: r.status, expiryDate: r.expiryDate ? new Date(r.expiryDate) : null, isPerpetual: r.isPerpetual, renewalRequested: r.renewalRequested }, now));
  const countOf = (...statuses: string[]) => derived.filter((s) => statuses.includes(s)).length;

  return (
    <PageShell title="ทะเบียนซอฟต์แวร์ ISO 9001" subtitle={`ทั้งหมด ${rows.length} รายการ (${SOFTWARE_REGISTER_DOC_META.formCode})`}>
      <Card className="flex flex-wrap items-center justify-between gap-4 border-l-4 border-l-primary p-4">
        <div>
          <p className="font-mono text-2xs font-semibold tracking-widest text-primary">CONTROLLED DOCUMENT · ISO 9001</p>
          <h2 className="mt-1 font-manrope text-lg font-bold text-foreground">ทะเบียนซอฟต์แวร์</h2>
        </div>
        <div className="flex flex-wrap gap-6 text-xs">
          <div>
            <p className="font-mono text-2xs font-medium text-muted-foreground">DOCUMENT NO.</p>
            <p className="mt-0.5 font-semibold text-foreground">{SOFTWARE_REGISTER_DOC_META.formCode}</p>
          </div>
          <div>
            <p className="font-mono text-2xs font-medium text-muted-foreground">REVISION</p>
            <p className="mt-0.5 font-semibold text-foreground">{SOFTWARE_REGISTER_DOC_META.revision}</p>
          </div>
          <div>
            <p className="font-mono text-2xs font-medium text-muted-foreground">ประกาศใช้</p>
            <p className="mt-0.5 font-semibold text-foreground">{formatDate(SOFTWARE_REGISTER_DOC_META.effectiveDate)}</p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="ทั้งหมด" value={String(rows.length)} sub="รายการในทะเบียน" icon={ListChecks} accent={STAT_TILE_ACCENTS.primary} />
        <StatTile label="ใช้งานอยู่" value={String(countOf("active"))} sub="สถานะปกติ" icon={CheckCircle2} accent={STAT_TILE_ACCENTS.emerald} />
        <StatTile label="ใกล้/รอต่ออายุ" value={String(countOf("nearExpiry", "pendingRenewal", "expired"))} sub="ต้องติดตาม" icon={Clock3} accent={STAT_TILE_ACCENTS.amber} />
        <StatTile label="ยกเลิกใช้งาน" value={String(countOf("cancelled"))} sub="ปิดรายการแล้ว" icon={Ban} accent={STAT_TILE_ACCENTS.red} />
      </div>

      <RegisterTable rows={rows} departments={departments} licenses={licenseOptions} now={now} />
    </PageShell>
  );
}
```

- [ ] **Step 2: Verify it compiles**

```bash
npx tsc --noEmit
```

Expected: still FAIL only in `[registrationNo]/page.tsx` (Task 9) and `register-print.tsx` (Task 10) — those two haven't been touched yet and both construct a `RegisterRow` missing `renewalRequested`. Confirm no other file fails.

- [ ] **Step 3: Commit**

```bash
git add "src/app/(main)/software/register/page.tsx"
git commit -m "feat(software-register): add document band and summary strip to list page"
```

---

### Task 9: Detail page — status badge, expiry countdown card, `renewalRequested` wiring

**Files:**
- Modify: `src/app/(main)/software/register/[registrationNo]/page.tsx`

**Interfaces:**
- Consumes: `deriveRegisterStatus`, `REGISTER_STATUS_LABEL` (Task 2), `<RegisterStatusBadge>` (Task 4).

- [ ] **Step 1: Update imports and remove the old `STATUS_TH` map**

Remove this block (no longer needed — status now comes from `deriveRegisterStatus`):

```ts
const STATUS_TH: Record<RegisterRow["status"], string> = {
  active: "ใช้งานอยู่",
  cancelled: "ยกเลิกใช้งาน",
};
```

Add to the imports at the top of the file:

```ts
import { deriveRegisterStatus, REGISTER_STATUS_LABEL } from "@/lib/utils/software-register-status";
import { RegisterStatusBadge } from "../register-status-badge";
```

- [ ] **Step 2: Add `renewalRequested` to the `row` object construction**

In the `row: RegisterRow = {...}` block, add (after `notes: entry.notes,`):

```ts
    notes: entry.notes,
    renewalRequested: entry.renewalRequested,
    softwareLicenseId: entry.softwareLicenseId,
```

- [ ] **Step 3: Compute `now` and derived status, swap the badge, add the countdown card**

Right after `const onUsage = ...` line, add:

```ts
  const now = new Date();
  const derivedStatus = deriveRegisterStatus({ status: entry.status, expiryDate: entry.expiryDate, isPerpetual: entry.isPerpetual, renewalRequested: entry.renewalRequested }, now);
  const daysToExpiry = entry.expiryDate ? Math.floor((entry.expiryDate.getTime() - now.getTime()) / 86_400_000) : null;
```

Replace the status badge in the header row:

```tsx
          <Badge variant={entry.status === "active" ? "default" : "secondary"}>{STATUS_TH[entry.status]}</Badge>
```

with:

```tsx
          <RegisterStatusBadge status={derivedStatus} />
```

Add the countdown card right after the header `<div className="flex flex-wrap items-center gap-2">...</div>` block and before the `{entry.status === "cancelled" && (...)}` block:

```tsx
        {(derivedStatus === "nearExpiry" || derivedStatus === "pendingRenewal" || derivedStatus === "expired") && daysToExpiry !== null && (
          <Card className={
            derivedStatus === "expired"
              ? "border-red-500/30 bg-red-500/5 p-4"
              : derivedStatus === "pendingRenewal"
                ? "border-sky-500/30 bg-sky-500/5 p-4"
                : "border-amber-500/30 bg-amber-500/5 p-4"
          }>
            <RegisterStatusBadge status={derivedStatus} />
            <p className="mt-2 font-manrope text-2xl font-bold tabular-nums text-foreground">
              {daysToExpiry >= 0 ? `เหลือ ${daysToExpiry} วัน` : `เกินกำหนด ${Math.abs(daysToExpiry)} วัน`}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">ครบกำหนด {formatDate(entry.expiryDate)}</p>
          </Card>
        )}
```

- [ ] **Step 4: Verify it compiles**

```bash
npx tsc --noEmit
```

Expected: still FAIL only in `register-print.tsx` (Task 10). Confirm.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(main)/software/register/[registrationNo]/page.tsx"
git commit -m "feat(software-register): add expiry countdown card and derived status badge to detail page"
```

---

### Task 10: Print sheet — derived status label, shared doc meta

**Files:**
- Modify: `src/app/(main)/software/register/register-print.tsx`

**Interfaces:**
- Consumes: `deriveRegisterStatus`, `REGISTER_STATUS_LABEL` (Task 2), `SOFTWARE_REGISTER_DOC_META` (Task 5). Note `RegisterRow.expiryDate`/`renewalRequested`/`status`/`isPerpetual` are already on the type this file imports (Task 7).

- [ ] **Step 1: Update imports**

Add to the top of `register-print.tsx`:

```ts
import { deriveRegisterStatus, REGISTER_STATUS_LABEL } from "@/lib/utils/software-register-status";
import { SOFTWARE_REGISTER_DOC_META } from "@/lib/utils/software-register-doc-meta";
```

- [ ] **Step 2: Replace the status mapping in `buildSpec`**

Replace:

```ts
    status: r.status === "active" ? "ใช้งานอยู่" : "ยกเลิกใช้งาน",
```

with:

```ts
    status: REGISTER_STATUS_LABEL[deriveRegisterStatus({ status: r.status, expiryDate: r.expiryDate ? new Date(r.expiryDate) : null, isPerpetual: r.isPerpetual, renewalRequested: r.renewalRequested }, new Date())],
```

- [ ] **Step 3: Replace the hardcoded `formCode`**

Replace:

```ts
    formCode: "FM-IT-14",
```

with:

```ts
    formCode: SOFTWARE_REGISTER_DOC_META.formCode,
```

- [ ] **Step 4: Verify it compiles and all tests pass**

```bash
npx tsc --noEmit
npm run lint
npm test
```

Expected: all three PASS with zero errors.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(main)/software/register/register-print.tsx"
git commit -m "feat(software-register): print sheet uses derived status and shared doc metadata"
```

---

### Task 11: Manual verification

**Files:** none (verification only).

- [ ] **Step 1: Start the dev server (if not already running) and open the three screens**

```bash
npm run dev
```

Visit `/software/register`, click into any row's detail page, and trigger "พิมพ์ทะเบียน".

- [ ] **Step 2: Check at each breakpoint** — 375px, 768px, 1024px, 1440px, on the list page (document band + summary strip + table) and the detail page (status badge + countdown card):
  - No horizontal scroll, no overlapping cells
  - Document band metadata (DOCUMENT NO./REVISION/ประกาศใช้) wraps cleanly on narrow widths instead of overflowing
  - Status pill always shows text, never color alone

- [ ] **Step 3: Data edge cases**
  - Create/edit an entry with `isPerpetual = true` → confirm no countdown card renders on its detail page, and its list-row pill is "ใช้งานอยู่"
  - Create/edit an entry with `expiryDate` in the past → confirm pill is "หมดอายุแล้ว" and the countdown card shows "เกินกำหนด N วัน"
  - Tick "แจ้งขอต่ออายุแล้ว" on an entry with `expiryDate` far in the future (>90 days) → confirm pill is "รอต่ออายุ", not "ใช้งานอยู่"
  - Filter the list table by each of the 5 status chips → confirm each returns the expected rows
  - Confirm the print PDF's status column matches what the list page shows for the same rows

- [ ] **Step 4: Final full check**

```bash
npx tsc --noEmit
npm run lint
npm test
```

Expected: all PASS.

- [ ] **Step 5: Report results to the user** — screenshots or a short written confirmation of Steps 2–3, noting anything that couldn't be verified (e.g. no `.auth/state.json` for automated screenshots) per semed-ui skill's rule against claiming untested things work.
