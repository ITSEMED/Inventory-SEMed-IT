"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createLoanDirect } from "@/lib/actions/loans";
import { LoanDevicePicker, type LoanableAsset } from "@/app/loan-request/loan-device-picker";
import { LoanClashNotice, bookedNote } from "@/app/loan-request/loan-clash-notice";
import { bookingGuard } from "@/lib/loans/booking-ranges.pure";
import { NX_DLG } from "@/styles/nx-fonts";

type DepartmentOption = { id: number; name: string };

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * ให้ IT คีย์รายการยืมเองได้ (อนุมัติทันที) — คู่กับฟอร์มสาธารณะ /loan-request ที่ผู้ยืมกรอกเอง (สถานะ requested รอตรวจ)
 * ใช้ตัวเลือกอุปกรณ์ (LoanDevicePicker) แบบเดียวกับฟอร์มสาธารณะ — เลือกได้หลายชิ้นในคราวเดียว
 * ต่างจากฟอร์มสาธารณะตรงที่ตัดลายเซ็นผู้ยืมกับ honeypot กันบอทออก เพราะเป็น flow ภายในที่ IT กรอกเอง
 * ไม่มีผู้ยืมมานั่งเซ็นตรงหน้า และผู้ใช้เป็นพนักงานที่ login แล้วอยู่แล้ว
 */
