# แผน 2/3: ยืม-คืน — Migration ชุดส่งมอบ/รับคืน + เช็คลิสต์ของแถม + ยืมหลายเครื่อง

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** บันทึก chain of custody จริงของการยืม-คืนอุปกรณ์ — ใครส่งมอบ ใครรับ เมื่อไร สภาพเครื่องเป็นอย่างไร
ของแถมครบไหม พร้อมลายเซ็น — และให้พนักงานยืมได้หลายเครื่องในคำขอเดียวด้วยรหัสติดตามเดียว

**Architecture:** เพิ่มฟิลด์ลง `AssetLoan` ที่มีอยู่แล้ว (ไม่แยกตาราง เพราะ 1 แถวยังคือ 1 การยืม 1 เครื่อง)
พร้อมตารางลูก `AssetLoanAttachment` เก็บรูป แยกจากตัวเช็คลิสต์ที่เก็บเป็น `Json` สำเนาในแถวเอง
(ไม่ผูกกลับไปที่ `Asset.loanAccessories` ที่เป็นแค่ค่าตั้งต้น) ฟอร์มส่งมอบ/รับคืนใช้คอมโพเนนต์เดียวกัน
พารามิเตอร์ด้วย `phase: "handover" | "return"` แทนการสร้างสองไฟล์ที่โครงเหมือนกันทุกประการ

**Tech Stack:** Next.js 15 (App Router) · React 19 · Prisma · Supabase Storage · TypeScript · `node:test`

## Global Constraints

- **ห้ามรัน `npm run build` ขณะ `next dev` ทำงานอยู่**
- **ห้ามรัน `prisma migrate dev` หรือ `migrate reset`** — shadow DB replay พังในรีโปนี้ ใช้
  `prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script`
  แล้วอ่าน SQL เองทุกบรรทัดก่อน apply ด้วย `prisma migrate deploy`
- **ห้ามส่ง React component (ไอคอน lucide) เป็น prop จาก server component ไป client component**
  ส่งเป็น string key แล้วให้ client map เอง
- **`.env.local` ชี้ไปที่ Supabase project จริงตัวเดียว ไม่มี staging** — คำสั่งที่แตะ DB
  (migrate diff/deploy, generate) ต้องให้ controller/ผู้ใช้รันเอง ไม่ใช่ subagent
- ข้อความ UI ทั้งหมดเป็นภาษาไทย
- เทสใหม่ทุกไฟล์ใช้ `node:test` + `node:assert/strict` วางคู่ไฟล์ที่เทส · รัน `npx tsx --test <path>`
- ตรวจ type: `npx tsc --noEmit` — มี error เดิม 68 จุดในโมดูล kb/pm-labels/agent-computers ที่ไม่เกี่ยวกับงานนี้
- `git commit` ทุก task ลงท้ายด้วย `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>`
- `media.ts`'s `ActionResult = { ok: boolean; error?: string }` — **ต่างจาก** `loans.ts`'s
  `ActionResult = { success: boolean; error?: string; id?: number }` — อย่าสลับกันตอนเขียนโค้ด

---

## File Structure

| ไฟล์ | หน้าที่ | Task |
|---|---|---|
| `prisma/schema.prisma` + migration | enum ใหม่ 2 ตัว, `Asset.loanAccessories`, ฟิลด์ handover/return บน `AssetLoan`, `AssetLoan.requestGroupToken`, `AssetLoanAttachment` | 1 |
| `src/lib/actions/loans.ts` | rewrite `markLoanPickedUp`/`markLoanReturned`, ลบ `saveLoanSignature` ที่ตายแล้ว, เพิ่ม `setAssetLoanAccessories` | 2 |
| `src/lib/actions/media.ts` | เพิ่ม `uploadLoanAttachment`/`removeLoanAttachment` | 3 |
| `src/lib/actions/lookups.ts` | เพิ่ม `searchItStaff` | 4 |
| `src/components/assets/employee-combobox.tsx` | เพิ่ม prop `search` (optional, default `searchEmployees`) | 4 |
| `src/components/loans/loan-accessories-editor.tsx` | UI เพิ่ม/ลบรายการของแถม ใช้ทั้งตอนตั้งเครื่องยืมได้และตอนส่งมอบ | 5 |
| `src/app/(main)/assets/item/[assetId]/page.tsx` | ต่อ editor เข้ากับหน้าเครื่อง (แก้ไฟล์เดิม) | 6 |
| `src/components/loans/loan-custody-dialog.tsx` | ฟอร์มส่งมอบ/รับคืน (component เดียว 2 phase) | 7 |
| `src/components/loans/loans-view.tsx` | เปลี่ยนปุ่ม "รับเครื่องแล้ว"/"คืนแล้ว" ให้เปิด dialog (แก้ไฟล์เดิม) | 8 |
| `src/app/loan-request/loan-device-picker.tsx` | radio → checkbox หลายเครื่อง (แก้ไฟล์เดิม) | 9 |
| `src/app/loan-request/loan-request-form.tsx` | state array + แถบสรุป (แก้ไฟล์เดิม) | 9 |
| `src/app/api/loan-request/route.ts` | `assetIds[]` + `requestGroupToken` + สร้างหลายแถวไม่ล้มทั้งคำขอ (แก้ไฟล์เดิม) | 9 |
| `src/components/loans/loan-status-view.tsx` + `src/app/track-loan/[token]/page.tsx` | แสดงหลายเครื่องต่อรหัสติดตามเดียว (แก้ไฟล์เดิม) | 10 |

---

## Task 1: Migration — ฟิลด์ chain of custody + เช็คลิสต์ + ยืมหลายเครื่อง

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260801000000_loan_handover_return/migration.sql` (ผ่าน `migrate diff`)

**Interfaces:**
- Consumes: ไม่มี
- Produces: ฟิลด์ Prisma ที่ Task 2-10 ทุกตัวพึ่งพา (ดูรายการด้านล่าง)

- [ ] **Step 1: เพิ่ม enum สองตัว** — วางต่อจาก `LoanStatus` (บรรทัด ~1199 ปัจจุบัน):

```prisma
enum LoanStatus {
  requested // ขอยืม (จากฟอร์มสาธารณะ) — รอ IT อนุมัติ
  approved // อนุมัติแล้ว รอมารับเครื่อง
  picked_up // รับเครื่องไปแล้ว
  returned // คืนแล้ว
  cancelled
}

/// ระดับสภาพอุปกรณ์ตอนส่งมอบ/รับคืน — ใช้ dropdown ไม่ใช่ข้อความอิสระ เพื่อให้นับสถิติได้
enum LoanConditionGrade {
  good // สมบูรณ์
  minor_flaw // มีตำหนิเล็กน้อย
  damaged // ชำรุด
}

/// ระยะที่แนบไฟล์ — แยกรูปตอนส่งมอบกับตอนรับคืน เพื่อเทียบก่อน/หลังได้
enum LoanAttachmentPhase {
  handover
  returned
}
```

- [ ] **Step 2: เพิ่ม `Asset.loanAccessories`** — วางต่อจาก `isLoanable` (บรรทัด 376 ปัจจุบัน):

```prisma
  isLoanable        Boolean            @default(false) @map("is_loanable") // ตั้งค่าได้ว่าเครื่องนี้ให้ยืมชั่วคราวได้ไหม (ส่วนใหญ่คือโน้ตบุ๊ก/แท็บเล็ตสำรอง)
  /// ของที่ต้องส่งไปพร้อมเครื่องเวลาให้ยืม (สายชาร์จ/กระเป๋า/เมาส์) — ตั้งตอนเปิด isLoanable
  /// ใช้เป็นค่าตั้งต้นของเช็คลิสต์ตอนส่งมอบ ใบยืมแต่ละใบเก็บสำเนาของตัวเองไว้ แก้เพิ่ม/ลบได้อิสระ ไม่ผูกกลับมาที่นี่
  loanAccessories   String[]           @default([]) @map("loan_accessories")
```

- [ ] **Step 3: เพิ่มฟิลด์ลง `AssetLoan`** — แทนที่ทั้งโมเดล (บรรทัด 1202-1227 ปัจจุบัน) ด้วย:

```prisma
model AssetLoan {
  id              Int        @id @default(autoincrement())
  loanNo          String     @unique @map("loan_no") @db.VarChar(30)
  assetId         Int        @map("asset_id")
  borrowerName    String     @map("borrower_name") @db.VarChar(100)
  borrowerSurname String?    @map("borrower_surname") @db.VarChar(100)
  borrowerPhone   String?    @map("borrower_phone") @db.VarChar(30)
  departmentId    Int?       @map("department_id")
  purpose         String
  startDate       DateTime   @map("start_date") @db.Date
  endDate         DateTime   @map("end_date") @db.Date
  status          LoanStatus @default(requested)
  /// ลายเซ็นผู้ยืม ณ ตอนส่งคำขอผ่านฟอร์มสาธารณะ — คนละอย่างกับ handoverSignaturePath/returnedSignaturePath
  signaturePath   String?    @map("signature_path")
  trackToken      String?    @unique @map("track_token") @db.VarChar(8)
  /// ใบยืมหลายแถวที่เกิดจากการส่งฟอร์มครั้งเดียวกันมีค่านี้ตรงกัน (ยืมหลายเครื่องในคำขอเดียว)
  /// ไม่ unique โดยตั้งใจ — คนละอย่างกับ trackToken ที่ยัง unique ต่อแถว
  requestGroupToken String?  @map("request_group_token") @db.VarChar(8)
  ipAddress       String?    @map("ip_address") @db.VarChar(45) // สำหรับ rate-limit คำขอจากฟอร์มสาธารณะ (ไม่ล็อกอิน)
  note            String?
  createdByEmail  String?    @map("created_by_email") @db.VarChar(120)
  createdAt       DateTime   @default(now()) @map("created_at")
  updatedAt       DateTime   @updatedAt @map("updated_at")

  // ── ส่งมอบ ──
  handoverAt              DateTime?            @map("handover_at") @db.Date
  handoverByEmployeeId    Int?                 @map("handover_by_employee_id")
  handoverByName          String?              @map("handover_by_name") @db.VarChar(100)
  handoverToEmployeeId    Int?                 @map("handover_to_employee_id")
  handoverToName          String?              @map("handover_to_name") @db.VarChar(100)
  handoverCondition       LoanConditionGrade?  @map("handover_condition")
  handoverNote            String?              @map("handover_note")
  /// สำเนาเช็คลิสต์ตอนส่งมอบ [{name, included}] — ไม่ผูกกลับ Asset.loanAccessories
  handoverAccessories     Json?                @map("handover_accessories")
  handoverSignaturePath   String?              @map("handover_signature_path")

  // ── รับคืน ──
  returnedAt              DateTime?            @map("returned_at") @db.Date
  returnedByEmployeeId    Int?                 @map("returned_by_employee_id")
  returnedByName          String?              @map("returned_by_name") @db.VarChar(100)
  returnedToEmployeeId    Int?                 @map("returned_to_employee_id")
  returnedToName          String?              @map("returned_to_name") @db.VarChar(100)
  returnedCondition       LoanConditionGrade?  @map("returned_condition")
  returnedNote            String?              @map("returned_note")
  returnedAccessories     Json?                @map("returned_accessories")
  returnedSignaturePath   String?              @map("returned_signature_path")

  asset          Asset                @relation(fields: [assetId], references: [id], onDelete: Cascade)
  department     Department?          @relation(fields: [departmentId], references: [id])
  handoverBy     Employee?            @relation("LoanHandoverBy", fields: [handoverByEmployeeId], references: [id])
  handoverTo     Employee?            @relation("LoanHandoverTo", fields: [handoverToEmployeeId], references: [id])
  returnedBy     Employee?            @relation("LoanReturnedBy", fields: [returnedByEmployeeId], references: [id])
  returnedTo     Employee?            @relation("LoanReturnedTo", fields: [returnedToEmployeeId], references: [id])
  attachments    AssetLoanAttachment[]

  @@index([assetId, startDate, endDate])
  @@index([requestGroupToken])
  @@map("asset_loans")
}

