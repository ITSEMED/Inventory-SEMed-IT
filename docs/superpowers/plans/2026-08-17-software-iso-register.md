# Software ISO Register Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the FM-IT-14 ISO 9001 software register (currently an Excel file) into Inventory SEMed IT as a new module — every software title the org uses, with an auto-issued registration number, a department-usage matrix, and a printable form — separate from but optionally linked to the existing `SoftwareLicense` (SAM/seat-tracking) module.

**Architecture:** New `SoftwareRegisterEntry` + `SoftwareRegisterDepartment` (M:N join) Prisma models. Server actions in `src/lib/actions/software-register.ts` reuse the existing `requireCap("software:write")` guard and `logAudit()`. Registration numbers (`{internal|external}-{APP|UTL|SYS}-{ปีพ.ศ.}-{NNNN}`) are generated with the same find-latest-then-retry-on-P2002 pattern already used for `Contract.contractNo`. Expiry alerts plug into the existing single-source alert registry (`src/lib/alerts/registry.ts` + `src/lib/alerts.ts`) instead of a new notification table. UI follows the existing `/software` section's dialog-form + table conventions; the print form reuses `src/lib/export/form-document.tsx` (react-pdf).

**Tech Stack:** Next.js 16 App Router, Prisma (PostgreSQL/Supabase), Node's built-in test runner (`node:test`, run via `npm test` → `scripts/run-tests.mjs`), react-pdf for printables, tsx for one-off scripts.

## Global Constraints

- Never run `prisma migrate dev` or `db push` against this project — author `migration.sql` by hand and rely on `prisma migrate deploy` at build time (see `CLAUDE.md` Database Workflow section).
- `tsx` scripts do **not** auto-load `.env.local` — any one-off script must be run with `DATABASE_URL`/`DIRECT_URL` set explicitly on the command line.
- No hard delete of a `SoftwareRegisterEntry` from the UI — "ยกเลิกใช้งาน" only ever sets `status = cancelled` (+ `cancelledAt`/`cancelledReason`). This is deliberate: the register is ISO audit evidence, same rule as `AssetMovement` (`prisma/schema.prisma:1044-1046`).
- Design doc: `docs/superpowers/specs/2026-08-17-software-iso-register-design.md` — this plan implements it in full, with two corrections found during codebase research (both noted inline below): (1) registration numbers have a third segment (`APP`/`UTL`/`SYS`), not just `internal`/`external`; (2) expiry notifications plug into the existing `src/lib/alerts/registry.ts` + `getAlerts()` pipeline, not a new `AlertNotification` row (that table is legacy/asset-and-stock-only — the real, current notification path is the registry file).

---

## File Structure

| File | Responsibility |
|---|---|
| `prisma/schema.prisma` (edit) | New enums + `SoftwareRegisterEntry`, `SoftwareRegisterDepartment` models; back-relations on `Department`, `SoftwareLicense` |
| `prisma/migrations/20260817000000_add_software_register/migration.sql` (create) | Hand-authored SQL matching the schema edit |
| `src/lib/utils/software-register-no.ts` (create) | Pure functions: build/parse `registrationNo` — mirrors `src/lib/utils/contract-no.ts` |
| `src/lib/utils/software-register-no.test.ts` (create) | Unit tests for the above |
| `src/lib/software-register/department-map.ts` (create) | Pure function: Excel department code → real `Department.name`, with an explicit exclude list |
| `src/lib/software-register/department-map.test.ts` (create) | Unit tests for the above |
| `src/lib/actions/software-register.ts` (create) | Server actions: `createSoftwareRegisterEntry`, `updateSoftwareRegisterEntry`, `cancelSoftwareRegisterEntry`, `reactivateSoftwareRegisterEntry` |
| `src/lib/alerts/registry.ts` (edit) | Add `softwareRegister` alert category |
| `src/lib/alerts.ts` (edit) | Query `SoftwareRegisterEntry.expiryDate`, map to `AlertItem[]`, wire into `getAlerts()` |
| `src/components/layout/sidebar.tsx` (edit) | Add nav entry for `/software/register` |
| `prisma/import-software-register.ts` (create) | One-off tsx script: import the 78 rows from the FM-IT-14 workbook |
| `src/app/(main)/software/register/page.tsx` (create) | List page (server component) |
| `src/app/(main)/software/register/register-table.tsx` (create) | Client table + filters |
| `src/app/(main)/software/register/register-form-dialog.tsx` (create) | Client create/edit dialog (department matrix, registration-number preview, link-to-license) |
| `src/app/(main)/software/register/register-print.tsx` (create) | Client "พิมพ์ทะเบียน" trigger + PDF builder using `form-document.tsx` |

---

### Task 1: Prisma schema + migration

**Files:**
- Modify: `prisma/schema.prisma:254` (Department relations), `prisma/schema.prisma:2140` (SoftwareLicense relations), and end of file (new models)
- Create: `prisma/migrations/20260817000000_add_software_register/migration.sql`

**Interfaces:**
- Produces: `SoftwareRegisterEntry`, `SoftwareRegisterDepartment` Prisma models; `SoftwareRegisterType` (`internal`/`external`), `SoftwareRegisterCategory` (`APP`/`UTL`/`SYS`), `SoftwareRegisterStatus` (`active`/`cancelled`) enums — all later tasks import these via `@prisma/client`.

- [ ] **Step 1: Add the two new relation lines to existing models**

In `prisma/schema.prisma`, change the `Department` model's relation block (currently ending at line 254):

```prisma
  assetLoans          AssetLoan[]
  softwareRegisterDepartments SoftwareRegisterDepartment[]
```

And in the `SoftwareLicense` model, change:

```prisma
  installations LicenseInstallation[]
  keys          LicenseKey[]
```

to:

```prisma
  installations LicenseInstallation[]
  keys          LicenseKey[]
  registerEntry SoftwareRegisterEntry?
```

- [ ] **Step 2: Append the new enums + models to the end of `prisma/schema.prisma`**

```prisma
enum SoftwareRegisterType {
  internal
  external
}

enum SoftwareRegisterCategory {
  APP
  UTL
  SYS
}

enum SoftwareRegisterStatus {
  active
  cancelled
}

/// ทะเบียนซอฟต์แวร์ ISO 9001 (FM-IT-14) — ครอบคลุมซอฟต์แวร์ทุกตัวที่องค์กรใช้ (ไม่ใช่แค่ที่มี seat/key จริง)
model SoftwareRegisterEntry {
  id                  Int                       @id @default(autoincrement())
  registrationNo      String                    @unique @map("registration_no") @db.VarChar(30)
  type                SoftwareRegisterType
  category            SoftwareRegisterCategory
  name                String                    @db.VarChar(300)
  description         String?
  licenseType         String?                   @map("license_type") @db.VarChar(100)
  installedDate       DateTime?                 @map("installed_date") @db.Date
  installedDateApprox Boolean                   @default(false) @map("installed_date_approx")
  expiryDate          DateTime?                 @map("expiry_date") @db.Date
  isPerpetual         Boolean                   @default(false) @map("is_perpetual")
  priceNote           String?                   @map("price_note") @db.VarChar(100)
  onPc                Boolean                   @default(false) @map("on_pc")
  onCloud             Boolean                   @default(false) @map("on_cloud")
  onServer            Boolean                   @default(false) @map("on_server")
  status              SoftwareRegisterStatus    @default(active)
  cancelledAt         DateTime?                 @map("cancelled_at") @db.Date
  cancelledReason     String?                   @map("cancelled_reason")
  softwareLicenseId   Int?                      @unique @map("software_license_id")
  notes               String?
  createdAt           DateTime                  @default(now()) @map("created_at")
  updatedAt           DateTime                  @updatedAt @map("updated_at")

  softwareLicense SoftwareLicense?             @relation(fields: [softwareLicenseId], references: [id])
  departments     SoftwareRegisterDepartment[]

  @@index([type, category])
  @@index([status])
  @@map("software_register_entries")
}

model SoftwareRegisterDepartment {
  id           Int      @id @default(autoincrement())
  entryId      Int      @map("entry_id")
  departmentId Int      @map("department_id")
  createdAt    DateTime @default(now()) @map("created_at")

  entry      SoftwareRegisterEntry @relation(fields: [entryId], references: [id], onDelete: Cascade)
  department Department            @relation(fields: [departmentId], references: [id])

  @@unique([entryId, departmentId])
  @@map("software_register_departments")
}
```

- [ ] **Step 3: Write the migration SQL by hand**

Create `prisma/migrations/20260817000000_add_software_register/migration.sql`:

