# Maintenance Visit (on-site technician) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record external-technician on-site repair/maintenance visits (printers/copiers) with a technician signature captured on IT staff's phone, itemized replaced-parts + cost entered afterward, and costs flowing into the existing per-asset cumulative repair cost (TCO / risk / reports).

**Architecture:** Two new Prisma models (`MaintenanceVisit` + `MaintenancePart`) separate from `RepairTicket`. Server actions guarded by the existing `repair:write` capability. A shared pure helper merges repair-ticket + visit costs so three existing aggregation points stay consistent. The unified repair report UNIONs both sources.

**Tech Stack:** Next.js 14 App Router · TypeScript · Prisma + Supabase Postgres · shadcn/ui + Tailwind · Supabase Storage (signature PNG) · tests via `node:test` (`tsx --test`).

## Global Constraints

- Node test runner: `npm test` runs `tsx --test src/**/*.test.ts`. Tests use `import { test } from "node:test"` + `import assert from "node:assert/strict"`. Pure, dependency-free logic lives in `*.pure.ts` and is unit-tested; Prisma/Supabase code is NOT unit-tested here.
- Migrations: this repo's `prisma migrate dev` FAILS (shadow-replay). Generate SQL with `prisma migrate diff`, hand-place the migration folder, apply with `prisma migrate deploy`. Never run `migrate dev`/`migrate reset` against any DB. (memory: `broken-migration-history`)
- Prisma workflow: `source .env.local` (or ensure `DATABASE_URL`/`DIRECT_URL` are set) and stop the `next dev` server before running `prisma generate`/`migrate`. (memory: `prisma-env-workflow`, `no-build-while-dev`)
- All read server-actions call `requireAuth()`; all write server-actions call `requireCap("repair:write")` from `src/lib/actions/_session.ts`.
- Money columns: `Decimal(12, 2)`. Convert to `number` at read boundaries with `Number(...)`; server owns all computed totals (`lineTotal`, `partsCost`, `totalCost`) — never trust client-sent totals.
- Forms use the `<Field>` a11y wrapper. (memory: `form-and-auth-conventions`)
- UI copy is Thai, matching surrounding pages.
- `visitNo` format: `MV-<พ.ศ.>-<4-digit running>`, e.g. `MV-2569-0001`. พ.ศ. = Gregorian year + 543.

---

### Task 1: Prisma models + migration

**Files:**
- Modify: `prisma/schema.prisma` (add 2 enums + 2 models; add reverse relations on `Asset` and `Vendor`)
- Create: `prisma/migrations/20260729000000_maintenance_visits/migration.sql`

**Interfaces:**
- Produces: Prisma models `MaintenanceVisit`, `MaintenancePart`; enums `MaintenanceStatus` (`open`|`completed`|`cancelled`), `MaintenanceKind` (`corrective`|`preventive`). Prisma client accessors `prisma.maintenanceVisit`, `prisma.maintenancePart`.

- [ ] **Step 1: Add enums + models to `schema.prisma`**

Add near the other enums (after `RepairStatus`, before `AuditAction`):

```prisma
enum MaintenanceStatus {
  open        // กำลังดำเนินการ / รอราคา
  completed   // ลงอะไหล่+ราคาครบ ปิดงาน
  cancelled
}

enum MaintenanceKind {
  corrective  // ซ่อมเสีย (นับเป็นครั้งซ่อม)
  preventive  // บำรุงรักษาตามรอบ/สัญญา (ช่างนอก) — ไม่นับเป็นครั้งซ่อม
}
```

Add near `RepairTicket` / `RepairAttachment`:

```prisma
model MaintenanceVisit {
  id             Int               @id @default(autoincrement())
  visitNo        String            @unique @map("visit_no") @db.VarChar(30)
  assetId        Int               @map("asset_id")
  kind           MaintenanceKind   @default(corrective)
  status         MaintenanceStatus @default(open)
  visitDate      DateTime          @map("visit_date") @db.Date
  vendorId       Int?              @map("vendor_id")
  vendorName     String?           @map("vendor_name") @db.VarChar(200)
  technicianName String?           @map("technician_name") @db.VarChar(100)
  signaturePath  String?           @map("signature_path")
  signedAt       DateTime?         @map("signed_at")
  workSummary    String?           @map("work_summary")
  laborCost      Decimal?          @map("labor_cost") @db.Decimal(12, 2)
  partsCost      Decimal?          @map("parts_cost") @db.Decimal(12, 2)
  totalCost      Decimal?          @map("total_cost") @db.Decimal(12, 2)
  createdByEmail String?           @map("created_by_email") @db.VarChar(120)
  deletedAt      DateTime?         @map("deleted_at")
  createdAt      DateTime          @default(now()) @map("created_at")
  updatedAt      DateTime          @updatedAt @map("updated_at")

  asset  Asset             @relation(fields: [assetId], references: [id], onDelete: Cascade)
  vendor Vendor?           @relation(fields: [vendorId], references: [id])
  parts  MaintenancePart[]

  @@index([assetId])
  @@index([status])
  @@index([visitDate])
  @@map("maintenance_visits")
}

model MaintenancePart {
  id        Int      @id @default(autoincrement())
  visitId   Int      @map("visit_id")
  name      String   @db.VarChar(200)
  quantity  Int      @default(1)
  unitPrice Decimal  @map("unit_price") @db.Decimal(12, 2)
  lineTotal Decimal  @map("line_total") @db.Decimal(12, 2)
  remark    String?  @db.VarChar(300)

  visit MaintenanceVisit @relation(fields: [visitId], references: [id], onDelete: Cascade)

  @@index([visitId])
  @@map("maintenance_parts")
}
```