model AssetLoanAttachment {
  id              Int                  @id @default(autoincrement())
  loanId          Int                  @map("loan_id")
  phase           LoanAttachmentPhase
  filePath        String               @map("file_path")
  fileName        String?              @map("file_name") @db.VarChar(200)
  contentType     String?              @map("content_type") @db.VarChar(100)
  uploadedByEmail String?              @map("uploaded_by_email") @db.VarChar(120)
  createdAt       DateTime             @default(now()) @map("created_at")

  loan AssetLoan @relation(fields: [loanId], references: [id], onDelete: Cascade)

  @@index([loanId])
  @@map("asset_loan_attachments")
}
```

> ทุกฟิลด์ใหม่ nullable หรือมี default — ไม่กระทบใบยืมเดิมที่มีอยู่

- [ ] **Step 4: เพิ่ม back-relation ฝั่ง `Employee`** — หา `model Employee {` แล้วเพิ่ม 4 บรรทัดนี้
  ต่อจาก relation อื่นๆ ที่มีอยู่แล้ว (เช่นบรรทัดที่มี `assignedAssets Asset[]`):

```prisma
  loanHandoversGiven    AssetLoan[] @relation("LoanHandoverBy")
  loanHandoversReceived AssetLoan[] @relation("LoanHandoverTo")
  loanReturnsGiven      AssetLoan[] @relation("LoanReturnedBy")
  loanReturnsReceived   AssetLoan[] @relation("LoanReturnedTo")
```

- [ ] **Step 5: generate migration SQL (controller รันเอง — ไม่ใช่ subagent)**

```bash
mkdir -p prisma/migrations/20260801000000_loan_handover_return
npx prisma migrate diff \
  --from-url "$DATABASE_URL" \
  --to-schema-datamodel prisma/schema.prisma \
  --script > prisma/migrations/20260801000000_loan_handover_return/migration.sql
```

**อ่าน SQL ที่ได้ทุกบรรทัดก่อนไปต่อ** — ต้องเห็นแค่: `CREATE TYPE` 2 อัน (enum), `ALTER TABLE assets ADD COLUMN loan_accessories`,
`ALTER TABLE asset_loans ADD COLUMN` ~16 คอลัมน์ + index, `CREATE TABLE asset_loan_attachments` + index
**ถ้าเห็น `DROP` หรือ `ALTER COLUMN ... SET NOT NULL` ที่ไม่เกี่ยวกับงานนี้ ให้หยุดแล้วรายงาน** (เคยเจอ migration diff
ดึง drift ที่ไม่เกี่ยวข้องมาด้วยในงานก่อนหน้า — ดู `.superpowers/sdd/progress.md` ส่วน Maintenance Visit Task 1)

- [ ] **Step 6: apply (controller รันเอง)**

```bash
npx prisma migrate deploy
npx prisma generate
```

- [ ] **Step 7: ตรวจ**

```bash
npx tsc --noEmit 2>&1 | grep -E "loans|asset-loan"
```
คาดว่า: ไม่มี error ใหม่ (error เดิม 68 จุดยังอยู่ ไม่เกี่ยว)

- [ ] **Step 8: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260801000000_loan_handover_return
git commit -m "$(cat <<'EOF'
feat(db): add loan handover/return chain-of-custody and multi-item request fields

Adds symmetric handover/return field sets to AssetLoan (who handed over,
who received, when, condition grade, note, accessory checklist snapshot,
signature), a loan_accessories default checklist on Asset, an
AssetLoanAttachment table for before/after condition photos, and a
non-unique requestGroupToken so multiple AssetLoan rows created from one
form submission can share a single tracking code while each device keeps
its own independent approval/pickup/return lifecycle.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: Server actions — ส่งมอบ/รับคืน/เช็คลิสต์

**Files:**
- Modify: `src/lib/actions/loans.ts`

**Interfaces:**
- Consumes: schema จาก Task 1
- Produces:

```ts
export type LoanConditionGrade = "good" | "minor_flaw" | "damaged";
export type LoanAccessoryItem = { name: string; included: boolean };

export type LoanCustodyInput = {
  at: string; // YYYY-MM-DD
  byEmployeeId: number | null; by: string;
  toEmployeeId: number | null; to: string;
  condition: LoanConditionGrade;
  note?: string | null;
  accessories: LoanAccessoryItem[];
  signatureDataUrl?: string | null;
};

markLoanPickedUp(id: number, input: LoanCustodyInput): Promise<ActionResult>
markLoanReturned(id: number, input: LoanCustodyInput): Promise<ActionResult>
setAssetLoanAccessories(assetId: number, items: string[]): Promise<ActionResult>
```

`saveLoanSignature` **ถูกลบ** — ไม่มี caller ที่ไหนเรียกใช้เลย (ตรวจแล้วด้วย grep) และหน้าที่ของมันถูกดูดเข้า
`markLoanPickedUp`/`markLoanReturned` ผ่าน `input.signatureDataUrl` แทน

- [ ] **Step 1: แทนที่ทั้งไฟล์**

```ts
"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { nextLoanNo, parseLoanRunning } from "@/lib/utils/loan-no";
import { assetHasLoanConflict } from "@/lib/queries/loan-conflicts";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { purgeMedia } from "@/lib/storage-cleanup";

export type ActionResult = { success: boolean; error?: string; id?: number };
export type LoanConditionGrade = "good" | "minor_flaw" | "damaged";
export type LoanAccessoryItem = { name: string; included: boolean };

export type LoanCustodyInput = {
  at: string;
  byEmployeeId: number | null;
  by: string;
  toEmployeeId: number | null;
  to: string;
  condition: LoanConditionGrade;
  note?: string | null;
  accessories: LoanAccessoryItem[];
  signatureDataUrl?: string | null;
};

function revalidateAll() {
  revalidatePath("/loans");
  revalidateTag("dashboard-alerts");
  revalidatePath("/today");
}

async function issueLoanNo(db: Prisma.TransactionClient, startDate: Date): Promise<string> {
  const buddhistYear = startDate.getFullYear() + 543;
  for (let attempt = 0; ; attempt++) {
    const latest = await db.assetLoan.findFirst({
      where: { loanNo: { startsWith: `LN-${buddhistYear}-` } },
      orderBy: { loanNo: "desc" },
      select: { loanNo: true },
    });
    const lastRunning = latest ? parseLoanRunning(latest.loanNo, buddhistYear) : 0;
    const loanNo = nextLoanNo(startDate.getFullYear(), lastRunning);
    const exists = await db.assetLoan.findUnique({ where: { loanNo }, select: { id: true } });
    if (!exists) return loanNo;
    if (attempt >= 4) throw new Error("ออกเลขที่ยืมไม่สำเร็จ กรุณาลองใหม่");
  }
}

/** IT สร้างรายการยืมให้เองโดยตรง (อนุมัติทันที) — ต่างจาก createLoanRequest ที่มาจากฟอร์มสาธารณะ (สถานะ requested รอตรวจ) */
export async function createLoanDirect(input: {
  assetId: number; borrowerName: string; borrowerSurname?: string | null; borrowerPhone?: string | null;
  departmentId?: number | null; purpose: string; startDate: string; endDate: string; note?: string | null;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("asset:write");
    const borrowerName = input.borrowerName.trim();
    if (!borrowerName) return { success: false, error: "กรุณากรอกชื่อผู้ยืม" };
    const startDate = new Date(input.startDate);
    const endDate = new Date(input.endDate);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return { success: false, error: "วันที่ไม่ถูกต้อง" };
    if (endDate < startDate) return { success: false, error: "วันคืนต้องไม่ก่อนวันเริ่มยืม" };

    let createdId: number;
    try {
      createdId = await prisma.$transaction(async (tx) => {
        const conflict = await assetHasLoanConflict(tx, input.assetId, startDate, endDate);
        if (conflict) throw new Error("เครื่องนี้ถูกจองในช่วงเวลาที่เลือกแล้ว");
        const loanNo = await issueLoanNo(tx, startDate);
        const created = await tx.assetLoan.create({
          data: {
            loanNo, assetId: input.assetId, borrowerName,
            borrowerSurname: input.borrowerSurname?.trim() || null,
            borrowerPhone: input.borrowerPhone?.trim() || null,
            departmentId: input.departmentId ?? null,
            purpose: input.purpose.trim(), startDate, endDate,
            status: "approved", note: input.note?.trim() || null, createdByEmail: op.email ?? null,
          },
          select: { id: true },
        });
        return created.id;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (e) {
      if ((e as { code?: string }).code === "P2034") {
        return { success: false, error: "มีคนกำลังจองเครื่องนี้พร้อมกัน กรุณาลองใหม่อีกครั้ง" };
      }
      return { success: false, error: (e as Error).message };
    }
    revalidateAll();
    return { success: true, id: createdId };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

async function setStatus(id: number, status: "approved" | "cancelled"): Promise<ActionResult> {
  const existing = await prisma.assetLoan.findUnique({ where: { id }, select: { id: true } });
  if (!existing) return { success: false, error: "ไม่พบรายการยืม" };
  await prisma.assetLoan.update({ where: { id }, data: { status } });
  revalidateAll();
  return { success: true };
}

export async function approveLoan(id: number): Promise<ActionResult> {
  try { await requireCap("asset:write"); return await setStatus(id, "approved"); }
  catch (e) { return { success: false, error: (e as Error).message }; }
}
export async function cancelLoan(id: number): Promise<ActionResult> {
  try { await requireCap("asset:write"); return await setStatus(id, "cancelled"); }
  catch (e) { return { success: false, error: (e as Error).message }; }
}

/** อัปโหลดลายเซ็น (ถ้ามี) แล้วคืน path — ใช้ร่วมกันทั้ง handover/return, คืน null เงียบๆ ถ้าไม่ได้เซ็นหรือฟอร์แมตผิด */
async function uploadCustodySignature(loanId: number, phase: "handover" | "returned", dataUrl: string | null | undefined): Promise<string | null> {
  if (!dataUrl?.startsWith("data:image/png;base64,")) return null;
  const buffer = Buffer.from(dataUrl.split(",")[1], "base64");
  const path = `loans/${loanId}/${phase}-signature-${Date.now()}.png`;
  const admin = createAdminClient();
  const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, { contentType: "image/png", upsert: false });
  return error ? null : path;
}

function validateCustodyInput(input: LoanCustodyInput): string | null {
  if (!input.by.trim()) return "กรุณาเลือกผู้ส่งมอบ/ผู้รับคืน";
  if (!input.to.trim()) return "กรุณาเลือกผู้รับอุปกรณ์/ผู้คืนของ";
  const at = new Date(input.at);
  if (Number.isNaN(at.getTime())) return "วันที่ไม่ถูกต้อง";
  return null;
}

/** ขั้น "รับเครื่องแล้ว" (approved → picked_up) พร้อมข้อมูลส่งมอบเต็มชุด */
export async function markLoanPickedUp(id: number, input: LoanCustodyInput): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const err = validateCustodyInput(input);
    if (err) return { success: false, error: err };
    const existing = await prisma.assetLoan.findUnique({ where: { id }, select: { id: true, status: true } });
    if (!existing) return { success: false, error: "ไม่พบรายการยืม" };
    if (existing.status !== "approved") return { success: false, error: "ใบนี้ต้องอนุมัติก่อนถึงจะส่งมอบได้" };

    const signaturePath = await uploadCustodySignature(id, "handover", input.signatureDataUrl);
    await prisma.assetLoan.update({
      where: { id },
      data: {
        status: "picked_up",
        handoverAt: new Date(input.at),
        handoverByEmployeeId: input.byEmployeeId, handoverByName: input.by.trim(),
        handoverToEmployeeId: input.toEmployeeId, handoverToName: input.to.trim(),
        handoverCondition: input.condition,
        handoverNote: input.note?.trim() || null,
        handoverAccessories: input.accessories,
        handoverSignaturePath: signaturePath,
      },
    });
    revalidateAll();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ขั้น "คืนแล้ว" (picked_up → returned) พร้อมข้อมูลรับคืนเต็มชุด */
export async function markLoanReturned(id: number, input: LoanCustodyInput): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const err = validateCustodyInput(input);
    if (err) return { success: false, error: err };
    const existing = await prisma.assetLoan.findUnique({ where: { id }, select: { id: true, status: true } });
    if (!existing) return { success: false, error: "ไม่พบรายการยืม" };
    if (existing.status !== "picked_up") return { success: false, error: "ใบนี้ต้องอยู่ระหว่างยืมก่อนถึงจะรับคืนได้" };

    const signaturePath = await uploadCustodySignature(id, "returned", input.signatureDataUrl);
    await prisma.assetLoan.update({
      where: { id },
      data: {
        status: "returned",
        returnedAt: new Date(input.at),
        returnedByEmployeeId: input.byEmployeeId, returnedByName: input.by.trim(),
        returnedToEmployeeId: input.toEmployeeId, returnedToName: input.to.trim(),
        returnedCondition: input.condition,
        returnedNote: input.note?.trim() || null,
        returnedAccessories: input.accessories,
        returnedSignaturePath: signaturePath,
      },
    });
    revalidateAll();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ตั้งค่าว่าเครื่องนี้ให้ยืมชั่วคราวได้ไหม — ใช้ทีละเครื่องหรือ bulk ก็ได้ (ส่ง assetIds หลายตัว) */
export async function setAssetsLoanable(assetIds: number[], isLoanable: boolean): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    if (assetIds.length === 0) return { success: false, error: "ไม่ได้เลือกเครื่อง" };
    await prisma.asset.updateMany({ where: { id: { in: assetIds } }, data: { isLoanable } });
    revalidateAll();
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** แก้รายการของแถมเริ่มต้นของเครื่อง (ใบยืมที่สร้างไปแล้วเก็บสำเนาของตัวเอง ไม่เปลี่ยนตามอันนี้) */
export async function setAssetLoanAccessories(assetId: number, items: string[]): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const cleaned = items.map((s) => s.trim()).filter(Boolean);
    await prisma.asset.update({ where: { id: assetId }, data: { loanAccessories: cleaned } });
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
```

- [ ] **Step 2: ตรวจว่าไม่มีที่ไหนเรียก `saveLoanSignature` ค้างอยู่**

```bash
grep -rn "saveLoanSignature" src
```
คาดว่า: ไม่มี output เลย (ลบไปแล้วจากไฟล์นี้ และไม่เคยมี caller อยู่แล้วตามที่ตรวจไว้ก่อนเขียนแผน)

- [ ] **Step 3: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "actions/loans|loans-view|create-loan-dialog"
```
คาดว่า: มี error ที่ `loans-view.tsx` (เรียก `markLoanPickedUp(l.id, ...)`/`markLoanReturned` แบบเดิม
ที่รับแค่ `id`) — **ตั้งใจ** จะแก้ใน Task 8 ห้ามแก้ `loans-view.tsx` ใน task นี้

- [ ] **Step 4: Commit**

```bash
git add src/lib/actions/loans.ts
git commit -m "$(cat <<'EOF'
feat(loans): capture handover/return chain of custody in markLoanPickedUp/Returned

Both actions now take a full custody payload (who handed over, who
received, condition, accessory checklist, optional signature) instead of
just an id, enforcing the status transition they represent (approved ->
picked_up, picked_up -> returned) so the state machine can't be skipped.

Removed saveLoanSignature — it had no callers anywhere in the app; its
job is now absorbed into the custody payload's signatureDataUrl.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

> ⚠️ build ยังไม่ผ่านหลัง task นี้ — `loans-view.tsx` เรียก signature เก่าอยู่ Task 8 จะแก้ให้ตรง
> เป็นการตัดสินใจที่ตั้งใจ (แยกไฟล์แก้ทีละก้อน) ไม่ใช่ความผิดพลาด — บอกไว้ล่วงหน้าเพื่อไม่ให้ตกใจตอนรัน tsc

---

## Task 3: อัปโหลดรูปสภาพเครื่อง

**Files:**
- Modify: `src/lib/actions/media.ts`

**Interfaces:**
- Consumes: `AssetLoanAttachment` จาก Task 1
- Produces: `uploadLoanAttachment(loanId, formData, phase: "handover" | "returned"): Promise<{ ok: boolean; error?: string }>`,
  `removeLoanAttachment(id: number): Promise<{ ok: boolean; error?: string }>`

- [ ] **Step 1: เพิ่มสองฟังก์ชันนี้ต่อท้ายไฟล์** (หลังฟังก์ชัน `removeMaintenanceAttachment` ที่มีอยู่แล้ว —
  ยึดแพตเทิร์นเดียวกันเป๊ะ):

```ts
/** แนบรูปสภาพเครื่องตอนส่งมอบ/รับคืน — แยก phase เพื่อเทียบก่อน/หลังได้ */
export async function uploadLoanAttachment(
  loanId: number,
  formData: FormData,
  phase: "handover" | "returned"
): Promise<ActionResult> {
  try {
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!DOC_TYPES.includes(file.type)) return { ok: false, error: "รองรับรูปภาพหรือ PDF เท่านั้น" };
    if (file.size > 10 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 10MB" };
    const { email } = await requireCap("asset:write");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const path = `loans/${loanId}/${phase}-${Date.now()}-${safeName}`;
    await uploadObject(path, file, "doc");
    await prisma.assetLoanAttachment.create({
      data: { loanId, phase, filePath: path, fileName: file.name.slice(0, 200), contentType: file.type || null, uploadedByEmail: email },
    });
    revalidatePath("/loans");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeLoanAttachment(id: number): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const att = await prisma.assetLoanAttachment.findUniqueOrThrow({ where: { id } });
    await removeObjects([att.filePath]).catch(() => {});
    await prisma.assetLoanAttachment.delete({ where: { id } });
    revalidatePath("/loans");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
```

- [ ] **Step 2: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "actions/media"
```
คาดว่า: ไม่มี output

- [ ] **Step 3: Commit**

```bash
git add src/lib/actions/media.ts
git commit -m "$(cat <<'EOF'
feat(loans): add attachment upload/remove for handover/return condition photos

Mirrors uploadMaintenanceAttachment/uploadRepairAttachment exactly —
phase-tagged path (loans/{loanId}/{phase}-...) so before/after photos for
the same loan don't collide.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: ค้นหาเจ้าหน้าที่ IT + generalize EmployeeCombobox

**Files:**
- Modify: `src/lib/actions/lookups.ts`
- Modify: `src/components/assets/employee-combobox.tsx`
- Test: `src/lib/actions/lookups.test.ts` **ไม่ต้องสร้าง** — ฟังก์ชันนี้ทำ DB query ล้วน ไม่มี logic ที่แยกเทสได้
  โดยไม่ต้องมี DB (ตรงตามแพตเทิร์นของ `searchEmployees` เดิมที่ก็ไม่มีเทสเหมือนกัน)

**Interfaces:**
- Consumes: ไม่มี
- Produces: `searchItStaff(query: string): Promise<{ id: number; fullName: string; department: string | null }[]>`,
  `EmployeeCombobox` เพิ่ม prop `search?: (query: string) => Promise<Emp[]>`

- [ ] **Step 1: เพิ่ม `searchItStaff` ใน `lookups.ts`** — วางต่อจาก `searchEmployees` ที่มีอยู่แล้ว:

```ts
/**
 * ค้นหาเฉพาะพนักงานที่มีบัญชีล็อกอิน (AppUser) — ใช้เลือก "ผู้ส่งมอบ/ผู้รับคืน" ฝั่ง IT
 * ต่างจาก searchEmployees ตรงที่กรอง appUser.isActive แทนที่จะกรอง Employee.deletedAt เฉยๆ
 * เพราะในระบบนี้คนที่มีบัญชีล็อกอิน = เจ้าหน้าที่ IT โดยธรรมชาติ รายชื่ออัปเดตเองเมื่อมีคนเข้า/ออก
 */
export async function searchItStaff(query: string): Promise<
  { id: number; fullName: string; department: string | null }[]
> {
  await requireAuth();
  const rows = await prisma.employee.findMany({
    where: {
      deletedAt: null,
      appUser: { isActive: true },
      ...(query
        ? {
            OR: [
              { fullName: { contains: query, mode: "insensitive" } },
              { employeeCode: { contains: query, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: { department: true },
    orderBy: { fullName: "asc" },
    take: 25,
  });
  return rows.map((e) => ({
    id: e.id,
    fullName: e.fullName,
    department: e.department?.name ?? null,
  }));
}
```

- [ ] **Step 2: เพิ่ม prop `search` ให้ `EmployeeCombobox`** (default เป็น `searchEmployees` เดิม
  เพื่อไม่กระทบ caller เดิมที่ไม่ส่ง prop นี้มา) — แก้ 2 จุด:

  แก้ signature (บรรทัด 11-21 ปัจจุบัน):

```tsx
export function EmployeeCombobox({
  value,
  onChange,
  placeholder = "เลือกผู้เบิก...",
  allowCustom = true,
  search = searchEmployees,
}: {
  value: Emp | null;
  onChange: (emp: Emp | null) => void;
  placeholder?: string;
  allowCustom?: boolean;
  search?: (query: string) => Promise<Emp[]>;
}) {
```

  แก้ตัวเรียกใน `useEffect` (บรรทัด ~36 ปัจจุบัน) จาก `const r = await searchEmployees(query);`
  เป็น `const r = await search(query);`

- [ ] **Step 3: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "lookups|employee-combobox"
```
คาดว่า: ไม่มี output

- [ ] **Step 4: Commit**

```bash
git add src/lib/actions/lookups.ts src/components/assets/employee-combobox.tsx
git commit -m "$(cat <<'EOF'
feat(loans): search staff-with-login for the handover/return picker

searchItStaff filters on appUser.isActive instead of just Employee — the
set of people with a login account is, in this system, exactly IT staff,
and it updates itself as people join/leave without a code change (unlike
the hardcoded IT_APPROVERS list elsewhere, which this does not touch).

EmployeeCombobox takes an optional search function (default: the existing
searchEmployees) so it can be reused for this narrower staff list without
duplicating ~110 lines of combobox UI.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 5: ตัวแก้ไขรายการของแถม (ใช้ร่วม 2 จุด)

**Files:**
- Create: `src/components/loans/loan-accessories-editor.tsx`

**Interfaces:**
- Consumes: ไม่มี
- Produces: `<LoanAccessoriesEditor items={string[]} onChange={(items: string[]) => void} readOnly?: boolean />`

ใช้ 2 ที่: (ก) หน้าเครื่อง ตั้งค่าตั้งต้น (Task 6) (ข) ในฟอร์มส่งมอบ แก้ต่อใบ (Task 7) — ต่างกันแค่ว่า
ที่ไหนเก็บผล ตัว component เองไม่รู้และไม่ต้องรู้

- [ ] **Step 1: สร้างไฟล์**

```tsx
"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";

/**
 * รายการของแถมแบบเพิ่ม/ลบได้อิสระ — ใช้ทั้งตอนตั้งค่าเริ่มต้นที่ตัวเครื่อง (Asset.loanAccessories)
 * และตอนส่งมอบต่อใบ (AssetLoan.handoverAccessories) โดย component นี้ไม่รู้ว่าใครเป็นคนเก็บผล
 */
export function LoanAccessoriesEditor({
  items, onChange, readOnly = false,
}: { items: string[]; onChange: (items: string[]) => void; readOnly?: boolean }) {
  const [draft, setDraft] = useState("");

  function add() {
    const v = draft.trim();
    if (!v) return;
    onChange([...items, v]);
    setDraft("");
  }
  function remove(i: number) {
    onChange(items.filter((_, idx) => idx !== i));
  }

  return (
    <div className="space-y-2">
      {items.length === 0 && (
        <p className="text-xs text-muted-foreground">ยังไม่มีรายการของแถม</p>
      )}
      <div className="flex flex-wrap gap-1.5">
        {items.map((name, i) => (
          <span
            key={`${name}-${i}`}
            className="flex items-center gap-1 rounded-lg border border-border bg-foreground/[0.03] px-2 py-1 text-xs text-foreground"
          >
            {name}
            {!readOnly && (
              <button
                type="button"
                onClick={() => remove(i)}
                aria-label={`ลบ ${name}`}
                className="text-muted-foreground hover:text-destructive"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </span>
        ))}
      </div>
      {!readOnly && (
        <div className="flex items-center gap-1.5">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
            placeholder="เช่น สายชาร์จ, กระเป๋า, เมาส์"
            className="h-8 text-xs"
          />
          <button
            type="button"
            onClick={add}
            disabled={!draft.trim()}
            className="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-border px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> เพิ่ม
          </button>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "loan-accessories-editor"
```
คาดว่า: ไม่มี output (component ยังไม่ถูกใช้ที่ไหน แต่ต้อง compile ผ่านด้วยตัวเอง)

- [ ] **Step 3: Commit**

```bash
git add src/components/loans/loan-accessories-editor.tsx
git commit -m "$(cat <<'EOF'
feat(loans): add a reusable add/remove editor for loan accessory checklists

Enter-to-add text input + removable chips. Deliberately doesn't know
where its result is stored — Task 6 wires it to Asset.loanAccessories,
Task 7 wires a second instance to a per-loan handover snapshot.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 6: ตั้งของแถมเริ่มต้นที่หน้าเครื่อง

**Files:**
- Modify: `src/components/assets/loanable-toggle.tsx`
- Modify: `src/app/(main)/assets/item/[assetId]/page.tsx`

**Interfaces:**
- Consumes: `LoanAccessoriesEditor` จาก Task 5, `setAssetLoanAccessories` จาก Task 2
- Produces: ไม่มี (leaf UI)

- [ ] **Step 1: เพิ่มตัวแก้ไขเข้า `LoanableToggle`** — แทนที่ทั้งไฟล์:

```tsx
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarRange } from "lucide-react";
import { Card } from "@/components/ui/card";
import { setAssetsLoanable, setAssetLoanAccessories } from "@/lib/actions/loans";
import { LoanAccessoriesEditor } from "@/components/loans/loan-accessories-editor";

/** ตั้งค่าว่าเครื่องนี้เปิดให้ยืมชั่วคราวได้ไหม — โผล่ในหน้ายืม (/loans) และฟอร์มสาธารณะ /loan-request ทันทีที่เปิด */
export function LoanableToggle({ assetId, isLoanable, loanAccessories }: { assetId: number; isLoanable: boolean; loanAccessories: string[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [accessories, setAccessories] = useState(loanAccessories);

  function toggle() {
    start(async () => {
      const r = await setAssetsLoanable([assetId], !isLoanable);
      if (r.success) { toast.success(!isLoanable ? "เปิดให้ยืมได้แล้ว" : "ปิดไม่ให้ยืมแล้ว"); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  function saveAccessories(next: string[]) {
    setAccessories(next); // อัปเดต UI ทันที ไม่รอ server
    start(async () => {
      const r = await setAssetLoanAccessories(assetId, next);
      if (!r.success) toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-foreground/[0.03]">
            <CalendarRange className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-semibold text-foreground">ยืมชั่วคราวได้</p>
            <p className="text-2xs text-muted-foreground">เปิดแล้วจะโผล่ในตัวเลือกที่ /loans และฟอร์มขอยืมสาธารณะ</p>
          </div>
        </div>
        <button
          type="button" role="switch" aria-checked={isLoanable} disabled={pending} onClick={toggle}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${isLoanable ? "bg-primary" : "bg-muted"} disabled:opacity-50`}
        >
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${isLoanable ? "translate-x-5" : "translate-x-0.5"}`} />
        </button>
      </div>
      {isLoanable && (
        <div className="border-t border-border pt-3">
          <p className="mb-1.5 text-2xs font-medium uppercase tracking-wide text-muted-foreground">
            ของที่ต้องส่งไปพร้อมเครื่อง (ค่าตั้งต้นตอนส่งมอบ — แก้ต่อใบได้อิสระ)
          </p>
          <LoanAccessoriesEditor items={accessories} onChange={saveAccessories} />
        </div>
      )}
    </Card>
  );
}
```

- [ ] **Step 2: ส่ง `loanAccessories` เข้าคอมโพเนนต์** — ในไฟล์
  `src/app/(main)/assets/item/[assetId]/page.tsx` หาบรรทัด (ปัจจุบันบรรทัด 796):

```tsx
        <LoanableToggle assetId={asset.id} isLoanable={asset.isLoanable} />
```

  แก้เป็น:

```tsx
        <LoanableToggle assetId={asset.id} isLoanable={asset.isLoanable} loanAccessories={asset.loanAccessories} />
```

  **ตรวจก่อนแก้:** query หลักของหน้านี้ดึง `asset` มาแบบ full-model (ไม่ใช้ `select`) จึงมี `loanAccessories`
  ติดมาอยู่แล้วหลัง Task 1 migration — ถ้า `tsc` แดงตรงนี้ว่า field ไม่มีอยู่ แปลว่า `prisma generate`
  ใน Task 1 Step 6 ยังไม่ได้รัน ให้กลับไปรันก่อน

- [ ] **Step 3: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "loanable-toggle|assets/item"
```
คาดว่า: ไม่มี output

- [ ] **Step 4: ตรวจด้วยตา**

เปิดหน้าเครื่องที่ `isLoanable: true` อยู่แล้ว (`11001003`) → ต้องเห็นเช็คลิสต์ของแถมโผล่ใต้สวิตช์ →
เพิ่ม "สายชาร์จ" กด Enter → รีเฟรชหน้า → รายการต้องยังอยู่ (บันทึกจริง ไม่ใช่แค่ state ใน browser)

- [ ] **Step 5: Commit**

```bash
git add src/components/assets/loanable-toggle.tsx "src/app/(main)/assets/item/[assetId]/page.tsx"
git commit -m "$(cat <<'EOF'
feat(loans): set default loan accessories where isLoanable is toggled on

The checklist only makes sense once a device is loanable, so it's nested
under the switch rather than always visible.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 7: ฟอร์มส่งมอบ/รับคืน (component เดียว 2 phase)

**Files:**
- Create: `src/components/loans/loan-custody-dialog.tsx`

**Interfaces:**
- Consumes: `EmployeeCombobox`+`search` (Task 4), `LoanAccessoriesEditor` (Task 5), `SignaturePad`
  (มีอยู่แล้ว `src/components/repairs/signature-pad.tsx`), `markLoanPickedUp`/`markLoanReturned`/
  `LoanCustodyInput` (Task 2), `uploadLoanAttachment` (Task 3)
- Produces: `<LoanCustodyDialog loan={LoanCustodyDialogData} phase="handover" | "returned" trigger={ReactNode} />`

**สำคัญ:** ฟอร์มส่งมอบกับรับคืนโครงเหมือนกันทุกช่อง ต่างกันแค่ว่าเรียก action ไหนและ default ค่าจากตัวแปรไหน
— ทำเป็น component เดียวพารามิเตอร์ด้วย `phase` แทนการ copy 2 ไฟล์

- [ ] **Step 1: สร้างไฟล์**

```tsx
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Paperclip, FileText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { LoanAccessoriesEditor } from "@/components/loans/loan-accessories-editor";
import { SignaturePad } from "@/components/repairs/signature-pad";
import {
  markLoanPickedUp, markLoanReturned, type LoanCustodyInput, type LoanConditionGrade,
} from "@/lib/actions/loans";
import { searchItStaff } from "@/lib/actions/lookups";
import { uploadLoanAttachment, removeLoanAttachment } from "@/lib/actions/media";

export type LoanCustodyDialogData = {
  id: number;
  loanNo: string;
  assetLabel: string;
  /** ผู้ยืมในใบ — ใช้เป็นค่าตั้งต้นของช่อง "ผู้รับอุปกรณ์/ผู้คืนของ" */
  borrowerFullName: string;
  /** ของแถมเริ่มต้นจากตัวเครื่อง (เฉพาะตอน handover) — ตอน return ใช้ค่าที่บันทึกไว้ตอน handover แทน */
  defaultAccessories: string[];
  attachments: { id: number; fileName: string | null; contentType: string | null; url: string | null }[];
};

const CONDITION_LABEL: Record<LoanConditionGrade, string> = {
  good: "สมบูรณ์", minor_flaw: "มีตำหนิเล็กน้อย", damaged: "ชำรุด",
};

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function LoanCustodyDialog({
  loan, phase, currentUserName, trigger,
}: {
  loan: LoanCustodyDialogData;
  phase: "handover" | "returned";
  /** ชื่อคนที่ล็อกอินอยู่ — ใช้เติมช่องผู้ส่งมอบ/ผู้รับคืนอัตโนมัติ แก้ได้ */
  currentUserName: string;
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [uploading, setUploading] = useState(false);

  const isHandover = phase === "handover";
  const title = isHandover ? "ส่งมอบเครื่อง" : "รับเครื่องคืน";
  const byLabel = isHandover ? "ผู้ส่งมอบ" : "ผู้รับคืน";
  const toLabel = isHandover ? "ผู้รับอุปกรณ์" : "ผู้คืนของ";

  const [byEmp, setByEmp] = useState<Emp | null>({ id: null, fullName: currentUserName, department: null });
  const [toEmp, setToEmp] = useState<Emp | null>({ id: null, fullName: loan.borrowerFullName, department: null });
  const [at, setAt] = useState(todayISO());
  const [condition, setCondition] = useState<LoanConditionGrade>("good");
  const [note, setNote] = useState("");
  const [accessories, setAccessories] = useState<string[]>(
    loan.defaultAccessories.map((name) => name) // แสดงเป็นรายชื่อล้วนก่อน แปลงเป็น included:true ตอน submit
  );
  const [signature, setSignature] = useState<string | null>(null);

  function submit() {
    if (!byEmp?.fullName.trim()) { toast.error(`กรุณาเลือก${byLabel}`); return; }
    if (!toEmp?.fullName.trim()) { toast.error(`กรุณาเลือก${toLabel}`); return; }
    const input: LoanCustodyInput = {
      at, byEmployeeId: byEmp.id, by: byEmp.fullName,
      toEmployeeId: toEmp.id, to: toEmp.fullName,
      condition, note: note || null,
      accessories: accessories.map((name) => ({ name, included: true })),
      signatureDataUrl: signature ?? undefined,
    };
    start(async () => {
      const action = isHandover ? markLoanPickedUp : markLoanReturned;
      const r = await action(loan.id, input);
      if (r.success) {
        toast.success(isHandover ? "บันทึกส่งมอบแล้ว" : "บันทึกรับคืนแล้ว");
        setOpen(false);
        router.refresh();
      } else {
        toast.error(r.error ?? "บันทึกไม่สำเร็จ");
      }
    });
  }

  function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    setUploading(true);
    (async () => {
      const r = await uploadLoanAttachment(loan.id, fd, phase);
      if (r.ok) { toast.success("แนบรูปแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
      setUploading(false);
      e.target.value = "";
    })();
  }

  function onRemoveFile(id: number) {
    start(async () => {
      const r = await removeLoanAttachment(id);
      if (r.ok) { toast.success("ลบรูปแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <>
      <span onClick={() => setOpen(true)}>{trigger}</span>
      <Dialog open={open} onOpenChange={setOpen}>
        {/* dvh ไม่ใช่ vh — บนมือถือ vh ไม่หักแถบเครื่องมือของเบราว์เซอร์ ปุ่มยืนยันจะหลุดจอ */}
        <DialogContent className="max-h-[88dvh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{title} · {loan.loanNo}</DialogTitle>
          </DialogHeader>
          <p className="-mt-2 text-xs text-muted-foreground">{loan.assetLabel}</p>

          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={byLabel}>
                <EmployeeCombobox value={byEmp} onChange={setByEmp} search={searchItStaff} placeholder="เลือกเจ้าหน้าที่..." />
              </Field>
              <Field label={toLabel}>
                <EmployeeCombobox value={toEmp} onChange={setToEmp} placeholder="เลือกพนักงาน..." />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label={`วันที่${isHandover ? "ส่งมอบ" : "รับคืน"}`}>
                <DatePicker value={at} onChange={setAt} />
              </Field>
              <Field label="สภาพเครื่อง">
                <Select value={condition} onChange={(e) => setCondition(e.target.value as LoanConditionGrade)}>
                  {(Object.entries(CONDITION_LABEL) as [LoanConditionGrade, string][]).map(([v, label]) => (
                    <option key={v} value={v}>{label}</option>
                  ))}
                </Select>
              </Field>
            </div>

            <Field label="ของที่ส่งไปด้วย" hint={isHandover ? "แก้เพิ่ม/ลบได้เฉพาะใบนี้ ไม่กระทบค่าตั้งต้นที่ตัวเครื่อง" : undefined}>
              <LoanAccessoriesEditor items={accessories} onChange={setAccessories} />
            </Field>

            <Field label="หมายเหตุ" hint="ไม่บังคับ">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
            </Field>

            <div>
              <p className="mb-1.5 text-sm font-medium text-foreground">รูปสภาพเครื่อง</p>
              <div className="flex flex-wrap gap-2">
                {loan.attachments.filter((a) => true).map((a) => {
                  const isPdf = a.contentType === "application/pdf";
                  return (
                    <div key={a.id} className="group relative">
                      <a href={a.url ?? "#"} target="_blank" rel="noopener noreferrer" className="block h-16 w-16 overflow-hidden rounded-lg border border-border bg-muted">
                        {isPdf || !a.url
                          ? <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-muted-foreground"><FileText className="h-4 w-4" aria-hidden="true" /><span className="text-2xs">{isPdf ? "PDF" : "ไฟล์"}</span></div>
                          // eslint-disable-next-line @next/next/no-img-element
                          : <img src={a.url} alt={a.fileName ?? "รูปสภาพเครื่อง"} className="h-full w-full object-cover" />}
                      </a>
                      <button onClick={() => onRemoveFile(a.id)} disabled={pending} aria-label="ลบรูปนี้"
                        className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full border border-border bg-card text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100">
                        <X className="h-2.5 w-2.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
                <label className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border text-muted-foreground transition-colors hover:text-foreground">
                  <input type="file" accept="image/*,application/pdf" className="hidden" onChange={onPickFile} disabled={uploading} />
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Paperclip className="h-4 w-4" aria-hidden="true" />}
                  <span className="text-2xs">แนบรูป</span>
                </label>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-sm font-medium text-foreground">ลายเซ็น{toLabel}</p>
              {signature ? (
                <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={signature} alt="ลายเซ็น" className="h-12 w-28 rounded-lg border border-border bg-white object-contain" />
                  <span className="flex-1 text-xs text-emerald-600 dark:text-emerald-400">เซ็นแล้ว</span>
                  <button type="button" onClick={() => setSignature(null)} className="text-xs text-muted-foreground hover:text-foreground">เซ็นใหม่</button>
                </div>
              ) : (
                <SignaturePad onSave={setSignature} />
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" onClick={submit} loading={pending}>ยืนยัน{title}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
```

> หมายเหตุโค้ด: `loan.attachments.filter((a) => true)` — placeholder ตั้งใจให้แก้ตอน Task 8 เมื่อรู้ว่า
> caller จะส่ง attachments ที่ **กรองตาม phase มาแล้วหรือยัง** — ถ้า caller ส่งมาทั้งหมด (handover+returned ปน)
> ให้เปลี่ยนเป็น `loan.attachments.filter((a) => a.phase === phase)` และเพิ่ม `phase` เข้า type
> `LoanCustodyDialogData["attachments"]` ก่อน — **ตัดสินใจตอน Task 8 ตามข้อมูลจริงที่มี ไม่ใช่เดาไว้ตอนนี้**

- [ ] **Step 2: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "loan-custody-dialog"
```
คาดว่า: ไม่มี output (component ยังไม่ถูกเรียกใช้ที่ไหน แต่ต้อง compile ผ่านด้วยตัวเอง)

- [ ] **Step 3: Commit**

```bash
git add src/components/loans/loan-custody-dialog.tsx
git commit -m "$(cat <<'EOF'
feat(loans): add the handover/return dialog, parameterized by phase

One component instead of two near-identical files — handover and return
collect the same fields (who/who/when/condition/accessories/note/photos/
signature) and differ only in labels, default values, and which server
action they call.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 8: ต่อ dialog เข้าหน้า `/loans`

**Files:**
- Modify: `src/app/(main)/loans/page.tsx`
- Modify: `src/components/loans/loans-view.tsx`

**Interfaces:**
- Consumes: `LoanCustodyDialog`+`LoanCustodyDialogData` (Task 7)
- Produces: ไม่มี (leaf)

**บริบทที่ต้องรู้ก่อนแก้:** `loans-view.tsx` เดิมมี `ActiveActions` ที่ยิงปุ่ม "รับเครื่องแล้ว"/"คืนแล้ว" ตรงๆ
ผ่าน `act(markLoanPickedUp, l.id, ...)` — ตอนนี้ทั้งสอง action ต้องการ payload เต็ม เปลี่ยนจากปุ่มธรรมดา
เป็น `LoanCustodyDialog` ที่ครอบปุ่มเดิมไว้เป็น `trigger`

- [ ] **Step 1: ดึง `defaultAccessories` และ `attachments` มาให้ view** — แก้
  `src/app/(main)/loans/page.tsx` ส่วน query `loans` (ปัจจุบันใช้ `prisma.assetLoan.findMany` ไม่มี `select`
  จึงมีฟิลด์ handover/return ใหม่ติดมาอยู่แล้วจาก Task 1 — **แต่ยังไม่มี `asset.loanAccessories` และ
  `attachments`** เพราะ query ปัจจุบัน `include: { asset: { select: {...} }, department: {...} }` เจาะจงฟิลด์
  ของ `asset` ไว้ ต้องเพิ่มเข้าไป):

  หา:
```ts
      include: { asset: { select: { assetId: true, deviceName: true, brand: true } }, department: { select: { name: true } } },
```
  แก้เป็น:
```ts
      include: {
        asset: { select: { assetId: true, deviceName: true, brand: true, loanAccessories: true } },
        department: { select: { name: true } },
        attachments: { orderBy: { createdAt: "desc" } },
      },
```

  แล้วในบล็อก `const rows: LoanRow[] = loans.map((l) => ({ ... }))` เพิ่มฟิลด์ต่อจาก `trackToken: l.trackToken,`:
```ts
    assetLoanAccessories: l.asset.loanAccessories,
    handoverAccessories: Array.isArray(l.handoverAccessories) ? (l.handoverAccessories as { name: string; included: boolean }[]).map((a) => a.name) : [],
    attachments: l.attachments.map((a) => ({ id: a.id, phase: a.phase, fileName: a.fileName, contentType: a.contentType, url: null as string | null })),
```

  **ต้อง sign รูป** — เพิ่ม `getSignedUrls` เข้า `Promise.all` ที่ดึง `loans`/`assets`/`departments` เดิม
  แล้ว map `url: signed[a.filePath] ?? null` แทน `null` ด้านบน (ดูแพตเทิร์นที่ `maintenance/page.tsx`
  หรือ `repairs/[ticketNo]/page.tsx` ทำไว้แล้ว — `import { getSignedUrls } from "@/lib/media"`)

  ต้องมีชื่อคนล็อกอินส่งเข้า view ด้วย — เพิ่ม `import { getOperator } from "@/lib/actions/_session";`
  แล้ว `const operator = await getOperator();` ส่ง `currentUserName={operator.name ?? operator.email}`
  ลงไปที่ `<LoansView loans={rows} currentUserName={...} />`

- [ ] **Step 2: แก้ `LoanRow` type + `ActiveActions` ใน `loans-view.tsx`**

  เพิ่มฟิลด์ใน `LoanRow` (ต่อจาก `trackToken: string | null;`):
```ts
  assetLoanAccessories: string[];
  handoverAccessories: string[];
  attachments: { id: number; phase: "handover" | "returned"; fileName: string | null; contentType: string | null; url: string | null }[];
```

  เพิ่ม import:
```ts
import { LoanCustodyDialog, type LoanCustodyDialogData } from "@/components/loans/loan-custody-dialog";
```

  เปลี่ยน signature ของ `LoansView` และ `ActiveActions` ให้รับ `currentUserName`:
```ts
export function LoansView({ loans, currentUserName }: { loans: LoanRow[]; currentUserName: string }) {
```

  แก้ `ActiveActions` — เอา `onPickup`/`onReturn` ออกจาก props (ไม่ใช้ `act()` แบบเดิมสำหรับสองปุ่มนี้แล้ว)
  แล้วครอบปุ่มเดิมด้วย `LoanCustodyDialog`:

```tsx
function ActiveActions({ loan, pending, currentUserName, onApprove, onCancel }: {
  loan: LoanRow; pending: boolean; currentUserName: string;
  onApprove: () => void; onCancel: () => void;
}) {
  const custodyData: LoanCustodyDialogData = {
    id: loan.id, loanNo: loan.loanNo, assetLabel: `${loan.assetId} · ${loan.assetLabel}`,
    borrowerFullName: loan.borrowerFullName,
    defaultAccessories: loan.status === "approved" ? loan.assetLoanAccessories : loan.handoverAccessories,
    attachments: loan.attachments.filter((a) => a.phase === (loan.status === "approved" ? "handover" : "returned")),
  };
  return (
    <div className="flex flex-wrap gap-1.5">
      {loan.status === "requested" && (
        <button onClick={onApprove} disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-2xs font-medium text-primary hover:bg-primary/15 disabled:opacity-50">
          <PackageCheck className="h-3 w-3" aria-hidden="true" /> อนุมัติ
        </button>
      )}
      {loan.status === "approved" && (
        <LoanCustodyDialog
          loan={custodyData} phase="handover" currentUserName={currentUserName}
          trigger={
            <button disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-2xs font-medium text-amber-600 hover:bg-amber-500/15 disabled:opacity-50 dark:text-amber-400">
              <Laptop className="h-3 w-3" aria-hidden="true" /> รับเครื่องแล้ว
            </button>
          }
        />
      )}
      {loan.status === "picked_up" && (
        <LoanCustodyDialog
          loan={custodyData} phase="returned" currentUserName={currentUserName}
          trigger={
            <button disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-2xs font-medium text-emerald-600 hover:bg-emerald-500/15 disabled:opacity-50 dark:text-emerald-400">
              <Undo2 className="h-3 w-3" aria-hidden="true" /> คืนแล้ว
            </button>
          }
        />
      )}
      {(loan.status === "requested" || loan.status === "approved") && (
        <button onClick={onCancel} disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-1 text-2xs font-medium text-destructive hover:bg-destructive/15 disabled:opacity-50">
          <X className="h-3 w-3" aria-hidden="true" /> ยกเลิก
        </button>
      )}
    </div>
  );
}
```

  แก้จุดเรียก `<ActiveActions .../>` ในการ์ด (ลบ `onPickup`/`onReturn`, เพิ่ม `currentUserName={currentUserName}`):
```tsx
                <ActiveActions
                  loan={l} pending={pending} currentUserName={currentUserName}
                  onApprove={() => act(approveLoan, l.id, "อนุมัติแล้ว")}
                  onCancel={() => act(cancelLoan, l.id, "ยกเลิกแล้ว")}
                />
```

- [ ] **Step 2: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "loans/page|loans-view|loan-custody-dialog"
```
คาดว่า: ไม่มี output

- [ ] **Step 3: ตรวจด้วยตา**

`npm run dev` → เปิด `/loans` → หาใบสถานะ "อนุมัติแล้ว รอรับเครื่อง" → กด "รับเครื่องแล้ว" →
ต้องเห็น dialog พร้อมชื่อผู้ส่งมอบเติมชื่อคนล็อกอินอัตโนมัติ ชื่อผู้รับเติมชื่อผู้ยืมอัตโนมัติ เช็คลิสต์ของแถม
ดึงจากตัวเครื่อง (ถ้าตั้งไว้ใน Task 6) → กรอกครบ → ยืนยัน → สถานะเปลี่ยนเป็น "กำลังยืม" → กด "คืนแล้ว"
ที่ใบเดียวกัน → เช็คลิสต์รอบนี้ต้องดึงจากที่บันทึกไว้ตอนส่งมอบ (ไม่ใช่ค่าตั้งต้นที่เครื่อง)

- [ ] **Step 4: Commit**

```bash
git add "src/app/(main)/loans/page.tsx" src/components/loans/loans-view.tsx
git commit -m "$(cat <<'EOF'
feat(loans): wire the handover/return dialog into /loans

"รับเครื่องแล้ว"/"คืนแล้ว" now open LoanCustodyDialog instead of firing a
bare status update — matches the new markLoanPickedUp/markLoanReturned
signatures from Task 2, which require the full custody payload.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 9: ยืมหลายเครื่องในคำขอเดียว

**Files:**
- Modify: `src/app/loan-request/loan-device-picker.tsx`
- Modify: `src/app/loan-request/loan-request-form.tsx`
- Modify: `src/app/api/loan-request/route.ts`

**Interfaces:**
- Consumes: `LOANABLE_ASSET_STATUSES`, `assetHasLoanConflict` (มีอยู่แล้ว), `generateTrackToken` (มีอยู่แล้ว)
- Produces: `LoanDevicePicker` รับ `value: Set<number>` แทน `string` เดี่ยว

- [ ] **Step 1: เปลี่ยน picker จาก radio เป็น checkbox** — แก้ `loan-device-picker.tsx` เฉพาะส่วน export
  function (โครง type/ICON/empty-state ด้านบนคงเดิมทั้งหมด):

```tsx
export function LoanDevicePicker({
  assets, value, onToggle,
}: { assets: LoanableAsset[]; value: Set<number>; onToggle: (id: number) => void }) {
  if (assets.length === 0) {
    return (
      <p className="rounded-xl border border-border bg-foreground/[0.02] px-3 py-6 text-center text-sm text-muted-foreground">
        ตอนนี้ยังไม่มีอุปกรณ์ที่เปิดให้ยืม — กรุณาติดต่อฝ่าย IT โดยตรง
      </p>
    );
  }

  return (
    <div role="group" aria-label="อุปกรณ์ที่ต้องการยืม (เลือกได้มากกว่า 1 ชิ้น)" className="grid grid-cols-2 gap-2.5">
      {assets.map((a) => {
        const Icon = ICON[a.iconKey];
        const selected = value.has(a.id);
        return (
          <label
            key={a.id}
            className={cn(
              "flex cursor-pointer flex-col rounded-xl border p-3 transition-colors",
              "focus-within:ring-2 focus-within:ring-primary/40",
              selected ? "border-primary bg-primary/[0.07]" : "border-border bg-foreground/[0.02] hover:border-primary/40"
            )}
          >
            <input
              type="checkbox"
              checked={selected}
              onChange={() => onToggle(a.id)}
              className="sr-only"
            />
            <span className="mb-2 flex h-14 items-center justify-center overflow-hidden rounded-lg bg-foreground/[0.04]">
              {a.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.imageUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <Icon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
              )}
            </span>
            <span className="text-sm font-bold leading-tight text-foreground">{a.label}</span>
            {a.sublabel && <span className="mt-0.5 text-xs text-muted-foreground">{a.sublabel}</span>}
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {a.bookedUntil ? (
                <span className="rounded px-1.5 py-0.5 text-2xs font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/15">
                  ติดจองถึง {formatDate(a.bookedUntil)}
                </span>
              ) : (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-2xs font-semibold text-emerald-600 dark:text-emerald-400">
                  ว่าง
                </span>
              )}
              <span className="font-mono text-2xs text-muted-foreground/60">{a.assetId}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}
```

  ลบ docstring คอมเมนต์เดิมเรื่อง radiogroup ด้านบน export function ทิ้ง (ไม่ตรงกับพฤติกรรมใหม่แล้ว)
  แทนด้วย:
```tsx
/**
 * เลือกอุปกรณ์ได้หลายชิ้นด้วยการ์ด checkbox — ใช้ checkbox จริงซ่อนไว้ใต้ label เพื่อ keyboard navigation
 * เครื่องที่ติดจองยังเลือกได้ ไม่ disable — การเช็คชนจริงทำฝั่ง server ตอน submit ต่อเครื่อง
 */
```

- [ ] **Step 2: แก้ฟอร์มให้เก็บ state หลายเครื่อง + แถบสรุป** — แก้ `loan-request-form.tsx`:

  เปลี่ยน state (บรรทัด 29 ปัจจุบัน `const [assetId, setAssetId] = useState("");`) เป็น:
```ts
  const [assetIds, setAssetIds] = useState<Set<number>>(new Set());
  function toggleAsset(id: number) {
    setAssetIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }
```

  เปลี่ยน state ผลลัพธ์ (บรรทัด 26 ปัจจุบัน) จาก `{ loanNo: string; trackToken: string | null }` เป็น:
```ts
  const [result, setResult] = useState<{
    created: { loanNo: string; assetLabel: string }[];
    skipped: { assetLabel: string }[];
    requestGroupToken: string | null;
  } | null>(null);
```

  แก้ `submit()` — เปลี่ยน validation, body, และการอ่านผล:
```ts
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (assetIds.size === 0) { toast.error("กรุณาเลือกอุปกรณ์อย่างน้อย 1 ชิ้น"); return; }
    if (!borrowerName.trim()) { toast.error("กรุณากรอกชื่อ-นามสกุล"); return; }
    if (!purpose.trim()) { toast.error("กรุณาระบุงานที่ใช้"); return; }
    if (!startDate || !endDate) { toast.error("กรุณาเลือกวันที่จะใช้และวันที่คืน"); return; }
    setSubmitting(true);
    try {
      const res = await fetch("/api/loan-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetIds: Array.from(assetIds), borrowerName, borrowerSurname: borrowerSurname || undefined,
          borrowerPhone: borrowerPhone || undefined, departmentId: departmentId ? Number(departmentId) : undefined,
          purpose, startDate, endDate, signatureDataUrl: signature ?? undefined, website: honeypot,
        }),
      });
      const data = await res.json();
      if (!data.success) { toast.error(data.error ?? "ส่งคำขอไม่สำเร็จ"); return; }
      setResult({ created: data.created, skipped: data.skipped, requestGroupToken: data.requestGroupToken ?? null });
    } catch {
      toast.error("เกิดข้อผิดพลาด กรุณาลองใหม่");
    } finally {
      setSubmitting(false);
    }
  }
```

  แก้หน้าจอผลลัพธ์ (บล็อก `if (result) { ... }`) ให้แสดงรายการที่สร้างสำเร็จ + ที่ถูกตัดออก:
```tsx
  if (result) {
    return (
      <div className="flex flex-col items-center gap-4 py-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/10">
          <CheckCircle2 className="h-8 w-8 text-emerald-500" />
        </div>
        <div>
          <h2 className="font-manrope text-lg font-semibold text-foreground">
            ส่งคำขอยืมแล้ว {result.created.length} เครื่อง
          </h2>
          <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
            {result.created.map((c) => (
              <li key={c.loanNo}><span className="font-mono text-primary">{c.loanNo}</span> · {c.assetLabel}</li>
            ))}
          </ul>
        </div>

        {result.skipped.length > 0 && (
          <div className="w-full rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-3 text-left">
            <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
              {result.skipped.length} เครื่องถูกจองไปแล้วในช่วงที่เลือก — ลองใหม่แยกต่างหากด้วยวันอื่น
            </p>
            <ul className="mt-1 text-xs text-muted-foreground">
              {result.skipped.map((s, i) => <li key={i}>· {s.assetLabel}</li>)}
            </ul>
          </div>
        )}

        {result.requestGroupToken && (
          <div className="w-full rounded-xl border border-primary/25 bg-primary/[0.06] p-4">
            <p className="text-xs text-muted-foreground">รหัสติดตาม — เก็บไว้ใช้ดูสถานะทุกเครื่องในคำขอนี้</p>
            <p className="mt-1 font-mono text-2xl font-bold tracking-widest text-primary">{formatTrackToken(result.requestGroupToken)}</p>
            <a href={`/track-loan/${result.requestGroupToken}`} className="mt-2 inline-block text-xs text-primary underline-offset-2 hover:underline">
              เปิดหน้าติดตามสถานะ →
            </a>
          </div>
        )}

        <p className="text-xs text-muted-foreground">รอ IT ตรวจสอบและอนุมัติ</p>
      </div>
    );
  }
```

  แก้ส่วนแสดง picker (บล็อก `<LoanDevicePicker .../>`) — เอา `picked?.bookedUntil` แบบเดี่ยวออก
  (ไม่มีความหมายแล้วเมื่อเลือกได้หลายชิ้น) แทนด้วยแถบสรุปด้านล่างการ์ด:
```tsx
      <div>
        <p className="mb-1.5 text-sm font-medium text-foreground">อุปกรณ์ที่ต้องการยืม (เลือกได้มากกว่า 1 ชิ้น)</p>
        <LoanDevicePicker assets={assets} value={assetIds} onToggle={toggleAsset} />
        {assetIds.size > 0 && (
          <p className="mt-2 text-xs text-primary">
            เลือกแล้ว {assetIds.size} เครื่อง: {assets.filter((a) => assetIds.has(a.id)).map((a) => a.label).join(", ")}
          </p>
        )}
      </div>
```

- [ ] **Step 3: รื้อ API route ให้สร้างหลายแถว** — แทนที่ทั้งไฟล์ `src/app/api/loan-request/route.ts`:

```ts
import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { generateTrackToken } from "@/lib/track-token-server";
import { nextLoanNo, parseLoanRunning } from "@/lib/utils/loan-no";
import { assetHasLoanConflict, LOANABLE_ASSET_STATUSES } from "@/lib/queries/loan-conflicts";
import { loanDeviceLabel } from "@/lib/utils/loan-device-label";
import { parseDateInput } from "@/lib/utils";

export const runtime = "nodejs";

interface LoanRequestBody {
  assetIds?: number[];
  borrowerName?: string;
  borrowerSurname?: string;
  borrowerPhone?: string;
  departmentId?: number;
  purpose?: string;
  startDate?: string;
  endDate?: string;
  signatureDataUrl?: string;
  website?: string; // honeypot
}

/** เหตุผลเดียวกับ report-issue: x-real-ip ก่อน แล้วค่อย fallback ไปตัวขวาสุดของ x-forwarded-for */
function getClientIp(request: NextRequest): string {
  const real = request.headers.get("x-real-ip");
  if (real) return real.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return "unknown";
}

/** สร้างใบยืมเดียว (ในทรานแซกชันของตัวเอง) — คืน null ถ้าเครื่องนี้ชนคิว ไม่โยน error ให้ทั้งคำขอล้ม */
async function createSingleLoan(params: {
  assetId: number; startDate: Date; endDate: Date; buddhistYear: number;
  requestGroupToken: string; ip: string;
  borrowerName: string; borrowerSurname: string | null; borrowerPhone: string | null;
  departmentId: number | null; purpose: string; signaturePath: string | null;
}): Promise<{ loanNo: string; trackToken: string } | null> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const trackToken = generateTrackToken();
    try {
      return await prisma.$transaction(async (tx) => {
        const conflict = await assetHasLoanConflict(tx, params.assetId, params.startDate, params.endDate);
        if (conflict) throw new Error("LOAN_CONFLICT");
        const latest = await tx.assetLoan.findFirst({
          where: { loanNo: { startsWith: `LN-${params.buddhistYear}-` } },
          orderBy: { loanNo: "desc" },
          select: { loanNo: true },
        });
        const lastRunning = latest ? parseLoanRunning(latest.loanNo, params.buddhistYear) : 0;
        const loanNo = nextLoanNo(params.startDate.getFullYear(), lastRunning);
        await tx.assetLoan.create({
          data: {
            loanNo, trackToken, requestGroupToken: params.requestGroupToken, assetId: params.assetId,
            borrowerName: params.borrowerName, borrowerSurname: params.borrowerSurname, borrowerPhone: params.borrowerPhone,
            departmentId: params.departmentId, purpose: params.purpose,
            startDate: params.startDate, endDate: params.endDate,
            status: "requested", signaturePath: params.signaturePath, ipAddress: params.ip,
          },
        });
        return { loanNo, trackToken };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (e) {
      if (e instanceof Error && e.message === "LOAN_CONFLICT") return null;
      if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2002" || e.code === "P2034")) continue;
      throw e;
    }
  }
  return null; // หมดโควต้า retry (ชนเลขที่/token ซ้ำเกิน 6 ครั้ง — เกิดยากมาก)
}

export async function POST(request: NextRequest) {
  let body: LoanRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 });
  }

  if (body.website && body.website.trim() !== "") {
    return NextResponse.json({ success: true, created: [], skipped: [], requestGroupToken: null });
  }

  const ip = getClientIp(request);

  try {
    const recentCount = await prisma.assetLoan.count({
      where: { ipAddress: ip, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } },
    });
    if (recentCount >= 5) {
      return NextResponse.json({ success: false, error: "ส่งคำขอบ่อยเกินไป กรุณาลองใหม่ภายหลัง" }, { status: 429 });
    }

    const errors: string[] = [];
    if (!body.assetIds || body.assetIds.length === 0) errors.push("กรุณาเลือกอุปกรณ์อย่างน้อย 1 ชิ้น");
    if (!body.borrowerName || !body.borrowerName.trim()) errors.push("กรุณากรอกชื่อ-นามสกุล");
    if (!body.purpose || !body.purpose.trim()) errors.push("กรุณาระบุงานที่ใช้");
    const startDate = parseDateInput(body.startDate);
    const endDate = parseDateInput(body.endDate);
    if (!startDate || !endDate) errors.push("กรุณาเลือกวันที่จะใช้และวันที่คืน");
    if (startDate && endDate && endDate < startDate) errors.push("วันที่คืนต้องไม่ก่อนวันที่จะใช้");
    if (errors.length > 0) return NextResponse.json({ success: false, error: errors.join(", ") }, { status: 400 });

    const assets = await prisma.asset.findMany({
      where: { id: { in: body.assetIds! } },
      select: { id: true, isLoanable: true, status: true, deviceName: true, brand: true, itemType: true, category: { select: { code: true, nameTh: true } } },
    });
    const validAssets = assets.filter((a) => a.isLoanable && LOANABLE_ASSET_STATUSES.includes(a.status as (typeof LOANABLE_ASSET_STATUSES)[number]));
    if (validAssets.length === 0) {
      return NextResponse.json({ success: false, error: "ไม่พบอุปกรณ์ที่เลือก หรือเครื่องที่เลือกไม่เปิดให้ยืมแล้ว" }, { status: 400 });
    }

    let signaturePath: string | null = null;
    if (body.signatureDataUrl?.startsWith("data:image/png;base64,")) {
      const { createAdminClient, MEDIA_BUCKET } = await import("@/lib/supabase/admin");
      const buffer = Buffer.from(body.signatureDataUrl.split(",")[1], "base64");
      const path = `loans/pending/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
      const admin = createAdminClient();
      const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, { contentType: "image/png", upsert: false });
      if (!error) signaturePath = path;
    }

    const buddhistYear = startDate!.getFullYear() + 543;
    const requestGroupToken = generateTrackToken();

    const created: { loanNo: string; assetLabel: string }[] = [];
    const skipped: { assetLabel: string }[] = [];
    let firstTrackToken: string | null = null;

    for (const asset of validAssets) {
      const label = loanDeviceLabel({ categoryCode: asset.category.code, categoryNameTh: asset.category.nameTh, itemType: asset.itemType });
      const result = await createSingleLoan({
        assetId: asset.id, startDate: startDate!, endDate: endDate!, buddhistYear, requestGroupToken, ip,
        borrowerName: body.borrowerName!.trim(),
        borrowerSurname: body.borrowerSurname?.trim() || null,
        borrowerPhone: body.borrowerPhone?.trim() || null,
        departmentId: body.departmentId ?? null,
        purpose: body.purpose!.trim(), signaturePath,
      });
      if (result) {
        created.push({ loanNo: result.loanNo, assetLabel: label });
        if (!firstTrackToken) firstTrackToken = result.trackToken;
      } else {
        skipped.push({ assetLabel: label });
      }
    }

    if (created.length === 0) {
      return NextResponse.json({ success: false, error: "อุปกรณ์ที่เลือกทั้งหมดถูกจองไปแล้วในช่วงเวลาที่เลือก กรุณาเลือกเครื่องอื่นหรือวันอื่น" }, { status: 409 });
    }

    return NextResponse.json({ success: true, created, skipped, requestGroupToken });
  } catch (e) {
    console.error("loan-request submission failed", e);
    return NextResponse.json({ success: false, error: "เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
```

  **หมายเหตุการตัดสินใจ:** เดิม honeypot คืน `{ success: true, loanNo: "FAKE-000" }` — โครง response
  เปลี่ยนไปเป็น `created`/`skipped`/`requestGroupToken` แล้ว จึงคืน `{ success: true, created: [], skipped: [], requestGroupToken: null }`
  แทน (หน้าฟอร์มของบอทไม่มีทางอ่านผลนี้อยู่แล้ว ไม่กระทบอะไร)

- [ ] **Step 4: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "loan-device-picker|loan-request-form|api/loan-request"
```
คาดว่า: ไม่มี output

- [ ] **Step 5: ตรวจด้วยตา**

`npm run dev` → `/loan-request` → เลือก 2 เครื่อง (ต้องเห็นแถบสรุป "เลือกแล้ว 2 เครื่อง: ...") →
กรอกฟอร์มส่ง → หน้าจอผลลัพธ์ต้องแสดงเลขที่ 2 ใบ + รหัสติดตาม**เดียว** → เปิด `/track-loan/{รหัส}`
(ยังแสดงแค่เครื่องแรกในขั้นนี้ — Task 10 จะแก้ให้แสดงครบ)

- [ ] **Step 6: Commit**

```bash
git add src/app/loan-request/loan-device-picker.tsx src/app/loan-request/loan-request-form.tsx src/app/api/loan-request/route.ts
git commit -m "$(cat <<'EOF'
feat(loans): allow requesting multiple devices in one submission

Picker switches from a radio group to checkboxes. The API creates one
AssetLoan row per selected device inside its own transaction — a device
that's booked in the requested window is silently skipped rather than
failing the whole request, since the other devices may still be free.
All rows created from one submission share a single requestGroupToken so
the borrower gets one tracking code for everything they asked for.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 10: หน้าติดตามแสดงหลายเครื่อง

**Files:**
- Modify: `src/components/loans/loan-status-view.tsx`
- Modify: `src/app/track-loan/[token]/page.tsx`

**Interfaces:**
- Consumes: `LoanStatusData` (มีอยู่แล้วจาก Plan 1)
- Produces: `<LoanStatusView loans={LoanStatusData[]} />` — **เปลี่ยนจาก `loan` เดี่ยวเป็น `loans` array**

- [ ] **Step 1: แก้ `loan-status-view.tsx` ให้รับ array** — เปลี่ยน signature จาก
  `export function LoanStatusView({ loan }: { loan: LoanStatusData }) {` เป็นฟังก์ชันที่ map ซ้ำต่อเครื่อง:

```tsx
export function LoanStatusView({ loans }: { loans: LoanStatusData[] }) {
  return (
    <div className="flex flex-col gap-6">
      {loans.length > 1 && (
        <p className="text-xs text-muted-foreground">คำขอนี้มี {loans.length} เครื่อง</p>
      )}
      {loans.map((loan, i) => (
        <div key={loan.loanNo} className={i > 0 ? "border-t border-border pt-6" : undefined}>
          <LoanStatusCard loan={loan} />
        </div>
      ))}
    </div>
  );
}
```

  แล้วเปลี่ยนชื่อฟังก์ชันเดิมทั้งก้อน (ที่เคยชื่อ `LoanStatusView`) เป็น `LoanStatusCard` (ไม่ต้อง export
  — internal ใช้แค่ในไฟล์นี้) เนื้อหาข้างในคงเดิมทั้งหมด ไม่ต้องแก้อะไรเพิ่ม

- [ ] **Step 2: แก้หน้า tracking ให้ค้นหาได้ทั้งสองแบบ** — แก้ `src/app/track-loan/[token]/page.tsx`
  ส่วน query (เดิม `findUnique({ where: { trackToken: normalized } })`) เป็น:

```ts
  const raw = normalized.length === TRACK_TOKEN_LENGTH
    ? await prisma.assetLoan.findMany({
        where: { OR: [{ trackToken: normalized }, { requestGroupToken: normalized }] },
        include: {
          department: { select: { name: true } },
          asset: { select: { assetId: true, itemType: true, brand: true, series: true, deviceName: true, category: { select: { code: true, nameTh: true } } } },
        },
        orderBy: { id: "asc" },
      })
    : [];
```

  แล้วแก้ `const loan: LoanStatusData | null = raw ? {...} : null;` เป็น map ทั้งอาร์เรย์:

```ts
  const loans: LoanStatusData[] = raw.map((r) => ({
    loanNo: r.loanNo,
    assetLabel: [
      loanDeviceLabel({ categoryCode: r.asset.category.code, categoryNameTh: r.asset.category.nameTh, itemType: r.asset.itemType }),
      [r.asset.brand, r.asset.series].filter(Boolean).join(" ") || r.asset.deviceName || "",
    ].filter(Boolean).join(" · "),
    assetId: r.asset.assetId,
    borrowerFullName: [r.borrowerName, r.borrowerSurname].filter(Boolean).join(" "),
    departmentName: r.department?.name ?? null,
    purpose: r.purpose,
    startDate: r.startDate.toISOString(),
    endDate: r.endDate.toISOString(),
    status: r.status,
  }));
```

  แก้ JSX ส่วนแสดงผล จาก `{loan ? <LoanStatusView loan={loan} /> : (...)}` เป็น
  `{loans.length > 0 ? <LoanStatusView loans={loans} /> : (...)}`

- [ ] **Step 3: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "loan-status-view|track-loan"
```
คาดว่า: ไม่มี output

- [ ] **Step 4: ตรวจด้วยตา**

เปิดรหัสติดตามจากคำขอ 2 เครื่องที่ทำใน Task 9 → ต้องเห็น "คำขอนี้มี 2 เครื่อง" + stepper แยกกันสองชุด →
เปิดรหัสติดตามของคำขอ 1 เครื่องเดิม (จาก Plan 1) → ต้องยังใช้ได้ปกติ ไม่มี "คำขอนี้มี 1 เครื่อง" โผล่กวนตา

- [ ] **Step 5: Commit**

```bash
git add src/components/loans/loan-status-view.tsx "src/app/track-loan/[token]/page.tsx"
git commit -m "$(cat <<'EOF'
feat(loans): show every device in a multi-item request on one tracking page

Looks up by trackToken (single device, unchanged) OR requestGroupToken
(the whole submission) and renders one status card per device found.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 11: ตรวจรวมทั้งแผน

**Files:** ไม่แก้ไฟล์ — ตรวจอย่างเดียว

- [ ] **Step 1: รันเทสทั้งชุด**

```bash
npm test
```
คาดว่า: PASS ทั้งหมด ไม่มีเทสใหม่จากแผนนี้ (ไม่มี pure function ใหม่ที่แยกเทสได้โดยไม่ต้องมี DB —
ทุกอย่างเป็น server action/DB query หรือ UI wiring) — จำนวนเทสยังเท่าเดิมจากตอนจบ Plan 1

- [ ] **Step 2: ตรวจ type ทั้งโปรเจกต์**

```bash
npx tsc --noEmit 2>&1 | grep -E "loan" || echo "ไม่มี error ในไฟล์ของแผนนี้"
```
คาดว่า: `ไม่มี error ในไฟล์ของแผนนี้`

- [ ] **Step 3: ทดสอบ flow เต็มด้วยตา**

| # | สิ่งที่ต้องเห็น |
|---|---|
| 1 | หน้าเครื่อง `11001003` → ตั้งของแถม 2-3 รายการ → รีเฟรช → ยังอยู่ |
| 2 | `/loan-request` → เลือก 2 เครื่อง (มีอย่างน้อย 1 เครื่องที่ตั้งของแถมไว้) → ส่งคำขอ → ได้รหัสติดตามเดียว |
| 3 | `/loans` → อนุมัติทั้งสองใบ → กด "รับเครื่องแล้ว" ทีละใบ → เช็คลิสต์ของแถมขึ้นจากที่ตั้งไว้ที่เครื่อง → แก้เพิ่ม/ลบในใบได้ → เลือกสภาพ "มีตำหนิเล็กน้อย" → แนบรูป → เซ็นชื่อ → ยืนยัน → สถานะเป็น "กำลังยืม" |
| 4 | กด "คืนแล้ว" ที่ใบเดียวกัน → เช็คลิสต์รอบนี้ต้องขึ้นจากที่บันทึกไว้ตอนส่งมอบ (ไม่ใช่ค่าเริ่มต้นที่เครื่อง) → เลือกสภาพ "สมบูรณ์" → ยืนยัน → สถานะเป็น "คืนแล้ว" |
| 5 | `/track-loan/{รหัสจากข้อ 2}` → เห็น "คำขอนี้มี 2 เครื่อง" พร้อม stepper ครบทั้งคู่ ตรงกับสถานะจริง |
| 6 | หน้าเครื่อง `11001003` → แก้ของแถมเป็นชุดใหม่ → เปิดใบยืมเก่าที่ผ่านมาแล้ว → เช็คลิสต์ในใบเก่าต้องไม่เปลี่ยนตาม |
| 7 | ตรวจ **light และ dark mode** · มือถือ 375px — dialog ส่งมอบ/รับคืนยาวหลายช่อง ปุ่มยืนยันต้องไม่หลุดจอ |
| 8 | ทดสอบ `createLoanDirect` (ปุ่ม "สร้างรายการยืม" ในหน้า `/loans`) ยังทำงานปกติ ไม่กระทบจาก action อื่นที่แก้ไป |

---

## แผนถัดไป (ยังไม่เขียน)

**แผน 3** — รื้อ `/loans` เป็นแท็บตามสถานะ + `/loans/[loanNo]` หน้าใบเต็ม + แยก `/loans/calendar`
และ `/loans/history` (สเปกหัวข้อ 3.1, 3.2, 3.4, 3.5) — รอแผนนี้ก่อนเพราะตารางประวัติต้องมีคอลัมน์
วันส่งมอบ/วันรับคืนจริงที่เพิ่งเพิ่มเข้ามา