```sql
-- ทะเบียนซอฟต์แวร์ ISO 9001 (FM-IT-14) — แยกจาก software_licenses (SAM/seat-tracking) โดยตั้งใจ
-- เชื่อมกันได้แบบ optional ผ่าน software_license_id (1:1) สำหรับซอฟต์แวร์ที่มี seat/key จริง

CREATE TYPE "SoftwareRegisterType" AS ENUM ('internal', 'external');
CREATE TYPE "SoftwareRegisterCategory" AS ENUM ('APP', 'UTL', 'SYS');
CREATE TYPE "SoftwareRegisterStatus" AS ENUM ('active', 'cancelled');

CREATE TABLE "software_register_entries" (
    "id" SERIAL NOT NULL,
    "registration_no" VARCHAR(30) NOT NULL,
    "type" "SoftwareRegisterType" NOT NULL,
    "category" "SoftwareRegisterCategory" NOT NULL,
    "name" VARCHAR(300) NOT NULL,
    "description" TEXT,
    "license_type" VARCHAR(100),
    "installed_date" DATE,
    "installed_date_approx" BOOLEAN NOT NULL DEFAULT false,
    "expiry_date" DATE,
    "is_perpetual" BOOLEAN NOT NULL DEFAULT false,
    "price_note" VARCHAR(100),
    "on_pc" BOOLEAN NOT NULL DEFAULT false,
    "on_cloud" BOOLEAN NOT NULL DEFAULT false,
    "on_server" BOOLEAN NOT NULL DEFAULT false,
    "status" "SoftwareRegisterStatus" NOT NULL DEFAULT 'active',
    "cancelled_at" DATE,
    "cancelled_reason" TEXT,
    "software_license_id" INTEGER,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "software_register_entries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "software_register_entries_registration_no_key" ON "software_register_entries"("registration_no");
CREATE UNIQUE INDEX "software_register_entries_software_license_id_key" ON "software_register_entries"("software_license_id");
CREATE INDEX "software_register_entries_type_category_idx" ON "software_register_entries"("type", "category");
CREATE INDEX "software_register_entries_status_idx" ON "software_register_entries"("status");

ALTER TABLE "software_register_entries"
  ADD CONSTRAINT "software_register_entries_software_license_id_fkey"
  FOREIGN KEY ("software_license_id") REFERENCES "software_licenses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "software_register_departments" (
    "id" SERIAL NOT NULL,
    "entry_id" INTEGER NOT NULL,
    "department_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "software_register_departments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "software_register_departments_entry_id_department_id_key" ON "software_register_departments"("entry_id", "department_id");

ALTER TABLE "software_register_departments"
  ADD CONSTRAINT "software_register_departments_entry_id_fkey"
  FOREIGN KEY ("entry_id") REFERENCES "software_register_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "software_register_departments"
  ADD CONSTRAINT "software_register_departments_department_id_fkey"
  FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
```

- [ ] **Step 4: Regenerate the Prisma client and verify the schema is valid**

Run: `npx prisma validate`
Expected: `The schema at prisma/schema.prisma is valid 🚀`

Run: `npx prisma generate`
Expected: `✔ Generated Prisma Client`

- [ ] **Step 5: Apply the migration to the (single, prod) database**

Run: `npx prisma migrate deploy`
Expected: `1 migration found ... Applying migration \`20260817000000_add_software_register\` ... All migrations have been successfully applied.`

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260817000000_add_software_register
git commit -m "feat(db): add software ISO register schema (FM-IT-14)"
```

---

### Task 2: Registration-number generator (pure, TDD)

**Files:**
- Create: `src/lib/utils/software-register-no.ts`
- Test: `src/lib/utils/software-register-no.test.ts`

**Interfaces:**
- Consumes: nothing (pure)
- Produces: `nextSoftwareRegisterNo(type: "internal" | "external", category: "APP" | "UTL" | "SYS", gregorianYear: number, lastRunning: number): string` and `parseSoftwareRegisterRunning(registrationNo: string, type: "internal" | "external", category: "APP" | "UTL" | "SYS", buddhistYear: number): number` — Task 4 (actions) and Task 7 (import script) both call these by these exact names.

- [ ] **Step 1: Write the failing tests**

```typescript
// src/lib/utils/software-register-no.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { nextSoftwareRegisterNo, parseSoftwareRegisterRunning } from "./software-register-no";

test("รูปแบบเลขทะเบียน: type-category-พ.ศ.-ลำดับ 4 หลัก", () => {
  assert.equal(nextSoftwareRegisterNo("external", "APP", 2022, 0), "EXT-APP-2565-0001");
  assert.equal(nextSoftwareRegisterNo("internal", "APP", 2026, 4), "INT-APP-2569-0005");
});

test("category ต่างกัน ปีเดียวกัน ต่างก็เริ่มที่ 0001 (ไม่ปนกัน)", () => {
  assert.equal(nextSoftwareRegisterNo("external", "APP", 2022, 0), "EXT-APP-2565-0001");
  assert.equal(nextSoftwareRegisterNo("external", "UTL", 2022, 0), "EXT-UTL-2565-0001");
});

test("parse: ดึงลำดับกลับจากเลขทะเบียนที่ type/category/ปีตรงกัน", () => {
  assert.equal(parseSoftwareRegisterRunning("EXT-APP-2565-0007", "external", "APP", 2565), 7);
});

test("parse: type ไม่ตรง → 0", () => {
  assert.equal(parseSoftwareRegisterRunning("INT-APP-2565-0007", "external", "APP", 2565), 0);
});

test("parse: category ไม่ตรง → 0", () => {
  assert.equal(parseSoftwareRegisterRunning("EXT-UTL-2565-0007", "external", "APP", 2565), 0);
});

test("parse: ปีไม่ตรง → 0", () => {
  assert.equal(parseSoftwareRegisterRunning("EXT-APP-2566-0007", "external", "APP", 2565), 0);
});

