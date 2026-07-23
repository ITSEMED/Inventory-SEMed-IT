# เฟส 4c — UPS หลายแบต (UpsBattery) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** บันทึกแบต UPS หลายก้อนต่อการเปลี่ยน 1 ครั้ง (แต่ละก้อน SN + ประกัน) — ทั้งฟอร์มประวัติ UPS และตอนรับ UPS คืนจากซ่อม

**Architecture:** grandchild table `UpsBattery` FK→`UpsBatteryReplacement` (cascade). `addBatteryReplacement` รับ `batteries[]`. `<BatteryRows>` component reusable ใช้ทั้ง 2 ที่. repair return flow เรียก addBatteryReplacement หลัง closeRepair (ไม่แตะ closeRepair)

**Tech Stack:** Next.js 14, TS, Prisma + Supabase Postgres, server actions

## Global Constraints
- **มี migration** — author migration.sql, `migrate deploy` เท่านั้น (prod). Folder `20260726000000_ups_batteries`
- ไม่แตะ `closeRepair`/`deleteBatteryReplacement` logic (cascade ลบ child อัตโนมัติ)
- date ใช้ `parseDateInput` (invariant เดิม)
- **Test:** ไม่มี harness → gate = `npx tsc --noEmit` + manual. ไม่มี unit test ใหม่
- branch `feat/phase4c-ups-battery`; commit ทีละ task

---

### Task 1: Schema + migration + `addBatteryReplacement` batteries[]

**Files:** Modify `prisma/schema.prisma`, `src/lib/actions/ups-battery.ts`; Create `prisma/migrations/20260726000000_ups_batteries/migration.sql`

**Interfaces (Produces):**
- `model UpsBattery` (see spec §3)
- `addBatteryReplacement` input gains `batteries?: { serialNo?: string|null; brand?: string|null; warrantyEnd?: string|null; slot?: number|null }[]`

- [ ] **Step 1: schema — model + relations**

เพิ่ม `model UpsBattery` (ตาม spec §3, `@@map("ups_batteries")`, FK cascade ทั้ง replacement + asset, 2 index) + relation `batteries UpsBattery[]` ใน `UpsBatteryReplacement` + `upsBatteries UpsBattery[]` ใน `Asset`. รัน `npx prisma generate` (ห้าม migrate dev)

- [ ] **Step 2: migration.sql** (mirror `20260725000000_field_defs`)

สร้าง `prisma/migrations/20260726000000_ups_batteries/migration.sql`:
```sql
CREATE TABLE "ups_batteries" (
  "id" SERIAL PRIMARY KEY,
  "replacement_id" INTEGER NOT NULL,
  "asset_id" INTEGER NOT NULL,
  "slot" INTEGER,
  "serial_no" VARCHAR(100),
  "brand" VARCHAR(100),
  "warranty_end" DATE,
  "installed_date" DATE NOT NULL DEFAULT CURRENT_DATE,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ups_batteries_replacement_id_fkey" FOREIGN KEY ("replacement_id") REFERENCES "ups_battery_replacements"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ups_batteries_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ups_batteries_replacement_id_idx" ON "ups_batteries"("replacement_id");
CREATE INDEX "ups_batteries_asset_id_idx" ON "ups_batteries"("asset_id");
```

- [ ] **Step 3: extend `addBatteryReplacement`**

ใน `ups-battery.ts` `addBatteryReplacement`:
- input type เพิ่ม `batteries?: { serialNo?: string|null; brand?: string|null; warrantyEnd?: string|null; slot?: number|null }[]`
- ในทรานแซกชัน: ปัจจุบันใช้ `prisma.$transaction([...])` (array form). เปลี่ยนเป็น **callback form** `prisma.$transaction(async (tx) => {...})` เพื่อให้ได้ `replacement.id` ก่อนสร้าง batteries:
  - `const rep = await tx.upsBatteryReplacement.create({ data: {...เดิม...} })`
  - ถ้า `input.batteries?.length` → `await tx.upsBattery.createMany({ data: input.batteries.filter(b => b.serialNo?.trim() || b.warrantyEnd).map((b, i) => ({ replacementId: rep.id, assetId: input.assetId, slot: b.slot ?? i + 1, serialNo: b.serialNo?.trim() || null, brand: b.brand?.trim() || null, warrantyEnd: parseDateInput(b.warrantyEnd) })) })`
  - `await tx.assetUpsDetail.upsert({...})` — summary: ตั้ง `batterySerialNo` = SN ก้อนแรกของ batteries (ถ้ามี) มิฉะนั้นใช้ `input.batterySerialNo` เดิม; `batteryReplacementCount` increment 1 (นับ event ไม่ใช่ก้อน) เหมือนเดิม