Add reverse relations: in `model Asset { ... }` add `maintenanceVisits MaintenanceVisit[]`; in `model Vendor { ... }` add `maintenanceVisits MaintenanceVisit[]`.

- [ ] **Step 2: Generate migration SQL from the live DB diff**

Stop `next dev` first. Then:

Run:
```bash
source .env.local
mkdir -p prisma/migrations/20260729000000_maintenance_visits
npx prisma migrate diff \
  --from-url "$DATABASE_URL" \
  --to-schema-datamodel prisma/schema.prisma \
  --script > prisma/migrations/20260729000000_maintenance_visits/migration.sql
```
Expected: `migration.sql` contains `CREATE TYPE "MaintenanceStatus"`, `CREATE TYPE "MaintenanceKind"`, `CREATE TABLE "maintenance_visits"`, `CREATE TABLE "maintenance_parts"`, unique index on `visit_no`, indexes, and two `ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY` statements. Open the file and confirm it contains ONLY these additions (no `DROP`). If any `DROP`/unrelated change appears, stop and investigate — do not apply.

- [ ] **Step 3: Apply the migration**

Run:
```bash
npx prisma migrate deploy
```
Expected: `1 migration ... applied` (the new `20260729000000_maintenance_visits`).

- [ ] **Step 4: Regenerate the Prisma client**

Run:
```bash
npx prisma generate
```
Expected: `Generated Prisma Client`. Confirm no TypeScript error on `prisma.maintenanceVisit`:
```bash
npx tsc --noEmit
```
Expected: exits 0 (or only pre-existing unrelated errors).

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260729000000_maintenance_visits/
git commit -m "feat(maintenance): add MaintenanceVisit + MaintenancePart models"
```

---

### Task 2: Pure cost helpers + tests

**Files:**
- Create: `src/lib/utils/maintenance-cost.ts`
- Create: `src/lib/utils/maintenance-cost.test.ts`

**Interfaces:**
- Produces:
  - `computeLineTotal(quantity: number, unitPrice: number): number`
  - `computePartsCost(parts: { quantity: number; unitPrice: number }[]): number`
  - `computeVisitTotal(partsCost: number, laborCost: number | null | undefined): number`
  - `type VisitCostInput = { kind: "corrective" | "preventive"; totalCost: number | null }`
  - `type RepairAggregate = { totalCost: number; correctiveCount: number }`
  - `mergeRepairAggregate(ticketCosts: (number | null)[], visits: VisitCostInput[]): RepairAggregate`
    — sums ALL ticket costs + ALL visit totalCosts into `totalCost`; `correctiveCount` = number of visits with `kind === "corrective"` (visits only; ticket frequency is counted separately by callers as today).

- [ ] **Step 1: Write the failing tests**

`src/lib/utils/maintenance-cost.test.ts`:
```typescript
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeLineTotal,
  computePartsCost,
  computeVisitTotal,
  mergeRepairAggregate,
} from "./maintenance-cost";

test("computeLineTotal: จำนวน × ราคา/หน่วย", () => {
  assert.equal(computeLineTotal(3, 250), 750);
});

test("computePartsCost: รวมทุกบรรทัด", () => {
  assert.equal(
    computePartsCost([
      { quantity: 2, unitPrice: 100 },
      { quantity: 1, unitPrice: 50.5 },
    ]),
    250.5,
  );
});

test("computeVisitTotal: อะไหล่ + ค่าแรง (ค่าแรง null = 0)", () => {
  assert.equal(computeVisitTotal(250.5, 500), 750.5);
  assert.equal(computeVisitTotal(250.5, null), 250.5);
});

test("mergeRepairAggregate: cost รวมทั้ง ticket + visit ทุก kind", () => {
  const agg = mergeRepairAggregate(
    [1000, null, 500],
    [
      { kind: "corrective", totalCost: 800 },
      { kind: "preventive", totalCost: 300 },
    ],
  );
  assert.equal(agg.totalCost, 1000 + 500 + 800 + 300);
});

