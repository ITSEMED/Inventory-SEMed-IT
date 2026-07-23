# เฟส 4b — RQ→ใบซ่อม + แก้ orphan delete — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** ฟอร์มแปลงคำร้อง RQ เป็นใบซ่อมให้กรอกร้านซ่อม+ค่าซ่อมได้ และแก้ bug ลบคำร้องแล้วใบซ่อมค้าง (ลบใบซ่อมด้วย + มี dialog เตือน) รวมถึงแก้ทางย้อนกลับ (ลบใบซ่อม → RQ ไม่ค้างสถานะ converted)

**Architecture:** ไม่มี schema change. `convertRequestToTicket` ส่ง vendorName/cost เข้า `openRepair` (รับได้แล้วจาก 4a). `deleteRequest` reuse `deleteRepairTicket` เมื่อมีใบซ่อมผูก. UI เพิ่มช่อง + confirmation dialog

**Tech Stack:** Next.js 14, TS, Prisma, server actions

## Global Constraints
- **ไม่มี schema change / migration**
- `openRepair` (จาก 4a) รับ `vendorName`/`cost` + สร้าง Vendor + set vendorId + คืน `{ok, ticketNo, id}`
- `deleteRequest` ยังเป็น soft-delete ของ RQ (trash) — แต่ใบซ่อมที่ผูกถูก **hard-delete** (reuse deleteRepairTicket). trash restore ของ RQ จะไม่คืนใบซ่อม (ยอมรับ)
- **Test:** ไม่มี harness → gate = `npx tsc --noEmit` + manual. ไม่มี unit test ใหม่
- branch `feat/phase4b-rq-convert`; commit ทีละ task

---

### Task 1: Backend — convert ส่ง vendor/cost + deleteRequest ลบใบซ่อม + reverse fix

**Files:** Modify `src/lib/actions/repair-requests.ts`, `src/lib/actions/repairs.ts`

**Interfaces (Produces):**
- `convertRequestToTicket` input gains `vendorName?: string | null; cost?: number | null`
- `deleteRequest(id)` now also deletes the linked RepairTicket when `convertedTicketId` is set
- `deleteRepairTicket` resets the source RQ status when deleting a converted ticket

- [ ] **Step 1: `convertRequestToTicket` — pass vendorName/cost, use r.id**

ใน `repair-requests.ts` `convertRequestToTicket`:
- input type เพิ่ม `vendorName?: string | null; cost?: number | null`
- แก้ openRepair call:
```ts
const r = await openRepair({
  assetId: input.assetId, type: input.type ?? "repair",
  symptom, expectedReturn: input.expectedReturn ?? null,
  vendorName: input.vendorName ?? null, cost: input.cost ?? null,
});
if (!r.ok || r.id == null) return { success: false, error: r.error ?? "เปิดใบซ่อมไม่สำเร็จ" };
```
- แทนที่การ re-find ticket by ticketNo ด้วย `r.id`:
```ts
await prisma.repairRequest.update({ where: { id: input.requestId }, data: { convertedTicketId: r.id, status: "converted", closedAt: new Date() } });
```
(ลบ `findFirst` by ticketNo ที่ redundant)

- [ ] **Step 2: `deleteRequest` — ลบใบซ่อมที่ผูกด้วย**

แก้ `deleteRequest(id)`:
```ts
export async function deleteRequest(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:write");
    const req = await prisma.repairRequest.findUnique({ where: { id }, select: { convertedTicketId: true } });
    if (req?.convertedTicketId) {
      const del = await deleteRepairTicket({ id: req.convertedTicketId });
      if (!del.ok) return { success: false, error: del.error ?? "ลบใบซ่อมที่ผูกไม่สำเร็จ" };
    }
    await prisma.repairRequest.update({ where: { id }, data: { deletedAt: new Date() } });
    await auditRequest(id, "delete", req?.convertedTicketId ? "ลบคำร้อง + ใบซ่อมที่ผูก (ย้ายคำร้องไปถังขยะ)" : "ลบคำร้อง (ย้ายไปถังขยะ)", op.email);
    revalidatePath("/repairs/requests"); revalidatePath("/settings/trash"); revalidatePath("/repairs");
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}
```
- import `deleteRepairTicket` จาก `./repairs` (ตรวจว่าไม่เกิด circular import — ถ้าเกิด ให้ inline logic แทน / หรือ import แบบ dynamic; ปกติ action files import กันได้)

- [ ] **Step 3: `deleteRepairTicket` — reset source RQ status (reverse fix)**

ใน `repairs.ts` `deleteRepairTicket`, ภายใน `$transaction` ก่อน/หลัง `tx.repairTicket.delete`:
- โหลด sourceRequest ผูกกับ ticket นี้: `const src = await tx.repairRequest.findUnique({ where: { convertedTicketId: input.id }, select: { id: true } });`
- ถ้า `src` → `await tx.repairRequest.update({ where: { id: src.id }, data: { status: "reviewing", convertedTicketId: null, closedAt: null } });`
  (reset กลับเป็น "reviewing" + เคลียร์ link/closedAt; ทำก่อน `tx.repairTicket.delete` เพื่อเคลียร์ FK อย่างชัดเจน แทนการพึ่ง SetNull)
- ยืนยัน enum RepairRequestStatus มีค่า "reviewing" (ตรวจ schema; ถ้าใช้ชื่ออื่น เช่น "open"/"new" ให้ใช้ค่าที่ถูก)