- import `parseDateInput` จาก `@/lib/utils`
- คง single `batterySerialNo`/`nextDueDate` path เดิมทำงานได้ (backward-compat)

- [ ] **Step 4: typecheck + commit** (ยังไม่ deploy)
```bash
npx prisma generate && npx tsc --noEmit
grep -c "CREATE TABLE\|CREATE INDEX" prisma/migrations/20260726000000_ups_batteries/migration.sql   # expect 3
git add prisma/schema.prisma prisma/migrations/20260726000000_ups_batteries/migration.sql src/lib/actions/ups-battery.ts
git commit -m "feat: UpsBattery table + addBatteryReplacement accepts N batteries"
```
> migration apply ตอน deploy; snapshot prod ก่อน

---

### Task 2: `<BatteryRows>` + ups-battery-history form + detail display

**Files:**
- Create: `src/components/assets/battery-rows.tsx`
- Modify: `src/components/assets/ups-battery-history.tsx`
- Modify: `src/app/(main)/assets/item/[assetId]/page.tsx`

**Interfaces (Produces):** `<BatteryRows value={rows} onChange={setRows} />` where `rows: { serialNo: string; warrantyEnd: string }[]`

- [ ] **Step 1: `BatteryRows` component**

สร้าง `src/components/assets/battery-rows.tsx` (client):
```tsx
"use client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Plus, X } from "lucide-react";

export type BatteryRow = { serialNo: string; warrantyEnd: string };

export function BatteryRows({ value, onChange }: { value: BatteryRow[]; onChange: (v: BatteryRow[]) => void }) {
  const set = (i: number, k: keyof BatteryRow, v: string) => onChange(value.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <div className="grid gap-2">
      {value.map((r, i) => (
        <div key={i} className="flex items-end gap-2">
          <div className="grid flex-1 gap-1"><label className="text-xs text-muted-foreground">S/N ก้อน {i + 1}</label>
            <Input value={r.serialNo} onChange={(e) => set(i, "serialNo", e.target.value)} /></div>
          <div className="grid gap-1"><label className="text-xs text-muted-foreground">ประกันหมด</label>
            <Input type="date" value={r.warrantyEnd} onChange={(e) => set(i, "warrantyEnd", e.target.value)} /></div>
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(value.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className="w-fit gap-1" onClick={() => onChange([...value, { serialNo: "", warrantyEnd: "" }])}><Plus className="h-3.5 w-3.5" /> เพิ่มก้อน</Button>
    </div>
  );
}
```

- [ ] **Step 2: ups-battery-history form ใช้ BatteryRows**

ใน `ups-battery-history.tsx`:
- state ใหม่ `const [batteries, setBatteries] = useState<BatteryRow[]>([])` (import BatteryRows/BatteryRow)
- แทนช่อง `batterySerialNo` เดี่ยว (Input ~line 207-208) ด้วย `<BatteryRows value={batteries} onChange={setBatteries} />` (คงช่องอื่น: replacedDate/brand/price/vendor/performer/nextDueDate/notes)
- submit: เพิ่ม `batteries: batteries.filter(b => b.serialNo.trim() || b.warrantyEnd)` เข้า `addBatteryReplacement({...})`. reset batteries หลังบันทึก
- (nextDueDate เดิมยังใช้เป็น "รอบถัดไป" ของ event ได้ — คงไว้)

- [ ] **Step 3: detail page แสดงแบตต่อ event**