test("mergeRepairAggregate: correctiveCount นับเฉพาะ visit corrective", () => {
  const agg = mergeRepairAggregate(
    [],
    [
      { kind: "corrective", totalCost: 800 },
      { kind: "preventive", totalCost: 300 },
      { kind: "corrective", totalCost: null },
    ],
  );
  assert.equal(agg.correctiveCount, 2);
  assert.equal(agg.totalCost, 800 + 300);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx tsx --test src/lib/utils/maintenance-cost.test.ts`
Expected: FAIL — cannot find module `./maintenance-cost`.

- [ ] **Step 3: Write the implementation**

`src/lib/utils/maintenance-cost.ts`:
```typescript
// Pure cost math for on-site maintenance visits + merging into per-asset
// cumulative repair cost. No Prisma/IO here so it stays unit-testable.

export function computeLineTotal(quantity: number, unitPrice: number): number {
  return quantity * unitPrice;
}

export function computePartsCost(
  parts: { quantity: number; unitPrice: number }[],
): number {
  return parts.reduce((s, p) => s + computeLineTotal(p.quantity, p.unitPrice), 0);
}

export function computeVisitTotal(
  partsCost: number,
  laborCost: number | null | undefined,
): number {
  return partsCost + (laborCost ?? 0);
}

export type VisitCostInput = {
  kind: "corrective" | "preventive";
  totalCost: number | null;
};

export type RepairAggregate = {
  totalCost: number;
  correctiveCount: number;
};

/**
 * Merge repair-ticket costs with maintenance-visit costs.
 * - totalCost: every ticket cost + every visit totalCost (both kinds).
 * - correctiveCount: visits with kind "corrective" only (breakdown-frequency
 *   signal). Ticket counts are added by callers as before.
 */
export function mergeRepairAggregate(
  ticketCosts: (number | null)[],
  visits: VisitCostInput[],
): RepairAggregate {
  const ticketTotal = ticketCosts.reduce<number>((s, c) => s + (c ?? 0), 0);
  const visitTotal = visits.reduce<number>((s, v) => s + (v.totalCost ?? 0), 0);
  const correctiveCount = visits.filter((v) => v.kind === "corrective").length;
  return { totalCost: ticketTotal + visitTotal, correctiveCount };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx tsx --test src/lib/utils/maintenance-cost.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/utils/maintenance-cost.ts src/lib/utils/maintenance-cost.test.ts
git commit -m "feat(maintenance): pure cost + aggregate helpers with tests"
```

---

### Task 3: visitNo generator + tests

**Files:**
- Create: `src/lib/utils/visit-no.ts`
- Create: `src/lib/utils/visit-no.test.ts`

**Interfaces:**
- Produces: `nextVisitNo(year: number, lastRunning: number): string` — returns `MV-<year+543>-<running padded 4>` where running = `lastRunning + 1`. `parseVisitRunning(visitNo: string, buddhistYear: number): number` — returns the running number for a `visitNo` in that พ.ศ. year, or 0 if it does not match.

- [ ] **Step 1: Write the failing tests**

`src/lib/utils/visit-no.test.ts`:
```typescript
import { test } from "node:test";
import assert from "node:assert/strict";
import { nextVisitNo, parseVisitRunning } from "./visit-no";

test("nextVisitNo: ค.ศ. → พ.ศ. + running 4 หลัก", () => {
  assert.equal(nextVisitNo(2026, 0), "MV-2569-0001");
  assert.equal(nextVisitNo(2026, 41), "MV-2569-0042");
});

test("parseVisitRunning: อ่าน running ของปีเดียวกัน", () => {
  assert.equal(parseVisitRunning("MV-2569-0042", 2569), 42);
});

test("parseVisitRunning: ปีไม่ตรง → 0", () => {
  assert.equal(parseVisitRunning("MV-2568-0099", 2569), 0);
  assert.equal(parseVisitRunning("garbage", 2569), 0);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx tsx --test src/lib/utils/visit-no.test.ts`
Expected: FAIL — cannot find module `./visit-no`.

- [ ] **Step 3: Write the implementation**

`src/lib/utils/visit-no.ts`:
```typescript
// visitNo format: MV-<พ.ศ.>-<running 4 digits>, e.g. MV-2569-0001

export function nextVisitNo(gregorianYear: number, lastRunning: number): string {
  const buddhistYear = gregorianYear + 543;
  const running = String(lastRunning + 1).padStart(4, "0");
  return `MV-${buddhistYear}-${running}`;
}

export function parseVisitRunning(visitNo: string, buddhistYear: number): number {
  const m = visitNo.match(/^MV-(\d{4})-(\d{4})$/);
  if (!m) return 0;
  if (Number(m[1]) !== buddhistYear) return 0;
  return Number(m[2]);
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx tsx --test src/lib/utils/visit-no.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/utils/visit-no.ts src/lib/utils/visit-no.test.ts
git commit -m "feat(maintenance): visitNo generator with tests"
```

---

### Task 4: Server actions

**Files:**
- Create: `src/lib/actions/maintenance-visits.ts`

**Interfaces:**
- Consumes: `requireAuth`, `requireCap` (`src/lib/actions/_session.ts`); `createAdminClient`, `MEDIA_BUCKET` (`src/lib/supabase/admin`); `purgeMedia` (`src/lib/storage-cleanup`); `computeLineTotal`, `computePartsCost`, `computeVisitTotal` (Task 2); `nextVisitNo`, `parseVisitRunning` (Task 3).
- Produces:
  - `type ActionResult = { success: boolean; error?: string; id?: number }`
  - `type PartInput = { name: string; quantity: number; unitPrice: number; remark?: string | null }`
  - `createMaintenanceVisit(input: { assetId: number; visitDate: string; kind: "corrective" | "preventive"; vendorId?: number | null; vendorName?: string | null }): Promise<ActionResult>`
  - `saveVisitSignature(visitId: number, signatureDataUrl: string, technicianName: string): Promise<ActionResult>`
  - `updateVisitDetails(visitId: number, input: { workSummary?: string | null; laborCost?: number | null; parts: PartInput[] }): Promise<ActionResult>`
  - `completeMaintenanceVisit(visitId: number): Promise<ActionResult>`
  - `cancelMaintenanceVisit(visitId: number): Promise<ActionResult>`
  - `deleteMaintenanceVisit(visitId: number): Promise<ActionResult>`

- [ ] **Step 1: Write the actions file**

`src/lib/actions/maintenance-visits.ts`:
```typescript
"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { purgeMedia } from "@/lib/storage-cleanup";
import { computeLineTotal, computePartsCost, computeVisitTotal } from "@/lib/utils/maintenance-cost";
import { nextVisitNo, parseVisitRunning } from "@/lib/utils/visit-no";

export type ActionResult = { success: boolean; error?: string; id?: number };
export type PartInput = { name: string; quantity: number; unitPrice: number; remark?: string | null };

function revalidateAll(assetId?: number) {
  revalidatePath("/maintenance");
  revalidatePath("/repairs/report");
  revalidatePath("/reports/maintenance");
  if (assetId) revalidatePath(`/assets/item`, "page");
}

export async function createMaintenanceVisit(input: {
  assetId: number;
  visitDate: string;
  kind: "corrective" | "preventive";
  vendorId?: number | null;
  vendorName?: string | null;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:write");
    const asset = await prisma.asset.findUnique({ where: { id: input.assetId }, select: { id: true } });
    if (!asset) return { success: false, error: "ไม่พบอุปกรณ์" };
    const date = new Date(input.visitDate);
    if (Number.isNaN(date.getTime())) return { success: false, error: "วันที่ไม่ถูกต้อง" };

    // running number per พ.ศ. year — recompute from the latest visitNo of that year
    const buddhistYear = date.getFullYear() + 543;
    const latest = await prisma.maintenanceVisit.findFirst({
      where: { visitNo: { startsWith: `MV-${buddhistYear}-` } },
      orderBy: { visitNo: "desc" },
      select: { visitNo: true },
    });
    const lastRunning = latest ? parseVisitRunning(latest.visitNo, buddhistYear) : 0;
    const visitNo = nextVisitNo(date.getFullYear(), lastRunning);

    const created = await prisma.maintenanceVisit.create({
      data: {
        visitNo,
        assetId: input.assetId,
        visitDate: date,
        kind: input.kind,
        vendorId: input.vendorId ?? null,
        vendorName: input.vendorName?.trim() || null,
        createdByEmail: op.email ?? null,
      },
      select: { id: true },
    });
    revalidateAll(input.assetId);
    return { success: true, id: created.id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function saveVisitSignature(
  visitId: number,
  signatureDataUrl: string,
  technicianName: string,
): Promise<ActionResult> {
  try {
    await requireCap("repair:write");
    if (!signatureDataUrl.startsWith("data:image/png;base64,")) {
      return { success: false, error: "รูปแบบลายเซ็นไม่ถูกต้อง" };
    }
    const buffer = Buffer.from(signatureDataUrl.split(",")[1], "base64");
    const path = `maintenance/${visitId}/signature-${Date.now()}.png`;
    const admin = createAdminClient();
    const { error: upErr } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, {
      contentType: "image/png",
      upsert: false,
    });
    if (upErr) return { success: false, error: upErr.message };

    const prev = await prisma.maintenanceVisit.findUnique({ where: { id: visitId }, select: { signaturePath: true, assetId: true } });
    await prisma.maintenanceVisit.update({
      where: { id: visitId },
      data: { signaturePath: path, signedAt: new Date(), technicianName: technicianName.trim() || null },
    });
    if (prev?.signaturePath) await purgeMedia([prev.signaturePath]);
    revalidateAll(prev?.assetId);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function updateVisitDetails(
  visitId: number,
  input: { workSummary?: string | null; laborCost?: number | null; parts: PartInput[] },
): Promise<ActionResult> {
  try {
    await requireCap("repair:write");
    const clean = input.parts
      .filter((p) => p.name.trim() !== "")
      .map((p) => ({
        name: p.name.trim(),
        quantity: Math.max(1, Math.floor(p.quantity || 1)),
        unitPrice: Number(p.unitPrice) || 0,
        remark: p.remark?.trim() || null,
      }));
    const partsCost = computePartsCost(clean);
    const laborCost = input.laborCost != null ? Number(input.laborCost) : null;
    const totalCost = computeVisitTotal(partsCost, laborCost);

    const existing = await prisma.maintenanceVisit.findUnique({ where: { id: visitId }, select: { assetId: true } });
    if (!existing) return { success: false, error: "ไม่พบรายการ" };

    await prisma.$transaction([
      prisma.maintenancePart.deleteMany({ where: { visitId } }),
      prisma.maintenancePart.createMany({
        data: clean.map((p) => ({
          visitId,
          name: p.name,
          quantity: p.quantity,
          unitPrice: p.unitPrice,
          lineTotal: computeLineTotal(p.quantity, p.unitPrice),
          remark: p.remark,
        })),
      }),
      prisma.maintenanceVisit.update({
        where: { id: visitId },
        data: {
          workSummary: input.workSummary?.trim() || null,
          laborCost,
          partsCost,
          totalCost,
        },
      }),
    ]);
    revalidateAll(existing.assetId);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

async function setStatus(visitId: number, status: "open" | "completed" | "cancelled"): Promise<ActionResult> {
  const existing = await prisma.maintenanceVisit.findUnique({ where: { id: visitId }, select: { assetId: true } });
  if (!existing) return { success: false, error: "ไม่พบรายการ" };
  await prisma.maintenanceVisit.update({ where: { id: visitId }, data: { status } });
  revalidateAll(existing.assetId);
  return { success: true };
}

export async function completeMaintenanceVisit(visitId: number): Promise<ActionResult> {
  try { await requireCap("repair:write"); return await setStatus(visitId, "completed"); }
  catch (e) { return { success: false, error: (e as Error).message }; }
}

export async function cancelMaintenanceVisit(visitId: number): Promise<ActionResult> {
  try { await requireCap("repair:write"); return await setStatus(visitId, "cancelled"); }
  catch (e) { return { success: false, error: (e as Error).message }; }
}

export async function deleteMaintenanceVisit(visitId: number): Promise<ActionResult> {
  try {
    await requireCap("repair:write");
    const existing = await prisma.maintenanceVisit.findUnique({ where: { id: visitId }, select: { assetId: true, signaturePath: true } });
    if (!existing) return { success: false, error: "ไม่พบรายการ" };
    await prisma.maintenanceVisit.update({ where: { id: visitId }, data: { deletedAt: new Date() } });
    if (existing.signaturePath) await purgeMedia([existing.signaturePath]);
    revalidateAll(existing.assetId);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
```

Note: confirm the operator field name — open `src/lib/actions/_session.ts` and check the `Operator` type exposes `email`. If the property differs (e.g. `userEmail`), adjust `op.email` accordingly. Confirm `createAdminClient` / `MEDIA_BUCKET` / `purgeMedia` signatures by reading `src/lib/actions/repair-signature.ts` (Task uses the identical pattern).

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: exits 0 (or only pre-existing unrelated errors). Fix any error referencing `maintenance-visits.ts`.

- [ ] **Step 3: Commit**

```bash
git add src/lib/actions/maintenance-visits.ts
git commit -m "feat(maintenance): server actions (create/sign/details/complete/cancel/delete)"
```

---

### Task 5: Shared per-asset aggregate query + wire into 3 cost points

**Files:**
- Create: `src/lib/queries/asset-repair-cost.ts`
- Modify: `src/app/(main)/assets/item/[assetId]/page.tsx` (around line 149)
- Modify: `src/app/(main)/reports/maintenance/page.tsx` (around lines 57–142, 190–191)

**Interfaces:**
- Consumes: `prisma`; `mergeRepairAggregate` + `RepairAggregate` (Task 2).
- Produces: `getAssetRepairAggregates(assetIds: number[]): Promise<Map<number, RepairAggregate>>` — for each asset, merges non-cancelled repair-ticket costs + non-deleted/non-cancelled maintenance-visit totalCosts. Also `getAssetRepairAggregate(assetId: number): Promise<RepairAggregate>`.

- [ ] **Step 1: Write the query helper**

`src/lib/queries/asset-repair-cost.ts`:
```typescript
import { prisma } from "@/lib/prisma";
import { mergeRepairAggregate, type RepairAggregate } from "@/lib/utils/maintenance-cost";

/** Merge repair-ticket costs + maintenance-visit costs per asset. */
export async function getAssetRepairAggregates(
  assetIds: number[],
): Promise<Map<number, RepairAggregate>> {
  const result = new Map<number, RepairAggregate>();
  if (assetIds.length === 0) return result;

  const [tickets, visits] = await Promise.all([
    prisma.repairTicket.findMany({
      where: { assetId: { in: assetIds }, status: { not: "cancelled" } },
      select: { assetId: true, cost: true },
    }),
    prisma.maintenanceVisit.findMany({
      where: { assetId: { in: assetIds }, deletedAt: null, status: { not: "cancelled" } },
      select: { assetId: true, kind: true, totalCost: true },
    }),
  ]);

  const ticketsByAsset = new Map<number, (number | null)[]>();
  for (const t of tickets) {
    const arr = ticketsByAsset.get(t.assetId) ?? [];
    arr.push(t.cost != null ? Number(t.cost) : null);
    ticketsByAsset.set(t.assetId, arr);
  }
  const visitsByAsset = new Map<number, { kind: "corrective" | "preventive"; totalCost: number | null }[]>();
  for (const v of visits) {
    const arr = visitsByAsset.get(v.assetId) ?? [];
    arr.push({ kind: v.kind, totalCost: v.totalCost != null ? Number(v.totalCost) : null });
    visitsByAsset.set(v.assetId, arr);
  }

  for (const id of assetIds) {
    result.set(id, mergeRepairAggregate(ticketsByAsset.get(id) ?? [], visitsByAsset.get(id) ?? []));
  }
  return result;
}

export async function getAssetRepairAggregate(assetId: number): Promise<RepairAggregate> {
  const map = await getAssetRepairAggregates([assetId]);
  return map.get(assetId) ?? { totalCost: 0, correctiveCount: 0 };
}
```

- [ ] **Step 2: Wire into the asset detail page**

In `src/app/(main)/assets/item/[assetId]/page.tsx`, add near the other imports:
```typescript
import { getAssetRepairAggregate } from "@/lib/queries/asset-repair-cost";
```
Find line 149:
```typescript
  const repairCostTotal = asset.repairTickets.reduce((s, t) => s + (t.cost ? Number(t.cost) : 0), 0);
```
Replace with:
```typescript
  const repairAgg = await getAssetRepairAggregate(asset.id);
  const repairCostTotal = repairAgg.totalCost; // repair tickets + maintenance visits
```
This flows through the existing `tco` computation on the next line automatically.

- [ ] **Step 3: Wire into the predictive-maintenance report**

In `src/app/(main)/reports/maintenance/page.tsx`, add near the imports:
```typescript
import { getAssetRepairAggregates } from "@/lib/queries/asset-repair-cost";
```
After the `for (const t of tickets)` loop that builds `byAsset` (ends ~line 142), add:
```typescript
  // Fold maintenance-visit costs into each asset's cumulative repair cost.
  const aggMap = await getAssetRepairAggregates([...byAsset.keys()]);
  for (const [assetId, agg] of byAsset) {
    const extra = aggMap.get(assetId);
    if (!extra) continue;
    const ticketOnlyCost = agg.totalRepairCost;
    agg.totalRepairCost = extra.totalCost;             // tickets + visits
    agg.repairCount += extra.correctiveCount;          // corrective visits add to frequency
    totalRepairCost += extra.totalCost - ticketOnlyCost; // keep KPI total in sync
  }
```
(`mergeRepairAggregate.totalCost` already includes the ticket costs, so replacing `agg.totalRepairCost` with `extra.totalCost` is correct — do NOT add on top.)

Leave the `forecastMaintenanceCost` input (`tickets.map(...)`) as-is for this task; visit-cost forecasting is out of scope for the plan's first pass (documented as YAGNI in the spec — the risk score + cumulative cost are the decision drivers).

- [ ] **Step 4: Typecheck + run existing tests**

Run: `npx tsc --noEmit && npm test`
Expected: typecheck exits 0; all tests pass (including Task 2/3 tests). Confirm no `await` error — the asset detail `page.tsx` component is already `async`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/queries/asset-repair-cost.ts "src/app/(main)/assets/item/[assetId]/page.tsx" "src/app/(main)/reports/maintenance/page.tsx"
git commit -m "feat(maintenance): fold visit costs into per-asset cumulative repair cost"
```

---

### Task 6: Signature pad reuse check + generic wrapper (no change if already generic)

**Files:**
- Read: `src/components/repairs/signature-pad.tsx`

**Interfaces:**
- Consumes/Produces: `SignaturePad` with `onSave(dataUrl: string)` prop — already generic (no repair-specific coupling). Reused directly by Task 7. This task is a verification gate only.

- [ ] **Step 1: Confirm `SignaturePad` is reusable as-is**

Read `src/components/repairs/signature-pad.tsx`. Confirm the component takes only `onSave: (dataUrl: string) => void` and `className` — no repair-ticket-specific props. It is; no code change needed. (If a future refactor moves it, keep the import path stable.)

- [ ] **Step 2: No commit** (verification only — nothing changed).

---

### Task 7: Maintenance list page + dialogs (create / details / signature)

**Files:**
- Create: `src/app/(main)/maintenance/page.tsx` (server component — list + data fetch)
- Create: `src/components/maintenance/maintenance-list.tsx` (client — table + filters + row click)
- Create: `src/components/maintenance/create-visit-dialog.tsx` (client — phase-1 create + optional signature)
- Create: `src/components/maintenance/visit-detail-dialog.tsx` (client — phase-2 workSummary + parts table + labor + complete/cancel/delete)
- Modify: navigation (add "ช่างเข้าซ่อมบำรุง (on-site)" link — see Step 1 for locating the nav file)

**Interfaces:**
- Consumes: server actions from Task 4; `SignaturePad` (Task 6); `formatDate`, `formatCurrency` (`@/lib/utils`); asset lookup for the picker (reuse the same lookup the repair form uses — see Step 2).
- Produces: `/maintenance` route.

- [ ] **Step 1: Locate the nav + add the link**

Run: `grep -rn "/repairs/requests\|href=\"/repairs\"" src/components src/app --include=*.tsx -l`
Open the sidebar/nav file that lists repair links. Add an entry `{ href: "/maintenance", label: "ช่างเข้าซ่อมบำรุง (on-site)" }` (match the exact shape the nav array uses — icon prop included if others have it; use `Wrench` from `lucide-react`). Place it adjacent to the existing repair links.

- [ ] **Step 2: Identify the asset picker to reuse**

Run: `grep -rn "assetId" src/components/repairs/open-repair-dialog.tsx`
Reuse the same asset-search/combobox mechanism the repair dialog uses for choosing an asset (so Maintenance matches existing UX). Note its prop shape and the server action / data it consumes; use the identical approach in `create-visit-dialog.tsx`. If the repair dialog receives a preloaded asset list from its parent server component, do the same: fetch `prisma.asset.findMany({ select: { id, assetId, deviceName, brand, category: { select: { code, nameTh } } } })` in `maintenance/page.tsx` and pass down.

- [ ] **Step 3: Build the server page**

`src/app/(main)/maintenance/page.tsx` — `export const dynamic = "force-dynamic";`. `await requireAuth()`. Fetch visits (`deletedAt: null`) with `include: { asset: { select: { assetId, deviceName, brand, category: { select: { code, nameTh } } } } }`, `orderBy: { visitDate: "desc" }`. Map Decimals to numbers. Fetch the asset list + vendor list for the create dialog. Render `<TopBar title="ช่างเข้าซ่อมบำรุง (on-site)" .../>` + `<MaintenanceList visits={...} assets={...} vendors={...} />`. Follow the structure of `src/app/(main)/repairs/page.tsx` for layout/imports.

- [ ] **Step 4: Build the list client component**

`src/components/maintenance/maintenance-list.tsx` — `"use client"`. Table columns: เลขที่ (visitNo) · เครื่อง (assetId + deviceName) · วันที่ (formatDate visitDate) · ประเภท (kind → "ซ่อมเสีย"/"บำรุงรักษา") · ช่าง/ร้าน (technicianName ?? vendorName) · ยอดรวม (formatCurrency totalCost) · สถานะ (status badge: open="กำลังดำเนินการ", completed="เสร็จสิ้น", cancelled="ยกเลิก") · เซ็นแล้ว? (signedAt ? ✓ : "ยังไม่เซ็น" badge). Filters (client state): status, kind, ช่วงเวลา (visitDate range), asset text search. "+ บันทึกการเข้าซ่อม" button opens `CreateVisitDialog`. Row click opens `VisitDetailDialog`. Use badge styling consistent with `repair-detail-dialog.tsx` STATUS map.

- [ ] **Step 5: Build the create dialog (phase 1)**

`src/components/maintenance/create-visit-dialog.tsx` — `"use client"`. Fields wrapped in `<Field>`: asset picker (reused per Step 2, required) · วันที่เข้า (default today, Thai date input matching existing forms) · kind select (ซ่อมเสีย=corrective default / บำรุงรักษา=preventive) · ร้าน/บริษัท (vendor combobox or free text vendorName, optional) · **SignaturePad + technicianName input (optional)**. On submit: call `createMaintenanceVisit(...)`; if the pad has a drawn signature + name, then call `saveVisitSignature(newId, dataUrl, name)` with the returned `id`. Show `toast` on success/error (`sonner`). Allow saving WITHOUT a signature (status stays `open`; row shows "ยังไม่เซ็น"). `router.refresh()` after success.

- [ ] **Step 6: Build the detail dialog (phase 2)**

`src/components/maintenance/visit-detail-dialog.tsx` — `"use client"`. Header: visitNo, asset, kind, status. Read-only signature block: if `signaturePath` present show the image (build a signed/public URL the same way `repair-detail-dialog.tsx` renders attachment/signature URLs — reuse that mechanism) + `signedAt` + technicianName, marked 🔒; if absent, show `SignaturePad` + name input to capture it now (calls `saveVisitSignature`). Editable: workSummary textarea; **parts table** — rows of [name · quantity (number) · unitPrice (number) · lineTotal (auto = qty×price, read-only)] with add/remove-row; laborCost input; **grand total** = Σ lineTotal + laborCost shown live. "บันทึกรายละเอียด" → `updateVisitDetails(id, { workSummary, laborCost, parts })`. "เสร็จสิ้น" → `completeMaintenanceVisit(id)`. "ยกเลิก" → `cancelMaintenanceVisit(id)`. Delete (soft) button (guard with confirm) → `deleteMaintenanceVisit(id)`. `router.refresh()` after each.

- [ ] **Step 7: Typecheck + lint + manual smoke**

Run: `npx tsc --noEmit`
Expected: exits 0.

Manual smoke (with `next dev` running — do NOT run `npm run build` while dev is up, per memory `no-build-while-dev`): open `/maintenance` → create a visit for a printer → sign on the pad → open the row → add 2 parts + labor → verify grand total → "เสร็จสิ้น". Then open that printer's asset detail page → confirm "ซ่อมมาแล้ว … · รวม X" reflects the visit cost.

- [ ] **Step 8: Commit**

```bash
git add "src/app/(main)/maintenance/" src/components/maintenance/ <nav-file-path>
git commit -m "feat(maintenance): on-site visit list + create/detail dialogs with signature"
```

---

### Task 8: Unified repair report (UNION tickets + visits)

**Files:**
- Modify: `src/app/(main)/repairs/report/page.tsx`

**Interfaces:**
- Consumes: `prisma.maintenanceVisit`; existing `resolveRange`, `formatCurrency`, `formatDate` in that file.
- Produces: report rows + KPIs + PDF spec that include on-site visits.

- [ ] **Step 1: Fetch visits in the report range**

In `src/app/(main)/repairs/report/page.tsx`, after the existing `tickets` query, add:
```typescript
  const visits = await prisma.maintenanceVisit.findMany({
    where: {
      deletedAt: null,
      status: { not: "cancelled" },
      OR: [
        { visitDate: { gte: range.from, lte: range.to } },
        { createdAt: { gte: range.from, lte: range.to } },
      ],
    },
    include: { asset: { select: { assetId: true, deviceName: true, brand: true, category: { select: { nameTh: true } } } } },
    orderBy: { visitDate: "desc" },
  });
```

- [ ] **Step 2: Build unified rows + include visit cost in totals**

Introduce a normalized row shape and merge both sources:
```typescript
  type UnifiedRow = {
    no: string; asset: string; typeLabel: string; detail: string;
    vendor: string; startDate: Date | null; endDate: Date | null;
    cost: number | null; statusLabel: string; category: string;
  };
  const ticketRows: UnifiedRow[] = tickets.map((t) => ({
    no: t.ticketNo,
    asset: `${t.asset.assetId} ${t.asset.deviceName ?? t.asset.brand ?? ""}`.trim(),
    typeLabel: t.type === "claim" ? "เคลม" : "ส่งซ่อม",
    detail: t.symptom ?? "-",
    vendor: t.vendorName ?? "-",
    startDate: t.sentDate ?? null,
    endDate: t.returnedDate ?? null,
    cost: t.cost != null ? Number(t.cost) : null,
    statusLabel: STATUS_TH[t.status] ?? t.status,
    category: t.asset.category.nameTh,
  }));
  const visitRows: UnifiedRow[] = visits.map((v) => ({
    no: v.visitNo,
    asset: `${v.asset.assetId} ${v.asset.deviceName ?? v.asset.brand ?? ""}`.trim(),
    typeLabel: v.kind === "corrective" ? "on-site ซ่อมเสีย" : "on-site บำรุงรักษา",
    detail: v.workSummary ?? "-",
    vendor: v.vendorName ?? v.technicianName ?? "-",
    startDate: v.visitDate,
    endDate: v.status === "completed" ? v.visitDate : null,
    cost: v.totalCost != null ? Number(v.totalCost) : null,
    statusLabel: v.status === "completed" ? "เสร็จสิ้น" : "กำลังดำเนินการ",
    category: v.asset.category.nameTh,
  }));
  const rows = [...ticketRows, ...visitRows];
```
Update the KPI totals to use `rows`: `totalCost = rows.reduce((s, r) => s + (r.cost ?? 0), 0)`; update the "งานทั้งหมด" count to `rows.length`; add a KPI or keep "ซ่อม/เคลม" counts derived from `rows` by `typeLabel`. Rebuild `byCat` from `rows` (`r.category`). Update the report title to `"รายงานงานซ่อม / บำรุงรักษา"`.

- [ ] **Step 3: Update the table + PDF spec to render `rows`**

Replace the on-screen table body and the `pdfSpec.table.rows` to map over `rows`, with columns: `["เลขที่", "อุปกรณ์", "ประเภท", "รายละเอียด", "ร้าน/ช่าง", "เริ่ม", "เสร็จ", "ค่าใช้จ่าย", "สถานะ"]`. Each row: `[r.no, r.asset, r.typeLabel, r.detail, r.vendor, r.startDate ? formatDate(r.startDate) : "-", r.endDate ? formatDate(r.endDate) : "-", r.cost != null ? formatCurrency(r.cost) : "-", r.statusLabel]`. Keep `colFlex` count matching (9 columns).

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`
Expected: exits 0 (fix any error in `report/page.tsx`).

- [ ] **Step 5: Manual verify + commit**

Manual: open `/repairs/report` for a period containing the smoke-test visit → confirm the on-site row appears with type "on-site ซ่อมเสีย" and its cost is in "ค่าซ่อมรวม".

```bash
git add "src/app/(main)/repairs/report/page.tsx"
git commit -m "feat(maintenance): union on-site visits into repair report + PDF"
```

---

## Self-Review

**1. Spec coverage:**
- Signature on IT phone → Task 4 `saveVisitSignature` + Task 7 dialogs (reused `SignaturePad`). ✓
- Sign later / optional → Task 4 (no signature gate) + Task 7 Step 5/6. ✓
- Line-item parts + price → Task 1 model, Task 2 math, Task 4 `updateVisitDetails`, Task 7 Step 6. ✓
- Two-phase (create → fill later) → Task 4 + Task 7 Steps 5–6; status `open`→`completed`. ✓
- Separate model, no FK → Task 1. ✓
- Cost into per-asset cumulative (3 points) → Task 5 (asset detail, maintenance report; lifecycle flows via `repairCostTotal`). ✓
- corrective counts frequency, both count cost → Task 2 `mergeRepairAggregate` + Task 5 Step 3. ✓
- kind corrective/preventive, distinct from internal PM → Task 1 enum + labels in Task 7/8. ✓
- Unified repair report → Task 8. ✓
- Every-asset support, prominent for Printer 14 → Task 7 Step 4 (all assets) + asset detail card (Task 5 shows cost; the "ประวัติช่างเข้าซ่อม" card prominence for cat 14 is folded into Task 7's asset-picker default + list). Note: a dedicated visit-history card on the asset page is an enhancement; the cost integration (Task 5) is the required part. If a visible per-asset visit list is wanted, add it in Task 5 Step 2 area using the same list component — flagged for the reviewer.
- `repair:write` cap → every write action in Task 4. ✓
- YAGNI (no attachment, no repairTicketId FK, no nextServiceDate) → not implemented. ✓

**2. Placeholder scan:** No TBD/TODO; all code blocks are concrete. Two verification gates (Task 4 Step 1 note, Task 7 Steps 1–2) intentionally instruct reading a named existing file to copy an exact signature — these are lookups of real code, not placeholders.

**3. Type consistency:** `mergeRepairAggregate` / `RepairAggregate` (`totalCost`, `correctiveCount`) consistent across Tasks 2 and 5. `computeLineTotal/PartsCost/VisitTotal` consistent across Tasks 2 and 4. `nextVisitNo/parseVisitRunning` consistent across Tasks 3 and 4. Action names (`createMaintenanceVisit`, `saveVisitSignature`, `updateVisitDetails`, `completeMaintenanceVisit`, `cancelMaintenanceVisit`, `deleteMaintenanceVisit`) consistent across Tasks 4 and 7.

**Open item for the executor:** confirm the `Operator` email property name (Task 4 Step 1 note) and the nav array shape (Task 7 Step 1) against the live code before writing — both are quick greps.
