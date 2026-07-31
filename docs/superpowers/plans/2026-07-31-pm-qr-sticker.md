# สติ๊กเกอร์ QR ประวัติการตรวจเช็ค (PM) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** สติ๊กเกอร์ QR ถาวรติดหน้าอุปกรณ์ในรอบ PM (~340 เครื่อง) สแกนแล้วเห็นประวัติการตรวจประจำปี (`AssetInspection`) ของเครื่องนั้นโดยตรง ไม่ต้องล็อกอิน

**Architecture:** เพิ่มฟิลด์เดียว `Asset.pmPublicToken` (สร้างแบบ lazy ตอนพิมพ์ครั้งแรก) → หน้าสาธารณะ `/pm/[token]` อ่าน `AssetInspection` (มีอยู่แล้ว เขียนจาก PM logic เดิม) → หน้าพิมพ์ `/pm/labels` สร้าง PDF 2 ดวง/แถวด้วย `@react-pdf/renderer` (dynamic import, เลียนแบบ `label-pdf.tsx` แต่เป็นไฟล์แยกใหม่ทั้งหมด ไม่แตะของ Brother D450 เดิม)

**Tech Stack:** Next.js 15 App Router, Prisma/PostgreSQL, `@react-pdf/renderer` (dynamic import), `qrcode` npm package (client-side `toDataURL`), `node:test` สำหรับ unit test ของ layout ล้วน

## Global Constraints

- **ห้าม** `prisma migrate dev` / `prisma db push` กับ DB จริง — เขียน `migration.sql` มือแล้วรัน `prisma migrate deploy` เท่านั้น (ตาม `docs/adr` และ memory ของโปรเจกต์)
- **ห้ามแตะ** `src/lib/export/label-pdf.tsx`, `src/lib/export/label-layout.ts`, `src/app/(main)/assets/labels/*` — เป็น flow ของเครื่องพิมพ์ Brother P-touch D450 คนละเครื่อง/คนละสื่อ ใช้งานจริงอยู่
- **ห้ามแตะ** `src/lib/actions/pm.ts` (logic PM เดิม รวม `writeInspectionFromPm`)
- หน้าสาธารณะ **ห้ามส่ง** `serialNo`, สเปค (cpu/ram/os), `ipAddress`, ราคา, ชื่อผู้ใช้งาน, ที่ตั้งละเอียด, `notes` ของการตรวจ, อีเมลผู้ทำรายการ — `select` เฉพาะฟิลด์ที่ต้องใช้จริงเท่านั้น (ห้าม `include`)
- Token = Crockford base32 8 ตัว จาก `generateTrackToken()` (`src/lib/track-token-server.ts`), ชุดอักษร `0123456789ABCDEFGHJKMNPQRSTVWXYZ` (ตัด I,L,O,U ตัวพิมพ์ใหญ่ล้วน) — ต้องชนกัน retry ≤5 ครั้งแบบเดียวกับ `createKbArticle`
- QR เริ่มต้น 16mm, quiet zone ≥2mm, ECC level M, ปรับค่าได้ทุกตัวโดยไม่ต้องแก้โค้ด (props/opts)
- ม้วนสติ๊กเกอร์จริง 80×30mm แบ่ง 2 ดวง/แถว → หน้า PDF = 80×30mm บรรจุ 2 ดวง (ดวงละ ~40×30mm)
- Capability ที่ใช้คุมสิทธิ์เขียน/พิมพ์: **`pm:write`** (มีอยู่แล้วใน `src/lib/permissions.ts`)
- Asset model **ไม่มี** `deletedAt` (ใช้ `status` enum: active/spare/repair/retired/lost) — อย่าเขียน logic ที่อ้างถึง `deletedAt` บน `Asset`
- **วัสดุพิมพ์ (ไม่ใช่โค้ด แต่ต้องแจ้งผู้ใช้):** ต้องพิมพ์ด้วยริบบอน thermal transfer (wax/resin) เท่านั้น ห้ามใช้ direct thermal — สติ๊กเกอร์จะไปแปะบนเครื่องพิมพ์เลเซอร์/UPS ที่ร้อนตลอดเวลา direct thermal จะซีดขาวภายในไม่กี่เดือน
- อ้างอิงสเปคเต็ม: `docs/superpowers/specs/2026-07-31-pm-qr-sticker-design.md`

---

## File Structure

**ใหม่**
| ไฟล์ | หน้าที่ |
|---|---|
| `prisma/migrations/<ts>_asset_pm_public_token/migration.sql` | เพิ่มคอลัมน์ `pm_public_token` |
| `src/lib/export/pm-label-layout.ts` | คำนวณพื้นที่สติ๊กเกอร์ PM (pure, ไม่ import อะไร) — เหมือน `label-layout.ts` แต่คนละขนาด/เลย์เอาต์ |
| `src/lib/export/pm-label-layout.test.ts` | unit test ของไฟล์ข้างบน |
| `src/lib/export/pm-label-pdf.tsx` | สร้าง/ดาวน์โหลด/พิมพ์ PDF 2 ดวงต่อแถว (`"use client"`, dynamic import `@react-pdf/renderer`) |
| `src/lib/actions/pm-labels.ts` | server action: สร้าง `pmPublicToken` แบบ lazy (`requireCap("pm:write")`) |
| `src/app/pm/[token]/page.tsx` | หน้าสาธารณะ — ประวัติการตรวจของเครื่องนั้น |
| `src/app/(main)/pm/labels/page.tsx` | server component โหลดรายการอุปกรณ์ในขอบเขต PM |
| `src/app/(main)/pm/labels/pm-label-picker.tsx` | client component: เลือกเครื่อง + ปุ่มสร้าง/พิมพ์ PDF |