export function CreateLoanDialog({ assets, departments, controlled, presetAssetId = null }: {
  assets: LoanableAsset[]; departments: DepartmentOption[];
  /** ส่งมาเมื่อผู้เรียกเปิด/ปิดหน้าต่างเอง (เช่น เปิดจากรายการในเมนู ซึ่งต้องวาดหน้าต่างนอกเมนู) — ไม่วาดปุ่มเปิดของตัวเอง */
  controlled?: { open: boolean; onOpenChange: (open: boolean) => void };
  /** เครื่องที่เลือกไว้ให้ตั้งแต่เปิด (กด "ให้ยืม" จากตารางจอง) — ผู้เรียกต้องเปลี่ยน key เมื่อค่านี้เปลี่ยน */
  presetAssetId?: number | null;
}) {
  const router = useRouter();
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlled?.open ?? innerOpen;
  const setOpen = controlled?.onOpenChange ?? setInnerOpen;
  const [pending, start] = useTransition();

  const presetIds = () => new Set<number>(presetAssetId != null ? [presetAssetId] : []);
  const [assetIds, setAssetIds] = useState<Set<number>>(presetIds);
  function toggleAsset(id: number) {
    setAssetIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }
  const [borrowerName, setBorrowerName] = useState("");
  const [borrowerSurname, setBorrowerSurname] = useState("");
  const [borrowerPhone, setBorrowerPhone] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [purpose, setPurpose] = useState("");
  const [startDate, setStartDate] = useState(todayISO());
  const [endDate, setEndDate] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  // คิวจองของเครื่องที่เลือก — ตรรกะและกล่องเตือนชุดเดียวกับฟอร์มสาธารณะ /loan-request (bookingGuard, LoanClashNotice)
  // เดิมรู้ว่าชนก็ต่อเมื่อกดบันทึกแล้ว createLoanDirect ตอบกลับทีละเครื่อง
  const picked = assets.filter((a) => assetIds.has(a.id));
  const { booked, endMax, clashes, suggestion } = bookingGuard(picked, startDate, endDate);
  if (clashes.length === 0 && errors.dates) setErrors(({ dates: _dates, ...rest }) => rest);

  function reset() {
    setAssetIds(presetIds()); setBorrowerName(""); setBorrowerSurname(""); setBorrowerPhone("");
    setDepartmentId(""); setPurpose(""); setStartDate(todayISO()); setEndDate(""); setNote(""); setErrors({});
  }

  const isDirty = open && (
    assetIds.size !== (presetAssetId != null ? 1 : 0) || (presetAssetId != null && !assetIds.has(presetAssetId)) ||
    borrowerName !== "" || borrowerSurname !== "" || borrowerPhone !== "" ||
    departmentId !== "" || purpose !== "" || startDate !== todayISO() || endDate !== "" || note !== ""
  );
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (assetIds.size === 0) next.assetIds = "กรุณาเลือกอุปกรณ์อย่างน้อย 1 ชิ้น";
    if (!borrowerName.trim()) next.borrowerName = "กรุณากรอกชื่อผู้ยืม";
    if (!purpose.trim()) next.purpose = "กรุณาระบุงานที่ใช้";
    if (!startDate) next.startDate = "กรุณาเลือกวันที่จะใช้";
    if (!endDate) next.endDate = "กรุณาเลือกวันที่คืน";
    else if (startDate && endDate < startDate) next.endDate = "วันที่คืนต้องไม่ก่อนวันที่จะใช้";
    if (clashes.length > 0) next.dates = `ช่วงวันที่ชนกับคิวจอง ${clashes.length} เครื่อง`;
    return next;
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      // แต่ละเครื่องเป็นใบยืมแยกกัน (คนละ loanNo/trackToken) — ยิงทีละใบเหมือน /api/loan-request
      // ทำฝั่งสาธารณะ กันเครื่องหนึ่งจองไม่ผ่านแล้วดึงเครื่องอื่นที่จองผ่านแล้วให้พังไปด้วย
      // ยิงทีละใบ ไม่ยิงพร้อมกัน — createLoanDirect ออกเลขที่ใบใน transaction แบบ Serializable ถ้ายิงพร้อมกัน
      // หลายเครื่องจะแย่งเลขที่ใบเดียวกัน แล้วใบหลังล้มด้วย "มีคนกำลังจองเครื่องนี้พร้อมกัน" ทั้งที่ไม่มีใครจองชน
      const results: { id: number; r: Awaited<ReturnType<typeof createLoanDirect>> }[] = [];
      for (const id of assetIds) {
        const r = await createLoanDirect({
          assetId: id, borrowerName, borrowerSurname: borrowerSurname || null, borrowerPhone: borrowerPhone || null,
          departmentId: departmentId ? Number(departmentId) : null, purpose, startDate, endDate, note: note || null,
        });
        results.push({ id, r });
      }
      const failed = results.filter((x) => !x.r.success);
      const okCount = results.length - failed.length;
      if (okCount > 0) toast.success(`สร้างรายการยืมแล้ว ${okCount} เครื่อง`);
      if (failed.length > 0) {
        const names = failed.map((f) => assets.find((a) => a.id === f.id)?.label ?? f.id).join(", ");
        toast.error(`ไม่สำเร็จ ${failed.length} เครื่อง (${names}) — ${failed[0].r.error ?? "ผิดพลาด"}`);
      }
      if (okCount > 0) { setOpen(false); reset(); router.refresh(); }
    });
  }

  return (
    <>
      {!controlled && (
      <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> สร้างรายการยืม
      </Button>
      )}
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, (v) => { setOpen(v); if (!v) reset(); }); }}>
        <DialogContent className={`${NX_DLG} max-h-[85dvh] overflow-y-auto`}>
          <DialogHeader><DialogTitle>สร้างรายการยืม</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />

            <Field label="อุปกรณ์ที่จะให้ยืม (เลือกได้มากกว่า 1 ชิ้น)" required error={errors.assetIds} id="f-assetIds">
              <LoanDevicePicker assets={assets} value={assetIds} onToggle={toggleAsset} />
              {assetIds.size > 0 && (
                <p className="mt-2 text-xs text-primary">
                  เลือกแล้ว {assetIds.size} เครื่อง: {assets.filter((a) => assetIds.has(a.id)).map((a) => a.label).join(", ")}
                </p>
              )}
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="ชื่อผู้ยืม" required error={errors.borrowerName} id="f-borrowerName">
                <Input value={borrowerName} onChange={(e) => setBorrowerName(e.target.value)} />
              </Field>
              <Field label="นามสกุล" hint="ไม่บังคับ"><Input value={borrowerSurname} onChange={(e) => setBorrowerSurname(e.target.value)} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="เบอร์โทร" hint="ไม่บังคับ"><Input value={borrowerPhone} onChange={(e) => setBorrowerPhone(e.target.value)} type="tel" autoComplete="tel" /></Field>
              <Field label="แผนก" hint="ไม่บังคับ">
                <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                  <option value="">ไม่ระบุ</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="ใช้สำหรับงานอะไร" required error={errors.purpose} id="f-purpose">
              <Textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} rows={2} />
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="วันที่จะใช้" required error={errors.startDate} id="f-startDate">
                <DatePicker value={startDate} onChange={setStartDate} clearable={false} unavailable={booked} unavailableNote={bookedNote(picked)} />
              </Field>
              <Field label="วันที่คืน" required error={errors.endDate} id="f-endDate">
                <DatePicker value={endDate} onChange={setEndDate} min={startDate || undefined} max={endMax ?? undefined}
                  unavailable={booked} unavailableNote={bookedNote(picked)} />
              </Field>
            </div>
            <LoanClashNotice id="f-dates" clashes={clashes} suggestion={suggestion} submitted={!!errors.dates}
              currentYear={Number(todayISO().slice(0, 4))}
              onRemove={toggleAsset} onUseSuggestion={(r) => { setStartDate(r.from); setEndDate(r.to); }} />
            <Field label="หมายเหตุ" hint="ไม่บังคับ"><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} /></Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, (v) => { setOpen(v); if (!v) reset(); })} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
