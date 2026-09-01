# Microsoft 365 Graph Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เชื่อมระบบเข้ากับ Microsoft 365 ผ่าน Graph API เพื่อ (1) ดึงสถานะ license กลับมาแทน dropdown กรอกมือ และ (2) สร้างบัญชี M365 ให้อัตโนมัติเมื่อใบขอสิทธิ์อนุมัติครบ

**Architecture:** REST client เปล่า ๆ (fetch + client-credentials flow, ไม่ใช้ SDK) ตามแบบ `src/lib/gemini.ts` · ตรรกะบริสุทธิ์แยกออกจาก IO เพื่อเขียน unit test ได้โดยไม่แตะ Graph จริง · auto-provisioning เกาะกับ `applyStepDecision()` ที่สร้าง `Employee` + เช็คลิสต์งาน IT ให้อยู่แล้ว โดยเรียก Graph **นอก** transaction เสมอ

**Tech Stack:** Next.js 16 (App Router) · TypeScript · Prisma + Supabase PostgreSQL · Microsoft Graph v1.0 REST · node:test (test runner)

## Global Constraints

- **DB เป็น production ตัวเดียว** — เขียน `migration.sql` เองด้วยมือแล้วรัน `npx prisma migrate deploy` เท่านั้น **ห้าม** `prisma migrate dev` / `db push`
- **ห้ามเรียก Graph (หรือ HTTP ภายนอกใด ๆ) ข้างใน `prisma.$transaction`** — ถือ transaction ค้างระหว่างรอเน็ต
- **ห้ามเก็บรหัสผ่านลง DB ทุกกรณี** — `AccessRequestAccount.passwordEnc` ต้องเป็น `null` เสมอสำหรับงานนี้
- ไฟล์ที่มี `"use server"` — ทุก `export` ต้องมี guard (`requireAuth`/`requireCap`/`requireAdmin`/`requireStaff`) ไม่งั้น `ui-conventions.test.ts` จะ fail (export = RPC endpoint ที่เบราว์เซอร์เรียกตรงได้)
- ข้อความ UI ทั้งหมดเป็นภาษาไทย
- สีในคอมโพเนนต์ต้องใช้ token ของธีม (`text-primary`, `border-border`, ...) ห้ามใช้ Tailwind palette ตายตัว (`text-blue-500`) — `ui-conventions.test.ts` ตรวจอยู่
- Env ใหม่ 3 ตัว: `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` — ทุกจุดที่ใช้ต้องทำงานได้แบบ no-op เงียบ ๆ เมื่อยังไม่ได้ตั้งค่า (ระบบต้องไม่พังสำหรับคนที่ยังไม่เปิดใช้ฟีเจอร์นี้)

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| `src/lib/m365-plan.ts` (ใหม่) | ตรรกะบริสุทธิ์: SKU→plan mapping, จับคู่อีเมล, สร้าง unmatched/orphan list, username collision suffix, สุ่มรหัสผ่าน — ไม่มี Prisma/fetch |
| `src/lib/m365-plan.test.ts` (ใหม่) | unit test ของไฟล์ข้างบน |
| `src/lib/microsoft-graph.ts` (ใหม่) | REST client ล้วน: token, list users/SKUs, create user, assign license, reset password |
| `src/lib/m365-sync.ts` (ใหม่) | ประสาน Graph + Prisma: `syncM365Licenses()` |
| `src/lib/m365-provision.ts` (ใหม่) | ประสาน Graph + Prisma สำหรับ auto-provisioning จากใบขอสิทธิ์ |
| `src/lib/actions/m365.ts` (ใหม่) | server actions ของหน้า settings + ปุ่มในหน้าใบคำขอ |
| `src/app/(main)/settings/m365-sync/` (ใหม่) | หน้าตั้งค่า mapping + ลิสต์ unmatched/orphan |
| `prisma/schema.prisma` + migration ใหม่ | 3 ฟิลด์ใน `Employee` |
| `src/lib/access-request-create.ts` | แก้บั๊ก variant ของฟอร์มสาธารณะ |
| `src/lib/access-request-decide.ts` | hook auto-provisioning หลัง transaction commit |
| `src/app/(main)/access-requests/[id]/provisioning-panel.tsx` | ปุ่มผูก license + ออกรหัสผ่าน |
| `src/lib/alerts/registry.ts`, `src/lib/alerts.ts`, `src/components/alerts/alerts-board.tsx`, `src/app/(main)/alerts/page.tsx` | หมวด alert ใหม่ `m365OrphanLicense` (4 จุด) |
| `src/app/api/cron/notify/route.ts` | เรียก sync รายวัน (ไม่สร้าง cron ใหม่) |

---

### Task 1: แก้บั๊กฟอร์มสาธารณะติ๊ก M365 แล้วส่งไม่ผ่าน

บั๊กนี้มีอยู่แล้ววันนี้และไม่เกี่ยวกับ Graph — แก้ก่อนเป็นอันดับแรกเพราะเป็นของที่พังอยู่จริง และงานที่เหลือทั้งหมดพึ่งพาว่าใบจากฟอร์มสาธารณะยื่นเข้ามาได้

**Files:**
- Modify: `src/lib/access-request-create.ts:109-116`
- Test: `src/lib/access-request-create.test.ts` (ใหม่)

**Interfaces:**
- Consumes: ไม่มี (งานแรก)
- Produces: `resolveSystemVariants(systems, chosen, source)` — export จาก `src/lib/access-request-create.ts`
  - `systems: { id: number; nameTh: string; variants: { code: string; label: string }[] }[]`
  - `chosen: Record<number, string> | undefined`
  - `source: "internal" | "public"`
  - คืน `{ ok: true; variantBySystemId: Map<number, string> } | { ok: false; error: string }`

- [ ] **Step 1: เขียนเทสต์ที่ต้อง fail ก่อน**

สร้าง `src/lib/access-request-create.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveSystemVariants } from "./access-request-create";

const M365 = { id: 7, nameTh: "Microsoft 365", variants: [{ code: "basic", label: "Basic" }, { code: "standard", label: "Standard" }] };
const NAS = { id: 9, nameTh: "NAS", variants: [] };

test("public: ระบบมี variant แต่ไม่ได้เลือกมา → ผ่าน และ variantLabel เป็น null (ฟอร์มสาธารณะไม่มีช่องให้เลือก)", () => {
  const r = resolveSystemVariants([M365], undefined, "public");
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.variantBySystemId.has(7), false);
});

test("internal: ระบบมี variant แต่ไม่ได้เลือกมา → ยังต้องคืน error เหมือนเดิม", () => {
  const r = resolveSystemVariants([M365], undefined, "internal");
  assert.equal(r.ok, false);
  if (r.ok) return;
  assert.match(r.error, /Microsoft 365/);
});

test("เลือก variant มาถูกต้อง → เก็บ label ไม่ใช่ code (ทั้ง public และ internal)", () => {
  for (const source of ["public", "internal"] as const) {
    const r = resolveSystemVariants([M365], { 7: "standard" }, source);
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.variantBySystemId.get(7), "Standard");
  }
});

test("public: เลือก variant มาแต่เป็นรหัสที่ไม่มีอยู่จริง → คืน error (กันค่าปลอมจาก client)", () => {
  const r = resolveSystemVariants([M365], { 7: "enterprise" }, "public");
  assert.equal(r.ok, false);
});

test("ระบบที่ไม่มี variant เลย → ข้ามไป ไม่บังคับอะไร", () => {
  const r = resolveSystemVariants([NAS], undefined, "internal");
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.variantBySystemId.size, 0);
});
```

- [ ] **Step 2: รันเทสต์ให้เห็นว่า fail**

Run: `npx tsx --test src/lib/access-request-create.test.ts`
Expected: FAIL — `resolveSystemVariants is not a function` (ยังไม่มี export นี้)

- [ ] **Step 3: แยกตรรกะออกมาเป็นฟังก์ชัน export**

ใน `src/lib/access-request-create.ts` เพิ่มฟังก์ชันนี้ก่อน `createAccessRequestCore` (ไฟล์นี้ไม่ใช่ `"use server"` จึง export ได้อย่างปลอดภัย):

```ts
export type SystemVariantInput = {
  id: number;
  nameTh: string;
  variants: { code: string; label: string }[];
};

/**
 * เลือก variant ของแต่ละระบบ (เช่น M365 → Basic/Standard)
 *
 * ฟอร์มสาธารณะ (`source="public"`) **ไม่มีช่องให้เลือก variant** — ผู้ขอไม่รู้อยู่แล้วว่าตัวเองควรได้
 * Basic หรือ Standard เพราะเป็นเรื่องงบประมาณที่ IT ตัดสิน เดิมบังคับทุก source ทำให้พนักงานที่ติ๊ก
 * M365 ในฟอร์มสาธารณะส่งใบไม่ผ่านเลย (เจอ error ที่หน้าจอไม่มีช่องให้แก้) — ปล่อยเป็น null ไว้ก่อน
 * แล้ว IT มาเลือกทีหลังตอน provisioning ส่วนฟอร์มภายในยังบังคับเหมือนเดิม (IT รู้อยู่แล้วตอนกรอก)
 *
 * ค่า variant ที่ส่งมาแต่ไม่มีอยู่จริงถือเป็น error เสมอทั้งสอง source — กันค่าปลอมจาก client
 */
export function resolveSystemVariants(
  systems: SystemVariantInput[],
  chosen: Record<number, string> | undefined,
  source: "internal" | "public",
): { ok: true; variantBySystemId: Map<number, string> } | { ok: false; error: string } {
  const variantBySystemId = new Map<number, string>();
  for (const s of systems) {
    if (s.variants.length === 0) continue;
    const chosenCode = chosen?.[s.id];
    if (chosenCode == null || chosenCode === "") {
      if (source === "public") continue;
      return { ok: false, error: `กรุณาเลือกตัวเลือกย่อยของ "${s.nameTh}" ด้วย` };
    }
    const variant = s.variants.find((v) => v.code === chosenCode);
    if (!variant) return { ok: false, error: `กรุณาเลือกตัวเลือกย่อยของ "${s.nameTh}" ด้วย` };
    variantBySystemId.set(s.id, variant.label);
  }
  return { ok: true, variantBySystemId };
}
```

- [ ] **Step 4: เรียกใช้ฟังก์ชันใหม่แทนโค้ดเดิม**

ใน `createAccessRequestCore` แทนที่บล็อกเดิม (บรรทัด ~109-116):

```ts
  // ระบบที่มีตัวเลือกย่อย (เช่น M365 → Basic/Standard) บังคับต้องเลือก variant มาด้วยเสมอ
  const variantBySystemId = new Map<number, string>();
  for (const s of systems) {
    if (s.variants.length === 0) continue;
    const chosenCode = input.systemVariants?.[s.id];
    const variant = s.variants.find((v) => v.code === chosenCode);
    if (!variant) return { ok: false, error: `กรุณาเลือกตัวเลือกย่อยของ "${s.nameTh}" ด้วย` };
    variantBySystemId.set(s.id, variant.label);
  }
```

ด้วย:

```ts
  const variantResult = resolveSystemVariants(systems, input.systemVariants, ctx.source);
  if (!variantResult.ok) return { ok: false, error: variantResult.error };
  const variantBySystemId = variantResult.variantBySystemId;
```

- [ ] **Step 5: รันเทสต์ให้ผ่าน**

Run: `npx tsx --test src/lib/access-request-create.test.ts`
Expected: PASS ทั้ง 5 เทสต์

- [ ] **Step 6: ยืนยันว่าไม่พังของเดิม**

Run: `npx tsc --noEmit`
Expected: ไม่มี output (สะอาด)