ใน `page.tsx`:
- ใน include `upsBatteryReplacements: {...}` เพิ่ม `include: { vendor: true, performer: true, batteries: { orderBy: { slot: "asc" } } }`
- ใน `history` prop mapping (~lines 628-638) เพิ่ม `batteries: h.batteries.map(b => ({ serialNo: b.serialNo, warrantyEnd: b.warrantyEnd ? b.warrantyEnd.toISOString() : null }))`
- ใน `UpsBatteryHistory` `HistoryItem` type + timeline (~lines 158-189) เพิ่มการแสดง batteries: ถ้า `h.batteries?.length` แสดงรายการ "S/N ... · ประกัน formatDate(warrantyEnd)" ใต้แต่ละ event

- [ ] **Step 4: typecheck + commit**
```bash
npx tsc --noEmit
git add src/components/assets/battery-rows.tsx src/components/assets/ups-battery-history.tsx src/app/\(main\)/assets/item/\[assetId\]/page.tsx
git commit -m "feat: multi-battery rows in UPS history form + detail display"
```

---

### Task 3: repair return flow (cat 05) — บันทึกแบตตอนคืน

**Files:** Modify `src/components/repairs/repair-actions.tsx`

**Interfaces (Consumes):** `<BatteryRows>`, `addBatteryReplacement`

- [ ] **Step 1: อ่าน repair-actions.tsx เพื่อเข้าใจ close/return flow**

อ่านไฟล์: หา (ก) ปุ่ม/dialog "รับคืน/ปิดงาน" ที่เรียก `closeRepair`, (ข) ticket/asset object มี category code ไหม (ถ้าไม่มี ต้อง thread จาก parent — `repairs/page.tsx` map ticket → RepairActions; asset.category.code). ระบุจุดที่จะแทรก section

- [ ] **Step 2: เพิ่ม battery section (เฉพาะ cat 05) + capture หลัง close**

- ถ้า ticket asset เป็นหมวด `"05"` → ใน 부분 close/return แสดง section "แบตเตอรี่ที่เปลี่ยน (ถ้ามี)" = `<BatteryRows value={batteries} onChange={setBatteries} />` (state `batteries`, optional)
- ในตัว handler ที่เรียก `closeRepair(...)`: หลัง closeRepair สำเร็จ ถ้า `batteries.filter(hasData).length` → `await addBatteryReplacement({ assetId: <ticket.assetId numeric>, replacedDate: <returnedDate or today ISO>, batteries: batteries.filter(hasData) })`. ถ้า addBatteryReplacement fail → toast.warning (ปิดงานสำเร็จแล้ว แต่บันทึกแบตไม่สำเร็จ)
- import `addBatteryReplacement` จาก `@/lib/actions/ups-battery`, `BatteryRows` จาก `@/components/assets/battery-rows`
- ต้องมี `assetId` (numeric) ของ ticket ใน scope — ถ้ายังไม่มี ให้ thread จาก page (RepairTicketFull ควรมี assetId)
- `replacedDate` ใช้ค่าวันรับคืนถ้ามี field นั้นในฟอร์ม close มิฉะนั้นวันนี้

- [ ] **Step 3: typecheck + commit**
```bash
npx tsc --noEmit
git add src/components/repairs/repair-actions.tsx
git commit -m "feat: capture replaced UPS batteries when returning a cat-05 repair"
```
> ถ้าต้อง thread assetId/category จาก page.tsx ให้แก้ page.tsx ด้วย (commit รวม)
> **Manual check:** ปิดงานซ่อม UPS + กรอกแบต 3 ก้อน → เห็นใน UPS history/detail; หมวดอื่นไม่เห็น section

---

## Self-Review Notes
- **Spec coverage:** schema/backend (§3,4) → Task 1; BatteryRows+form+display (§5) → Task 2; repair wiring (§5) → Task 3. ครบ
- **Type consistency:** `BatteryRow {serialNo, warrantyEnd}` ใช้ร่วม; `addBatteryReplacement` batteries[] shape ตรงกับที่ form/repair ส่ง
- **cascade:** ลบ event → batteries ลบตาม (FK); ไม่ต้องแก้ deleteBatteryReplacement
- **ความเสี่ยง:** transaction เปลี่ยนเป็น callback form (ต้องคงพฤติกรรม summary/count เดิม); repair wiring greenfield (ต้อง thread assetId/category); addBatteryReplacement เรียกหลัง close (partial fail → warn)
- **Manual verify:** ครบ 5 เกณฑ์ + snapshot ก่อน deploy migration