test("parse: รูปแบบไม่ตรงเลย → 0", () => {
  assert.equal(parseSoftwareRegisterRunning("garbage", "external", "APP", 2565), 0);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --import tsx --test src/lib/utils/software-register-no.test.ts`
Expected: FAIL — `Cannot find module './software-register-no'`

- [ ] **Step 3: Implement**

```typescript
// src/lib/utils/software-register-no.ts
// registrationNo format: {internal|external}-{APP|UTL|SYS}-<พ.ศ.>-<running 4 digits>
// e.g. EXT-APP-2565-0001 — ลำดับรีเซ็ตแยกตามชุด (type, category, ปี) ไม่ใช่แค่ (type, ปี)

export type SoftwareRegisterTypeCode = "internal" | "external";
export type SoftwareRegisterCategoryCode = "APP" | "UTL" | "SYS";

const TYPE_PREFIX: Record<SoftwareRegisterTypeCode, string> = { internal: "INT", external: "EXT" };

export function nextSoftwareRegisterNo(
  type: SoftwareRegisterTypeCode,
  category: SoftwareRegisterCategoryCode,
  gregorianYear: number,
  lastRunning: number,
): string {
  const buddhistYear = gregorianYear + 543;
  const running = String(lastRunning + 1).padStart(4, "0");
  return `${TYPE_PREFIX[type]}-${category}-${buddhistYear}-${running}`;
}

export function parseSoftwareRegisterRunning(
  registrationNo: string,
  type: SoftwareRegisterTypeCode,
  category: SoftwareRegisterCategoryCode,
  buddhistYear: number,
): number {
  const m = registrationNo.match(/^([A-Z]+)-([A-Z]+)-(\d{4})-(\d{4})$/);
  if (!m) return 0;
  if (m[1] !== TYPE_PREFIX[type]) return 0;
  if (m[2] !== category) return 0;
  if (Number(m[3]) !== buddhistYear) return 0;
  return Number(m[4]);
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `node --import tsx --test src/lib/utils/software-register-no.test.ts`
Expected: PASS — `7 passing`

- [ ] **Step 5: Commit**

```bash
git add src/lib/utils/software-register-no.ts src/lib/utils/software-register-no.test.ts
git commit -m "feat: add software register number generator"
```

---

### Task 3: Department-mapping util (pure, TDD)

**Files:**
- Create: `src/lib/software-register/department-map.ts`
- Test: `src/lib/software-register/department-map.test.ts`

**Interfaces:**
- Consumes: nothing (pure — takes a plain list of `{ name: string }` department rows so it's testable without a DB)
- Produces: `EXCEL_DEPT_CODES: string[]` (the 18 header codes in the source workbook), `mapExcelDeptCode(code: string, departments: { id: number; name: string }[]): number | null` — Task 7 (import script) calls this by this exact name and signature.

- [ ] **Step 1: Write the failing tests**

```typescript
// src/lib/software-register/department-map.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mapExcelDeptCode, EXCEL_DEPT_CODES } from "./department-map";

const DEPTS = [
  { id: 1, name: "เทคโนโลยีสารสนเทศ" },
  { id: 2, name: "การพยาบาล" },
  { id: 3, name: "บัญชี" },
  { id: 4, name: "แผนงาน" },
  { id: 5, name: "ส่งเสริมสุขภาพ" },
  { id: 6, name: "การตลาด" },
  { id: 7, name: "ตรวจสอบและประกันคุณภาพ" },
  { id: 8, name: "เอ็กซเรย์" },
  { id: 9, name: "ประมวลผลและวิเคราะห์ข้อมูล" },
  { id: 10, name: "หน่วยแพทย์" },
  { id: 11, name: "บริหาร" },
  { id: 12, name: "ทะเบียน" },
  { id: 13, name: "อาชีวอนามัย" },
  { id: 14, name: "วิทยาศาสตร์การแพทย์" },
];

test("14 โค้ดที่ map ได้ → คืน id ของแผนกที่ชื่อตรงกัน", () => {
  assert.equal(mapExcelDeptCode("IT", DEPTS), 1);
  assert.equal(mapExcelDeptCode("Nurse", DEPTS), 2);
  assert.equal(mapExcelDeptCode("FIN", DEPTS), 3);
  assert.equal(mapExcelDeptCode("PL", DEPTS), 4);
  assert.equal(mapExcelDeptCode("HP", DEPTS), 5);
  assert.equal(mapExcelDeptCode("SALE", DEPTS), 6);
  assert.equal(mapExcelDeptCode("QA", DEPTS), 7);
  assert.equal(mapExcelDeptCode("Xray", DEPTS), 8);
  assert.equal(mapExcelDeptCode("Process", DEPTS), 9);
  assert.equal(mapExcelDeptCode("MU", DEPTS), 10);
  assert.equal(mapExcelDeptCode("MD", DEPTS), 11);
  assert.equal(mapExcelDeptCode("Register", DEPTS), 12);
  assert.equal(mapExcelDeptCode("Safety", DEPTS), 13);
  assert.equal(mapExcelDeptCode("LAB", DEPTS), 14);
});

test("AS และ Hospitel ตัดออกโดยตั้งใจ → null เสมอ", () => {
  assert.equal(mapExcelDeptCode("AS", DEPTS), null);
  assert.equal(mapExcelDeptCode("Hospitel", DEPTS), null);
});

test("โค้ดที่ไม่รู้จักเลย → null (ไม่เดา)", () => {
  assert.equal(mapExcelDeptCode("Unknown", DEPTS), null);
});

test("map ได้ตามชื่อ แต่แผนกนั้นไม่มีอยู่จริงในลิสต์ที่ส่งมา → null", () => {
  assert.equal(mapExcelDeptCode("IT", []), null);
});

test("EXCEL_DEPT_CODES ครบ 18 คอลัมน์ตามต้นฉบับ (ยืนยันตรงกับ header แถวที่ 4 ของชีทจริง)", () => {
  assert.equal(EXCEL_DEPT_CODES.length, 18);
  assert.ok(EXCEL_DEPT_CODES.includes("AS"));
  assert.ok(EXCEL_DEPT_CODES.includes("Hospitel"));
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --import tsx --test src/lib/software-register/department-map.test.ts`
Expected: FAIL — `Cannot find module './department-map'`

- [ ] **Step 3: Implement**

```typescript
// src/lib/software-register/department-map.ts
// Map คอลัมน์แผนก 18 ตัวในไฟล์ FM-IT-14-0 (โปรแกรมภายใน/ภายนอก) → Department จริงในระบบ
// ยืนยันตรงกับ header แถวที่ 4 ของชีทจริง (อ่านตรงจากไฟล์ xlsx ระหว่างวางแผน — ไม่ใช่ 20 คอลัมน์ตามที่เข้าใจผิดไว้ตอนแรก)
// อิงชื่อจากหน้า /settings?tab=dept ของระบบจริง ณ 2026-08-17 (มากกว่ารายชื่อ 21 แผนกใน CLAUDE.md/seed.ts ที่ล้าสมัยแล้ว)
// AS, Hospitel ตัดออกโดยตั้งใจ — ไม่มีแผนกไหนในระบบใกล้เคียงพอที่จะ map แบบไม่เดา
// HR, MED: โผล่ในคอลัมน์ header จริงเช่นกัน แต่ไม่เคยมี mapping ที่ยืนยันจากผู้ใช้ — ตกไปอยู่ในกลุ่ม "ไม่รู้จัก" (null) เหมือนกัน ให้ import script log คำเตือนแทนที่จะเดา

export const EXCEL_DEPT_CODES = [
  "AS", "FIN", "Hospitel", "HP", "HR", "IT", "LAB", "MD", "MED", "MU",
  "Nurse", "PL", "Process", "QA", "Register", "Safety", "SALE", "Xray",
] as const;

const CODE_TO_NAME: Record<string, string> = {
  IT: "เทคโนโลยีสารสนเทศ",
  // ชื่อจริงในระบบคือ "การพยาบาล" (id 12, รหัส legacy 33xx) ไม่ใช่ "พยาบาล" เฉยๆ — พบตอนรัน Task 7 dry-run จริงกับฐานข้อมูล
  Nurse: "การพยาบาล",
  FIN: "บัญชี",
  PL: "แผนงาน",
  HP: "ส่งเสริมสุขภาพ",
  SALE: "การตลาด",
  QA: "ตรวจสอบและประกันคุณภาพ",
  Xray: "เอ็กซเรย์",
  Process: "ประมวลผลและวิเคราะห์ข้อมูล",
  MU: "หน่วยแพทย์",
  MD: "บริหาร",
  Register: "ทะเบียน",
  Safety: "อาชีวอนามัย",
  LAB: "วิทยาศาสตร์การแพทย์",
  // AS, Hospitel, HR, MED: ตัดออกโดยตั้งใจ — ไม่มี key ในตารางนี้ = mapExcelDeptCode คืน null เสมอ
};

export function mapExcelDeptCode(
  code: string,
  departments: { id: number; name: string }[],
): number | null {
  const name = CODE_TO_NAME[code];
  if (!name) return null;
  return departments.find((d) => d.name === name)?.id ?? null;
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `node --import tsx --test src/lib/software-register/department-map.test.ts`
Expected: PASS — `17 passing`

- [ ] **Step 5: Commit**

```bash
git add src/lib/software-register/department-map.ts src/lib/software-register/department-map.test.ts
git commit -m "feat: add Excel-to-Department code mapping for software register import"
```

---

### Task 4: Server actions

**Files:**
- Create: `src/lib/actions/software-register.ts`

**Interfaces:**
- Consumes: `requireCap` from `./_session` (signature: `requireCap(cap: Capability): Promise<Operator>`, `Operator` has `.email`); `logAudit` from `./audit` (signature per `src/lib/actions/audit.ts:9`); `nextSoftwareRegisterNo`/`parseSoftwareRegisterRunning` from `@/lib/utils/software-register-no` (Task 2); `parseDateInput` from `@/lib/utils`.
- Produces: `SoftwareRegisterInput` type, `createSoftwareRegisterEntry(input): Promise<ActionResult>`, `updateSoftwareRegisterEntry(id, input): Promise<ActionResult>`, `cancelSoftwareRegisterEntry(id, reason: string, cancelledAt: string): Promise<ActionResult>`, `reactivateSoftwareRegisterEntry(id): Promise<ActionResult>` where `ActionResult = { ok: boolean; error?: string; id?: number }` — Task 8/9 (UI) import these by these exact names.

- [ ] **Step 1: Write the action file**

```typescript
// src/lib/actions/software-register.ts
"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import type { SoftwareRegisterType, SoftwareRegisterCategory } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { parseDateInput } from "@/lib/utils";
import { nextSoftwareRegisterNo, parseSoftwareRegisterRunning } from "@/lib/utils/software-register-no";

export type ActionResult = { ok: boolean; error?: string; id?: number };

export type SoftwareRegisterInput = {
  type: SoftwareRegisterType;
  category: SoftwareRegisterCategory;
  name: string;
  description?: string | null;
  licenseType?: string | null;
  installedDate?: string | null; // ISO — ถ้าไม่ทราบวัน/เดือนจริง ให้ส่ง 1 ม.ค.ของปีนั้นมา พร้อม installedDateApprox
  installedDateApprox?: boolean;
  expiryDate?: string | null;
  isPerpetual?: boolean;
  priceNote?: string | null;
  onPc?: boolean;
  onCloud?: boolean;
  onServer?: boolean;
  softwareLicenseId?: number | null;
  notes?: string | null;
  departmentIds: number[];
};

function toData(input: SoftwareRegisterInput) {
  return {
    type: input.type,
    category: input.category,
    name: input.name.trim(),
    description: input.description?.trim() || null,
    licenseType: input.licenseType?.trim() || null,
    installedDate: input.installedDate ? parseDateInput(input.installedDate) : null,
    installedDateApprox: input.installedDateApprox ?? false,
    expiryDate: input.expiryDate ? parseDateInput(input.expiryDate) : null,
    isPerpetual: input.isPerpetual ?? false,
    priceNote: input.priceNote?.trim() || null,
    onPc: input.onPc ?? false,
    onCloud: input.onCloud ?? false,
    onServer: input.onServer ?? false,
    softwareLicenseId: input.softwareLicenseId ?? null,
    notes: input.notes?.trim() || null,
  };
}

async function setDepartments(entryId: number, departmentIds: number[]) {
  await prisma.softwareRegisterDepartment.deleteMany({ where: { entryId } });
  const unique = Array.from(new Set(departmentIds));
  if (unique.length) {
    await prisma.softwareRegisterDepartment.createMany({
      data: unique.map((departmentId) => ({ entryId, departmentId })),
    });
  }
}

export async function createSoftwareRegisterEntry(input: SoftwareRegisterInput): Promise<ActionResult> {
  try {
    const op = await requireCap("software:write");
    if (!input.name?.trim()) return { ok: false, error: "กรุณาระบุชื่อโปรแกรม" };

    const year = new Date().getFullYear();
    const buddhistYear = year + 543;
    let createdId: number | undefined;
    for (let attempt = 0; ; attempt++) {
      try {
        const latest = await prisma.softwareRegisterEntry.findFirst({
          where: { type: input.type, category: input.category, registrationNo: { startsWith: `${input.type === "internal" ? "INT" : "EXT"}-${input.category}-${buddhistYear}-` } },
          orderBy: { registrationNo: "desc" },
          select: { registrationNo: true },
        });
        const lastRunning = latest ? parseSoftwareRegisterRunning(latest.registrationNo, input.type, input.category, buddhistYear) : 0;
        const registrationNo = nextSoftwareRegisterNo(input.type, input.category, year, lastRunning);

        const created = await prisma.softwareRegisterEntry.create({
          data: { ...toData(input), registrationNo },
          select: { id: true, registrationNo: true },
        });
        await setDepartments(created.id, input.departmentIds);
        await logAudit({ action: "create", entity: "software_register_entry", entityId: created.id, entityRef: created.registrationNo, summary: `เพิ่มทะเบียนซอฟต์แวร์ ${created.registrationNo} — ${input.name.trim()}`, byEmail: op.email });
        createdId = created.id;
        break;
      } catch (e) {
        const dup = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
        if (dup && attempt < 4) continue;
        throw e;
      }
    }
    revalidatePath("/software/register");
    return { ok: true, id: createdId };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function updateSoftwareRegisterEntry(id: number, input: SoftwareRegisterInput): Promise<ActionResult> {
  try {
    const op = await requireCap("software:write");
    if (!input.name?.trim()) return { ok: false, error: "กรุณาระบุชื่อโปรแกรม" };
    const updated = await prisma.softwareRegisterEntry.update({
      where: { id },
      data: toData(input),
      select: { id: true, registrationNo: true },
    });
    await setDepartments(id, input.departmentIds);
    await logAudit({ action: "update", entity: "software_register_entry", entityId: id, entityRef: updated.registrationNo, summary: `แก้ไขทะเบียนซอฟต์แวร์ ${updated.registrationNo}`, byEmail: op.email });
    revalidatePath("/software/register");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function cancelSoftwareRegisterEntry(id: number, reason: string, cancelledAt: string): Promise<ActionResult> {
  try {
    const op = await requireCap("software:write");
    if (!reason?.trim()) return { ok: false, error: "กรุณาระบุเหตุผลที่ยกเลิกใช้งาน" };
    const date = parseDateInput(cancelledAt);
    if (!date) return { ok: false, error: "วันที่ยกเลิกไม่ถูกต้อง" };
    const entry = await prisma.softwareRegisterEntry.update({
      where: { id },
      data: { status: "cancelled", cancelledAt: date, cancelledReason: reason.trim() },
      select: { registrationNo: true },
    });
    await logAudit({ action: "update", entity: "software_register_entry", entityId: id, entityRef: entry.registrationNo, summary: `ยกเลิกใช้งานทะเบียนซอฟต์แวร์ ${entry.registrationNo}: ${reason.trim()}`, byEmail: op.email });
    revalidatePath("/software/register");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function reactivateSoftwareRegisterEntry(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("software:write");
    const entry = await prisma.softwareRegisterEntry.update({
      where: { id },
      data: { status: "active", cancelledAt: null, cancelledReason: null },
      select: { registrationNo: true },
    });
    await logAudit({ action: "update", entity: "software_register_entry", entityId: id, entityRef: entry.registrationNo, summary: `เปิดใช้งานทะเบียนซอฟต์แวร์ ${entry.registrationNo} อีกครั้ง`, byEmail: op.email });
    revalidatePath("/software/register");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors referencing `software-register.ts`

- [ ] **Step 3: Commit**

```bash
git add src/lib/actions/software-register.ts
git commit -m "feat: add software register CRUD server actions"
```

---

### Task 5: Alert-registry wiring (expiry notifications)

**Files:**
- Modify: `src/lib/alerts/registry.ts`
- Modify: `src/lib/alerts.ts`

**Interfaces:**
- Consumes: `AlertItem` type, `daysTo()`, `ymd()` helpers already defined in `src/lib/alerts.ts`.
- Produces: new `AlertCategoryKey` member `"softwareRegister"` that `getAlerts()` now returns as `Alerts["softwareRegister"]: AlertItem[]` — the dashboard/bell/board/digest surfaces pick this up automatically because they all iterate `ALERT_CATEGORIES` (no other file needs editing, per the comment at `registry.ts:14`).

- [ ] **Step 1: Add the category to the registry**

In `src/lib/alerts/registry.ts`, extend the union at line 48-51:

```typescript
export type AlertCategoryKey =
  | "warranty" | "warrantyExpired" | "upsBattery" | "sim" | "software" | "softwareRegister" | "componentWarranty"
  | "ispContract" | "contractExpiring" | "lowStock" | "outOfStock" | "noOwner"
  | "overdueRepair" | "dueTodayRepair" | "pendingRequests" | "pmOverdue" | "pmDueToday" | "overdueLoan";
```

Add one line to the `ALERT_CATEGORIES` array, right after the existing `software` entry (line 94):

```typescript
  { key: "softwareRegister", title: "ทะเบียนซอฟต์แวร์ ISO ใกล้หมดอายุ (90 วัน)", digestLabel: "📋 ทะเบียนซอฟต์แวร์ ISO ใกล้หมด (90 วัน)", icon: AppWindow, severity: "warning", empty: "ไม่มีรายการทะเบียนซอฟต์แวร์ใกล้หมดอายุ", href: "/software/register", surfaces: ALL, kind: "countdown", entity: "software", redRule: "byDays", throttleDigest: true },
```

- [ ] **Step 2: Query and map in `getAlerts()`**

In `src/lib/alerts.ts`, add a query to the `Promise.all` array (after the existing `softwareRows` query, currently ending at line 155):

```typescript
    // ทะเบียนซอฟต์แวร์ ISO ที่ยังไม่ยกเลิก ไม่ผูก license จริง (ผูกแล้วนับซ้ำกับ "software" ข้างบน) และไม่ใช่ตลอดชีพ
    prisma.softwareRegisterEntry.findMany({
      where: { status: "active", softwareLicenseId: null, isPerpetual: false, expiryDate: { gte: now, lte: in90 } },
      select: { id: true, registrationNo: true, name: true, expiryDate: true },
      orderBy: { expiryDate: "asc" },
    }),
```

Add the matching destructured variable name to the `Promise.all` destructuring line (it currently ends `...overdueLoanRows]`):

```typescript
..., overdueLoanRows, softwareRegisterRows] = await Promise.all([
```

After the existing `software` mapping block (around line 267), add:

```typescript
  const softwareRegister: AlertItem[] = softwareRegisterRows.map((s) => ({
    entityId: s.id, conditionParts: ymd(s.expiryDate),
    name: `${s.registrationNo} · ${s.name}`,
    sub: `หมดอายุใน ${daysTo(s.expiryDate!)} วัน`,
    href: `/software/register`, days: daysTo(s.expiryDate!),
  }));
```

- [ ] **Step 3: Add to the `Alerts` type and the `applyAcks()` call**

In the `Alerts` type (around line 43), add a line right after `software: AlertItem[];`:

```typescript
  softwareRegister: AlertItem[]; // ทะเบียนซอฟต์แวร์ ISO ใกล้หมดอายุ (ไม่ผูก license จริง)
```

In the `applyAcks({...})` call (around line 348-352), add `softwareRegister` to the object:

```typescript
  const { visible, suppressed } = await applyAcks({
    warranty, warrantyExpired, upsBattery, sim, software, softwareRegister, componentWarranty,
    ispContract, contractExpiring, lowStock, outOfStock, noOwner,
    overdueRepair, dueTodayRepair, pendingRequests, pmOverdue, pmDueToday, overdueLoan,
  }, now);
```

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors in `src/lib/alerts.ts` or `src/lib/alerts/registry.ts` (a missing `Alerts` field or a query/mapping mismatch would show up as a type error here)

- [ ] **Step 5: Run the existing alert tests to make sure nothing broke**

Run: `node --import tsx --test src/lib/alerts/registry.test.ts src/lib/utils/alert-throttle.test.ts src/lib/alerts/ack-key.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/lib/alerts/registry.ts src/lib/alerts.ts
git commit -m "feat: surface software register expiry in the alert pipeline"
```

---

### Task 6: Sidebar nav entry

**Files:**
- Modify: `src/components/layout/sidebar.tsx:52-53`

**Interfaces:**
- Consumes: nothing new
- Produces: nothing consumed by later tasks — purely a nav-link addition

- [ ] **Step 1: Add the nav entry**

Change:

```typescript
      { href: "/software",            label: "Software Licenses (SAM)", icon: KeyRound },
      { href: "/software/compliance", label: "Compliance Report",       icon: ShieldAlert },
```

to:

```typescript
      { href: "/software",            label: "Software Licenses (SAM)", icon: KeyRound },
      { href: "/software/compliance", label: "Compliance Report",       icon: ShieldAlert },
      { href: "/software/register",   label: "ทะเบียนซอฟต์แวร์ ISO",     icon: FileCheck2 },
```

Add `FileCheck2` to the `lucide-react` import at the top of the file (find the existing `import { ... } from "lucide-react"` line and add `FileCheck2` to the destructured list).

- [ ] **Step 2: Commit**

```bash
git add src/components/layout/sidebar.tsx
git commit -m "feat: add sidebar link for software ISO register"
```

---

### Task 7: Import script

**Files:**
- Create: `prisma/import-software-register.ts`

**Interfaces:**
- Consumes: `mapExcelDeptCode`, `EXCEL_DEPT_CODES` from `@/lib/software-register/department-map` (Task 3); `nextSoftwareRegisterNo` from `@/lib/utils/software-register-no` (Task 2, only used for the one Autodesk row that has no source registration number)
- Produces: rows in `software_register_entries` / `software_register_departments` — nothing later depends on this programmatically (it's a one-off run against prod)

- [ ] **Step 1: Write the script**

```typescript
// prisma/import-software-register.ts
// Import ทะเบียนซอฟต์แวร์ ISO (FM-IT-14) → software_register_entries
// Usage: DATABASE_URL=... DIRECT_URL=... npx tsx prisma/import-software-register.ts [--dry-run]
//
// แหล่งข้อมูล: ชีท "โปรแกรมภายใน" (11 แถว) + "โปรแกรมภายนอก" (66 แถว) = 77 แถว ที่มีเลขทะเบียนอยู่แล้ว
// + "Autodesk" จากชีท Master (ของใหม่จริง ไม่ซ้ำ ไม่มีเลขทะเบียนเดิม → ออกให้ใหม่) = 78 แถวรวม
//
// ไม่ import: ชีท Master ทั้งหมดยกเว้น Autodesk (ซ้ำกับภายใน/ภายนอก 46/50 แถว หรือเป็นชื่อเก่าของ
// รายการที่แยกออกเป็นเลขทะเบียนของตัวเองแล้ว — Adobe รวม, SEMed Fortigate, Foxit pdf)

import * as XLSX from "xlsx";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { mapExcelDeptCode, EXCEL_DEPT_CODES } from "../src/lib/software-register/department-map";
import { nextSoftwareRegisterNo } from "../src/lib/utils/software-register-no";

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL } },
});

const DRY_RUN = process.argv.includes("--dry-run");
const WORKBOOK_PATH = path.join(__dirname, "..", "FM-IT-14-0 แบบฟอร์มทะเบียนซอฟท์แวร์ (1).xlsx");

type Row = {
  registrationNo: string | null; // null = ไม่มีเลขเดิม (Autodesk) → ออกให้ใหม่
  name: string;
  description: string | null;
  licenseType: string | null;
  installedYear: number | null;
  expiryRaw: unknown;
  priceRaw: unknown;
  deptFlags: Record<string, boolean>;
  status: "active" | "cancelled";
  onPc: boolean;
  onCloud: boolean;
  onServer: boolean;
};

function s(v: unknown): string | null {
  const t = String(v ?? "").trim();
  return t ? t : null;
}

function readSheetRows(wb: XLSX.WorkBook, sheetName: string): Row[] {
  const ws = wb.Sheets[sheetName];
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true });
  // แถว 4 (0-indexed) คือ header ของคอลัมน์แผนก (ü) — ตำแหน่งคอลัมน์ 8..27 ตาม preview ที่เห็นไว้แล้ว
  const deptHeader = (grid[3] ?? []) as string[];
  const rows: Row[] = [];
  for (let i = 4; i < grid.length; i++) {
    const r = grid[i] as unknown[];
    if (!r || !s(r[2])) continue; // คอลัมน์ C = ชื่อโปรแกรม — ว่าง = แถวไม่มีข้อมูล
    const deptFlags: Record<string, boolean> = {};
    for (let col = 8; col < 26; col++) { // คอลัมน์ 8..25 = แผนก 18 คอลัมน์ (ยืนยันตรงกับ header จริง) — col 26 คือ "สถานะ" ไม่ใช่แผนก
      const code = deptHeader[col];
      if (code) deptFlags[code] = !!s(r[col]);
    }
    rows.push({
      registrationNo: s(r[1]),
      name: s(r[2])!,
      description: s(r[3]),
      licenseType: s(r[4]),
      installedYear: typeof r[5] === "number" ? r[5] : null,
      expiryRaw: r[6],
      priceRaw: r[7],
      deptFlags,
      status: s(r[26]) === "ยกเลิกใช้งาน" ? "cancelled" : "active",
      onPc: !!s(r[27]),
      onCloud: !!s(r[28]),
      onServer: !!s(r[29]),
    });
  }
  return rows;
}

function normalizeExpiry(raw: unknown): { expiryDate: Date | null; isPerpetual: boolean } {
  if (raw instanceof Date) return { expiryDate: raw, isPerpetual: false };
  const str = s(raw);
  if (!str || str === "-") return { expiryDate: null, isPerpetual: false };
  if (str.includes("life time") || str.includes("ไม่มีหมดอายุ")) return { expiryDate: null, isPerpetual: true };
  return { expiryDate: null, isPerpetual: false };
}

async function main() {
  const wb = XLSX.readFile(WORKBOOK_PATH);
  const internal = readSheetRows(wb, "โปรแกรมภายใน").map((r) => ({ ...r, type: "internal" as const }));
  const external = readSheetRows(wb, "โปรแกรมภายนอก").map((r) => ({ ...r, type: "external" as const }));
  const autodesk: (Row & { type: "external" }) = {
    registrationNo: null, name: "Autodesk", description: null, licenseType: "Free",
    installedYear: null, expiryRaw: "life time", priceRaw: "-",
    deptFlags: {}, status: "active", onPc: true, onCloud: false, onServer: false, type: "external",
  };
  const allRows = [...internal, ...external, autodesk];

  const departments = await prisma.department.findMany({ select: { id: true, name: true } });
  const usedRegNos = new Set<string>();
  const runningByPrefix = new Map<string, number>(); // "external:APP:2569" → last used running (สำหรับ Autodesk)
  let imported = 0;
  let deptWarnings = 0;

  for (const row of allRows) {
    let registrationNo = row.registrationNo;
    let type: "internal" | "external";
    let category: "APP" | "UTL" | "SYS";

    if (registrationNo) {
      const m = registrationNo.match(/^(INT|EXT)-(APP|UTL|SYS)-(\d{4})-(\d{4})$/);
      if (!m) { console.warn(`ข้าม: เลขทะเบียนรูปแบบไม่ตรง "${registrationNo}" (${row.name})`); continue; }
      type = m[1] === "INT" ? "internal" : "external";
      category = m[2] as "APP" | "UTL" | "SYS";
      if (usedRegNos.has(registrationNo)) {
        // เจอเลขซ้ำในไฟล์ต้นฉบับ (พบจริง 1 กรณี: EXT-SYS-2568-0001) — ออกเลขถัดไปให้แทน
        const buddhistYear = Number(m[3]);
        const key = `${type}:${category}:${buddhistYear}`;
        const nextRunning = (runningByPrefix.get(key) ?? Number(m[4])) + 1;
        registrationNo = nextSoftwareRegisterNo(type, category, buddhistYear - 543, nextRunning - 1);
        runningByPrefix.set(key, nextRunning);
        console.warn(`เลขทะเบียนซ้ำในต้นฉบับ — ออกเลขใหม่ "${registrationNo}" ให้ "${row.name}"`);
      } else {
        runningByPrefix.set(`${type}:${category}:${m[3]}`, Number(m[4]));
      }
    } else {
      // Autodesk: ไม่มีเลขเดิม → external/APP ปีปัจจุบัน
      type = "external"; category = "APP";
      const buddhistYear = new Date().getFullYear() + 543;
      const key = `${type}:${category}:${buddhistYear}`;
      const latest = await prisma.softwareRegisterEntry.findFirst({
        where: { type, category, registrationNo: { startsWith: `EXT-APP-${buddhistYear}-` } },
        orderBy: { registrationNo: "desc" }, select: { registrationNo: true },
      });
      const lastRunning = latest ? Number(latest.registrationNo.split("-")[3]) : (runningByPrefix.get(key) ?? 0);
      registrationNo = nextSoftwareRegisterNo(type, category, new Date().getFullYear(), lastRunning);
      runningByPrefix.set(key, lastRunning + 1);
    }
    usedRegNos.add(registrationNo);

    const { expiryDate, isPerpetual } = normalizeExpiry(row.expiryRaw);
    const departmentIds: number[] = [];
    for (const code of Object.keys(row.deptFlags)) {
      if (!row.deptFlags[code]) continue;
      const id = mapExcelDeptCode(code, departments);
      if (id == null) { deptWarnings++; console.warn(`ข้ามคอลัมน์แผนก "${code}" (map ไม่ได้) — ${row.name}`); continue; }
      departmentIds.push(id);
    }

    console.log(`${DRY_RUN ? "[dry-run] " : ""}${registrationNo} — ${row.name} (${departmentIds.length} แผนก)`);
    if (DRY_RUN) { imported++; continue; }

    const created = await prisma.softwareRegisterEntry.create({
      data: {
        registrationNo, type, category, name: row.name, description: row.description, licenseType: row.licenseType,
        installedDate: row.installedYear ? new Date(Date.UTC(row.installedYear - 543, 0, 1)) : null,
        installedDateApprox: !!row.installedYear,
        expiryDate, isPerpetual,
        priceNote: s(row.priceRaw),
        onPc: row.onPc, onCloud: row.onCloud, onServer: row.onServer,
        status: row.status,
      },
    });
    if (departmentIds.length) {
      await prisma.softwareRegisterDepartment.createMany({
        data: departmentIds.map((departmentId) => ({ entryId: created.id, departmentId })),
      });
    }
    imported++;
  }

  console.log(`\nนำเข้าแล้ว ${imported} รายการ (คาดหวัง 78) · คำเตือนแผนก map ไม่ได้ ${deptWarnings} ครั้ง`);
  void EXCEL_DEPT_CODES; // เผื่อ debug เทียบ header จริงกับรายการที่รู้จัก
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
```

- [ ] **Step 2: Dry-run against prod to review output before writing**

Run: `DATABASE_URL="$(grep ^DATABASE_URL .env.local | cut -d= -f2-)" DIRECT_URL="$(grep ^DIRECT_URL .env.local | cut -d= -f2-)" npx tsx prisma/import-software-register.ts --dry-run`
Expected: 78 lines printed, ending with `นำเข้าแล้ว 78 รายการ (คาดหวัง 78)`. Read through the `ข้าม`/คำเตือน lines — if any registration number fails to parse or any department warning looks wrong, fix the script before proceeding (do not run for real with unresolved warnings).

- [ ] **Step 3: Run for real**

Run: `DATABASE_URL="$(grep ^DATABASE_URL .env.local | cut -d= -f2-)" DIRECT_URL="$(grep ^DIRECT_URL .env.local | cut -d= -f2-)" npx tsx prisma/import-software-register.ts`
Expected: same 78-row output, no `--dry-run` prefix, rows now in the database

- [ ] **Step 4: Verify row count and no duplicate registration numbers**

Run:
```bash
DATABASE_URL="$(grep ^DATABASE_URL .env.local | cut -d= -f2-)" npx tsx -e "
import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const total = await p.softwareRegisterEntry.count();
const dupes = await p.\$queryRaw\`SELECT registration_no, COUNT(*) c FROM software_register_entries GROUP BY registration_no HAVING COUNT(*) > 1\`;
console.log('total:', total, 'dupes:', dupes);
await p.\$disconnect();
"
```
Expected: `total: 78 dupes: []`

- [ ] **Step 5: Commit**

```bash
git add prisma/import-software-register.ts
git commit -m "chore: import FM-IT-14 software ISO register data (78 entries)"
```

---

### Task 8: List page

**Files:**
- Create: `src/app/(main)/software/register/page.tsx`
- Create: `src/app/(main)/software/register/register-table.tsx`

**Interfaces:**
- Consumes: `prisma.softwareRegisterEntry.findMany` with `include: { departments: { include: { department: true } }, softwareLicense: true }`
- Produces: `RegisterRow` type (exported from `register-table.tsx`) — Task 9's form dialog and Task 10's print trigger both receive rows shaped like this from the page.

- [ ] **Step 1: Write the list page (server component)**

```typescript
// src/app/(main)/software/register/page.tsx
export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { RegisterTable } from "./register-table";
import type { RegisterRow } from "./register-table";

export default async function SoftwareRegisterPage() {
  const [entries, departments, licenses] = await Promise.all([
    prisma.softwareRegisterEntry.findMany({
      include: { departments: { include: { department: { select: { id: true, name: true } } } }, softwareLicense: { select: { id: true, softwareName: true, totalSeats: true, expiryDate: true } } },
      orderBy: { registrationNo: "asc" },
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.softwareLicense.findMany({ where: { deletedAt: null }, select: { id: true, softwareName: true }, orderBy: { softwareName: "asc" } }),
  ]);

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
    softwareLicenseId: e.softwareLicenseId,
    softwareLicenseName: e.softwareLicense?.softwareName ?? null,
    departmentIds: e.departments.map((d) => d.department.id),
    departmentNames: e.departments.map((d) => d.department.name),
  }));

  return (
    <div className="flex flex-col">
      <TopBar title="ทะเบียนซอฟต์แวร์ ISO 9001" subtitle={`ทั้งหมด ${rows.length} รายการ (FM-IT-14)`} />
      <RegisterTable rows={rows} departments={departments} licenses={licenses} />
    </div>
  );
}
```

- [ ] **Step 2: Write the client table with filters + URL-synced state**

```typescript
// src/app/(main)/software/register/register-table.tsx
"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { RegisterFormDialog } from "./register-form-dialog";
import { RegisterPrintButton } from "./register-print";

export type RegisterRow = {
  id: number;
  registrationNo: string;
  type: "internal" | "external";
  category: "APP" | "UTL" | "SYS";
  name: string;
  description: string | null;
  licenseType: string | null;
  installedDate: string | null;
  installedDateApprox: boolean;
  expiryDate: string | null;
  isPerpetual: boolean;
  priceNote: string | null;
  onPc: boolean;
  onCloud: boolean;
  onServer: boolean;
  status: "active" | "cancelled";
  cancelledAt: string | null;
  cancelledReason: string | null;
  notes: string | null;
  softwareLicenseId: number | null;
  softwareLicenseName: string | null;
  departmentIds: number[];
  departmentNames: string[];
};

export function RegisterTable({
  rows, departments, licenses,
}: {
  rows: RegisterRow[];
  departments: { id: number; name: string }[];
  licenses: { id: number; softwareName: string | null }[];
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [type, setType] = useState(params.get("type") ?? "");
  const [status, setStatus] = useState(params.get("status") ?? "");

  function updateParams(next: { q?: string; type?: string; status?: string }) {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v); else p.delete(k);
    }
    router.replace(`?${p.toString()}`, { scroll: false });
  }

  const filtered = useMemo(() => rows.filter((r) => {
    if (type && r.type !== type) return false;
    if (status && r.status !== status) return false;
    if (q && !`${r.registrationNo} ${r.name}`.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  }), [rows, q, type, status]);

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="w-64"
          placeholder="ค้นหาชื่อโปรแกรม/เลขทะเบียน…"
          value={q}
          onChange={(e) => { setQ(e.target.value); updateParams({ q: e.target.value }); }}
        />
        <Select value={type} onChange={(e) => { setType(e.target.value); updateParams({ type: e.target.value }); }}>
          <option value="">ทุกประเภท</option>
          <option value="internal">ภายใน</option>
          <option value="external">ภายนอก</option>
        </Select>
        <Select value={status} onChange={(e) => { setStatus(e.target.value); updateParams({ status: e.target.value }); }}>
          <option value="">ทุกสถานะ</option>
          <option value="active">ใช้งานอยู่</option>
          <option value="cancelled">ยกเลิกใช้งาน</option>
        </Select>
        <div className="ml-auto flex gap-2">
          <RegisterPrintButton rows={filtered} />
          <RegisterFormDialog departments={departments} licenses={licenses} trigger="add" />
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">เลขทะเบียน</th>
              <th className="px-3 py-2 font-medium">ชื่อโปรแกรม</th>
              <th className="px-3 py-2 font-medium">ประเภท</th>
              <th className="px-3 py-2 font-medium">สถานะ</th>
              <th className="px-3 py-2 font-medium">แผนกที่ใช้</th>
              <th className="px-3 py-2 font-medium tabular-nums">วันหมดอายุ</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id} className="border-t hover:bg-muted/30">
                <td className="px-3 py-2 font-mono text-xs">
                  <RegisterFormDialog departments={departments} licenses={licenses} init={r} trigger="edit"
                    triggerContent={<button className="hover:underline">{r.registrationNo}</button>} />
                </td>
                <td className="max-w-xs truncate px-3 py-2">{r.name}</td>
                <td className="px-3 py-2">{r.type === "internal" ? "ภายใน" : "ภายนอก"} · {r.category}</td>
                <td className="px-3 py-2">
                  <Badge variant={r.status === "active" ? "default" : "secondary"}>
                    {r.status === "active" ? "ใช้งานอยู่" : "ยกเลิกใช้งาน"}
                  </Badge>
                </td>
                <td className="px-3 py-2">{r.departmentNames.length || "—"}</td>
                <td className="px-3 py-2 tabular-nums">
                  {r.isPerpetual ? "ตลอดชีพ" : r.expiryDate ? new Date(r.expiryDate).toLocaleDateString("th-TH") : "—"}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">ไม่พบรายการที่ตรงกับตัวกรอง</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: errors only about `register-form-dialog`/`register-print` not existing yet (created in Tasks 9-10) — no errors in `register-table.tsx`/`page.tsx` itself beyond those two missing imports

- [ ] **Step 3: Commit**

```bash
git add "src/app/(main)/software/register/page.tsx" "src/app/(main)/software/register/register-table.tsx"
git commit -m "feat: add software register list page"
```

---

### Task 9: Create/edit form dialog

**Files:**
- Create: `src/app/(main)/software/register/register-form-dialog.tsx`

**Interfaces:**
- Consumes: `createSoftwareRegisterEntry`, `updateSoftwareRegisterEntry`, `cancelSoftwareRegisterEntry`, `reactivateSoftwareRegisterEntry` from `@/lib/actions/software-register` (Task 4); `RegisterRow` type from `./register-table` (Task 8)
- Produces: `RegisterFormDialog` component used by Task 8's table (`trigger`, `init`, `departments`, `licenses`, optional `triggerContent` props as used in Task 8, Step 1)

- [ ] **Step 1: Write the dialog**

```typescript
// src/app/(main)/software/register/register-form-dialog.tsx
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { createSoftwareRegisterEntry, updateSoftwareRegisterEntry, cancelSoftwareRegisterEntry, reactivateSoftwareRegisterEntry, type SoftwareRegisterInput } from "@/lib/actions/software-register";
import type { RegisterRow } from "./register-table";

const EMPTY: SoftwareRegisterInput & { installedDate: string; expiryDate: string } = {
  type: "external", category: "APP", name: "", description: "", licenseType: "",
  installedDate: "", installedDateApprox: false, expiryDate: "", isPerpetual: false,
  priceNote: "", onPc: false, onCloud: false, onServer: false, softwareLicenseId: null,
  notes: "", departmentIds: [],
};

export function RegisterFormDialog({
  init, departments, licenses, trigger, triggerContent,
}: {
  init?: RegisterRow;
  departments: { id: number; name: string }[];
  licenses: { id: number; softwareName: string | null }[];
  trigger: "add" | "edit";
  triggerContent?: React.ReactNode;
}) {
  const router = useRouter();
  const editing = !!init?.id;
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [f, setF] = useState(() => init ? {
    type: init.type, category: init.category, name: init.name, description: init.description ?? "",
    licenseType: init.licenseType ?? "", installedDate: init.installedDate?.slice(0, 10) ?? "",
    installedDateApprox: init.installedDateApprox, expiryDate: init.expiryDate?.slice(0, 10) ?? "",
    isPerpetual: init.isPerpetual, priceNote: init.priceNote ?? "", onPc: init.onPc, onCloud: init.onCloud,
    onServer: init.onServer, softwareLicenseId: init.softwareLicenseId, notes: init.notes ?? "",
    departmentIds: init.departmentIds,
  } : EMPTY);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelDate, setCancelDate] = useState(new Date().toISOString().slice(0, 10));
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));

  function toggleDept(id: number) {
    setF((s) => ({
      ...s,
      departmentIds: s.departmentIds.includes(id) ? s.departmentIds.filter((x) => x !== id) : [...s.departmentIds, id],
    }));
  }

  function submit() {
    if (!f.name.trim()) { toast.error("กรุณาระบุชื่อโปรแกรม"); return; }
    start(async () => {
      const res = editing
        ? await updateSoftwareRegisterEntry(init!.id, f)
        : await createSoftwareRegisterEntry(f);
      if (!res.ok) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(editing ? "แก้ไขทะเบียนแล้ว" : "เพิ่มทะเบียนแล้ว");
      setOpen(false);
      router.refresh();
    });
  }

  function submitCancel() {
    if (!cancelReason.trim()) { toast.error("กรุณาระบุเหตุผล"); return; }
    start(async () => {
      const res = await cancelSoftwareRegisterEntry(init!.id, cancelReason, cancelDate);
      if (!res.ok) { toast.error(res.error ?? "ยกเลิกไม่สำเร็จ"); return; }
      toast.success("ยกเลิกใช้งานแล้ว");
      setOpen(false);
      router.refresh();
    });
  }

  function submitReactivate() {
    start(async () => {
      const res = await reactivateSoftwareRegisterEntry(init!.id);
      if (!res.ok) { toast.error(res.error ?? "เปิดใช้งานไม่สำเร็จ"); return; }
      toast.success("เปิดใช้งานอีกครั้งแล้ว");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant={trigger === "add" ? "default" : "ghost"} size={trigger === "add" ? "default" : "icon"} onClick={() => setOpen(true)}>
        {triggerContent ?? (trigger === "add" ? <><Plus className="mr-1 h-4 w-4" />เพิ่มรายการ</> : <Pencil className="h-4 w-4" />)}
      </Button>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? `แก้ไข ${init!.registrationNo}` : "เพิ่มรายการทะเบียนซอฟต์แวร์"}</DialogTitle>
        </DialogHeader>

        <div className="grid gap-4">
          {!editing && (
            <div className="rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              เลขทะเบียนจะออกให้อัตโนมัติเมื่อกดบันทึก ({f.type === "internal" ? "INT" : "EXT"}-{f.category}-{new Date().getFullYear() + 543}-xxxx)
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="reg-type">ประเภท</Label>
              <Select id="reg-type" value={f.type} onChange={(e) => set("type", e.target.value as typeof f.type)} disabled={editing}>
                <option value="internal">ภายใน (พัฒนาเอง)</option>
                <option value="external">ภายนอก</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="reg-category">หมวด</Label>
              <Select id="reg-category" value={f.category} onChange={(e) => set("category", e.target.value as typeof f.category)} disabled={editing}>
                <option value="APP">Application</option>
                <option value="UTL">Utility</option>
                <option value="SYS">System</option>
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="reg-name">ชื่อโปรแกรม</Label>
            <Input id="reg-name" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="เช่น Microsoft 365" />
          </div>

          <div>
            <Label htmlFor="reg-desc">รายละเอียดการใช้งาน</Label>
            <Textarea id="reg-desc" value={f.description ?? ""} onChange={(e) => set("description", e.target.value)} rows={2} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="reg-license-type">ประเภทสิทธิ์การใช้งาน</Label>
              <Input id="reg-license-type" value={f.licenseType ?? ""} onChange={(e) => set("licenseType", e.target.value)} placeholder="เช่น Free / License Year / ตลอดชีพ" />
            </div>
            <div>
              <Label htmlFor="reg-price">ราคาค่าบริการ</Label>
              <Input id="reg-price" value={f.priceNote ?? ""} onChange={(e) => set("priceNote", e.target.value)} placeholder="เช่น 90,000 บาท/ปี" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="reg-installed">วันที่ติดตั้ง</Label>
              <DatePicker id="reg-installed" value={f.installedDate} onChange={(v) => set("installedDate", v)} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="reg-expiry">วันหมดอายุ</Label>
              <DatePicker id="reg-expiry" value={f.expiryDate} onChange={(v) => set("expiryDate", v)} disabled={f.isPerpetual} />
              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={f.isPerpetual} onChange={(e) => set("isPerpetual", e.target.checked)} />
                ตลอดชีพ / ไม่มีวันหมดอายุ
              </label>
            </div>
          </div>

          <div>
            <Label>ใช้งานบน</Label>
            <div className="flex gap-4 pt-1">
              {(["onPc", "onCloud", "onServer"] as const).map((k) => (
                <label key={k} className="flex cursor-pointer items-center gap-1.5 text-sm">
                  <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={f[k]} onChange={(e) => set(k, e.target.checked)} />
                  {k === "onPc" ? "PC" : k === "onCloud" ? "Cloud" : "Server"}
                </label>
              ))}
            </div>
          </div>

          <div>
            <Label htmlFor="reg-license-link">ผูกกับ License ที่มีอยู่ (ถ้ามี)</Label>
            <Select id="reg-license-link" value={f.softwareLicenseId ?? ""} onChange={(e) => set("softwareLicenseId", e.target.value ? Number(e.target.value) : null)}>
              <option value="">— ไม่ผูก —</option>
              {licenses.map((l) => <option key={l.id} value={l.id}>{l.softwareName}</option>)}
            </Select>
          </div>

          <div>
            <Label>แผนกที่ใช้งาน</Label>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg border p-2">
              {departments.map((d) => {
                const checked = f.departmentIds.includes(d.id);
                return (
                  <label key={d.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs hover:bg-muted/50">
                    <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={checked} onChange={() => toggleDept(d.id)} />
                    {d.name}
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <Label htmlFor="reg-notes">หมายเหตุ</Label>
            <Textarea id="reg-notes" value={f.notes ?? ""} onChange={(e) => set("notes", e.target.value)} rows={2} />
          </div>

          {editing && init!.status === "active" && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
              <Label className="text-destructive">ยกเลิกใช้งาน</Label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <DatePicker value={cancelDate} onChange={setCancelDate} />
                <Input placeholder="เหตุผลที่ยกเลิก…" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
              </div>
              <Button variant="destructive" size="sm" className="mt-2" disabled={pending} onClick={submitCancel}>
                ยืนยันยกเลิกใช้งาน
              </Button>
            </div>
          )}
          {editing && init!.status === "cancelled" && (
            <div className="rounded-lg border p-3 text-sm text-muted-foreground">
              ยกเลิกใช้งานเมื่อ {init!.cancelledAt ? new Date(init!.cancelledAt).toLocaleDateString("th-TH") : "-"} — {init!.cancelledReason}
              <Button variant="outline" size="sm" className="mt-2 block" disabled={pending} onClick={submitReactivate}>
                เปิดใช้งานอีกครั้ง
              </Button>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>ยกเลิก</Button>
          <Button disabled={pending} onClick={submit}>{pending ? "กำลังบันทึก…" : "บันทึก"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors in `register-form-dialog.tsx` (errors about `register-print` still missing are expected until Task 10)

- [ ] **Step 3: Commit**

```bash
git add "src/app/(main)/software/register/register-form-dialog.tsx"
git commit -m "feat: add software register create/edit/cancel form dialog"
```

---

### Task 10: Print page (PDF)

**Files:**
- Create: `src/app/(main)/software/register/register-print.tsx`

**⚠️ Correction (found during Task 10 pre-dispatch verification, before this brief was ever handed to an implementer):** the original draft of this task invented an API that doesn't exist in this codebase — there is no exported `FormDocument` component, and `pdf()` isn't meant to be called directly from feature code. The **real, already-established pattern** (confirmed by reading `src/lib/export/form-document.tsx:242-244` and an existing consumer, `src/app/(main)/loans/[loanNo]/print/page.tsx`) is: build a `FormSpec`, then call the exported async helper **`generateFormPdf(spec): Promise<Blob>`** — do not call `pdf()`/`FormDocument` yourself. `printPdfBlob` (from `@/lib/export/csv`) is correct as originally planned. Both are dynamically `import()`-ed at call time in the codebase's own usage (`document-preview.tsx:39,64`), not imported at module top level — this keeps the heavy `@react-pdf/renderer` bundle out of the initial page load. Follow that same dynamic-import convention here.

**Interfaces:**
- Consumes: `FormSpec`, `FormTableRow` types from `@/lib/export/form-document`; `generateFormPdf` (dynamically imported) from `@/lib/export/form-document`; `printPdfBlob` (dynamically imported) from `@/lib/export/csv`; `RegisterRow` from `./register-table`
- Produces: `RegisterPrintButton` component used by Task 8's table (`rows` prop) — this contract is unchanged from what Task 8 already shipped and expects

- [ ] **Step 1: Write the print trigger + PDF builder**

```typescript
// src/app/(main)/software/register/register-print.tsx
"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FormSpec, FormTableRow } from "@/lib/export/form-document";
import type { RegisterRow } from "./register-table";

function buildSpec(rows: RegisterRow[]): FormSpec {
  const tableRows: FormTableRow[] = rows.map((r) => ({
    registrationNo: r.registrationNo,
    name: r.name,
    licenseType: r.licenseType ?? "-",
    expiry: r.isPerpetual ? "ตลอดชีพ" : r.expiryDate ? new Date(r.expiryDate).toLocaleDateString("th-TH") : "-",
    departments: r.departmentNames.join(", ") || "-",
    status: r.status === "active" ? "ใช้งานอยู่" : "ยกเลิกใช้งาน",
  }));

  return {
    org: "บริษัท เซเมด จำกัด",
    subOrg: "SEMed Living Care",
    title: "ทะเบียนซอฟต์แวร์",
    formCode: "FM-IT-14",
    date: new Date().toLocaleDateString("th-TH"),
    logo: true,
    sections: [
      {
        type: "table",
        heading: `รายการทั้งหมด ${rows.length} รายการ`,
        columns: [
          { key: "registrationNo", label: "เลขทะเบียน", width: 90 },
          { key: "name", label: "ชื่อโปรแกรม", width: 140 },
          { key: "licenseType", label: "ประเภทสิทธิ์", width: 80 },
          { key: "expiry", label: "วันหมดอายุ", width: 70, align: "center" },
          { key: "departments", label: "แผนกที่ใช้งาน" },
          { key: "status", label: "สถานะ", width: 70, align: "center" },
        ],
        rows: tableRows,
      },
    ],
    signatures: [
      { role: "ผู้จัดทำ", nameValue: "" },
      { role: "ผู้อนุมัติ", nameValue: "" },
    ],
  };
}

export function RegisterPrintButton({ rows }: { rows: RegisterRow[] }) {
  const [busy, setBusy] = useState(false);

  async function handlePrint() {
    setBusy(true);
    try {
      const spec = buildSpec(rows);
      const { generateFormPdf } = await import("@/lib/export/form-document");
      const { printPdfBlob } = await import("@/lib/export/csv");
      const blob = await generateFormPdf(spec);
      printPdfBlob(blob);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="outline" disabled={busy || rows.length === 0} onClick={handlePrint}>
      <Printer className="mr-1 h-4 w-4" />
      {busy ? "กำลังสร้าง…" : "พิมพ์ทะเบียน"}
    </Button>
  );
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors — `generateFormPdf`/`printPdfBlob`/`FormSpec`/`FormTableRow` are confirmed-real exports (re-verified directly against `src/lib/export/form-document.tsx` and `src/lib/export/csv.ts` before this task was dispatched), so this should type-check clean on the first try

- [ ] **Step 3: Manual check in the browser**

Run: `npm run dev`, sign in, navigate to `/software/register`, click "พิมพ์ทะเบียน"
Expected: a PDF opens in a new tab/print dialog showing the table of imported entries with the FM-IT-14 header and two blank signature lines

- [ ] **Step 4: Commit**

```bash
git add "src/app/(main)/software/register/register-print.tsx"
git commit -m "feat: add printable software ISO register form"
```

---

### Task 11: End-to-end manual verification

**Files:** none (verification only)

- [ ] **Step 1: Full test suite**

Run: `npm test`
Expected: all tests pass, including the new `software-register-no.test.ts` and `department-map.test.ts`

- [ ] **Step 2: Manual walkthrough**

Run: `npm run dev`, then in the browser:
1. Go to `/software/register` — confirm 78 imported rows show, filters work, URL updates with `?q=`/`?type=`/`?status=`
2. Click "เพิ่มรายการ" — fill a test entry (type=internal, category=APP), check 2 departments, save — confirm it appears with a fresh `INT-APP-<current BE year>-0003`-style number (สังเกตว่าไม่ชนกับเลขที่ import ไปแล้ว)
3. Edit that entry, click "ยืนยันยกเลิกใช้งาน" without a reason — confirm it's blocked; fill a reason — confirm status flips to "ยกเลิกใช้งาน"
4. Click "เปิดใช้งานอีกครั้ง" — confirm status flips back to "ใช้งานอยู่"
5. Go to `/alerts` (or wherever the alert board lives) — confirm no crash; if a register entry has `expiryDate` within 90 days, confirm it shows under the new "ทะเบียนซอฟต์แวร์ ISO ใกล้หมดอายุ" section
6. Click "พิมพ์ทะเบียน" from the list page — confirm the PDF renders

- [ ] **Step 3: Delete the test entry created in Step 2** (via a direct DB query, since there's deliberately no delete button in the UI)

Run:
```bash
DATABASE_URL="$(grep ^DATABASE_URL .env.local | cut -d= -f2-)" npx tsx -e "
import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
await p.softwareRegisterEntry.deleteMany({ where: { name: { startsWith: 'ทดสอบ' } } });
await p.\$disconnect();
"
```
(Adjust the `where` to match whatever test name was used in Step 2.)

---

## Self-Review Notes

- **Spec coverage:** §3 Data Model → Task 1. §4 Numbering → Task 2 + Task 4. §5 Link to SoftwareLicense → Task 1 (`softwareLicenseId`) + Task 9 (dropdown). §6 Permission → Task 4 (`requireCap("software:write")`, reusing the existing capability rather than the spec's literal `requireStaff()` wording — same access level, matches the codebase's actual RBAC mechanism found in `src/lib/actions/_session.ts`). §7 Audit → Task 4. §8 Expiry alerts → Task 5 (corrected from the spec's `AlertNotification` mention to the real registry-based pipeline). §9 Import → Task 3 + Task 7. §10 UI → Tasks 8-10. §11/§12 Error handling/testing → covered across Tasks 2-7 tests + Task 11 manual walkthrough.
- **Placeholder scan:** none found — every step has runnable code or an exact command with expected output.
- **Type consistency:** `SoftwareRegisterInput` (Task 4) is consumed as-is by `register-form-dialog.tsx` (Task 9); `RegisterRow` (Task 8) is consumed as-is by Task 9 and Task 10; `mapExcelDeptCode`/`EXCEL_DEPT_CODES` (Task 3) are consumed as-is by Task 7; `nextSoftwareRegisterNo`/`parseSoftwareRegisterRunning` (Task 2) are consumed as-is by Task 4 and Task 7 — names and signatures match across every producing/consuming task.
- **Open verification point:** Task 10's exact `form-document.tsx` export names (`FormDocument` component name, `pdf`/`printPdfBlob` re-export paths) were inferred from a partial read of that file during planning — Step 2 of Task 10 explicitly calls out to double-check these against the real file before considering the task done, since a wrong import name is the most likely first error there.