Run: `npm test 2>&1 | grep -E "^# (tests|pass|fail)"`
Expected: จำนวน fail ต้องไม่เพิ่มจาก baseline (baseline ปัจจุบัน = 5 ตัวที่ fail อยู่แล้วและไม่เกี่ยวกับงานนี้: `restoreAssetSnapshot`, `asset-prefill`, `report-stat-card` cursor, `asset-components.ts` guard, palette 2 ไฟล์)

- [ ] **Step 7: Commit**

```bash
git add src/lib/access-request-create.ts src/lib/access-request-create.test.ts
git commit -m "fix: public access request form fails when Microsoft 365 is ticked

createAccessRequestCore required a variant for any system that has
variants, but the public form has no variant picker and never sends
one. Employees ticking M365 hit an error they could not resolve.

Variants are now optional for source=public and stay required for
source=internal, where IT does have the picker."
```

---

### Task 2: ตรรกะบริสุทธิ์ของ M365 (mapping · จับคู่ · สุ่มรหัสผ่าน)

ทุกอย่างในไฟล์นี้ต้องทดสอบได้โดยไม่ต้องมี Graph หรือ DB — ตัวประสานจริงอยู่ใน Task 4/6

**Files:**
- Create: `src/lib/m365-plan.ts`
- Test: `src/lib/m365-plan.test.ts`

**Interfaces:**
- Consumes: ไม่มี
- Produces (ทั้งหมด export จาก `src/lib/m365-plan.ts`):
  - `M365_SKU_MAPPING_KEY: string` = `"m365_sku_mapping"`
  - `M365_LAST_SYNC_KEY: string` = `"m365_last_sync_at"`
  - `type M365PlanValue = "basic" | "standard" | "ignore"`
  - `type SkuMapping = Record<string, M365PlanValue>`
  - `parseSkuMapping(raw: string | null): SkuMapping`
  - `type GraphUserLike = { id: string; mail: string | null; userPrincipalName: string; accountEnabled: boolean; assignedLicenses: { skuId: string }[] }`
  - `resolvePlanFromLicenses(licenses: { skuId: string }[], mapping: SkuMapping): "basic" | "standard" | null`
  - `graphUserEmail(u: GraphUserLike): string | null`
  - `type EmployeeLike = { id: number; email: string | null; isActive: boolean; m365Plan: string | null; m365PlanManualOverride: boolean; fullName: string }`
  - `matchEmployees(employees, graphUsers, mapping)` → `{ updates: { employeeId: number; plan: "basic"|"standard"|null; mail: string }[]; unmatched: { mail: string; plan: "basic"|"standard" }[] }`
  - `findOrphanLicenses(employees: EmployeeLike[]): { employeeId: number; fullName: string; plan: string }[]`
  - `nextUsernameCandidate(base: string, attempt: number): string`
  - `generateTempPassword(): string`

- [ ] **Step 1: เขียนเทสต์ที่ต้อง fail ก่อน**

สร้าง `src/lib/m365-plan.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseSkuMapping, resolvePlanFromLicenses, graphUserEmail, matchEmployees,
  findOrphanLicenses, nextUsernameCandidate, generateTempPassword,
  type SkuMapping, type GraphUserLike, type EmployeeLike,
} from "./m365-plan";

const MAPPING: SkuMapping = { "sku-basic": "basic", "sku-std": "standard", "sku-visio": "ignore" };

const gUser = (over: Partial<GraphUserLike> = {}): GraphUserLike => ({
  id: "g1", mail: "somchai@semed.co.th", userPrincipalName: "somchai@semed.co.th",
  accountEnabled: true, assignedLicenses: [{ skuId: "sku-basic" }], ...over,
});
const emp = (over: Partial<EmployeeLike> = {}): EmployeeLike => ({
  id: 1, email: "somchai@semed.co.th", isActive: true, m365Plan: null,
  m365PlanManualOverride: false, fullName: "สมชาย ใจดี", ...over,
});

test("parseSkuMapping: ค่าว่าง/พังต้องคืน object เปล่า ไม่ throw", () => {
  assert.deepEqual(parseSkuMapping(null), {});
  assert.deepEqual(parseSkuMapping(""), {});
  assert.deepEqual(parseSkuMapping("{ไม่ใช่ json"), {});
});

test("parseSkuMapping: ทิ้งค่าที่ไม่ใช่ basic/standard/ignore", () => {
  assert.deepEqual(parseSkuMapping('{"a":"basic","b":"enterprise"}'), { a: "basic" });
});

test("resolvePlanFromLicenses: standard ชนะ basic เสมอเมื่อมีทั้งคู่ (แพงกว่า = ของจริงที่จ่ายอยู่)", () => {
  assert.equal(resolvePlanFromLicenses([{ skuId: "sku-basic" }, { skuId: "sku-std" }], MAPPING), "standard");
});

test("resolvePlanFromLicenses: ไม่มี license ที่ map ไว้เลย → null", () => {
  assert.equal(resolvePlanFromLicenses([{ skuId: "sku-visio" }], MAPPING), null);
  assert.equal(resolvePlanFromLicenses([], MAPPING), null);
  assert.equal(resolvePlanFromLicenses([{ skuId: "ไม่รู้จัก" }], MAPPING), null);
});

test("graphUserEmail: ใช้ mail ก่อน ถ้าว่างค่อย fallback userPrincipalName", () => {
  assert.equal(graphUserEmail(gUser()), "somchai@semed.co.th");
  assert.equal(graphUserEmail(gUser({ mail: null, userPrincipalName: "A@Semed.CO.TH" })), "a@semed.co.th");
});

test("matchEmployees: จับคู่แบบไม่สนตัวพิมพ์ใหญ่เล็ก", () => {
  const r = matchEmployees([emp({ email: "SomChai@Semed.co.th" })], [gUser()], MAPPING);
  assert.equal(r.updates.length, 1);
  assert.equal(r.updates[0].plan, "basic");
  assert.equal(r.unmatched.length, 0);
});

test("matchEmployees: ข้ามคนที่ manualOverride=true (IT แก้มือไว้ ห้าม sync ทับ)", () => {
  const r = matchEmployees([emp({ m365PlanManualOverride: true })], [gUser()], MAPPING);
  assert.equal(r.updates.length, 0);
});

test("matchEmployees: พนักงานไม่มีอีเมล → ไม่จับคู่ ไม่ crash", () => {
  const r = matchEmployees([emp({ email: null })], [gUser()], MAPPING);
  assert.equal(r.updates.length, 0);
  assert.equal(r.unmatched.length, 1);
});

test("matchEmployees: บัญชี M365 ที่มี license แต่หาคนไม่เจอ → เข้า unmatched", () => {
  const r = matchEmployees([], [gUser({ mail: "newbie@semed.co.th" })], MAPPING);
  assert.deepEqual(r.unmatched, [{ mail: "newbie@semed.co.th", plan: "basic" }]);
});

test("matchEmployees: บัญชีที่ปิดอยู่ หรือไม่มี license ที่ map ไว้ ไม่เข้า unmatched (ไม่ใช่ปัญหา)", () => {
  const r = matchEmployees([], [
    gUser({ mail: "disabled@semed.co.th", accountEnabled: false }),
    gUser({ mail: "nolicense@semed.co.th", assignedLicenses: [] }),
  ], MAPPING);
  assert.equal(r.unmatched.length, 0);
});

test("findOrphanLicenses: พ้นสภาพแล้วแต่ยังถือ license = เสียเงินเปล่า", () => {
  const r = findOrphanLicenses([
    emp({ id: 1, isActive: false, m365Plan: "standard" }),
    emp({ id: 2, isActive: false, m365Plan: null }),   // พ้นสภาพแต่ไม่มี license — ปกติ
    emp({ id: 3, isActive: true, m365Plan: "basic" }), // ยังทำงานอยู่ — ปกติ
    emp({ id: 4, isActive: false, m365Plan: "none" }), // ยืนยันแล้วว่าไม่มี — ปกติ
  ]);
  assert.equal(r.length, 1);
  assert.equal(r[0].employeeId, 1);
});

test("nextUsernameCandidate: ครั้งแรกใช้ชื่อเดิม ครั้งถัดไปต่อเลขก่อน @", () => {
  assert.equal(nextUsernameCandidate("somchai@semed.co.th", 0), "somchai@semed.co.th");
  assert.equal(nextUsernameCandidate("somchai@semed.co.th", 1), "somchai1@semed.co.th");
  assert.equal(nextUsernameCandidate("somchai@semed.co.th", 3), "somchai3@semed.co.th");
});

test("generateTempPassword: ผ่านนโยบาย Azure AD ทุกครั้งที่สุ่ม (ยาว ≥16 + ครบ 4 ประเภทอักขระ)", () => {
  for (let i = 0; i < 200; i++) {
    const pw = generateTempPassword();
    assert.ok(pw.length >= 16, `สั้นเกินไป: ${pw}`);
    assert.match(pw, /[a-z]/, `ไม่มีพิมพ์เล็ก: ${pw}`);
    assert.match(pw, /[A-Z]/, `ไม่มีพิมพ์ใหญ่: ${pw}`);
    assert.match(pw, /[0-9]/, `ไม่มีตัวเลข: ${pw}`);
    assert.match(pw, /[!@#$%^&*_\-+=?]/, `ไม่มีอักขระพิเศษ: ${pw}`);
  }
});

test("generateTempPassword: ไม่ซ้ำกันเอง", () => {
  const seen = new Set(Array.from({ length: 100 }, () => generateTempPassword()));
  assert.equal(seen.size, 100);
});
```

- [ ] **Step 2: รันเทสต์ให้เห็นว่า fail**

Run: `npx tsx --test src/lib/m365-plan.test.ts`
Expected: FAIL — `Cannot find module './m365-plan'`

- [ ] **Step 3: เขียน implementation**

สร้าง `src/lib/m365-plan.ts`:

```ts
import { randomInt } from "node:crypto";

/**
 * ตรรกะบริสุทธิ์ของการเชื่อม Microsoft 365 — ไม่มี Prisma ไม่มี fetch ทดสอบได้ตรง ๆ
 * ตัวประสานกับของจริงอยู่ที่ m365-sync.ts (ดึง license) และ m365-provision.ts (สร้างบัญชี)
 */

/** key ใน AppSetting — เก็บ mapping SKU → แพ็กเกจของระบบเรา (ตั้งค่าที่ /settings/m365-sync) */
export const M365_SKU_MAPPING_KEY = "m365_sku_mapping";
/** key ใน AppSetting — เวลา sync ล่าสุดของทั้งระบบ (คนละอันกับ Employee.m365LastSyncAt รายคน) */
export const M365_LAST_SYNC_KEY = "m365_last_sync_at";

export type M365PlanValue = "basic" | "standard" | "ignore";
export type SkuMapping = Record<string, M365PlanValue>;

const PLAN_VALUES: readonly string[] = ["basic", "standard", "ignore"];

/** ค่าที่อ่านมาจาก DB อาจเป็นอะไรก็ได้ — พังแล้วต้องคืน mapping เปล่า ไม่ใช่ throw ทำหน้าพัง */
export function parseSkuMapping(raw: string | null): SkuMapping {
  if (!raw) return {};
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return {}; }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
  const out: SkuMapping = {};
  for (const [sku, plan] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof plan === "string" && PLAN_VALUES.includes(plan)) out[sku] = plan as M365PlanValue;
  }
  return out;
}

export type GraphUserLike = {
  id: string;
  mail: string | null;
  userPrincipalName: string;
  accountEnabled: boolean;
  assignedLicenses: { skuId: string }[];
};

/**
 * license ที่ถืออยู่ → แพ็กเกจของระบบเรา
 * มีทั้ง basic และ standard พร้อมกัน → คืน standard เสมอ (แพงกว่า = ค่าใช้จ่ายจริงที่บริษัทจ่ายอยู่
 * ถ้ารายงานเป็น basic ตัวเลข seat/ค่าใช้จ่ายจะต่ำกว่าความจริง)
 */
export function resolvePlanFromLicenses(
  licenses: { skuId: string }[],
  mapping: SkuMapping,
): "basic" | "standard" | null {
  let hasBasic = false;
  for (const l of licenses) {
    const plan = mapping[l.skuId];
    if (plan === "standard") return "standard";
    if (plan === "basic") hasBasic = true;
  }
  return hasBasic ? "basic" : null;
}

/** อีเมลที่ใช้จับคู่ — normalize เป็นตัวพิมพ์เล็กเสมอ (Azure คืนมาปนใหญ่เล็กได้) */
export function graphUserEmail(u: GraphUserLike): string | null {
  const raw = u.mail?.trim() || u.userPrincipalName?.trim();
  return raw ? raw.toLowerCase() : null;
}

export type EmployeeLike = {
  id: number;
  email: string | null;
  isActive: boolean;
  m365Plan: string | null;
  m365PlanManualOverride: boolean;
  fullName: string;
};

/**
 * จับคู่พนักงานกับบัญชี M365 ด้วยอีเมล
 * - `updates` = คนที่ต้องเขียน m365Plan ทับ (ข้ามคนที่ manualOverride=true เสมอ)
 * - `unmatched` = บัญชี M365 ที่เปิดใช้งานอยู่และมี license ที่ map ไว้ แต่หาคนตรงกันในระบบเราไม่เจอ
 *   (บัญชีปิดอยู่ หรือไม่มี license ที่เรานับ ไม่ถือเป็นปัญหา ไม่ต้องรบกวน IT)
 */
export function matchEmployees(
  employees: EmployeeLike[],
  graphUsers: GraphUserLike[],
  mapping: SkuMapping,
): {
  updates: { employeeId: number; plan: "basic" | "standard" | null; mail: string }[];
  unmatched: { mail: string; plan: "basic" | "standard" }[];
} {
  const empByEmail = new Map<string, EmployeeLike>();
  for (const e of employees) {
    const key = e.email?.trim().toLowerCase();
    if (key) empByEmail.set(key, e);
  }

  const updates: { employeeId: number; plan: "basic" | "standard" | null; mail: string }[] = [];
  const unmatched: { mail: string; plan: "basic" | "standard" }[] = [];

  for (const u of graphUsers) {
    const mail = graphUserEmail(u);
    if (!mail) continue;
    const plan = resolvePlanFromLicenses(u.assignedLicenses, mapping);
    const found = empByEmail.get(mail);
    if (!found) {
      if (u.accountEnabled && plan) unmatched.push({ mail, plan });
      continue;
    }
    if (found.m365PlanManualOverride) continue;
    updates.push({ employeeId: found.id, plan, mail });
  }
  return { updates, unmatched };
}

/** พ้นสภาพแล้วแต่ยังถือ license อยู่ = จ่ายค่า seat ให้คนที่ไม่ได้ทำงานแล้ว */
export function findOrphanLicenses(
  employees: EmployeeLike[],
): { employeeId: number; fullName: string; plan: string }[] {
  return employees
    .filter((e) => !e.isActive && (e.m365Plan === "basic" || e.m365Plan === "standard"))
    .map((e) => ({ employeeId: e.id, fullName: e.fullName, plan: e.m365Plan as string }));
}

/** ชื่อผู้ใช้ที่จะลองครั้งถัดไปเมื่อชนกับคนที่มีอยู่แล้ว — ต่อเลขก่อน @ ไม่ใช่ท้ายสุด */
export function nextUsernameCandidate(base: string, attempt: number): string {
  if (attempt === 0) return base;
  const at = base.indexOf("@");
  if (at === -1) return `${base}${attempt}`;
  return `${base.slice(0, at)}${attempt}${base.slice(at)}`;
}

const LOWER = "abcdefghijkmnpqrstuvwxyz";   // ตัด l/o ออก กันสับสนกับ 1/0 ตอนคนอ่านไปพิมพ์เอง
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";   // ตัด I/O ออกด้วยเหตุผลเดียวกัน
const DIGIT = "23456789";                   // ตัด 0/1 ออก
const SYMBOL = "!@#$%^&*_-+=?";
const ALL = LOWER + UPPER + DIGIT + SYMBOL;

/**
 * รหัสผ่านชั่วคราวสำหรับบัญชี M365 ที่เพิ่งสร้าง — ใช้ครั้งเดียวแล้วถูกบังคับเปลี่ยนตอนล็อกอินแรก
 * ต้องผ่านนโยบายรหัสผ่านของ Azure AD (ยาวพอ + ผสมหลายประเภทอักขระ) จึงการันตีอย่างละ 1 ตัวก่อน
 * แล้วค่อยเติมให้ครบความยาว — ใช้ randomInt ของ node:crypto ไม่ใช่ Math.random (ไม่ใช่ CSPRNG)
 */
export function generateTempPassword(): string {
  const chars = [
    LOWER[randomInt(LOWER.length)],
    UPPER[randomInt(UPPER.length)],
    DIGIT[randomInt(DIGIT.length)],
    SYMBOL[randomInt(SYMBOL.length)],
  ];
  while (chars.length < 18) chars.push(ALL[randomInt(ALL.length)]);
  // สลับตำแหน่งแบบ Fisher-Yates ไม่งั้น 4 ตัวแรกจะเดาประเภทได้เสมอ
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
```

- [ ] **Step 4: รันเทสต์ให้ผ่าน**

Run: `npx tsx --test src/lib/m365-plan.test.ts`
Expected: PASS ทั้ง 15 เทสต์

- [ ] **Step 5: Commit**

```bash
git add src/lib/m365-plan.ts src/lib/m365-plan.test.ts
git commit -m "feat: add pure M365 license mapping and matching logic"
```

---

### Task 3: Schema — ฟิลด์ M365 ใน Employee

**Files:**
- Modify: `prisma/schema.prisma` (model `Employee`)
- Create: `prisma/migrations/20260901120000_employee_m365_sync/migration.sql`

**Interfaces:**
- Consumes: ไม่มี
- Produces: `Employee.m365PlanManualOverride: boolean`, `Employee.m365Mail: string | null`, `Employee.m365LastSyncAt: Date | null`

- [ ] **Step 1: เพิ่มฟิลด์ใน schema**

ใน `prisma/schema.prisma` → `model Employee` วางต่อจากบรรทัด `m365Plan`:

```prisma
  /// true = IT แก้แพ็กเกจเองผ่าน dropdown ในหน้าทะเบียนพนักงาน — sync จาก M365 จะข้ามคนนี้ตลอดไป
  /// (แนวคิดเดียวกับ PmChecklistItem.manualOverride) การเขียนกลับจาก Graph เอง (sync/provisioning)
  /// ไม่นับเป็น "มือ" — ยังคงเป็น false เพราะมาจากความจริงฝั่ง M365 เหมือนกัน
  m365PlanManualOverride    Boolean                   @default(false) @map("m365_plan_manual_override")
  /// mail/userPrincipalName จริงจาก Graph ที่จับคู่ได้ล่าสุด — ไว้ตรวจว่า sync จับคู่ใครกับใคร
  m365Mail                  String?                   @map("m365_mail")
  /// เวลาที่ sync ล่าสุด "เจอ" คนนี้ใน M365 — แยก "ยังไม่เคย sync" ออกจาก "sync แล้วไม่เจอ"
  m365LastSyncAt            DateTime?                 @map("m365_last_sync_at")
```

- [ ] **Step 2: เขียน migration ด้วยมือ**

สร้าง `prisma/migrations/20260901120000_employee_m365_sync/migration.sql`:

```sql
-- M365 license sync bookkeeping on employees
ALTER TABLE "employees" ADD COLUMN "m365_plan_manual_override" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "employees" ADD COLUMN "m365_mail" TEXT;
ALTER TABLE "employees" ADD COLUMN "m365_last_sync_at" TIMESTAMP(3);
```

⚠️ **ห้ามรัน `prisma migrate dev`** — DB นี้เป็น production ตัวเดียว

- [ ] **Step 3: apply migration + regenerate client**

Run: `npx prisma migrate deploy`
Expected: `Applying migration '20260901120000_employee_m365_sync'` แล้วจบด้วย `All migrations have been successfully applied.`

Run: `npm run db:generate`
Expected: `✔ Generated Prisma Client`

- [ ] **Step 4: ยืนยัน type ใหม่ใช้ได้จริง**

Run: `npx tsc --noEmit`
Expected: ไม่มี output

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260901120000_employee_m365_sync
git commit -m "feat: add M365 sync bookkeeping fields to Employee"
```

---

### Task 4: Microsoft Graph REST client

**Files:**
- Create: `src/lib/microsoft-graph.ts`

**Interfaces:**
- Consumes: `GraphUserLike` จาก Task 2
- Produces (export จาก `src/lib/microsoft-graph.ts`):
  - `isGraphConfigured(): boolean`
  - `listGraphUsers(): Promise<GraphUserLike[]>`
  - `listGraphSkus(): Promise<{ skuId: string; skuPartNumber: string; enabled: number; consumed: number }[]>`
  - `createGraphUser(input: { displayName: string; userPrincipalName: string; password: string }): Promise<{ ok: true; id: string; userPrincipalName: string } | { ok: false; error: string; usernameTaken: boolean }>`
  - `assignGraphLicense(userId: string, skuId: string): Promise<{ ok: boolean; error?: string }>`
  - `resetGraphUserPassword(userId: string, password: string): Promise<{ ok: boolean; error?: string }>`
  - `findGraphUserByUpn(upn: string): Promise<GraphUserLike | null>`

- [ ] **Step 1: เขียน client**

สร้าง `src/lib/microsoft-graph.ts`:

```ts
import "server-only";
import type { GraphUserLike } from "@/lib/m365-plan";

/**
 * Microsoft Graph REST client ขั้นต่ำ (ไม่ใช้ SDK) — แบบเดียวกับ src/lib/gemini.ts
 *
 * ใช้ client-credentials flow (ไม่มีคนล็อกอิน) เพราะต้องให้ cron/ระบบเรียกเองได้ตอนตี 2
 * ต้องมี App Registration ใน Azure AD ที่ได้ Application permission `User.ReadWrite.All`
 * + `Organization.Read.All` และผ่าน "Grant admin consent" มาแล้ว
 *
 * ทุกฟังก์ชันต้องทำงานแบบ no-op เงียบ ๆ เมื่อยังไม่ได้ตั้ง env — ระบบทั้งหมดต้องไม่พังสำหรับ
 * คนที่ยังไม่เปิดใช้ฟีเจอร์นี้
 */

const GRAPH = "https://graph.microsoft.com/v1.0";

export function isGraphConfigured(): boolean {
  return Boolean(
    process.env.AZURE_TENANT_ID?.trim() &&
    process.env.AZURE_CLIENT_ID?.trim() &&
    process.env.AZURE_CLIENT_SECRET?.trim()
  );
}

/** cache token ระดับโมดูล — ขอใหม่เมื่อเหลืออายุ <60 วินาที (กันขอ token ทุกครั้งที่มีคนเปิดหน้า) */
let tokenCache: { token: string; expiresAt: number } | null = null;

async function getGraphToken(): Promise<string> {
  if (!isGraphConfigured()) throw new Error("ยังไม่ได้ตั้งค่า AZURE_TENANT_ID / AZURE_CLIENT_ID / AZURE_CLIENT_SECRET");
  if (tokenCache && tokenCache.expiresAt - Date.now() > 60_000) return tokenCache.token;

  const body = new URLSearchParams({
    client_id: process.env.AZURE_CLIENT_ID!.trim(),
    client_secret: process.env.AZURE_CLIENT_SECRET!.trim(),
    scope: "https://graph.microsoft.com/.default",
    grant_type: "client_credentials",
  });
  const r = await fetch(`https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID!.trim()}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error_description ?? `ขอ token ไม่สำเร็จ (HTTP ${r.status})`);
  tokenCache = { token: j.access_token, expiresAt: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return tokenCache.token;
}

async function graphFetch(path: string, init?: RequestInit): Promise<Response> {
  const token = await getGraphToken();
  return fetch(path.startsWith("http") ? path : `${GRAPH}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init?.headers },
  });
}

