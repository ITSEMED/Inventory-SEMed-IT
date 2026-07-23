# เฟส 4d — หน้าอุปกรณ์ชำรุด ลบ+แก้ — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** เพิ่มปุ่มลบ + แก้ไข ต่อแถวในหน้าอุปกรณ์ชำรุด/สูญหาย (ลบ = เอา movement ออก + คืน asset เป็น spare; แก้ = สาเหตุ/วันที่/สลับชำรุด↔หาย)

**Architecture:** 2 server action ใหม่ (`deleteDefectEntry`, `updateDefectEntry`) + client `<DefectRowActions>` + คอลัมน์ no-print ในตาราง. ไม่มี schema change

**Tech Stack:** Next.js 14, TS, Prisma, server actions

## Global Constraints
- **ไม่มี schema change**
- 1 แถว = `AssetMovement` (retire/lost) + `Asset.status`; ต้องคง 2 อย่างสอดคล้อง
- date ใช้ `parseDateInput`
- cap `asset:write`
- **Test:** ไม่มี harness → gate = `npx tsc --noEmit` + manual. ไม่มี unit test ใหม่
- branch `feat/phase4d-defects-crud`; commit ทีละ task

---

### Task 1: Backend — `deleteDefectEntry` + `updateDefectEntry`

**Files:** Create `src/lib/actions/defects.ts`

**Interfaces (Produces):**
- `deleteDefectEntry(movementId: number): Promise<ActionResult>`
- `updateDefectEntry(input: { movementId: number; notes?: string | null; movementDate?: string | null; movementType?: "retire" | "lost" }): Promise<ActionResult>`

- [ ] **Step 1: อ่าน patterns ที่ reuse**

อ่าน `src/lib/actions/assets.ts`: `ActionResult` type, `requireCap`, `getOperator`/operator email, `logAudit` signature, และ `simpleStatusMove`/`changeStatus` (ดูวิธี set asset.status + สร้าง movement + enum ค่า `AssetStatus`/`MovementType`). ยืนยัน: MovementType มี `retire`,`lost`; AssetStatus มี `retired`,`lost`,`spare`.

- [ ] **Step 2: เขียน `defects.ts`**

สร้าง `src/lib/actions/defects.ts`:
```ts
"use server";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { parseDateInput } from "@/lib/utils";
import { revalidatePath } from "next/cache";

type ActionResult = { ok: boolean; error?: string };

/** ลบรายการชำรุด/สูญหาย: ลบ movement + คืน asset เป็น spare */
export async function deleteDefectEntry(movementId: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:write");
    const mv = await prisma.assetMovement.findUnique({ where: { id: movementId }, select: { id: true, assetId: true, movementType: true } });
    if (!mv) return { ok: false, error: "ไม่พบรายการ" };
    if (mv.movementType !== "retire" && mv.movementType !== "lost") return { ok: false, error: "รายการนี้ไม่ใช่ชำรุด/สูญหาย" };
    await prisma.$transaction([
      prisma.assetMovement.delete({ where: { id: movementId } }),
      prisma.asset.update({ where: { id: mv.assetId }, data: { status: "spare" } }),
    ]);
    await logAudit({ entity: "asset", entityId: mv.assetId, action: "delete", byEmail: email, summary: "ลบรายการชำรุด/สูญหาย → คืนเป็นสำรอง" });
    revalidatePath("/defects");
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** แก้ไขรายการ: สาเหตุ/วันที่ และสลับชำรุด↔หาย (อัปเดตสถานะ asset ตาม) */
export async function updateDefectEntry(input: { movementId: number; notes?: string | null; movementDate?: string | null; movementType?: "retire" | "lost" }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:write");
    const mv = await prisma.assetMovement.findUnique({ where: { id: input.movementId }, select: { id: true, assetId: true, movementType: true } });
    if (!mv) return { ok: false, error: "ไม่พบรายการ" };
    if (mv.movementType !== "retire" && mv.movementType !== "lost") return { ok: false, error: "รายการนี้ไม่ใช่ชำรุด/สูญหาย" };
    const newType = input.movementType ?? (mv.movementType as "retire" | "lost");
    const movData: { notes?: string | null; movementDate?: Date; movementType?: "retire" | "lost" } = {};
    if (input.notes !== undefined) movData.notes = input.notes?.trim() || null;
    if (input.movementDate) { const d = parseDateInput(input.movementDate); if (d) movData.movementDate = d; }
    if (input.movementType) movData.movementType = input.movementType;
    const ops: Prisma.PrismaPromise<unknown>[] = [prisma.assetMovement.update({ where: { id: input.movementId }, data: movData })];
    if (input.movementType && input.movementType !== mv.movementType) {
      ops.push(prisma.asset.update({ where: { id: mv.assetId }, data: { status: newType === "lost" ? "lost" : "retired" } }));
    }
    await prisma.$transaction(ops);
    await logAudit({ entity: "asset", entityId: mv.assetId, action: "update", byEmail: email, summary: "แก้ไขรายการชำรุด/สูญหาย" });
    revalidatePath("/defects");
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
```
> ปรับให้ตรงกับของจริง: `requireCap` คืน `{ email }` แบบไหน (ดู action อื่น), `logAudit` signature (ดู create/update ใน assets.ts), import `Prisma` type ถ้าใช้ `Prisma.PrismaPromise`. ถ้า status enum เป็นค่าอื่นให้ใช้ให้ถูก