**แก้**
| ไฟล์ | แก้อะไร |
|---|---|
| `prisma/schema.prisma` | เพิ่ม `Asset.pmPublicToken` |
| `src/middleware.ts` | เพิ่ม `/pm/[token]` (regex เข้มกว่ากรณี kb — ดู Task 5) เข้า `isPublicRoute` |
| `src/components/layout/sidebar.tsx` | เพิ่มลิงก์ไปหน้าพิมพ์สติ๊กเกอร์ |

---

## Task 1: Migration — เพิ่ม `Asset.pmPublicToken`

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260757000000_asset_pm_public_token/migration.sql`

**Interfaces:**
- Produces: `Asset.pmPublicToken: string | null` (unique, nullable, `VarChar(8)`) — ทุก task หลังจากนี้ query ผ่านฟิลด์นี้

- [ ] **Step 1: แก้ schema**

เปิด `prisma/schema.prisma` หา `model Asset {` แล้วเพิ่มบรรทัดนี้ต่อจากฟิลด์ `imageUrl` (หรือฟิลด์ String? อื่นที่อยู่ใกล้กัน — ตำแหน่งไม่กระทบ แค่ต้องอยู่ใน `model Asset { ... }`):

```prisma
  /// token สุ่ม 8 ตัวสำหรับหน้าสาธารณะ /pm/[token] — สร้างแบบ lazy ตอนพิมพ์สติ๊กเกอร์ครั้งแรก ไม่ backfill
  pmPublicToken     String?            @unique @map("pm_public_token") @db.VarChar(8)
```

- [ ] **Step 2: เขียน migration.sql มือ**

สร้างโฟลเดอร์และไฟล์:

```bash
mkdir -p "prisma/migrations/20260757000000_asset_pm_public_token"
```

เนื้อหาไฟล์ `prisma/migrations/20260757000000_asset_pm_public_token/migration.sql`:

```sql
-- AlterTable
ALTER TABLE "assets" ADD COLUMN "pm_public_token" VARCHAR(8);

-- CreateIndex
CREATE UNIQUE INDEX "assets_pm_public_token_key" ON "assets"("pm_public_token");
```

- [ ] **Step 3: รัน migrate deploy (ต้องขอยืนยันจากผู้ใช้ก่อนรันจริงกับ DB จริง)**

```bash
npx prisma migrate deploy
```

Expected: `Applying migration '20260757000000_asset_pm_public_token' ... All migrations have been successfully applied.`

- [ ] **Step 4: generate client แล้วตรวจว่า type ใหม่ขึ้น**

```bash
npx prisma generate
npx tsc --noEmit -p tsconfig.json
```

Expected: ไม่มี error เกี่ยวกับ `pmPublicToken` (error อื่นที่ไม่เกี่ยวกับงานนี้ที่มีอยู่ก่อนแล้วไม่ต้องแก้)

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260757000000_asset_pm_public_token
git commit -m "feat(db): add Asset.pmPublicToken for PM sticker public page"
```

---

## Task 2: `pm-label-layout.ts` — คำนวณพื้นที่สติ๊กเกอร์ (TDD)

**Files:**
- Create: `src/lib/export/pm-label-layout.ts`
- Test: `src/lib/export/pm-label-layout.test.ts`

**Interfaces:**
- Produces:
  - `MM_PT = 2.834645` (1mm → pt)
  - `type PmLabelLayoutOpts = { widthMm?: number; heightMm?: number; marginMm?: number; qrMm?: number; fontPt?: number; gapMm?: number }`
  - `function pmLabelLayout(opts: PmLabelLayoutOpts): { w: number; h: number; m: number; qr: number; fontPt: number; textAreaW: number; lineH: number; maxLines: number }`
  - `function pmLabelOverflowLines(opts: PmLabelLayoutOpts, lineCount: number): number`
- Consumes: nothing (pure, ไม่ import อะไรเลย — เหตุผลเดียวกับ `label-layout.ts`: กัน `@react-pdf/renderer` ติดเข้า bundle แรกถ้าไฟล์ UI import สูตรจากไฟล์ที่มี `@react-pdf` ตรง ๆ)

- [ ] **Step 1: เขียน failing test**

สร้างไฟล์ `src/lib/export/pm-label-layout.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { pmLabelLayout, pmLabelOverflowLines, MM_PT } from "./pm-label-layout";

test("pmLabelLayout: ค่าเริ่มต้น 40x30mm ให้ QR 16mm และเหลือพื้นที่ข้อความฝั่งขวา", () => {
  const l = pmLabelLayout({});
  assert.equal(l.w, 40 * MM_PT);
  assert.equal(l.h, 30 * MM_PT);
  assert.equal(l.qr, 16 * MM_PT);
  // widthMm(40) - margin*2(2*2=4) - qr(16) - gap(2) = 18mm เหลือให้ข้อความ
  assert.ok(l.textAreaW > 0);
  assert.ok(l.textAreaW < l.w);
});

test("pmLabelLayout: ปรับ qrMm ใหญ่ขึ้น ทำให้ textAreaW แคบลง", () => {
  const small = pmLabelLayout({ qrMm: 14 });
  const big = pmLabelLayout({ qrMm: 20 });
  assert.ok(big.textAreaW < small.textAreaW);
});

test("pmLabelLayout: maxLines ไม่ติดลบแม้ป้ายเล็กมาก", () => {
  const l = pmLabelLayout({ heightMm: 5, qrMm: 16 });
  assert.ok(l.maxLines >= 0);
});

test("pmLabelOverflowLines: ข้อความพอดีคืน 0, เกินคืนจำนวนบรรทัดที่ล้น", () => {
  const l = pmLabelLayout({});
  assert.equal(pmLabelOverflowLines({}, 0), 0);
  assert.equal(pmLabelOverflowLines({}, l.maxLines), 0);
  assert.equal(pmLabelOverflowLines({}, l.maxLines + 3), 3);
});
```

- [ ] **Step 2: รันเทสต์ยืนยันว่า fail**

```bash
npx tsx --test src/lib/export/pm-label-layout.test.ts
```

Expected: FAIL — `Cannot find module './pm-label-layout'`

- [ ] **Step 3: เขียน implementation**

สร้างไฟล์ `src/lib/export/pm-label-layout.ts`:

```ts
/**
 * คณิตศาสตร์การจัดพื้นที่สติ๊กเกอร์ QR ประวัติ PM — ไฟล์นี้ตั้งใจไม่ import อะไรเลย
 *
 * แยกจาก pm-label-pdf.tsx เพราะไฟล์นั้น import @react-pdf/renderer ซึ่งหนักมาก
 * และถูก dynamic import ไว้ตั้งใจ (pm-label-picker.tsx เรียกตอนกดปุ่มเท่านั้น)
 * ถ้าหน้า UI import สูตรจากที่นั่นตรง ๆ ไลบรารีทั้งก้อนจะติดเข้า bundle แรกทันที
 * (รูปแบบเดียวกับ label-layout.ts ของป้าย Brother — ห้ามรวมไฟล์กัน)
 *
 * เลย์เอาต์: QR (ซ้าย, สี่เหลี่ยมจัตุรัส) + ข้อความหลายบรรทัด (ขวา)
 * ม้วนจริง 80×30mm แบ่ง 2 ดวง/แถว → ดวงละ ~40×30mm (ค่าเริ่มต้นของไฟล์นี้)
 */

export const MM_PT = 2.834645; // 1mm = 2.834645pt

export type PmLabelLayoutOpts = {
  widthMm?: number;
  heightMm?: number;
  marginMm?: number;
  qrMm?: number;
  fontPt?: number;
  gapMm?: number; // ระยะห่างระหว่าง QR กับข้อความ
};

export function pmLabelLayout(opts: PmLabelLayoutOpts) {
  const w = (opts.widthMm ?? 40) * MM_PT;
  const h = (opts.heightMm ?? 30) * MM_PT;
  const m = (opts.marginMm ?? 2) * MM_PT;
  const fontPt = opts.fontPt ?? 7;
  const gap = (opts.gapMm ?? 2) * MM_PT;

  const availH = Math.max(0, h - 2 * m);
  const availW = Math.max(0, w - 2 * m);
  // QR ต้องไม่ใหญ่กว่าพื้นที่แนวตั้งที่มี — เป็นสี่เหลี่ยมจัตุรัสเสมอ
  const qr = Math.min((opts.qrMm ?? 16) * MM_PT, availH);
  const textAreaW = Math.max(0, availW - qr - gap);

  const lineH = fontPt * 1.2 + 0.3; // ต้องตรงกับ st.line ใน pm-label-pdf.tsx
  const maxLines = Math.max(0, Math.floor(availH / lineH));

  return { w, h, m, qr, fontPt, gap, textAreaW, lineH, maxLines };
}

/** กี่บรรทัดที่จะถูกตัดทิ้ง ถ้าใส่ข้อความ n บรรทัดลงป้ายนี้ */
export function pmLabelOverflowLines(opts: PmLabelLayoutOpts, lineCount: number): number {
  return Math.max(0, lineCount - pmLabelLayout(opts).maxLines);
}
```

- [ ] **Step 4: รันเทสต์ยืนยันว่าผ่าน**

```bash
npx tsx --test src/lib/export/pm-label-layout.test.ts
```

Expected: `# pass 4` `# fail 0`

- [ ] **Step 5: Commit**

```bash
git add src/lib/export/pm-label-layout.ts src/lib/export/pm-label-layout.test.ts
git commit -m "feat(pm): add pm-label-layout with unit tests"
```

---

## Task 3: `pm-labels.ts` — server action สร้าง token แบบ lazy

**Files:**
- Create: `src/lib/actions/pm-labels.ts`

**Interfaces:**
- Consumes: `requireCap` จาก `./_session`, `generateTrackToken` จาก `@/lib/track-token-server`, `Prisma` จาก `@prisma/client` (สำหรับเช็ค `P2002`)
- Produces:
  - `type PmTokenResult = { ok: true; token: string } | { ok: false; error: string }`
  - `async function getOrCreatePmPublicToken(assetId: number): Promise<PmTokenResult>` — คืน token เดิมถ้ามีอยู่แล้ว ไม่งั้นสร้างใหม่แล้วบันทึก
  - `async function getOrCreatePmPublicTokens(assetIds: number[]): Promise<Map<number, string>>` — ทำหลายเครื่องพร้อมกัน (ใช้ตอนพิมพ์เป็นชุด) ข้าม id ที่ล้มเหลว (คืนเฉพาะที่สำเร็จ)

- [ ] **Step 1: เขียนไฟล์**

สร้างไฟล์ `src/lib/actions/pm-labels.ts`:

```ts
"use server";

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { generateTrackToken } from "@/lib/track-token-server";

export type PmTokenResult = { ok: true; token: string } | { ok: false; error: string };

/** คืน pmPublicToken เดิมถ้ามีอยู่แล้ว ไม่งั้นสร้างใหม่ (สุ่ม 8 ตัว, retry ถ้าชนกัน) แล้วบันทึกทันที
 *  เรียกตอนกดพิมพ์สติ๊กเกอร์ครั้งแรกของเครื่องนั้น — token ผูกกับเครื่องตลอดชีพ ไม่มีวันเปลี่ยน */
export async function getOrCreatePmPublicToken(assetId: number): Promise<PmTokenResult> {
  try {
    await requireCap("pm:write");
    const existing = await prisma.asset.findUnique({ where: { id: assetId }, select: { pmPublicToken: true } });
    if (!existing) return { ok: false, error: "ไม่พบอุปกรณ์นี้" };
    if (existing.pmPublicToken) return { ok: true, token: existing.pmPublicToken };

    for (let attempt = 0; ; attempt++) {
      const token = generateTrackToken();
      try {
        await prisma.asset.update({ where: { id: assetId }, data: { pmPublicToken: token } });
        return { ok: true, token };
      } catch (e) {
        const dup = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
        if (dup && attempt < 4) continue;
        throw e;
      }
    }
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** เวอร์ชันหลายเครื่องพร้อมกัน (ปุ่ม "สร้าง PDF" เลือกได้หลายแถว) — ข้ามตัวที่ล้มเหลว ไม่ทำให้ทั้งชุดพัง */
export async function getOrCreatePmPublicTokens(assetIds: number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  for (const id of assetIds) {
    const r = await getOrCreatePmPublicToken(id);
    if (r.ok) out.set(id, r.token);
  }
  return out;
}
```

- [ ] **Step 2: ตรวจ type**

```bash
npx tsc --noEmit -p tsconfig.json
```

Expected: ไม่มี error ใหม่จากไฟล์นี้

- [ ] **Step 3: Commit**

```bash
git add src/lib/actions/pm-labels.ts
git commit -m "feat(pm): add lazy pmPublicToken creation action"
```

---

## Task 4: `pm-label-pdf.tsx` — สร้าง PDF 2 ดวง/แถว

**Files:**
- Create: `src/lib/export/pm-label-pdf.tsx`

**Interfaces:**
- Consumes: `pmLabelLayout`, `MM_PT` จาก `./pm-label-layout` (Task 2), `triggerDownload`/`withTimeout`/`printPdfBlob` จาก `./csv`
- Produces:
  - `type PmLabelItem = { assetId: string; deviceName: string; qrDataUrl: string }`
  - `type PmLabelPdfOpts = { widthMm?: number; heightMm?: number; marginMm?: number; qrMm?: number; fontPt?: number; gapMm?: number; rowGapMm?: number }`
  - `async function downloadPmLabelPdf(items: PmLabelItem[], opts: PmLabelPdfOpts, filename: string): Promise<void>`
  - `async function printPmLabelPdf(items: PmLabelItem[], opts: PmLabelPdfOpts): Promise<void>`

- [ ] **Step 1: เขียนไฟล์**

สร้างไฟล์ `src/lib/export/pm-label-pdf.tsx`:

```tsx
"use client";

import { Document, Page, Text, View, Image, StyleSheet, Font, pdf } from "@react-pdf/renderer";
import { triggerDownload, printPdfBlob, withTimeout } from "./csv";
import { MM_PT, pmLabelLayout, type PmLabelLayoutOpts } from "./pm-label-layout";

/**
 * PDF สติ๊กเกอร์ QR ประวัติ PM สำหรับ TSC TTP-244 Pro — ม้วนจริง 80×30mm แบ่ง 2 ดวง/แถว
 * หนึ่งหน้า = หนึ่งแถว (80×30mm) บรรจุ 2 ดวง → พิมพ์ 100%/Actual size ให้ตรงรอยปรุของม้วน
 * ไม่มีวันที่/ปีบนสติ๊กเกอร์ (ตั้งใจ — ดู design doc ข้อ 3 #1,#3) พิมพ์ครั้งเดียวตลอดชีพเครื่อง
 */

Font.register({
  family: "Sarabun",
  fonts: [
    { src: "/fonts/Sarabun-Regular.ttf", fontWeight: "normal" },
    { src: "/fonts/Sarabun-SemiBold.ttf", fontWeight: "bold" },
  ],
});
Font.registerHyphenationCallback((w) => [w]);

export type PmLabelItem = { assetId: string; deviceName: string; qrDataUrl: string };
export type PmLabelPdfOpts = PmLabelLayoutOpts & { rowGapMm?: number };

function PmLabelDoc({ items, opts }: { items: PmLabelItem[]; opts: PmLabelPdfOpts }) {
  const { w, h, m, qr, fontPt, gap, textAreaW, lineH } = pmLabelLayout(opts);
  const rowGap = (opts.rowGapMm ?? 0) * MM_PT;
  const pageW = w * 2 + rowGap; // 2 ดวง/แถว

  const st = StyleSheet.create({
    page: { flexDirection: "row", alignItems: "center" },
    label: {
      width: w, height: h, paddingTop: m, paddingBottom: m, paddingHorizontal: m,
      flexDirection: "row", alignItems: "center", fontFamily: "Sarabun",
    },
    qr: { width: qr, height: qr, marginRight: gap },
    textCol: { width: textAreaW, overflow: "hidden" },
    brand: { fontSize: fontPt - 1, color: "#6b7280", marginBottom: 1 },
    assetId: { fontSize: fontPt + 1, fontWeight: "bold" },
    hint: { fontSize: fontPt - 0.5, color: "#6b7280", lineHeight: 1.2, marginTop: 1 },
  });

  // จับคู่ทีละ 2 ดวงต่อหน้า — ถ้าจำนวนคี่ ดวงสุดท้ายเว้นว่าง
  const rows: (PmLabelItem | null)[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push([items[i], items[i + 1] ?? null]);

  return (
    <Document title="PM QR labels">
      {rows.map((pair, ri) => (
        <Page key={ri} size={{ width: pageW, height: h }} style={st.page} wrap={false}>
          {pair.map((it, ci) => (
            <View key={ci} style={[st.label, ci === 1 ? { marginLeft: rowGap } : {}]}>
              {it ? (
                <>
                  {/* eslint-disable-next-line jsx-a11y/alt-text */}
                  <Image src={it.qrDataUrl} style={st.qr} />
                  <View style={st.textCol}>
                    <Text style={st.brand}>IT-SEMed</Text>
                    <Text style={st.assetId}>{it.assetId}</Text>
                    <Text style={st.hint}>สแกนดูประวัติ{"\n"}การตรวจเช็ค</Text>
                  </View>
                </>
              ) : null}
            </View>
          ))}
        </Page>
      ))}
    </Document>
  );
}

function pmLabelBlob(items: PmLabelItem[], opts: PmLabelPdfOpts): Promise<Blob> {
  return withTimeout(pdf(<PmLabelDoc items={items} opts={opts} />).toBlob(), 45000, "สร้างสติ๊กเกอร์ PDF");
}

export async function downloadPmLabelPdf(items: PmLabelItem[], opts: PmLabelPdfOpts, filename: string) {
  const blob = await pmLabelBlob(items, opts);
  triggerDownload(blob, filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}

/** สร้าง + สั่งพิมพ์สติ๊กเกอร์ (เอกสารเดียวกับตอนดาวน์โหลด — พิมพ์ลงม้วนได้ตรงขนาด) */
export async function printPmLabelPdf(items: PmLabelItem[], opts: PmLabelPdfOpts) {
  printPdfBlob(await pmLabelBlob(items, opts));
}
```

- [ ] **Step 2: ตรวจ type**

```bash
npx tsc --noEmit -p tsconfig.json
```

Expected: ไม่มี error ใหม่จากไฟล์นี้ (คำเตือนเดิมเรื่อง `react-markdown`/`qrcode`/`@aws-sdk` ที่ไม่ได้ติดตั้งใน node_modules ของเครื่องนี้เป็นปัญหาเดิม ไม่เกี่ยวกับงานนี้)

- [ ] **Step 3: Commit**

```bash
git add src/lib/export/pm-label-pdf.tsx
git commit -m "feat(pm): add 2-up PDF generator for PM QR stickers"
```

---

## Task 5: Middleware — เปิด `/pm/[token]` เป็นสาธารณะ (ไม่ชนกับ `/pm/labels`)

**Files:**
- Modify: `src/middleware.ts:43-64`

**Interfaces:**
- Consumes: ไม่มี (แก้ boolean expression เดิม)
- Produces: `isPublicRoute` ครอบคลุม path รูปแบบ `/pm/<token 8 ตัว>` เท่านั้น

⚠️ **จุดสำคัญ:** ห้ามใช้ `/^\/pm\/[^/]+$/` แบบเดียวกับที่ `/kb/[token]` ใช้ตรง ๆ เพราะ `/pm/labels` เป็น **1 segment เหมือนกัน** (`kb` ไม่ชนเพราะ path ย่อยของมันมี 2 segment เสมอ เช่น `/kb/article/5`) การใช้ `[^/]+` แบบหลวมจะทำให้ `/pm/labels` (หน้าเจ้าหน้าที่พิมพ์สติ๊กเกอร์) กลายเป็นสาธารณะไปด้วย — ต้องล็อกรูปแบบ token ให้ตรงเป๊ะ (8 ตัวจากชุดอักษร Crockford base32 ตัวพิมพ์ใหญ่ล้วน) แทน

- [ ] **Step 1: แก้ `isPublicRoute`**

เปิด `src/middleware.ts` หาบล็อก `isPublicRoute` (บรรทัด ~43-64) แล้วเพิ่มเงื่อนไขใหม่ต่อจากบรรทัดของ `/kb/`:

```ts
    request.nextUrl.pathname.startsWith("/kb/category/") ||
    /^\/kb\/[^/]+$/.test(request.nextUrl.pathname) ||
    // สติ๊กเกอร์ QR ประวัติ PM — เข้าถึงผ่าน QR ไม่ต้องล็อกอิน
    // ใช้ charset+length ของ generateTrackToken() เป๊ะ (ไม่ใช่ [^/]+ แบบ kb) เพราะ /pm/labels
    // เป็น 1 segment เหมือนกัน ถ้าจับหลวมจะทำให้หน้าพิมพ์สติ๊กเกอร์ (ต้องล็อกอิน) กลายเป็นสาธารณะไปด้วย
    /^\/pm\/[0-9A-HJKMNP-TV-Z]{8}$/.test(request.nextUrl.pathname) ||
    request.nextUrl.pathname.startsWith("/loan-request") ||
```

- [ ] **Step 2: ตรวจ type**

```bash
npx tsc --noEmit -p tsconfig.json
```

Expected: ไม่มี error ใหม่

- [ ] **Step 3: ตรวจด้วยมือว่า regex ไม่ชนกัน**

```bash
node -e "
const re = /^\/pm\/[0-9A-HJKMNP-TV-Z]{8}\$/;
console.log('/pm/labels        ->', re.test('/pm/labels'));       // ต้องเป็น false
console.log('/pm               ->', re.test('/pm'));               // ต้องเป็น false
console.log('/pm/A1B2C3D4      ->', re.test('/pm/A1B2C3D4'));      // ต้องเป็น true (8 ตัวถูก charset)
console.log('/pm/abcdefgh      ->', re.test('/pm/abcdefgh'));      // ต้องเป็น false (ตัวพิมพ์เล็ก)
console.log('/pm/A1B2C3D4/x    ->', re.test('/pm/A1B2C3D4/x'));    // ต้องเป็น false (เกิน 1 segment)
"
```

Expected:
```
/pm/labels        -> false
/pm               -> false
/pm/A1B2C3D4      -> true
/pm/abcdefgh      -> false
/pm/A1B2C3D4/x    -> false
```

- [ ] **Step 4: Commit**

```bash
git add src/middleware.ts
git commit -m "feat(pm): expose /pm/[token] as public route without colliding with /pm/labels"
```

---

## Task 6: หน้าสาธารณะ `/pm/[token]`

**Files:**
- Create: `src/app/pm/[token]/page.tsx`

**Interfaces:**
- Consumes: `prisma` จาก `@/lib/prisma`, `formatDate` จาก `@/lib/utils`, `NebulaAmbient` จาก `@/components/layout/nebula-ambient`
- Produces: หน้า Next.js ที่ path `/pm/[token]` (ไม่มี component export อื่นให้ไฟล์ถัดไปใช้ — เป็น leaf page)

- [ ] **Step 1: เขียนไฟล์**

สร้างไฟล์ `src/app/pm/[token]/page.tsx`:

```tsx
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/utils";
import { ShieldCheck, SearchX, Wrench } from "lucide-react";
import { NebulaAmbient } from "@/components/layout/nebula-ambient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ประวัติการตรวจเช็ค (PM) — SEMed IT",
  description: "ประวัติการตรวจเช็คประจำปีของอุปกรณ์เครื่องนี้",
};

export default async function PmPublicPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  // สาธารณะ ไม่ล็อกอิน — select เฉพาะฟิลด์ที่หน้าจอใช้จริง (เหมือน /kb/[token])
  // ห้าม select serialNo/สเปค/ip/ราคา/ผู้ใช้งาน/ที่ตั้งละเอียด/notes การตรวจ/อีเมลผู้ทำรายการ
  const asset = token.length === 8
    ? await prisma.asset.findUnique({
        where: { pmPublicToken: token },
        select: {
          assetId: true, deviceName: true, status: true,
          category: { select: { nameTh: true } },
          inspections: {
            orderBy: { fiscalYear: "desc" },
            select: {
              fiscalYear: true, inspectionDate: true, result: true,
              inspector: { select: { fullName: true } },
            },
          },
        },
      })
    : null;

  return (
    <div className="relative flex min-h-screen justify-center overflow-hidden bg-background px-4 py-10">
      <NebulaAmbient />
      <div className="relative z-10 w-full max-w-2xl">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
            <ShieldCheck className="relative z-10 h-7 w-7 text-primary" />
          </div>
          <p className="text-xs tracking-wide text-muted-foreground">ประวัติการตรวจเช็ค (PM) · SEMed IT</p>
        </div>

        <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
          {asset ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-primary">{asset.category.nameTh}</p>
                  <h1 className="font-manrope text-xl font-bold tracking-tight text-foreground">{asset.deviceName ?? asset.assetId}</h1>
                  <p className="mt-0.5 font-mono text-xs text-muted-foreground">{asset.assetId}</p>
                </div>
                {asset.status === "retired" && (
                  <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-2xs font-medium text-amber-500">
                    ปลดระวางแล้ว
                  </span>
                )}
              </div>

              <div className="mt-6 space-y-3">
                <h2 className="text-sm font-semibold text-foreground">ประวัติการตรวจเช็คประจำปี</h2>
                {asset.inspections.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border py-8 text-center">
                    <Wrench className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
                    <p className="text-sm text-muted-foreground">ยังไม่มีประวัติการตรวจเช็ค</p>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {asset.inspections.map((i) => (
                      <li key={i.fiscalYear} className="rounded-xl border border-border p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-foreground">ปีงบ {i.fiscalYear}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-2xs font-medium ${
                              i.result === "ผ่าน"
                                ? "bg-emerald-500/10 text-emerald-500"
                                : i.result === "ไม่ผ่าน"
                                  ? "bg-red-500/10 text-red-500"
                                  : "bg-foreground/10 text-muted-foreground"
                            }`}
                          >
                            {i.result ?? "ไม่ระบุผล"}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {i.inspectionDate ? formatDate(i.inspectionDate) : "ไม่ระบุวันที่"}
                          {i.inspector?.fullName ? ` · โดย ${i.inspector.fullName}` : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="mt-6">
                <a
                  href="/report-issue"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary/15"
                >
                  <Wrench className="h-4 w-4" aria-hidden="true" /> แจ้งซ่อม
                </a>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center gap-4 py-10 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10">
                <SearchX className="h-8 w-8 text-destructive" />
              </div>
              <div>
                <h2 className="font-manrope text-lg font-semibold text-foreground">ไม่พบอุปกรณ์นี้</h2>
                <p className="mt-1 text-sm text-muted-foreground">ลิงก์อาจไม่ถูกต้อง หรืออุปกรณ์นี้ถูกลบออกจากระบบ</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: ตรวจ type**

```bash
npx tsc --noEmit -p tsconfig.json
```

Expected: ไม่มี error ใหม่จากไฟล์นี้

- [ ] **Step 3: ตรวจด้วยมือว่า path ไม่ถูก middleware เด้งไป login (รัน dev server แล้วเปิด incognito)**

```bash
npm run dev
```

เปิดเบราว์เซอร์ (โหมด incognito/ไม่ล็อกอิน) ไปที่ `http://localhost:3000/pm/AAAAAAAA`
Expected: เห็นหน้า "ไม่พบอุปกรณ์นี้" (ไม่ใช่ถูกเด้งไปหน้า `/login`)

- [ ] **Step 4: Commit**

```bash
git add "src/app/pm/[token]/page.tsx"
git commit -m "feat(pm): add public /pm/[token] inspection history page"
```

---

## Task 7: หน้าพิมพ์สติ๊กเกอร์ `/pm/labels`

**Files:**
- Create: `src/app/(main)/pm/labels/page.tsx`
- Create: `src/app/(main)/pm/labels/pm-label-picker.tsx`

**Interfaces:**
- Consumes:
  - `getOrCreatePmPublicTokens` จาก `@/lib/actions/pm-labels` (Task 3)
  - `downloadPmLabelPdf`, `printPmLabelPdf`, `type PmLabelItem` จาก `@/lib/export/pm-label-pdf` (Task 4) — **dynamic import ภายใน `pm-label-picker.tsx` เท่านั้น** ห้าม import ตรงนอก handler เพราะจะดึง `@react-pdf/renderer` เข้า bundle แรก
  - `qrcode` npm package แบบ `(await import("qrcode")).default.toDataURL(url, opts)` — เรียกฝั่ง client เท่านั้น (เหมือน `qr-button.tsx`)
- Produces: หน้า Next.js ที่ path `/pm/labels`

**ขอบเขตอุปกรณ์:** เฉพาะหมวดที่อยู่ใน `PmDeviceType` (computer=01, printer=14, network=10/11/13, cctv=12) — mapping เดียวกับที่ `src/app/(main)/pm/page.tsx` ใช้อยู่แล้ว (`CAT_TO_TYPE`)

- [ ] **Step 1: เขียน server component `page.tsx`**

สร้างไฟล์ `src/app/(main)/pm/labels/page.tsx`:

```tsx
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { PmLabelPicker, type PmLabelAssetRow } from "./pm-label-picker";

export const dynamic = "force-dynamic";

const PM_CATEGORY_CODES = ["01", "14", "10", "11", "13", "12"]; // computer/printer/access-control/ap/network/cctv

export default async function PmLabelsPage() {
  const assets = await prisma.asset.findMany({
    where: { category: { code: { in: PM_CATEGORY_CODES } }, status: { in: ["active", "spare", "repair"] } },
    select: {
      id: true, assetId: true, deviceName: true, pmPublicToken: true,
      category: { select: { nameTh: true } },
      department: { select: { name: true } },
    },
    orderBy: { assetId: "asc" },
  });

  const rows: PmLabelAssetRow[] = assets.map((a) => ({
    id: a.id,
    assetId: a.assetId,
    deviceName: a.deviceName ?? a.assetId,
    categoryName: a.category.nameTh,
    departmentName: a.department?.name ?? null,
    hasToken: a.pmPublicToken != null,
  }));

  return (
    <div className="flex flex-col">
      <TopBar
        title="พิมพ์สติ๊กเกอร์ QR (PM)"
        subtitle="เลือกอุปกรณ์แล้วพิมพ์สติ๊กเกอร์ QR ประวัติการตรวจเช็ค — ติดครั้งเดียวตลอดชีพเครื่อง"
      />
      <PmLabelPicker rows={rows} />
    </div>
  );
}
```

- [ ] **Step 2: เขียน client component `pm-label-picker.tsx`**

สร้างไฟล์ `src/app/(main)/pm/labels/pm-label-picker.tsx`:

```tsx
"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CheckSquare, Square, Printer, Download, Loader2, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getOrCreatePmPublicTokens } from "@/lib/actions/pm-labels";

export interface PmLabelAssetRow {
  id: number;
  assetId: string;
  deviceName: string;
  categoryName: string;
  departmentName: string | null;
  hasToken: boolean;
}

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export function PmLabelPicker({ rows }: { rows: PmLabelAssetRow[] }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<"download" | "print" | null>(null);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.assetId.toLowerCase().includes(q) ||
        r.deviceName.toLowerCase().includes(q) ||
        (r.departmentName ?? "").toLowerCase().includes(q)
    );
  }, [rows, query]);

  const selectedRows = rows.filter((r) => selected.has(r.id));

  function toggleRow(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (filteredRows.every((r) => selected.has(r.id))) {
      setSelected((prev) => {
        const next = new Set(prev);
        filteredRows.forEach((r) => next.delete(r.id));
        return next;
      });
    } else {
      setSelected((prev) => new Set([...prev, ...filteredRows.map((r) => r.id)]));
    }
  }

  async function buildLabelItems() {
    if (!SITE_URL) throw new Error("ยังไม่ได้ตั้งค่า NEXT_PUBLIC_SITE_URL — QR จะไม่มี domain ให้สแกน");
    const tokenMap = await getOrCreatePmPublicTokens(selectedRows.map((r) => r.id));
    const QRCode = (await import("qrcode")).default;
    const items = [];
    for (const row of selectedRows) {
      const token = tokenMap.get(row.id);
      if (!token) continue; // สร้าง token ไม่สำเร็จ — ข้ามเครื่องนี้ ไม่ทำให้ทั้งชุดพัง
      const url = `${SITE_URL.replace(/\/+$/, "")}/pm/${token}`;
      const qrDataUrl = await QRCode.toDataURL(url, { width: 480, margin: 2, errorCorrectionLevel: "M" });
      items.push({ assetId: row.assetId, deviceName: row.deviceName, qrDataUrl });
    }
    return items;
  }

  async function handleDownload() {
    setBusy("download");
    try {
      const items = await buildLabelItems();
      if (items.length === 0) { toast.error("ไม่มีเครื่องที่สร้างสติ๊กเกอร์ได้"); return; }
      const { downloadPmLabelPdf } = await import("@/lib/export/pm-label-pdf");
      await downloadPmLabelPdf(items, {}, `pm-labels-${new Date().toISOString().slice(0, 10)}`);
      toast.success(`สร้างสติ๊กเกอร์ ${items.length} ใบแล้ว`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "สร้างสติ๊กเกอร์ไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  async function handlePrint() {
    setBusy("print");
    try {
      const items = await buildLabelItems();
      if (items.length === 0) { toast.error("ไม่มีเครื่องที่สร้างสติ๊กเกอร์ได้"); return; }
      const { printPmLabelPdf } = await import("@/lib/export/pm-label-pdf");
      await printPmLabelPdf(items, {});
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "พิมพ์สติ๊กเกอร์ไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  const allFilteredSelected = filteredRows.length > 0 && filteredRows.every((r) => selected.has(r.id));

  return (
    <div className="flex-1 space-y-4 p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ค้นหา Asset ID, ชื่ออุปกรณ์, แผนก…"
          className="max-w-xs"
        />
        <span className="text-xs text-muted-foreground">เลือกแล้ว {selected.size} เครื่อง</span>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" disabled={selected.size === 0 || busy !== null} onClick={handleDownload}>
            {busy === "download" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} ดาวน์โหลด PDF
          </Button>
          <Button variant="primary" size="sm" disabled={selected.size === 0 || busy !== null} onClick={handlePrint}>
            {busy === "print" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />} พิมพ์
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="w-10 p-3">
                  <button type="button" onClick={toggleAll} aria-label="เลือกทั้งหมด">
                    {allFilteredSelected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
                  </button>
                </th>
                <th className="p-3">Asset ID</th>
                <th className="p-3">ชื่ออุปกรณ์</th>
                <th className="p-3">หมวด</th>
                <th className="p-3">แผนก</th>
                <th className="p-3">สติ๊กเกอร์</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0">
                  <td className="p-3">
                    <button type="button" onClick={() => toggleRow(r.id)} aria-label={`เลือก ${r.assetId}`}>
                      {selected.has(r.id) ? <CheckSquare className="h-4 w-4 text-primary" /> : <Square className="h-4 w-4" />}
                    </button>
                  </td>
                  <td className="p-3 font-mono text-xs">{r.assetId}</td>
                  <td className="p-3">{r.deviceName}</td>
                  <td className="p-3 text-xs text-muted-foreground">{r.categoryName}</td>
                  <td className="p-3 text-xs text-muted-foreground">{r.departmentName ?? "-"}</td>
                  <td className="p-3">
                    {r.hasToken ? (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-500">
                        <QrCode className="h-3 w-3" /> เคยพิมพ์แล้ว
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">ยังไม่เคยพิมพ์</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 3: ตรวจ type**

```bash
npx tsc --noEmit -p tsconfig.json
```

Expected: ไม่มี error ใหม่จากสองไฟล์นี้

- [ ] **Step 4: Commit**

```bash
git add "src/app/(main)/pm/labels"
git commit -m "feat(pm): add /pm/labels sticker printing page"
```

---

## Task 8: ลิงก์ในเมนู

**Files:**
- Modify: `src/components/layout/sidebar.tsx:77`

**Interfaces:**
- Consumes: ไม่มี (เพิ่ม array entry ตาม pattern เดิม)
- Produces: ไม่มี (leaf change)

- [ ] **Step 1: เพิ่มลิงก์ต่อจาก PM เดิม**

เปิด `src/components/layout/sidebar.tsx` หาบรรทัด:

```ts
      { href: "/pm",                 label: "แผนงานบำรุงรักษา (PM)",  icon: ClipboardCheck },
```

เพิ่มบรรทัดใหม่ต่อจากบรรทัดนี้ (ใช้ icon `QrCode` — ถ้ายังไม่ได้ import ให้เพิ่มใน import `lucide-react` ที่หัวไฟล์):

```ts
      { href: "/pm/labels",          label: "พิมพ์สติ๊กเกอร์ QR (PM)", icon: QrCode },
```

- [ ] **Step 2: ตรวจ type**

```bash
npx tsc --noEmit -p tsconfig.json
```

Expected: ไม่มี error (ถ้า error บอกว่า `QrCode` ไม่ได้ import ให้เพิ่มชื่อนี้เข้าไปใน `import { ... } from "lucide-react"` ที่หัวไฟล์เดิม)

- [ ] **Step 3: Commit**

```bash
git add src/components/layout/sidebar.tsx
git commit -m "feat(pm): add sidebar link to PM sticker printing page"
```

---

## Task 9: ตรวจรวมทั้งชุด (end-to-end ด้วยมือ)

**Files:** ไม่มีไฟล์ใหม่ — ตรวจรวมทุก task ก่อนหน้า

- [ ] **Step 1: รัน full type-check + unit test ทั้งโปรเจกต์**

```bash
npx tsc --noEmit -p tsconfig.json
npx tsx --test src/lib/export/pm-label-layout.test.ts
```

Expected: ไม่มี error ใหม่ที่เกี่ยวกับงานนี้ (error เดิมของ `react-markdown`/`remark-gfm`/`qrcode`/`@aws-sdk/client-s3` ที่ขาดใน `node_modules` ของเครื่องนี้เป็นปัญหาที่มีมาก่อนงานนี้ — ไม่ต้องแก้)

- [ ] **Step 2: เดินสถานการณ์จริง**

```bash
npm run dev
```

1. ล็อกอินแล้วเข้า `/pm/labels` → เห็นรายการ ~340 เครื่อง (หมวดคอม/ปริ้นเตอร์/network/cctv)
2. เลือก 2-3 เครื่อง กด "ดาวน์โหลด PDF" → ได้ไฟล์ PDF เปิดดูมี QR + Asset ID ตรงตามจำนวนที่เลือก (คู่ 2 ดวง/แถว)
3. สแกน QR ในไฟล์ PDF ด้วยมือถือ (หรือ copy URL จาก QR) → เปิด `/pm/A1B2C3D4` (token จริงที่สร้างได้) เห็นหน้าประวัติ PM
4. เปิด incognito ไปที่ `/pm/labels` ตรง ๆ (ไม่ล็อกอิน) → ต้องถูกเด้งไป `/login` (ยืนยันว่า middleware ไม่ทำให้หน้านี้เป็นสาธารณะ)
5. เปิด incognito ไปที่ token จริงที่เพิ่งสร้าง → เห็นหน้าประวัติได้โดยไม่ต้องล็อกอิน
6. **⚠️ ต้อง test print จริงกับ TSC TTP-244 Pro** — ขนาด QR 16mm ในสเปคเป็นการคำนวณ ไม่ใช่ค่ายืนยันแล้ว
   พิมพ์ลงม้วนจริง 80×30mm 1 แผ่น แล้วสแกนด้วยมือถือที่ระยะใช้งานจริง (ยืนห่างเครื่อง ~30-50cm)
   ถ้าสแกนไม่ติดหรือช้า ให้เพิ่ม `qrMm` ผ่าน `opts` ใน `downloadPmLabelPdf`/`printPmLabelPdf` (ไม่ต้องแก้โค้ดไฟล์อื่น)
   และยืนยันว่าใช้ริบบอน **thermal transfer (wax/resin)** ไม่ใช่ direct thermal (ดู Global Constraints/design doc §6)

- [ ] **Step 3: ตรวจว่าของเดิมไม่พัง**

เปิด `/assets/labels` (หน้าป้าย Brother เดิม) → ยังทำงานปกติทุกอย่าง (พิมพ์บาร์โค้ด Code39 ได้เหมือนเดิม)

- [ ] **Step 4: Commit สรุป (ถ้ามีไฟล์ค้าง)**

```bash
git status --short
```

Expected: ว่าง (ทุกอย่าง commit ไปแล้วในแต่ละ task ก่อนหน้า)
