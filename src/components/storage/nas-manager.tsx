"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Copy, KeyRound, Plus, RefreshCw, Settings2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { formatDateTime } from "@/lib/utils";
import { createNasDevice, deleteNasDevice, regenerateNasToken, remapNasPayload, updateNasDevice } from "@/lib/actions/nas";
import type { NasAdminInfo } from "@/lib/nas/nas-page-data";
import { NAS_STALE_HOURS } from "@/lib/nas/report-util";
import { NX_DLG } from "@/styles/nx-fonts";

type Caps = { create: boolean; update: boolean; remove: boolean };
type Errors = Record<string, string>;

const STALE_MS = NAS_STALE_HOURS * 3_600_000;
const gbToTb = (gb: number) => String(Math.round((gb / 1024) * 10) / 10);
/** รับค่าเป็น "TB ตามที่ DSM แสดง" (= TiB) → GiB จำนวนเต็ม */
function tbToGb(text: string): number | null {
  const n = Number(text);
  if (!Number.isFinite(n) || n <= 0 || n > 100) return null;
  return Math.round(n * 1024);
}

/**
 * แถบจัดการ NAS บนหน้า /network/nas — สถานะการเชื่อมต่อของตัวส่ง + เพิ่ม/ตั้งค่า/ออก token/ลบ
 * ใช้คอมโพเนนต์กลางของแอป (ไม่อยู่ใต้ธีม .nasx ของตัวหน้าแสดงผล)
 */