/** ดึงผู้ใช้ทั้ง tenant — วน paging ตาม @odata.nextLink จนหมด */
export async function listGraphUsers(): Promise<GraphUserLike[]> {
  const out: GraphUserLike[] = [];
  let url = "/users?$select=id,mail,userPrincipalName,accountEnabled,assignedLicenses&$top=999";
  while (url) {
    const r = await graphFetch(url);
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message ?? `ดึงรายชื่อผู้ใช้ไม่สำเร็จ (HTTP ${r.status})`);
    for (const u of j.value ?? []) {
      out.push({
        id: u.id,
        mail: u.mail ?? null,
        userPrincipalName: u.userPrincipalName,
        accountEnabled: Boolean(u.accountEnabled),
        assignedLicenses: (u.assignedLicenses ?? []).map((l: { skuId: string }) => ({ skuId: l.skuId })),
      });
    }
    url = j["@odata.nextLink"] ?? "";
  }
  return out;
}

/** license ที่ tenant ซื้อไว้จริง — ใช้ทำ dropdown ในหน้าตั้งค่า mapping (ไม่ต้องพิมพ์ GUID เอง) */
export async function listGraphSkus(): Promise<{ skuId: string; skuPartNumber: string; enabled: number; consumed: number }[]> {
  const r = await graphFetch("/subscribedSkus");
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message ?? `ดึงรายการ license ไม่สำเร็จ (HTTP ${r.status})`);
  return (j.value ?? []).map((s: { skuId: string; skuPartNumber: string; prepaidUnits?: { enabled?: number }; consumedUnits?: number }) => ({
    skuId: s.skuId,
    skuPartNumber: s.skuPartNumber,
    enabled: s.prepaidUnits?.enabled ?? 0,
    consumed: s.consumedUnits ?? 0,
  }));
}

export async function findGraphUserByUpn(upn: string): Promise<GraphUserLike | null> {
  const r = await graphFetch(`/users/${encodeURIComponent(upn)}?$select=id,mail,userPrincipalName,accountEnabled,assignedLicenses`);
  if (r.status === 404) return null;
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message ?? `ค้นหาผู้ใช้ไม่สำเร็จ (HTTP ${r.status})`);
  return {
    id: j.id, mail: j.mail ?? null, userPrincipalName: j.userPrincipalName,
    accountEnabled: Boolean(j.accountEnabled),
    assignedLicenses: (j.assignedLicenses ?? []).map((l: { skuId: string }) => ({ skuId: l.skuId })),
  };
}

/**
 * สร้างผู้ใช้ใหม่ — คืน `usernameTaken: true` แยกจาก error อื่น เพื่อให้ caller รู้ว่าควรลองชื่อถัดไป
 * ไม่ใช่ล้มเลิก (Graph คืน 400 พร้อมข้อความที่มีคำว่า userPrincipalName เมื่อชื่อซ้ำ ไม่ใช่ 409)
 */