- [ ] **Step 3: typecheck + commit**
```bash
npx tsc --noEmit
git add src/lib/actions/defects.ts
git commit -m "feat: deleteDefectEntry + updateDefectEntry actions"
```

---

### Task 2: UI — `<DefectRowActions>` + คอลัมน์จัดการ

**Files:**
- Create: `src/components/defects/defect-row-actions.tsx`
- Modify: `src/app/(main)/defects/page.tsx`

**Interfaces (Consumes):** `deleteDefectEntry`, `updateDefectEntry`

- [ ] **Step 1: `DefectRowActions` component**

สร้าง `src/components/defects/defect-row-actions.tsx` (client) — mirror แพทเทิร์นปุ่ม/ dialog ที่มีในโปรเจกต์ (เช่น `asset-edit-dialog`/`report-defect-dialog`):
```tsx
"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { deleteDefectEntry, updateDefectEntry } from "@/lib/actions/defects";

export function DefectRowActions({ id, assetTag, notes, movementDate, movementType }: {
  id: number; assetTag: string; notes: string | null; movementDate: string; movementType: "retire" | "lost";
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ notes: notes ?? "", date: movementDate.slice(0, 10), type: movementType });

  const save = () => start(async () => {
    const r = await updateDefectEntry({ movementId: id, notes: f.notes || null, movementDate: f.date || null, movementType: f.type });
    if (r.ok) { toast.success("บันทึกแล้ว"); setEdit(false); router.refresh(); } else toast.error(r.error ?? "ไม่สำเร็จ");
  });
  const del = () => {
    if (!confirm(`ลบรายการนี้? อุปกรณ์ ${assetTag} จะกลับเป็นสถานะ "สำรอง"`)) return;
    start(async () => { const r = await deleteDefectEntry(id); if (r.ok) { toast.success("ลบแล้ว"); router.refresh(); } else toast.error(r.error ?? "ไม่สำเร็จ"); });
  };

  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="sm" onClick={() => setEdit(true)} disabled={pending}><Pencil className="h-3.5 w-3.5" /></Button>
      <Button variant="ghost" size="sm" onClick={del} disabled={pending} className="text-destructive"><Trash2 className="h-3.5 w-3.5" /></Button>
      <Dialog open={edit} onOpenChange={setEdit}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>แก้ไขรายการ ({assetTag})</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5"><Label>ประเภท</Label>
              <Select value={f.type} onChange={(e) => setF((s) => ({ ...s, type: e.target.value as "retire" | "lost" }))}>
                <option value="retire">ชำรุด</option><option value="lost">สูญหาย</option>
              </Select></div>
            <div className="grid gap-1.5"><Label>วันที่</Label>
              <Input type="date" value={f.date} onChange={(e) => setF((s) => ({ ...s, date: e.target.value }))} /></div>
            <div className="grid gap-1.5"><Label>สาเหตุ/รายละเอียด</Label>
              <Textarea value={f.notes} onChange={(e) => setF((s) => ({ ...s, notes: e.target.value }))} /></div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEdit(false)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" onClick={save} loading={pending}>บันทึก</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
```
> ตรวจ prop ของ Button (`loading`?) และ Select/Textarea ให้ตรงกับของจริงในโปรเจกต์

- [ ] **Step 2: เพิ่มคอลัมน์จัดการในตาราง (page.tsx)**

ใน `defects/page.tsx`:
- import `DefectRowActions`
- ใน `<thead>` เพิ่ม `<th className="px-3 py-2 no-print">จัดการ</th>` ท้ายแถวหัว
- ในแต่ละ `<tr>` เพิ่ม `<td className="px-3 py-2 no-print"><DefectRowActions id={e.id} assetTag={e.asset.assetId} notes={e.notes} movementDate={e.movementDate.toISOString()} movementType={e.movementType as "retire" | "lost"} /></td>` ท้ายแถว
- แก้ `colSpan={7}` ของแถว "ไม่มีอุปกรณ์เสีย" เป็น `colSpan={8}`

- [ ] **Step 3: typecheck + commit**
```bash
npx tsc --noEmit
git add src/components/defects/defect-row-actions.tsx src/app/\(main\)/defects/page.tsx
git commit -m "feat: per-row edit/delete actions on defects page"
```
> **Manual check:** ลบรายการ→asset เป็นสำรอง; แก้สาเหตุ/สลับประเภท→สถานะตาม; พิมพ์รายงานไม่เห็นคอลัมน์จัดการ

---

## Self-Review Notes
- **Spec coverage:** actions (§3.1) → Task 1; component+column (§3.2) → Task 2. ครบ
- **Type consistency:** `deleteDefectEntry(number)`, `updateDefectEntry({...})` ใช้ตรงกัน; movementType/status enum ถูกต้อง
- **ความเสี่ยง:** ยืนยัน enum ค่า (retire/lost/retired/spare) + logAudit/requireCap signature จริง; no-print ต้องมี CSS (มีใน print styles อยู่แล้ว — ตารางอื่นใช้ no-print)
- **Manual verify:** ครบ 3 เกณฑ์