export function NasManager({ admin, caps, nowMs, linkShownBelow = false }: { admin: NasAdminInfo | null; caps: Caps; nowMs: number; /** หน้ามีแถบความสดของข้อมูลแล้ว (nas-status-view) — ไม่ต้องบอกสถานะการเชื่อมต่อซ้ำที่นี่ */ linkShownBelow?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();

  // ── เพิ่ม NAS ──
  const [addOpen, setAddOpen] = useState(false);
  const [addName, setAddName] = useState("");
  const [addThr, setAddThr] = useState("2");
  const [addErrors, setAddErrors] = useState<Errors>({});
  const addSummary = useRef<HTMLDivElement>(null);
  const guardAdd = useUnsavedChangesGuard(addOpen && (addName.trim() !== "" || addThr !== "2"), confirm);

  // ── ตั้งค่า ──
  const [setOpen, setSetOpen] = useState(false);
  const initial = { name: admin?.name ?? "", thr: gbToTb(admin?.lowSpaceThresholdGb ?? 2048), years: String(admin?.diskWarrantyYears ?? 3), asset: admin?.assetCode ?? "" };
  const [form, setForm] = useState(initial);
  const [setErrors, setSetErrors] = useState<Errors>({});
  const setSummary = useRef<HTMLDivElement>(null);
  const setDirty = setOpen && (form.name !== initial.name || form.thr !== initial.thr || form.years !== initial.years || form.asset !== initial.asset);
  const guardSet = useUnsavedChangesGuard(setDirty, confirm);

  // token ที่เพิ่งออก — โชว์ครั้งเดียว
  const [reveal, setReveal] = useState<{ name: string; token: string; url: string } | null>(null);

  function openSettings() {
    setForm(initial);
    setSetErrors({});
    setSetOpen(true);
  }

  function submitAdd(e: React.FormEvent) {
    e.preventDefault();
    const errs: Errors = {};
    if (!addName.trim()) errs.name = "ตั้งชื่อ NAS เช่น NAS-SEMed-01";
    const gb = tbToGb(addThr);
    if (gb == null) errs.thr = "กรอกเกณฑ์เตือนเป็นตัวเลขมากกว่า 0 ไม่เกิน 100 TB";
    setAddErrors(errs);
    if (Object.keys(errs).length > 0 || gb == null) {
      focusFirstError(errs, { prefix: "nas-add-", summaryRef: addSummary });
      return;
    }
    start(async () => {
      const r = await createNasDevice({ name: addName.trim(), lowSpaceThresholdGb: gb });
      if (r.ok && r.rawToken && r.id) {
        setAddOpen(false);
        setReveal({ name: addName.trim(), token: r.rawToken, url: `${window.location.origin}/api/nas/report` });
        setAddName("");
        setAddThr("2");
        router.replace(`/network/nas?nas=${r.id}`);
        router.refresh();
      } else toast.error(r.error ?? "เพิ่ม NAS ไม่สำเร็จ");
    });
  }

  function submitSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!admin) return;
    const errs: Errors = {};
    if (!form.name.trim()) errs.name = "ตั้งชื่อ NAS";
    const gb = tbToGb(form.thr);
    if (gb == null) errs.thr = "กรอกเกณฑ์เตือนเป็นตัวเลขมากกว่า 0 ไม่เกิน 100 TB";
    const years = Number(form.years);
    if (!Number.isInteger(years) || years < 1 || years > 10) errs.years = "กรอกอายุประกันเป็นจำนวนปี 1–10";
    setSetErrors(errs);
    if (Object.keys(errs).length > 0 || gb == null) {
      focusFirstError(errs, { prefix: "nas-set-", summaryRef: setSummary });
      return;
    }
    start(async () => {
      const r = await updateNasDevice(admin.id, { name: form.name.trim(), lowSpaceThresholdGb: gb, diskWarrantyYears: years, assetCode: form.asset.trim() });
      if (r.ok) {
        toast.success("บันทึกการตั้งค่าแล้ว");
        setSetOpen(false);
        router.refresh();
      } else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  async function newToken() {
    if (!admin) return;
    const ok = await confirm({
      title: `ออก token ใหม่ให้ "${admin.name}"?`,
      description: "token เดิมจะใช้ไม่ได้ทันที — ต้องรัน setup.ps1 บนเครื่องตัวส่งใหม่ด้วย token ที่ได้ ไม่งั้นสถานะจะหยุดอัปเดต",
      confirmLabel: "ออก token ใหม่",
      tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const r = await regenerateNasToken(admin.id);
      if (r.ok && r.rawToken) setReveal({ name: admin.name, token: r.rawToken, url: `${window.location.origin}/api/nas/report` });
      else toast.error(r.error ?? "ออก token ไม่สำเร็จ");
    });
  }

  async function remove() {
    if (!admin) return;
    const ok = await confirm({
      title: `เลิกติดตาม "${admin.name}"?`,
      description: "สถานะดิสก์และประวัติการใช้พื้นที่รายวันของเครื่องนี้จะถูกลบถาวร กู้คืนไม่ได้ (ไม่กระทบข้อมูลบน NAS)",
      confirmLabel: "ลบ",
      tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const r = await deleteNasDevice(admin.id);
      if (r.ok) {
        toast.success("ลบแล้ว");
        router.replace("/network/nas");
        router.refresh();
      } else toast.error(r.error ?? "ลบไม่สำเร็จ");
    });
  }

  function remap() {
    if (!admin) return;
    start(async () => {
      const r = await remapNasPayload(admin.id);
      if (r.ok) {
        toast.success("แปลงข้อมูลล่าสุดซ้ำแล้ว");
        router.refresh();
      } else toast.error(r.error ?? "แปลงไม่สำเร็จ");
    });
  }

  const lastContact = admin?.lastReportAt ? new Date(admin.lastReportAt).getTime() : null;
  const silent = admin != null && lastContact != null && nowMs - lastContact > STALE_MS;
  const dataStale = admin?.collectedAt != null && nowMs - new Date(admin.collectedAt).getTime() > STALE_MS;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 text-xs text-muted-foreground">
          {linkShownBelow
            ? admin?.name ?? ""
            : admin
            ? admin.lastReportAt
              ? `ตัวส่งติดต่อล่าสุด ${formatDateTime(admin.lastReportAt)}`
              : "ยังไม่เคยได้รับรายงานจากตัวส่ง"
            : "ยังไม่มี NAS ที่ติดตาม"}
        </p>
        <div className="flex flex-wrap gap-2">
          {admin && caps.update && (
            <>
              <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={openSettings}>
                <Settings2 className="h-3.5 w-3.5" aria-hidden="true" /> ตั้งค่า
              </Button>
              <Button variant="outline" size="sm" className="gap-1.5 text-xs" disabled={pending} onClick={newToken}>
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> ออก token ใหม่
              </Button>
            </>
          )}
          {admin && caps.remove && (
            <Button variant="outline" size="sm" className="gap-1.5 text-xs text-destructive hover:text-destructive" disabled={pending} onClick={remove}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> ลบ
            </Button>
          )}
          {caps.create && (
            <Button size="sm" className="gap-1.5 text-xs" onClick={() => { setAddErrors({}); setAddOpen(true); }}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> เพิ่ม NAS
            </Button>
          )}
        </div>
      </div>

      {!linkShownBelow && admin?.lastCollectorError && (
        <Notice tone="warm" title="ตัวส่งยังทำงาน แต่อ่านไฟล์สถานะจาก NAS ไม่ได้">
          {admin.lastCollectorError} — ตรวจบัญชี/รหัสผ่านของโฟลเดอร์แชร์ แล้วรัน setup.ps1 ใหม่บนเครื่องตัวส่ง
        </Notice>
      )}
      {!linkShownBelow && silent && (
        <Notice tone="destructive" title="ตัวส่งเงียบเกิน 24 ชั่วโมง">
          ไม่มีรายงานเข้ามาตั้งแต่ {formatDateTime(admin!.lastReportAt!)} — ตรวจว่าเครื่องตัวส่งเปิดอยู่และ Scheduled Task ยังทำงาน
        </Notice>
      )}
      {!linkShownBelow && !silent && dataStale && !admin?.lastCollectorError && (
        <Notice tone="warm" title="ข้อมูลจาก NAS เก่าเกิน 24 ชั่วโมง">
          ตัวส่งยังติดต่อมา แต่ไฟล์สถานะบน NAS ไม่ถูกเขียนใหม่ตั้งแต่ {formatDateTime(admin!.collectedAt!)} — ตรวจงานใน Task Scheduler ของ DSM
        </Notice>
      )}
      {admin?.lastMapError && (
        <Notice tone="destructive" title="แปลงรายงานล่าสุดไม่ได้ — หน้านี้แสดงข้อมูลชุดก่อนหน้า">
          {admin.lastMapError}
          {caps.update && admin.hasPayload && (
            <Button variant="outline" size="sm" className="ml-2 gap-1.5 text-xs" disabled={pending} onClick={remap}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> แปลงซ้ำ
            </Button>
          )}
        </Notice>
      )}

      {/* เพิ่ม NAS */}
      <Dialog open={addOpen} onOpenChange={(v) => guardAdd(v, setAddOpen)}>
        <DialogContent className={NX_DLG}>
          <DialogHeader>
            <DialogTitle>เพิ่ม NAS ที่ติดตามสถานะ</DialogTitle>
            <DialogDescription>ระบบจะออก token ให้ 1 ชุด สำหรับใส่ตอนติดตั้งตัวส่งบนเครื่องในวง LAN</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitAdd} className="space-y-3" noValidate>
            <FormErrorSummary ref={addSummary} errors={addErrors} idPrefix="nas-add-" />
            <Field id="nas-add-name" required label="ชื่อ NAS" error={addErrors.name}>
              <Input value={addName} maxLength={80} onChange={(e) => setAddName(e.target.value)} placeholder="เช่น NAS-SEMed-01" />
            </Field>
            <Field id="nas-add-thr" required label="เตือนเมื่อพื้นที่เหลือต่ำกว่า (TB)" hint="หน่วยเดียวกับที่ Storage Manager ของ DSM แสดง" error={addErrors.thr}>
              <Input value={addThr} inputMode="decimal" onChange={(e) => setAddThr(e.target.value)} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => guardAdd(false, setAddOpen)}>ยกเลิก</Button>
              <Button type="submit" variant="default" loading={pending}>เพิ่มและออก token</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ตั้งค่า */}
      <Dialog open={setOpen} onOpenChange={(v) => guardSet(v, setSetOpen)}>
        <DialogContent className={NX_DLG}>
          <DialogHeader>
            <DialogTitle>ตั้งค่า NAS</DialogTitle>
            <DialogDescription>เปลี่ยนเกณฑ์แล้วระบบจะคิดสถานะ “พื้นที่ต่ำ” ใหม่จากรายงานล่าสุดทันที</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitSettings} className="space-y-3" noValidate>
            <FormErrorSummary ref={setSummary} errors={setErrors} idPrefix="nas-set-" />
            <Field id="nas-set-name" required label="ชื่อ NAS" error={setErrors.name}>
              <Input value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field id="nas-set-thr" required label="เตือนเมื่อพื้นที่เหลือต่ำกว่า (TB)" hint="หน่วยเดียวกับที่ Storage Manager ของ DSM แสดง" error={setErrors.thr}>
              <Input value={form.thr} inputMode="decimal" onChange={(e) => setForm({ ...form, thr: e.target.value })} />
            </Field>
            <Field id="nas-set-years" required label="อายุประกันดิสก์ (ปี)" hint="ใช้เทียบกับชั่วโมงใช้งานของดิสก์" error={setErrors.years}>
              <Input value={form.years} inputMode="numeric" onChange={(e) => setForm({ ...form, years: e.target.value })} />
            </Field>
            <Field id="nas-set-asset" label="รหัสอุปกรณ์ในทะเบียน" hint="เว้นว่าง = ไม่ผูกกับทะเบียนอุปกรณ์">
              <Input value={form.asset} maxLength={20} onChange={(e) => setForm({ ...form, asset: e.target.value })} placeholder="เช่น 13001001" />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => guardSet(false, setSetOpen)}>ยกเลิก</Button>
              <Button type="submit" variant="default" loading={pending}>บันทึก</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* token ครั้งเดียว */}
      <Dialog open={reveal != null} onOpenChange={(v) => { if (!v) setReveal(null); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader>
            <DialogTitle>Token ของ &ldquo;{reveal?.name}&rdquo;</DialogTitle>
            <DialogDescription>คัดลอกเก็บไว้ตอนนี้ — ปิดหน้าต่างนี้แล้วจะดูค่าเต็มอีกไม่ได้ ต้องออก token ใหม่แทน</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <CopyRow label="Token" value={reveal?.token ?? ""} />
            <CopyRow label="ที่อยู่รับรายงาน (ReportUrl)" value={reveal?.url ?? ""} />
            <p className="text-xs text-muted-foreground">
              ใช้ทั้งสองค่าตอนรัน <code className="rounded bg-muted px-1">scripts/nas-collector/setup.ps1</code> บนเครื่องที่เปิดตลอดในวง LAN (สิทธิ์ Administrator)
            </p>
          </div>
          <DialogFooter>
            <Button onClick={() => setReveal(null)}>ปิด (เก็บไว้แล้ว)</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {confirmDialog}
    </div>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <Input readOnly value={value} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`คัดลอก ${label}`}
          onClick={() => navigator.clipboard.writeText(value).then(() => toast.success("คัดลอกแล้ว"))}
        >
          <Copy className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </Field>
  );
}

function Notice({ tone, title, children }: { tone: "warm" | "destructive"; title: string; children: React.ReactNode }) {
  return (
    <div
      role="status"
      className={
        tone === "destructive"
          ? "rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-xs"
          : "rounded-xl border border-warm/40 bg-warm/5 px-4 py-3 text-xs"
      }
    >
      <p className={`flex items-center gap-2 font-medium ${tone === "destructive" ? "text-destructive" : "text-warm"}`}>
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" /> {title}
      </p>
      <div className="mt-1 text-muted-foreground">{children}</div>
    </div>
  );
}