export async function createGraphUser(input: {
  displayName: string;
  userPrincipalName: string;
  password: string;
}): Promise<{ ok: true; id: string; userPrincipalName: string } | { ok: false; error: string; usernameTaken: boolean }> {
  const mailNickname = input.userPrincipalName.split("@")[0];
  const r = await graphFetch("/users", {
    method: "POST",
    body: JSON.stringify({
      accountEnabled: true,
      displayName: input.displayName,
      mailNickname,
      userPrincipalName: input.userPrincipalName,
      passwordProfile: { password: input.password, forceChangePasswordNextSignIn: true },
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (r.ok) return { ok: true, id: j.id, userPrincipalName: j.userPrincipalName };
  const message: string = j.error?.message ?? `สร้างบัญชีไม่สำเร็จ (HTTP ${r.status})`;
  const usernameTaken =
    r.status === 409 ||
    /userPrincipalName|already exists|proxyAddress/i.test(message);
  return { ok: false, error: message, usernameTaken };
}

export async function assignGraphLicense(userId: string, skuId: string): Promise<{ ok: boolean; error?: string }> {
  const r = await graphFetch(`/users/${userId}/assignLicense`, {
    method: "POST",
    body: JSON.stringify({ addLicenses: [{ skuId, disabledPlans: [] }], removeLicenses: [] }),
  });
  if (r.ok) return { ok: true };
  const j = await r.json().catch(() => ({}));
  return { ok: false, error: j.error?.message ?? `ผูก license ไม่สำเร็จ (HTTP ${r.status})` };
}

/** ตั้งรหัสผ่านใหม่ + บังคับเปลี่ยนตอนล็อกอินครั้งแรก — caller เป็นคนสุ่มรหัสมาเองแล้วเอาไปโชว์ */
export async function resetGraphUserPassword(userId: string, password: string): Promise<{ ok: boolean; error?: string }> {
  const r = await graphFetch(`/users/${userId}`, {
    method: "PATCH",
    body: JSON.stringify({ passwordProfile: { password, forceChangePasswordNextSignIn: true } }),
  });
  if (r.ok) return { ok: true };
  const j = await r.json().catch(() => ({}));
  return { ok: false, error: j.error?.message ?? `ตั้งรหัสผ่านใหม่ไม่สำเร็จ (HTTP ${r.status})` };
}
```

- [ ] **Step 2: ยืนยันว่า compile ผ่าน**

Run: `npx tsc --noEmit`
Expected: ไม่มี output

- [ ] **Step 3: เพิ่ม env vars ลงเอกสาร**

ใน `CLAUDE.md` หัวข้อ `### Environment Variables ที่ต้องใช้` เพิ่มต่อท้ายก่อนปิด code block:

```
AZURE_TENANT_ID=       # (ออปชัน) App Registration สำหรับเชื่อม Microsoft 365 — ไม่ตั้ง = ปิดฟีเจอร์ M365 ทั้งหมด
AZURE_CLIENT_ID=       # (ออปชัน) คู่กับด้านบน
AZURE_CLIENT_SECRET=   # (ออปชัน) คู่กับด้านบน — ต้อง grant admin consent ให้ User.ReadWrite.All + Organization.Read.All
```

- [ ] **Step 4: Commit**

```bash
git add src/lib/microsoft-graph.ts CLAUDE.md
git commit -m "feat: add Microsoft Graph REST client"
```

---

### Task 5: Sync engine + server actions ของหน้าตั้งค่า

**Files:**
- Create: `src/lib/m365-sync.ts`
- Create: `src/lib/actions/m365.ts`

**Interfaces:**
- Consumes: ทุกอย่างจาก Task 2 และ Task 4
- Produces:
  - `syncM365Licenses(): Promise<{ ok: boolean; error?: string; updated?: number; unmatched?: { mail: string; plan: string }[] }>` จาก `src/lib/m365-sync.ts`
  - `loadM365Dashboard(): Promise<M365DashboardData>` จาก `src/lib/m365-sync.ts` โดย
    `type M365DashboardData = { configured: boolean; lastSyncAt: string | null; mapping: SkuMapping; skus: { skuId: string; skuPartNumber: string; enabled: number; consumed: number }[]; skuError: string | null; syncError: string | null; unmatched: { mail: string; plan: string }[]; orphans: { employeeId: number; fullName: string; plan: string }[] }`
  - `getM365OrphanLicenses(): Promise<{ employeeId: number; fullName: string; plan: string }[]>` จาก `src/lib/m365-sync.ts` (Task 8 ใช้)
  - server actions `runM365SyncNow()` และ `saveM365SkuMapping(mapping: SkuMapping)` จาก `src/lib/actions/m365.ts`

- [ ] **Step 1: เขียน sync engine**

สร้าง `src/lib/m365-sync.ts`:

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import {
  M365_SKU_MAPPING_KEY, M365_LAST_SYNC_KEY, parseSkuMapping,
  matchEmployees, findOrphanLicenses, type SkuMapping,
} from "@/lib/m365-plan";
import { isGraphConfigured, listGraphUsers, listGraphSkus } from "@/lib/microsoft-graph";

/** ไม่ sync ซ้ำถ้าเพิ่งทำไปภายใน 24 ชม. — หน้าเว็บเรียกทุกครั้งที่โหลด ปุ่ม "Sync ตอนนี้" ข้ามได้ */
const SYNC_DEBOUNCE_MS = 24 * 60 * 60 * 1000;

async function readSetting(key: string): Promise<string | null> {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  return row?.value ?? null;
}

async function writeSetting(key: string, value: string): Promise<void> {
  await prisma.appSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
}

export async function getM365SkuMapping(): Promise<SkuMapping> {
  return parseSkuMapping(await readSetting(M365_SKU_MAPPING_KEY));
}

/**
 * ดึง license จาก M365 มาเขียนทับ Employee.m365Plan
 *
 * เขียนทับเฉพาะคนที่ manualOverride=false — คนที่ IT แก้มือไว้ไม่แตะตลอดไป
 * เรียกจากหน้า /settings/m365-sync (มี debounce) และจาก cron notify รายวัน
 */
export async function syncM365Licenses(
  opts: { force?: boolean } = {},
): Promise<{ ok: boolean; error?: string; updated?: number; skipped?: boolean; unmatched?: { mail: string; plan: string }[] }> {
  if (!isGraphConfigured()) return { ok: false, error: "ยังไม่ได้ตั้งค่าการเชื่อมต่อ Microsoft 365" };
  try {
    const r = await runSync({ writeIfDue: true, force: opts.force ?? false });
    return { ok: true, updated: r.updated, skipped: r.skipped, unmatched: r.unmatched };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * แกนกลางของ sync — ดึงข้อมูลจาก Graph ครั้งเดียวแล้วใช้ทั้งคำนวณ unmatched (สำหรับแสดงผล)
 * และเขียนทับ m365Plan (เฉพาะเมื่อถึงรอบ)
 *
 * ที่ต้องแยก "อ่าน" ออกจาก "เขียน" เพราะหน้าตั้งค่าต้องโชว์ลิสต์ unmatched ได้ทุกครั้งที่เปิด
 * ถ้าปล่อยให้ debounce คุมทั้งก้อน หน้าเว็บจะโชว์ "ไม่มีบัญชีที่จับคู่ไม่ได้" ทั้งที่จริง ๆ แค่ยังไม่ถึง
 * รอบ sync — เป็นการโกหกผู้ใช้ ไม่ใช่การประหยัด
 */
async function runSync(opts: { writeIfDue: boolean; force: boolean }): Promise<{
  updated: number;
  skipped: boolean;
  unmatched: { mail: string; plan: string }[];
}> {
  const mapping = await getM365SkuMapping();
  const [graphUsers, employees, last] = await Promise.all([
    listGraphUsers(),
    prisma.employee.findMany({
      where: { deletedAt: null },
      select: { id: true, email: true, isActive: true, m365Plan: true, m365PlanManualOverride: true, fullName: true },
    }),
    readSetting(M365_LAST_SYNC_KEY),
  ]);

  const { updates, unmatched } = matchEmployees(employees, graphUsers, mapping);
  const due = opts.force || !last || Date.now() - new Date(last).getTime() >= SYNC_DEBOUNCE_MS;
  if (!opts.writeIfDue || !due) return { updated: 0, skipped: true, unmatched };

  const now = new Date();
  // เขียนทีละคนแทน updateMany เพราะค่าที่เขียนต่างกันรายคน — ข้อมูลระดับร้อยแถว ไม่ใช่คอขวด
  for (const u of updates) {
    await prisma.employee.update({
      where: { id: u.employeeId },
      data: { m365Plan: u.plan, m365Mail: u.mail, m365LastSyncAt: now },
    });
  }
  await writeSetting(M365_LAST_SYNC_KEY, now.toISOString());
  return { updated: updates.length, skipped: false, unmatched };
}

/** พนักงานพ้นสภาพที่ยังถือ license — ใช้ทั้งหน้าตั้งค่าและระบบ Alerts (คำนวณจาก DB เราล้วน) */
export async function getM365OrphanLicenses(): Promise<{ employeeId: number; fullName: string; plan: string }[]> {
  const employees = await prisma.employee.findMany({
    where: { deletedAt: null, isActive: false, m365Plan: { in: ["basic", "standard"] } },
    select: { id: true, email: true, isActive: true, m365Plan: true, m365PlanManualOverride: true, fullName: true },
    orderBy: { fullName: "asc" },
  });
  return findOrphanLicenses(employees);
}

export type M365DashboardData = {
  configured: boolean;
  lastSyncAt: string | null;
  mapping: SkuMapping;
  skus: { skuId: string; skuPartNumber: string; enabled: number; consumed: number }[];
  skuError: string | null;
  syncError: string | null;
  unmatched: { mail: string; plan: string }[];
  orphans: { employeeId: number; fullName: string; plan: string }[];
};

/**
 * ข้อมูลทั้งหมดของหน้า /settings/m365-sync — sync ให้เองถ้าข้อมูลเก่าเกิน 24 ชม.
 * ดึงรายการ SKU ล้มเหลวไม่ควรทำให้ทั้งหน้าพัง (เก็บเป็น skuError ไปแสดงแทน)
 */
export async function loadM365Dashboard(): Promise<M365DashboardData> {
  const configured = isGraphConfigured();
  if (!configured) {
    return { configured: false, lastSyncAt: null, mapping: {}, skus: [], skuError: null, unmatched: [], orphans: [] };
  }

  // sync ให้เองถ้าถึงรอบ แต่ลิสต์ unmatched คำนวณสดทุกครั้งไม่ว่าจะถึงรอบหรือไม่
  let unmatched: { mail: string; plan: string }[] = [];
  let syncError: string | null = null;
  try {
    unmatched = (await runSync({ writeIfDue: true, force: false })).unmatched;
  } catch (e) {
    syncError = (e as Error).message;
  }

  const [lastSyncAt, mapping, orphans] = await Promise.all([
    readSetting(M365_LAST_SYNC_KEY),
    getM365SkuMapping(),
    getM365OrphanLicenses(),
  ]);

  let skus: M365DashboardData["skus"] = [];
  let skuError: string | null = null;
  try { skus = await listGraphSkus(); } catch (e) { skuError = (e as Error).message; }

  return { configured: true, lastSyncAt, mapping, skus, skuError, syncError, unmatched, orphans };
}
```

- [ ] **Step 2: เขียน server actions**

สร้าง `src/lib/actions/m365.ts`:

```ts
"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "./_session";
import { syncM365Licenses } from "@/lib/m365-sync";
import { M365_SKU_MAPPING_KEY, type SkuMapping } from "@/lib/m365-plan";
import { prisma } from "@/lib/prisma";

type ActionResult = { ok: boolean; error?: string };

/** ปุ่ม "Sync ตอนนี้" — ข้าม debounce 24 ชม. เสมอ (คนกดเองแปลว่าอยากได้เดี๋ยวนี้) */
export async function runM365SyncNow(): Promise<ActionResult & { updated?: number }> {
  await requireAdmin();
  const r = await syncM365Licenses({ force: true });
  revalidatePath("/settings/m365-sync");
  revalidatePath("/settings");
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, updated: r.updated };
}

/** บันทึก mapping ทั้งชุด (แทนที่ทั้งหมด ไม่ merge) — หน้าตั้งค่าส่งค่าที่แก้แล้วทั้งก้อนมาเสมอ */
export async function saveM365SkuMapping(mapping: SkuMapping): Promise<ActionResult> {
  try {
    await requireAdmin();
    await prisma.appSetting.upsert({
      where: { key: M365_SKU_MAPPING_KEY },
      update: { value: JSON.stringify(mapping) },
      create: { key: M365_SKU_MAPPING_KEY, value: JSON.stringify(mapping) },
    });
    revalidatePath("/settings/m365-sync");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
```

- [ ] **Step 3: ยืนยัน compile + กฎ "use server" guard**

Run: `npx tsc --noEmit`
Expected: ไม่มี output

Run: `npx tsx --test src/lib/ui-conventions.test.ts 2>&1 | grep -E "^(ok|not ok).*use server"`
Expected: บรรทัดขึ้นต้นด้วย `ok` (ทุก export ใน `actions/m365.ts` มี `requireAdmin` แล้ว)

- [ ] **Step 4: Commit**

```bash
git add src/lib/m365-sync.ts src/lib/actions/m365.ts
git commit -m "feat: add M365 license sync engine and settings actions"
```

---

### Task 6: Auto-provisioning — สร้างบัญชีอัตโนมัติตอนอนุมัติครบ

**Files:**
- Create: `src/lib/m365-provision.ts`
- Modify: `src/lib/access-request-decide.ts` (ท้ายฟังก์ชัน `applyStepDecision`)

**Interfaces:**
- Consumes: `nextUsernameCandidate`, `generateTempPassword` (Task 2) · `createGraphUser`, `findGraphUserByUpn`, `isGraphConfigured` (Task 4)
- Produces: `autoProvisionM365Account(requestId: number): Promise<void>` จาก `src/lib/m365-provision.ts` (ไม่ throw ทุกกรณี)

⚠️ **หมายเหตุสำคัญที่ต่างจาก spec**: spec เขียนว่าใช้ `toggleProvisionTask()` เดิม แต่ฟังก์ชันนั้นเรียก `requireCap("access:provision")` ซึ่งใช้ไม่ได้ในเส้นทางอัตโนมัติ (ตอนผู้บริหารกดอนุมัติผ่านลิงก์ LINE ไม่มี session ของ IT) จึงต้องเขียน task ผ่าน Prisma ตรง ๆ แทน

- [ ] **Step 1: เขียน provisioning module**

สร้าง `src/lib/m365-provision.ts`:

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import { nextUsernameCandidate, generateTempPassword } from "@/lib/m365-plan";
import { isGraphConfigured, createGraphUser, findGraphUserByUpn } from "@/lib/microsoft-graph";
import { logAudit } from "@/lib/actions/audit";

/** ลองชื่อผู้ใช้ได้กี่ครั้งก่อนยอมแพ้ — เกินนี้ให้ IT ตั้งชื่อเองแทนการวนไม่รู้จบ */
const MAX_USERNAME_ATTEMPTS = 5;
/** รหัสระบบของ Microsoft 365 ใน AccessSystemOption — ตรงกับ WRITEBACK_SYSTEM_CODE ใน provisioning-panel.tsx */
const M365_SYSTEM_CODE = "m365";

/** บันทึกข้อความปัญหาไว้ที่งานในเช็คลิสต์ ให้ IT เห็นบนหน้าใบว่าทำไมระบบทำให้ไม่สำเร็จ */
async function noteOnEmailTask(requestId: number, message: string): Promise<void> {
  await prisma.accessProvisionTask.updateMany({
    where: { requestId, writesBackTo: "employee.email", doneAt: null },
    data: { note: message },
  });
}

/**
 * สร้างบัญชี M365 ให้อัตโนมัติเมื่อใบขอสิทธิ์อนุมัติครบ — เรียกจาก applyStepDecision()
 * **หลัง transaction commit แล้วเท่านั้น** (เรียก HTTP ภายนอกใน transaction = ถือ transaction ค้าง)
 *
 * ทำแค่ "สร้างบัญชี" ไม่ผูก license เพราะฟอร์มสาธารณะไม่มีช่องให้เลือก Basic/Standard —
 * IT มาเลือกทีหลังในหน้าใบคำขอ (ดู assignM365License ใน actions/m365.ts)
 *
 * **ห้าม throw ทุกกรณี** — ล้มเหลวต้องไม่ทำให้การอนุมัติที่ commit ไปแล้วดูเหมือนพัง
 * ปล่อยให้งานในเช็คลิสต์ค้างเป็น manual ตามเดิม พร้อมข้อความบอกเหตุผล
 */
export async function autoProvisionM365Account(requestId: number): Promise<void> {
  try {
    if (!isGraphConfigured()) return;

    const req = await prisma.accessRequest.findUnique({
      where: { id: requestId },
      select: {
        id: true, kind: true, firstName: true, lastName: true, employeeId: true,
        systems: { select: { option: { select: { code: true } } } },
        accounts: { select: { phase: true, username: true } },
      },
    });
    if (!req || req.kind !== "grant") return;
    if (!req.systems.some((s) => s.option.code === M365_SYSTEM_CODE)) return;

    // สร้างไปแล้ว (เช่น applyStepDecision ถูกเรียกซ้ำ) → ไม่ทำอะไรอีก
    if (req.accounts.some((a) => a.phase === "issued")) return;

    const requested = req.accounts.find((a) => a.phase === "requested")?.username?.trim();
    if (!requested) {
      await noteOnEmailTask(requestId, "ระบบสร้างบัญชีอัตโนมัติไม่ได้: ใบนี้ไม่ได้ระบุชื่อผู้ใช้ที่ต้องการ");
      return;
    }

    const displayName = `${req.firstName} ${req.lastName}`.trim();
    let created: { id: string; userPrincipalName: string } | null = null;
    let lastError = "";

    for (let attempt = 0; attempt < MAX_USERNAME_ATTEMPTS; attempt++) {
      const upn = nextUsernameCandidate(requested, attempt);
      // เช็คก่อนสร้างทุกครั้ง — ประหยัดการยิงที่รู้ผลอยู่แล้ว และกันสร้างทับบัญชีที่มีอยู่จริง
      if (await findGraphUserByUpn(upn)) { lastError = `ชื่อผู้ใช้ ${upn} ถูกใช้ไปแล้ว`; continue; }

      // รหัสผ่านตอนสร้าง = สุ่มแล้วทิ้งทันที ไม่แสดง ไม่เก็บ ไม่ส่งกลับไปไหน — ไม่มีใครรู้จึงใช้ล็อกอิน
      // ไม่ได้ IT จะกด "ออกรหัสผ่านใหม่" ในหน้าใบคำขอตอนพร้อมส่งมอบจริง
      const r = await createGraphUser({ displayName, userPrincipalName: upn, password: generateTempPassword() });
      if (r.ok) { created = { id: r.id, userPrincipalName: r.userPrincipalName }; break; }
      lastError = r.error;
      if (!r.usernameTaken) break; // error อื่นลองชื่อใหม่ก็ไม่ช่วย
    }

    if (!created) {
      await noteOnEmailTask(requestId, `ระบบสร้างบัญชี M365 อัตโนมัติไม่สำเร็จ: ${lastError} — กรุณาสร้างเองแล้วติ๊กรายการนี้`);
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.accessRequestAccount.create({
        data: {
          requestId,
          phase: "issued",
          lineNo: 1,
          systemLabel: "Microsoft 365",
          username: created!.userPrincipalName,
          // passwordEnc ต้องเป็น null เสมอ — ระบบไม่เก็บรหัสผ่าน (ตกลงไว้ 2569-08-23)
          mustChangeOnFirstLogin: true,
        },
      });
      if (req.employeeId) {
        await tx.employee.update({ where: { id: req.employeeId }, data: { email: created!.userPrincipalName } });
      }
      // ติ๊กงาน "อีเมล" ให้เอง — เขียนตรงผ่าน Prisma ไม่ผ่าน toggleProvisionTask() เพราะฟังก์ชันนั้น
      // ต้องมี session ที่มี cap access:provision ซึ่งเส้นทางอัตโนมัตินี้ไม่มี (อนุมัติผ่านลิงก์ LINE)
      await tx.accessProvisionTask.updateMany({
        where: { requestId, writesBackTo: "employee.email", doneAt: null },
        data: { doneAt: new Date(), doneByEmail: null, note: "ระบบสร้างบัญชีให้อัตโนมัติ" },
      });
    });

    await logAudit({
      entity: "access_request", entityId: requestId, action: "update",
      summary: `สร้างบัญชี Microsoft 365 อัตโนมัติ: ${created.userPrincipalName}`,
    });
  } catch (e) {
    // ห้ามให้หลุดออกไปทำให้ applyStepDecision ล้ม — การอนุมัติ commit ไปแล้ว
    await noteOnEmailTask(requestId, `ระบบสร้างบัญชี M365 อัตโนมัติไม่สำเร็จ: ${(e as Error).message}`).catch(() => {});
  }
}
```

- [ ] **Step 2: ต่อเข้ากับสายอนุมัติ**

ใน `src/lib/access-request-decide.ts` เพิ่ม import ที่หัวไฟล์:

```ts
import { autoProvisionM365Account } from "@/lib/m365-provision";
```

แล้วที่ท้ายฟังก์ชัน `applyStepDecision` แทนที่บรรทัดสุดท้าย:

```ts
  // ขั้นถัดไปอาจเป็นขั้นที่ผูก LINE ไว้แล้ว — ส่งการ์ดอนุมัติอัตโนมัติทันที (no-op เงียบ ๆ ถ้าไม่เข้าเงื่อนไข)
  await autoSendLineForActiveStep(input.requestId);
```

ด้วย:

```ts
  // ขั้นถัดไปอาจเป็นขั้นที่ผูก LINE ไว้แล้ว — ส่งการ์ดอนุมัติอัตโนมัติทันที (no-op เงียบ ๆ ถ้าไม่เข้าเงื่อนไข)
  await autoSendLineForActiveStep(input.requestId);

  // อนุมัติครบแล้ว → สร้างบัญชี M365 ให้เลย ไม่ต้องรอ IT กดปุ่ม
  // อยู่นอก $transaction ข้างบนโดยตั้งใจ — เรียก Graph ในทรานแซกชันจะถือ connection ค้างระหว่างรอเน็ต
  // ตัวมันเองไม่ throw ทุกกรณี (ล้มเหลว = งานในเช็คลิสต์ค้างเป็น manual พร้อมโน้ตบอกเหตุผล)
  if (input.approve) {
    const after = await prisma.accessRequest.findUnique({
      where: { id: input.requestId },
      select: { status: true },
    });
    if (after?.status === "provisioning" || after?.status === "approved") {
      await autoProvisionM365Account(input.requestId);
    }
  }
```

- [ ] **Step 3: ยืนยัน compile**

Run: `npx tsc --noEmit`
Expected: ไม่มี output

- [ ] **Step 4: ยืนยันว่าเทสต์เดิมไม่พัง**

Run: `npm test 2>&1 | grep -E "^# (tests|pass|fail)"`
Expected: จำนวน fail เท่าเดิมกับ baseline

- [ ] **Step 5: Commit**

```bash
git add src/lib/m365-provision.ts src/lib/access-request-decide.ts
git commit -m "feat: auto-create M365 account when access request is fully approved"
```

---

### Task 7: ปุ่มผูก license + ออกรหัสผ่าน ในหน้าใบคำขอ

**Files:**
- Modify: `src/lib/actions/m365.ts` (เพิ่ม 2 actions)
- Modify: `src/app/(main)/access-requests/[id]/provisioning-panel.tsx`

**Interfaces:**
- Consumes: `assignGraphLicense`, `resetGraphUserPassword`, `findGraphUserByUpn` (Task 4) · `generateTempPassword` (Task 2) · `getM365SkuMapping` (Task 5)
- Produces:
  - `assignM365License(input: { requestId: number; plan: "basic" | "standard" }): Promise<{ ok: boolean; error?: string }>`
  - `issueM365Password(input: { requestId: number }): Promise<{ ok: boolean; error?: string; password?: string }>`

- [ ] **Step 1: เพิ่ม 2 server actions**

ใน `src/lib/actions/m365.ts` เพิ่ม import และ 2 ฟังก์ชันนี้ต่อท้ายไฟล์:

```ts
import { requireCap } from "./_session";
import { getM365SkuMapping } from "@/lib/m365-sync";
import { generateTempPassword } from "@/lib/m365-plan";
import { assignGraphLicense, resetGraphUserPassword, findGraphUserByUpn } from "@/lib/microsoft-graph";
import { logAudit } from "./audit";

/** หา userPrincipalName ที่ระบบสร้างไว้ให้ใบนี้ (phase="issued") */
async function issuedUpnFor(requestId: number): Promise<string | null> {
  const row = await prisma.accessRequestAccount.findFirst({
    where: { requestId, phase: "issued" },
    select: { username: true },
  });
  return row?.username ?? null;
}

/**
 * ผูก license ตามแพ็กเกจที่ IT เลือก — แยกจากขั้นสร้างบัญชีเพราะฟอร์มสาธารณะไม่มีช่องให้ผู้ขอ
 * เลือก Basic/Standard (เป็นเรื่องงบประมาณที่ IT ตัดสิน) สำเร็จแล้วติ๊กงาน m365Plan ให้เอง
 */
export async function assignM365License(input: {
  requestId: number;
  plan: "basic" | "standard";
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const op = await requireCap("access:provision");
    const upn = await issuedUpnFor(input.requestId);
    if (!upn) return { ok: false, error: "ใบนี้ยังไม่มีบัญชี M365 ที่ระบบสร้างไว้" };

    const mapping = await getM365SkuMapping();
    const skuId = Object.entries(mapping).find(([, plan]) => plan === input.plan)?.[0];
    if (!skuId) return { ok: false, error: `ยังไม่ได้ตั้งค่าว่า license ตัวไหนคือ "${input.plan}" — ตั้งที่ ตั้งค่า › เชื่อม Microsoft 365` };

    const user = await findGraphUserByUpn(upn);
    if (!user) return { ok: false, error: `ไม่พบบัญชี ${upn} ใน Microsoft 365` };

    const r = await assignGraphLicense(user.id, skuId);
    if (!r.ok) return { ok: false, error: r.error };

    const req = await prisma.accessRequest.findUnique({ where: { id: input.requestId }, select: { employeeId: true } });
    await prisma.$transaction(async (tx) => {
      if (req?.employeeId) {
        await tx.employee.update({
          where: { id: req.employeeId },
          // มาจาก Graph จริง ไม่ใช่คนพิมพ์ → manualOverride คง false ให้ sync ดูแลต่อได้
          data: { m365Plan: input.plan, m365PlanManualOverride: false },
        });
      }
      await tx.accessProvisionTask.updateMany({
        where: { requestId: input.requestId, writesBackTo: "employee.m365Plan", doneAt: null },
        data: { doneAt: new Date(), doneByEmail: op.email },
      });
    });

    await logAudit({
      entity: "access_request", entityId: input.requestId, action: "update",
      summary: `ผูก Microsoft 365 ${input.plan} ให้ ${upn}`, byEmail: op.email,
    });
    revalidatePath(`/access-requests/${input.requestId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * ออกรหัสผ่านใหม่แล้วคืนกลับไปโชว์ครั้งเดียว — **ไม่บันทึกลง DB ทุกกรณี**
 * กดซ้ำได้เสมอถ้าทำรหัสหาย (ได้รหัสใหม่ทับ ไม่ใช่ดูรหัสเดิม ซึ่งระบบไม่มีทางรู้อยู่แล้ว)
 */
export async function issueM365Password(input: {
  requestId: number;
}): Promise<{ ok: boolean; error?: string; password?: string }> {
  try {
    const op = await requireCap("access:provision");
    const upn = await issuedUpnFor(input.requestId);
    if (!upn) return { ok: false, error: "ใบนี้ยังไม่มีบัญชี M365 ที่ระบบสร้างไว้" };

    const user = await findGraphUserByUpn(upn);
    if (!user) return { ok: false, error: `ไม่พบบัญชี ${upn} ใน Microsoft 365` };

    const password = generateTempPassword();
    const r = await resetGraphUserPassword(user.id, password);
    if (!r.ok) return { ok: false, error: r.error };

    await logAudit({
      entity: "access_request", entityId: input.requestId, action: "update",
      summary: `ออกรหัสผ่านใหม่ให้ ${upn}`, byEmail: op.email,
    });
    return { ok: true, password };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
```

- [ ] **Step 2: เพิ่ม UI ในแผง provisioning**

ใน `src/app/(main)/access-requests/[id]/provisioning-panel.tsx` เพิ่ม import:

```ts
import { assignM365License, issueM365Password } from "@/lib/actions/m365";
import { Select } from "@/components/ui/select";
```

เพิ่มคอมโพเนนต์นี้ก่อน `export function ProvisioningPanel`:

```tsx
/** แผงจัดการบัญชี M365 ที่ระบบสร้างให้อัตโนมัติตอนอนุมัติครบ — ผูก license + ออกรหัสผ่าน */
function M365AccountCard({ requestId, upn, canProvision }: { requestId: number; upn: string; canProvision: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [plan, setPlan] = useState<"basic" | "standard">("basic");
  const [password, setPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function doAssign() {
    start(async () => {
      const r = await assignM365License({ requestId, plan });
      if (r.ok) { toast.success(`ผูก Microsoft 365 ${plan} แล้ว`); router.refresh(); }
      else toast.error(r.error ?? "ผูก license ไม่สำเร็จ");
    });
  }

  function doIssuePassword() {
    start(async () => {
      const r = await issueM365Password({ requestId });
      if (r.ok && r.password) { setPassword(r.password); setCopied(false); }
      else toast.error(r.error ?? "ออกรหัสผ่านไม่สำเร็จ");
    });
  }

  return (
    <Card className="space-y-3 p-5">
      <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold">
        <ShieldCheck className="h-4 w-4" /> บัญชี Microsoft 365
      </h2>
      <p className="m-0 font-mono text-sm text-foreground">{upn}</p>
      <p className="m-0 text-2xs text-muted-foreground">ระบบสร้างให้อัตโนมัติตอนอนุมัติครบ — เลือกแพ็กเกจแล้วออกรหัสผ่านให้พนักงาน</p>

      {canProvision && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Select aria-label="แพ็กเกจ Microsoft 365" value={plan} onChange={(e) => setPlan(e.target.value as "basic" | "standard")} className="w-40">
              <option value="basic">Microsoft 365 Basic</option>
              <option value="standard">Microsoft 365 Standard</option>
            </Select>
            <Button size="sm" onClick={doAssign} loading={pending}>ผูก license</Button>
            <Button size="sm" variant="outline" onClick={doIssuePassword} disabled={pending}>ออกรหัสผ่านใหม่</Button>
          </div>

          {password && (
            <div className="space-y-2 rounded-xl border border-warm/30 bg-warm/10 p-3">
              <p className="m-0 text-2xs font-semibold text-warm">
                รหัสผ่านนี้แสดงครั้งเดียว — ปิดหน้านี้แล้วดูซ้ำไม่ได้ คัดลอกส่งพนักงานทาง LINE ตอนนี้เลย
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="select-all rounded-lg border border-border bg-background/60 px-3 py-1.5 font-mono text-sm text-foreground">{password}</code>
                <Button
                  size="sm" variant="outline"
                  onClick={() => { navigator.clipboard.writeText(password); setCopied(true); }}
                >
                  {copied ? "คัดลอกแล้ว" : "คัดลอก"}
                </Button>
              </div>
              <p className="m-0 text-2xs text-muted-foreground">พนักงานจะถูกบังคับเปลี่ยนรหัสผ่านตอนล็อกอินครั้งแรก</p>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
```

จากนั้นในตัว `ProvisioningPanel` เพิ่มบรรทัดนี้ต่อจาก `const requestedUsername = ...`:

```tsx
  const issuedUpn = accounts.find((a) => a.phase === "issued")?.username ?? null;
```

แล้วในส่วน `return (...)` แทรก `<M365AccountCard>` ไว้ก่อนบล็อก `{tasks.length > 0 && (`:

```tsx
      {issuedUpn && <M365AccountCard requestId={requestId} upn={issuedUpn} canProvision={canProvision} />}
```

- [ ] **Step 3: ยืนยัน compile + กฎ UI**

Run: `npx tsc --noEmit`
Expected: ไม่มี output

Run: `npm test 2>&1 | grep -E "^# (tests|pass|fail)"`
Expected: จำนวน fail เท่าเดิมกับ baseline

- [ ] **Step 4: Commit**

```bash
git add src/lib/actions/m365.ts "src/app/(main)/access-requests/[id]/provisioning-panel.tsx"
git commit -m "feat: assign M365 license and issue password from access request page"
```

---

### Task 8: หมวดแจ้งเตือน license ค้างพนักงานพ้นสภาพ

ต้องแก้ครบ **4 จุด** — handoff 2569-08-28 บันทึกไว้ว่าเคยเพิ่มหมวดใหม่แล้วลืม 2 จุดจนหน้า `/alerts` พังทั้งหน้า

**Files:**
- Modify: `src/lib/alerts/registry.ts`
- Modify: `src/lib/alerts.ts`
- Modify: `src/components/alerts/alerts-board.tsx:36`
- Modify: `src/app/(main)/alerts/page.tsx:34`

**Interfaces:**
- Consumes: `getM365OrphanLicenses()` (Task 5)
- Produces: `AlertCategoryKey` ค่าใหม่ `"m365OrphanLicense"` และฟิลด์ `Alerts.m365OrphanLicense: AlertItem[]`

- [ ] **Step 1: เพิ่มหมวดใน registry (จุดที่ 1/4)**

ใน `src/lib/alerts/registry.ts`:

เพิ่ม `"m365OrphanLicense"` ต่อท้าย union `AlertCategoryKey`:

```ts
  | "pendingAccessRequests" | "agentOffline" | "agentEdrMissing" | "agentCriticalChange"
  | "m365OrphanLicense";
```

เพิ่ม `"employee"` เข้า union `AlertEntity`:

```ts
export type AlertEntity = "asset" | "component" | "ticket" | "request" | "pm" | "stock" | "contract" | "loan" | "software" | "access_request" | "agent_device" | "employee";
```

เพิ่มรายการนี้ต่อท้าย array `ALERT_CATEGORIES` (ในกลุ่ม "กองงานสะสม"):

```ts
  { key: "m365OrphanLicense", title: "พ้นสภาพแล้วแต่ยังมี M365 license", digestLabel: "💸 M365 license ค้างพนักงานพ้นสภาพ", icon: UserX, severity: "warning", empty: "ไม่มี license ค้างพนักงานพ้นสภาพ", href: "/settings/m365-sync", surfaces: QUIET, kind: "state", entity: "employee", redRule: "never" },
```

- [ ] **Step 2: ต่อข้อมูลจริงใน alerts.ts (จุดที่ 2/4)**

ใน `src/lib/alerts.ts`:

เพิ่ม import:

```ts
import { getM365OrphanLicenses } from "@/lib/m365-sync";
```

เพิ่มฟิลด์ใน `type Alerts` (วางต่อจาก `agentCriticalChange`):

```ts
  m365OrphanLicense: AlertItem[]; // พนักงานพ้นสภาพแต่ยังถือ M365 license (เสียค่า seat เปล่า)
```

เพิ่ม `getM365OrphanLicenses()` เข้า `Promise.all` ก้อนใหญ่ (ท้ายสุดของ array) แล้วรับเป็น `m365OrphanRows`:

```ts
  const [warrantyRows, /* ...ของเดิมทั้งหมด... */, agentCriticalChangeRows, m365OrphanRows] = await Promise.all([
    /* ...ของเดิมทั้งหมด... */,
    getM365OrphanLicenses(),
  ]);
```

สร้างรายการ alert ต่อจาก `agentCriticalChange`:

```ts
  const m365OrphanLicense: AlertItem[] = m365OrphanRows.map((o) => ({
    entityId: o.employeeId, conditionParts: o.plan,
    name: o.fullName, sub: `ยังถือ Microsoft 365 ${o.plan} อยู่ทั้งที่พ้นสภาพแล้ว`,
    href: "/settings/m365-sync", days: null,
  }));
```

เพิ่มเข้า `applyAcks`:

```ts
    agentOffline, agentEdrMissing, agentCriticalChange, m365OrphanLicense,
  }, now);
```

- [ ] **Step 3: ต่อ type ฝั่ง client (จุดที่ 3/4 และ 4/4)**

ใน `src/components/alerts/alerts-board.tsx` เพิ่มบรรทัดต่อจาก `agentCriticalChange`:

```ts
  m365OrphanLicense: AlertItem[];
```

ใน `src/app/(main)/alerts/page.tsx` เพิ่มบรรทัดต่อจาก `agentCriticalChange: a.agentCriticalChange,`:

```ts
          m365OrphanLicense: a.m365OrphanLicense,
```

- [ ] **Step 4: ยืนยันว่าไม่ตกหล่นจุดไหน**

Run: `npx tsc --noEmit`
Expected: ไม่มี output — ถ้าตกจุดใดจุดหนึ่ง type จะไม่ตรงกันและ error ตรงนี้

Run: `grep -rn "m365OrphanLicense" src/lib/alerts/registry.ts src/lib/alerts.ts src/components/alerts/alerts-board.tsx "src/app/(main)/alerts/page.tsx" | wc -l`
Expected: ตัวเลข ≥ 6 (registry 2 บรรทัด + alerts.ts 3 + board 1 + page 1)

- [ ] **Step 5: Commit**

```bash
git add src/lib/alerts/registry.ts src/lib/alerts.ts src/components/alerts/alerts-board.tsx "src/app/(main)/alerts/page.tsx"
git commit -m "feat: alert on M365 licenses still held by departed employees"
```

---

### Task 9: หน้าตั้งค่า /settings/m365-sync

**Files:**
- Create: `src/app/(main)/settings/m365-sync/page.tsx`
- Create: `src/app/(main)/settings/m365-sync/m365-sync-client.tsx`

**Interfaces:**
- Consumes: `loadM365Dashboard()` (Task 5) · `runM365SyncNow()`, `saveM365SkuMapping()` (Task 5)
- Produces: route `/settings/m365-sync` (เป็นปลายทางของ `href` ในหมวด alert จาก Task 8)

- [ ] **Step 1: เขียน server page**

สร้าง `src/app/(main)/settings/m365-sync/page.tsx`:

```tsx
export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { requireAdmin } from "@/lib/actions/_session";
import { loadM365Dashboard } from "@/lib/m365-sync";
import { M365SyncClient } from "./m365-sync-client";

export default async function M365SyncSettingsPage() {
  await requireAdmin();
  const data = await loadM365Dashboard();

  return (
    <PageShell
      title="เชื่อม Microsoft 365"
      subtitle="ดึงสถานะ license ของพนักงานจาก M365 มาแสดงในระบบ แทนการกรอกมือทีละคน"
    >
      <M365SyncClient data={data} />
    </PageShell>
  );
}
```

- [ ] **Step 2: เขียน client component**

สร้าง `src/app/(main)/settings/m365-sync/m365-sync-client.tsx`:

```tsx
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { RefreshCw, AlertTriangle, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { SectionCard } from "@/components/ui/section-card";
import { EmptyState } from "@/components/ui/empty-state";
import { runM365SyncNow, saveM365SkuMapping } from "@/lib/actions/m365";
import type { M365DashboardData } from "@/lib/m365-sync";
import type { M365PlanValue, SkuMapping } from "@/lib/m365-plan";
import { TH_TIME_ZONE } from "@/lib/utils";

function fmt(iso: string | null): string {
  if (!iso) return "ยังไม่เคย sync";
  return new Date(iso).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: TH_TIME_ZONE });
}

export function M365SyncClient({ data }: { data: M365DashboardData }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [mapping, setMapping] = useState<SkuMapping>(data.mapping);
  const [saving, setSaving] = useState(false);

  if (!data.configured) {
    return (
      <EmptyState
        icon={<AlertTriangle className="h-8 w-8" />}
        title="ยังไม่ได้ตั้งค่าการเชื่อมต่อ"
        description="ต้องตั้งค่า AZURE_TENANT_ID, AZURE_CLIENT_ID และ AZURE_CLIENT_SECRET ก่อนจึงจะใช้ฟีเจอร์นี้ได้"
      />
    );
  }

  function doSync() {
    start(async () => {
      const r = await runM365SyncNow();
      if (r.ok) { toast.success(`sync แล้ว — อัปเดต ${r.updated ?? 0} คน`); router.refresh(); }
      else toast.error(r.error ?? "sync ไม่สำเร็จ");
    });
  }

  function saveMapping() {
    setSaving(true);
    start(async () => {
      const r = await saveM365SkuMapping(mapping);
      setSaving(false);
      if (r.ok) { toast.success("บันทึกการจับคู่ license แล้ว"); router.refresh(); }
      else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={doSync} loading={pending}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" /> Sync ตอนนี้
        </Button>
        <span className="text-xs text-muted-foreground">sync ล่าสุด: {fmt(data.lastSyncAt)}</span>
      </div>

      {data.syncError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="m-0 leading-relaxed">
            ดึงข้อมูลจาก Microsoft 365 ไม่สำเร็จ: {data.syncError} — ตัวเลขด้านล่างเป็นข้อมูลจากการ sync ครั้งล่าสุด
          </p>
        </div>
      )}

      <SectionCard title="จับคู่ license ของ Microsoft 365 กับแพ็กเกจในระบบ">
        {data.skuError ? (
          <p className="text-xs text-destructive">ดึงรายการ license ไม่สำเร็จ: {data.skuError}</p>
        ) : data.skus.length === 0 ? (
          <p className="text-xs text-muted-foreground">ไม่พบ license ใน tenant นี้</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-2xs uppercase tracking-wider text-muted-foreground">
                    <th className="py-1.5 text-left font-medium">License ใน Microsoft 365</th>
                    <th className="py-1.5 text-right font-medium">ใช้ไป / ทั้งหมด</th>
                    <th className="py-1.5 text-right font-medium">นับเป็นแพ็กเกจ</th>
                  </tr>
                </thead>
                <tbody>
                  {data.skus.map((s) => (
                    <tr key={s.skuId} className="border-b border-border/50 last:border-0">
                      <td className="py-1.5 font-mono text-foreground">{s.skuPartNumber}</td>
                      <td className="py-1.5 text-right tabular-nums text-muted-foreground">{s.consumed} / {s.enabled}</td>
                      <td className="py-1.5 text-right">
                        <Select
                          aria-label={`แพ็กเกจของ ${s.skuPartNumber}`}
                          value={mapping[s.skuId] ?? "ignore"}
                          onChange={(e) => setMapping({ ...mapping, [s.skuId]: e.target.value as M365PlanValue })}
                          className="ml-auto w-36"
                        >
                          <option value="ignore">ไม่นับ</option>
                          <option value="basic">Basic</option>
                          <option value="standard">Standard</option>
                        </Select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button className="mt-3" onClick={saveMapping} loading={saving}>บันทึกการจับคู่</Button>
          </>
        )}
      </SectionCard>

      <SectionCard title={`บัญชี M365 ที่หาคนตรงกันในระบบไม่เจอ (${data.unmatched.length})`}>
        {data.unmatched.length === 0 ? (
          <p className="text-xs text-muted-foreground">ทุกบัญชีที่มี license จับคู่กับพนักงานในระบบได้ครบ</p>
        ) : (
          <>
            <p className="mb-2 text-2xs text-muted-foreground">
              อาจเป็นพนักงานที่ยังไม่ได้เพิ่มในระบบ หรืออีเมลในทะเบียนพนักงานไม่ตรงกับที่ใช้จริงใน M365
            </p>
            <ul className="space-y-1">
              {data.unmatched.map((u) => (
                <li key={u.mail} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card/60 px-3 py-1.5 text-xs">
                  <span className="font-mono text-foreground">{u.mail}</span>
                  <span className="text-muted-foreground">{u.plan}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </SectionCard>

      <SectionCard
        title={`พ้นสภาพแล้วแต่ยังมี license (${data.orphans.length})`}
        icon={<UserX className="h-4 w-4 text-warm" aria-hidden="true" />}
      >
        {data.orphans.length === 0 ? (
          <p className="text-xs text-muted-foreground">ไม่มี license ค้างพนักงานพ้นสภาพ</p>
        ) : (
          <>
            <p className="mb-2 text-2xs text-muted-foreground">
              ถอด license ที่ Microsoft 365 admin center เพื่อประหยัดค่าใช้จ่ายรายเดือน
            </p>
            <ul className="space-y-1">
              {data.orphans.map((o) => (
                <li key={o.employeeId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warm/30 bg-warm/10 px-3 py-1.5 text-xs">
                  <span className="text-foreground">{o.fullName}</span>
                  <span className="text-warm">{o.plan}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </SectionCard>

      <Link href="/settings?tab=emp" className="inline-block text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground">
        ไปที่ทะเบียนพนักงาน
      </Link>
    </div>
  );
}
```

- [ ] **Step 3: ยืนยัน compile + กฎ palette**

Run: `npx tsc --noEmit`
Expected: ไม่มี output

Run: `npm test 2>&1 | grep -E "^# (tests|pass|fail)"`
Expected: จำนวน fail เท่าเดิมกับ baseline (ถ้าเพิ่มขึ้น ให้เช็คว่าใช้ Tailwind palette ตายตัวหรือลืม `aria-label`)

- [ ] **Step 4: Commit**

```bash
git add "src/app/(main)/settings/m365-sync"
git commit -m "feat: add M365 sync settings page"
```

---

### Task 10: เกาะ cron รายวัน + badge ที่มาของค่าในทะเบียนพนักงาน

**Files:**
- Modify: `src/app/api/cron/notify/route.ts`
- Modify: `src/components/settings/people-directory.tsx` (ProfileDrawer โหมดอ่าน + โหมดแก้ไข)
- Modify: `src/lib/actions/masterdata.ts` (`updateEmployee` ตั้ง `m365PlanManualOverride`)
- Modify: `src/app/(main)/settings/page.tsx` + `src/components/settings/settings-client.tsx` (ส่ง 2 ฟิลด์ใหม่ต่อ)

**Interfaces:**
- Consumes: `syncM365Licenses()` (Task 5)
- Produces: ไม่มีของใหม่ให้ task อื่นใช้ (งานปิดท้าย)

⚠️ ระวังกับดักที่เพิ่งเจอมาแล้วในงานก่อนหน้า: `settings-client.tsx` มี type `EmpCard` + `empToPerson()` ที่ต้องส่งฟิลด์ใหม่ต่อด้วย ไม่งั้นค่าจะหายระหว่างทางและ TypeScript จับไม่ได้ (เพราะส่งเป็นตัวแปร ไม่ใช่ object literal)

- [ ] **Step 1: เรียก sync จาก cron ที่มีอยู่แล้ว**

ใน `src/app/api/cron/notify/route.ts` เพิ่ม import:

```ts
import { syncM365Licenses } from "@/lib/m365-sync";
```

แล้วเพิ่มบล็อกนี้ต่อจากบล็อก `cleanupAgentComputersRetention()`:

```ts
  // sync license จาก Microsoft 365 — เกาะ cron ตัวนี้เพราะ Vercel แผนฟรีจำกัด cron ไว้ 2 ตัว/โปรเจกต์
  // และใช้เต็มโควตาแล้ว (backup + notify) แยก try/catch เองเหมือน housekeeping ตัวอื่น: sync พังต้องไม่
  // ทำให้ digest รายวันไม่ส่ง
  try {
    await syncM365Licenses();
  } catch {
    // เงียบไว้ — ลองใหม่พรุ่งนี้ ไม่ใช่เรื่องเร่งด่วน
  }
```

- [ ] **Step 2: ส่งฟิลด์ใหม่ผ่านชั้น settings**

ใน `src/app/(main)/settings/page.tsx` → `empCards` เพิ่ม 2 บรรทัดต่อจาก `m365Plan: e.m365Plan,`:

```ts
    m365PlanManualOverride: e.m365PlanManualOverride,
    m365LastSyncAt: e.m365LastSyncAt ? e.m365LastSyncAt.toISOString() : null,
```

ใน `src/components/settings/settings-client.tsx` → `type EmpCard` เพิ่ม:

```ts
  m365PlanManualOverride: boolean; m365LastSyncAt: string | null;
```

และใน `empToPerson()` เพิ่มต่อจาก `m365Plan: e.m365Plan,`:

```ts
    m365PlanManualOverride: e.m365PlanManualOverride, m365LastSyncAt: e.m365LastSyncAt,
```

ใน `src/components/settings/people-directory.tsx` → `type Person` เพิ่ม:

```ts
  /** เฉพาะ kind=employee — ที่มาของค่า m365Plan (sync จาก M365 หรือ IT กรอกเอง) */
  m365PlanManualOverride?: boolean;
  m365LastSyncAt?: string | null;
```

- [ ] **Step 3: โชว์ badge ที่มาของค่า**

ใน `src/components/settings/people-directory.tsx` โหมดอ่านของ `ProfileDrawer` แทนที่บรรทัดในการ์ด Microsoft 365:

```tsx
                      {m.m365Plan == null && <span className="text-[11px] text-muted-foreground">— กด “แก้ไขข้อมูล” เพื่อระบุ</span>}
```

ด้วย:

```tsx
                      {m.m365Plan == null && <span className="text-[11px] text-muted-foreground">— กด “แก้ไขข้อมูล” เพื่อระบุ</span>}
                      {m.m365Plan != null && (
                        <span className="text-[11px] text-muted-foreground">
                          {m.m365PlanManualOverride
                            ? "· ✍️ กรอกเอง (ระบบจะไม่ sync ทับ)"
                            : m.m365LastSyncAt
                              ? "· 🔄 sync จาก Microsoft 365"
                              : ""}
                        </span>
                      )}
```

- [ ] **Step 4: ตั้ง manualOverride เมื่อ IT แก้เอง**

ใน `src/lib/actions/masterdata.ts` → `updateEmployee` แทนที่บรรทัด:

```ts
        ...(input.m365Plan !== undefined ? { m365Plan: input.m365Plan || null } : {}),
```

ด้วย:

```ts
        // แก้ผ่านฟอร์มนี้ = คนตั้งใจกรอกเอง → กัน sync จาก M365 มาเขียนทับตลอดไป
        // (การเขียนกลับจาก Graph เองใช้ path อื่นและตั้ง manualOverride=false ไว้แล้ว)
        ...(input.m365Plan !== undefined ? { m365Plan: input.m365Plan || null, m365PlanManualOverride: true } : {}),
```

- [ ] **Step 5: ยืนยันทั้งหมด**

Run: `npx tsc --noEmit`
Expected: ไม่มี output

Run: `npm test 2>&1 | grep -E "^# (tests|pass|fail)"`
Expected: จำนวน fail เท่าเดิมกับ baseline

- [ ] **Step 6: Commit**

```bash
git add src/app/api/cron/notify/route.ts "src/app/(main)/settings/page.tsx" src/components/settings/settings-client.tsx src/components/settings/people-directory.tsx src/lib/actions/masterdata.ts
git commit -m "feat: run M365 sync from daily cron and show plan source in employee profile"
```

---

## Manual Verification (หลังทำครบทุก Task)

ทำตามลำดับนี้ — แต่ละข้อพึ่งข้อก่อนหน้า:

1. ตั้ง env `AZURE_TENANT_ID`/`AZURE_CLIENT_ID`/`AZURE_CLIENT_SECRET` จาก App Registration ที่ grant admin consent ให้ `User.ReadWrite.All` + `Organization.Read.All` แล้ว
2. เปิด `/settings/m365-sync` → เห็นรายการ SKU จริงของ tenant → จับคู่ Basic/Standard → บันทึก → กด "Sync ตอนนี้" → เช็คว่า `m365Plan` ของพนักงานในหน้า `/settings?tab=emp` ตรงกับความจริงใน M365 admin center
3. เปิดโปรไฟล์พนักงานที่ sync มา → เห็น badge "🔄 sync จาก Microsoft 365" → กด "แก้ไขข้อมูล" เปลี่ยนแพ็กเกจแล้วบันทึก → badge เปลี่ยนเป็น "✍️ กรอกเอง" → กด "Sync ตอนนี้" อีกครั้ง → ค่าที่แก้มือต้อง**ไม่**ถูกเขียนทับ
4. **ยื่นใบจากฟอร์มสาธารณะ `/access-request` โดยติ๊ก Microsoft 365** → ต้องส่งผ่าน (ยืนยันว่าบั๊ก Task 1 แก้แล้ว)
5. เดินใบนั้นผ่านสายอนุมัติจนครบ → เปิดหน้าใบคำขอ → **บัญชี M365 ถูกสร้างให้แล้วโดยไม่มีใครกดอะไร** เห็นการ์ด "บัญชี Microsoft 365" พร้อม UPN จริง และงาน "อีเมล" ในเช็คลิสต์ติ๊กให้แล้ว ส่วนงาน m365Plan ยังค้าง
6. เลือก Basic/Standard → กด "ผูก license" → เช็คใน M365 admin center ว่า license ขึ้นจริง และงาน m365Plan ติ๊กให้เอง
7. กด "ออกรหัสผ่านใหม่" → รหัสโชว์ครั้งเดียว กดคัดลอกได้ → refresh หน้าแล้วรหัสหายไป → ล็อกอิน M365 ด้วยรหัสนั้นได้จริงและถูกบังคับเปลี่ยนรหัสตอนเข้าครั้งแรก
8. ยืนยันว่าไม่มีรหัสผ่านหลงเหลือใน DB: `SELECT password_enc FROM access_request_accounts WHERE request_id = <id>;` ต้องเป็น `NULL` ทุกแถว
9. ทดสอบชื่อซ้ำ: ยื่นใบใหม่ที่ขอ username เดียวกับที่เพิ่งสร้าง → อนุมัติครบ → ต้องได้บัญชีที่ต่อเลขท้าย (`somchai1@...`) ไม่ค้าง ไม่พัง
10. **ทดสอบ Graph ล่ม**: เปลี่ยน `AZURE_CLIENT_SECRET` ให้ผิดชั่วคราว → อนุมัติใบใหม่จนครบ → การอนุมัติต้องยังสำเร็จ ใบเปลี่ยนเป็น provisioning ตามปกติ และงาน "อีเมล" ค้างอยู่พร้อมโน้ตบอกสาเหตุ (ไม่ใช่หน้าพัง/ใบค้างครึ่งทาง)
11. ทำให้พนักงานที่มี license พ้นสภาพ (ปิดใช้งานในหน้าทะเบียน) → เปิด `/alerts` และกระดิ่ง → เห็นหมวด "พ้นสภาพแล้วแต่ยังมี M365 license" และกดแล้วมาที่ `/settings/m365-sync`
12. เช็คจอ 375px ว่าหน้า `/settings/m365-sync` และการ์ดบัญชี M365 ในหน้าใบคำขอไม่ล้นแนวนอน