- [ ] **Step 4: typecheck + commit**
```bash
npx tsc --noEmit
git add src/lib/actions/repair-requests.ts src/lib/actions/repairs.ts
git commit -m "feat: convert passes vendor/cost; delete RQ removes linked ticket; ticket delete resets RQ status"
```
> ตรวจ: ไม่ break caller อื่นของ deleteRepairTicket/deleteRequest; ไม่มี circular import

---

### Task 2: UI — conversion form fields + vendorNames + delete confirmation

**Files:**
- Modify: `src/app/(main)/repairs/requests/page.tsx`
- Modify: `src/app/(main)/repairs/requests/requests-inbox.tsx`
- Modify: `src/app/(main)/repairs/requests/request-detail-dialog.tsx`

**Interfaces (Consumes):** `convertRequestToTicket` (vendorName/cost), `deleteRequest`, `Combobox`

- [ ] **Step 1: page — โหลด vendor names + ส่งลงไป**

ใน `repairs/requests/page.tsx`:
- เพิ่มใน Promise.all: `prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } })` → `vendorNames = vendors.map(v => v.name)`
- ตรวจว่า repairRequest query include ข้อมูลใบซ่อมผูก: เพิ่ม `convertedTicket: { select: { ticketNo: true } }` (และ `convertedTicketId` มากับ scalar อยู่แล้ว) ใน select/include ของ repairRequest เพื่อให้ Row รู้ว่ามีใบซ่อม + เลขที่
- ส่ง `vendorNames={vendorNames}` เข้า `<RequestsInbox>`

- [ ] **Step 2: requests-inbox — ส่ง prop ต่อ**

ใน `requests-inbox.tsx`:
- signature รับ `vendorNames: string[]` เพิ่ม
- ส่งต่อ: `<RequestDetailDialog request={detailRow} staff={staff} vendorNames={vendorNames} onClose={closeDetail} />`
- ให้ `Row` type มี `convertedTicketId?: number | null` + `convertedTicket?: { ticketNo: string } | null` (map จาก page)

- [ ] **Step 3: request-detail-dialog — ช่องร้าน/ค่าซ่อม + confirmation**

ใน `request-detail-dialog.tsx`:
- signature เพิ่ม `vendorNames: string[]`; import `Combobox` จาก `@/components/ui/combobox`
- ในแผง "แปลงเป็นใบซ่อม" เพิ่ม state `const [cvVendor, setCvVendor] = useState("")` + `const [cvCost, setCvCost] = useState("")`; เพิ่ม UI:
```tsx
<div className="grid gap-1"><label className="text-xs text-muted-foreground">ร้าน / ศูนย์ซ่อม</label>
  <Combobox value={cvVendor} onChange={setCvVendor} options={vendorNames} allowCreate /></div>
<div className="grid gap-1"><label className="text-xs text-muted-foreground">ค่าซ่อม (ประมาณ)</label>
  <Input type="number" value={cvCost} onChange={(e) => setCvCost(e.target.value)} /></div>
```
- แก้ปุ่ม convert ให้ส่งค่า: `convertRequestToTicket({ requestId: request.id, assetId: picked!.id, type: rtype, expectedReturn: expected || null, vendorName: cvVendor || null, cost: cvCost ? Number(cvCost) : null })`
- **Confirmation ก่อนลบ:** ปุ่มลบคำร้อง — เปลี่ยน onClick ให้เช็คใบซ่อมผูก:
```tsx
onClick={() => {
  const rp = request.convertedTicket?.ticketNo;
  const msg = request.convertedTicketId
    ? `ลบคำร้องนี้? มีใบซ่อม ${rp ?? ""} ผูกอยู่ — ใบซ่อมจะถูกลบด้วย (กู้คืนไม่ได้)`
    : "ลบคำร้องนี้? (ย้ายไปถังขยะ)";
  if (!confirm(msg)) return;
  runClose(() => deleteRequest(request.id), "ลบคำร้องแล้ว");
}}
```
(ใช้ `confirm()` ตามแพทเทิร์นลบที่มีในโปรเจกต์ เช่น people-directory unassign; ถ้าไฟล์นี้ใช้ dialog component สำหรับ confirm อยู่แล้ว ให้ใช้ pattern เดียวกัน)

- [ ] **Step 4: typecheck + commit**
```bash
npx tsc --noEmit
git add src/app/\(main\)/repairs/requests/page.tsx src/app/\(main\)/repairs/requests/requests-inbox.tsx src/app/\(main\)/repairs/requests/request-detail-dialog.tsx
git commit -m "feat: RQ convert form vendor/cost + delete-confirms-linked-ticket warning"
```
> **Manual check:** convert พร้อมร้าน+ค่าซ่อม → ใบซ่อมมีค่า; ลบ RQ ที่มีใบซ่อม → เตือน+โชว์เลขใบซ่อม → ลบทั้งคู่; ลบ RQ ไม่มีใบซ่อม → ปกติ

---

## Self-Review Notes
- **Spec coverage:** convert vendor/cost (§3.1,3.2) → Task1.1 + Task2.3; deleteRequest orphan fix (§3.1) → Task1.2; reverse fix (§3.1) → Task1.3; confirmation + threading (§3.2) → Task2. ครบ
- **ความเสี่ยง:** circular import (repair-requests ↔ repairs) — ถ้าเกิด ให้ inline; enum status ค่า "reviewing" ต้องตรงกับ schema; ยืนยัน Row มี convertedTicketId/ticketNo
- **Non-breaking:** convertRequestToTicket เพิ่ม optional; deleteRepairTicket callers อื่นยังทำงาน (reset RQ เฉพาะเมื่อมี sourceRequest)
- **Manual verify:** ครบ 4 เกณฑ์
