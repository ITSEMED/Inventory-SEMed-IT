# เฟส 4a — ฟอร์มใบซ่อม/เคลม — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** ฟอร์มเปิดใบซ่อม/เคลม — แนบรูปได้, ร้านซ่อมเป็น Combobox(Vendor), อาการบังคับกรอก, ผู้รับคืนเหลือเฉพาะเจ้าหน้าที่ IT

**Architecture:** reuse `Combobox`, `uploadRepairAttachment` (repair attachment infra), Vendor find-or-create. `openRepair` คืน ticket id + set vendorId (non-breaking กับ 3 callers). ไม่มี schema change

**Tech Stack:** Next.js 14, TS, Prisma, server actions

## Global Constraints
- **ไม่มี schema change** (RepairTicket มี attachments/vendorId อยู่แล้ว)
- `openRepair` เรียกจาก 3 ที่ (dialog, convertRequestToTicket, component-repair) → เพิ่ม optional/return เท่านั้น; อาการบังคับทำที่ dialog เท่านั้น
- **Test:** ไม่มี harness → gate = `npx tsc --noEmit` + manual. ไม่มี unit test ใหม่
- branch `feat/phase4a-repair-form`; commit ทีละ task
- reuse photo-picker pattern จาก `src/app/report-issue/report-form.tsx` (เลือก/วาง/ลาก, preview via URL.createObjectURL, state File[])

---

### Task 1: `openRepair` — คืน id + find-or-create vendorId

**Files:** Modify `src/lib/actions/repairs.ts` (`openRepair`)

**Interfaces (Produces):** `openRepair(...)` return type gains `id?: number`; behavior: sets `vendorId` when `vendorName` provided

- [ ] **Step 1: find-or-create vendor + set vendorId + return id**

ใน `openRepair` (repairs.ts):
- ก่อน `repairTicket.create`: 
```ts
let vendorId: number | null = null;
if (input.vendorName?.trim()) {
  const v = await prisma.vendor.findFirst({ where: { name: input.vendorName.trim() } }) ?? await prisma.vendor.create({ data: { name: input.vendorName.trim() } });
  vendorId = v.id;
}
```
- ใน `repairTicket.create` data เพิ่ม `vendorId,` (คง `vendorName` เดิม)
- return: เพิ่ม `id: ticket.id` (เก็บผลลัพธ์ create ไว้ใน `const ticket = await prisma.repairTicket.create(...)` ถ้ายังไม่ได้เก็บ) → `return { ok: true, ticketNo: ..., id: ticket.id }`
- ตรวจว่า return type ของฟังก์ชันรวม `id?: number` (ปรับ type annotation ถ้ามี)

- [ ] **Step 2: typecheck + commit**
```bash
npx tsc --noEmit
git add src/lib/actions/repairs.ts
git commit -m "feat: openRepair returns ticket id + find-or-create vendorId"
```
> ตรวจ 3 callers ยัง compile: convertRequestToTicket / component-repair ไม่ส่ง field ใหม่ → ปลอดภัย

---

### Task 2: repairs/page data (vendors + IT receivers) + open-repair-dialog UI

**Files:**
- Modify: `src/app/(main)/repairs/page.tsx`
- Modify: `src/components/repairs/open-repair-dialog.tsx`

**Interfaces (Consumes):** `openRepair` (id + vendorId), `uploadRepairAttachment`, `Combobox`

- [ ] **Step 1: page — โหลด vendors + filter receivers เป็น IT**

ใน `src/app/(main)/repairs/page.tsx`:
- เพิ่มใน Promise.all: `prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } })` → `vendorNames = vendors.map(v => v.name)`
- เปลี่ยน `employees` query ให้ filter IT: `prisma.employee.findMany({ where: { isActive: true, department: { OR: [{ code: { startsWith: "10" } }, { code: { startsWith: "50" } }] } }, select: { fullName: true }, orderBy: { fullName: "asc" } })` → ทำให้ `receiverNames` (สร้างจาก employees) เหลือเฉพาะ IT (คง historical receivedBy/technicianName ที่ union อยู่)
- ส่ง `vendorNames={vendorNames}` เข้า `<OpenRepairDialog>`

- [ ] **Step 2: dialog — vendor Combobox + อาการบังคับ**

ใน `open-repair-dialog.tsx`:
- รับ prop `vendorNames: string[]` (default `[]`)
- import `Combobox`; เปลี่ยนช่อง ร้าน/ศูนย์ซ่อม จาก `<Input value={vendorName}...>` → `<Combobox value={vendorName} onChange={setVendorName} options={vendorNames} allowCreate />`
- อาการบังคับ: ปุ่มเปิดใบงาน `disabled={!picked || !symptom.trim()}` (เดิม `!picked`); + ใน submit ถ้า `!symptom.trim()` → `toast.error("กรุณากรอกอาการ/รายละเอียด")` และ return

- [ ] **Step 3: dialog — photo picker + upload after create**

- เพิ่ม state `const [photos, setPhotos] = useState<File[]>([]);` + UI ปุ่มเลือกไฟล์ (accept="image/*" multiple) + แสดง preview (URL.createObjectURL) + ปุ่มลบต่อรูป (revoke object URL). (ลอกจาก report-form.tsx picker; simplify ได้ — input file + thumbnails)
- ใน submit หลัง `const r = await openRepair(...)`: ถ้า `r.ok && r.id`:
```ts
let uploadFail = false;
for (const file of photos) {
  const fd = new FormData(); fd.append("file", file);
  const up = await uploadRepairAttachment(r.id, fd, "photo");
  if (!up.ok) uploadFail = true;
}
```
import `uploadRepairAttachment` จาก `@/lib/actions/media`
- ปรับ toast: สำเร็จ + `uploadFail` → `toast.warning("เปิดใบซ่อมแล้ว แต่แนบรูปบางส่วนไม่สำเร็จ")`; ไม่งั้น success เดิม. คง flow เดิม (ปิด dialog, refresh)
- ยืนยัน `uploadRepairAttachment` signature = `(repairTicketId: number, formData: FormData, kind: string)` (อ่าน `src/lib/actions/media.ts` เพื่อยืนยัน field name "file" + args order)

- [ ] **Step 4: typecheck + commit**
```bash
npx tsc --noEmit
git add src/app/\(main\)/repairs/page.tsx src/components/repairs/open-repair-dialog.tsx
git commit -m "feat: repair form — vendor combobox, required symptom, photo attach, IT-only receivers"
```
> **Manual check:** เปิดใบซ่อมแนบรูป → เห็นใน detail; ร้านใหม่ → Vendor ถูกสร้าง; อาการว่าง → เปิดไม่ได้; receiver dropdown เหลือ IT

---

## Self-Review Notes
- **Spec coverage:** openRepair id+vendor (§4.1) → Task 1; page data (§4.3) → Task 2.1; dialog UI (§4.2) → Task 2.2/2.3. ครบ
- **Non-breaking:** openRepair เพิ่ม optional/return → 3 callers ปลอดภัย; อาการบังคับที่ dialog ไม่ใช่ server
- **ความเสี่ยง:** partial upload failure (surface via toast, ticket ยังถูกสร้าง — ยอมรับได้); ยืนยัน uploadRepairAttachment args ก่อนใช้
- **Manual verify:** ครบ 4 ข้อ + caller อื่นไม่พัง
