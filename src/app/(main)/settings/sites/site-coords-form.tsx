"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Check, MapPin, Pencil, Plus, Trash2, ImageIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { Select } from "@/components/ui/select";
import { updateSiteCoords, renameSite, createSite, deleteSite, setSiteKind } from "@/lib/actions/sites";
import { BranchLocationManager } from "./branch-location-manager";
import type { SiteKind } from "@prisma/client";

interface SiteRow {
  id: number;
  code: string;
  name: string;
  kind: SiteKind;
  latitude: number | null;
  longitude: number | null;
}

const KIND_LABEL: Record<SiteKind, string> = { branch: "สาขา", building: "อาคาร" };

function SiteCard({ site }: { site: SiteRow }) {
  const router = useRouter();
  const [lat, setLat] = useState(site.latitude?.toString() ?? "");
  const [lng, setLng] = useState(site.longitude?.toString() ?? "");
  const [isPending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // แก้ชื่อสาขา
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState(site.name);
  const [nameSaving, startNameSave] = useTransition();

  // ลบสาขา
  const [confirmDel, setConfirmDel] = useState(false);
  const [delPending, startDel] = useTransition();
  const [delError, setDelError] = useState<string | null>(null);

  // เปลี่ยนประเภท (สาขา/อาคาร) — เผื่อสร้างผิดตอนแรก
  const [kindPending, startKindSave] = useTransition();
  const [kindError, setKindError] = useState<string | null>(null);
  const changeKind = (kind: SiteKind) => {
    setKindError(null);
    startKindSave(async () => {
      const result = await setSiteKind(site.id, kind);
      if (result.success) router.refresh();
      else setKindError(result.error ?? "เปลี่ยนไม่สำเร็จ");
    });
  };

  const handleSave = () => {
    setError(null);
    setSaved(false);

    // เว้นว่างทั้งสองช่อง = ล้างพิกัด (server ตรวจกรณีกรอกช่องเดียว)
    const latNum = lat.trim() === "" ? null : parseFloat(lat);
    const lngNum = lng.trim() === "" ? null : parseFloat(lng);

    startTransition(async () => {
      const result = await updateSiteCoords(site.id, latNum, lngNum);
      if (result.success) {
        setSaved(true);
        setTimeout(() => setSaved(false), 2500);
      } else {
        setError(result.error ?? "บันทึกไม่สำเร็จ");
      }
    });
  };

  const saveName = () => {
    if (!name.trim() || name.trim() === site.name) { setEditingName(false); setName(site.name); return; }
    startNameSave(async () => {
      const result = await renameSite(site.id, name);
      if (result.success) { setEditingName(false); router.refresh(); }
      else setError(result.error ?? "แก้ชื่อไม่สำเร็จ");
    });
  };

  const handleDelete = () => {
    setDelError(null);
    startDel(async () => {
      const result = await deleteSite(site.id);
      if (result.success) router.refresh();
      else { setDelError(result.error ?? "ลบไม่สำเร็จ"); setConfirmDel(false); }
    });
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-4 sm:mb-3 sm:gap-2">
        <MapPin className="h-4 w-4 shrink-0 text-primary" />
        {editingName ? (
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <Input value={name} onChange={(e) => setName(e.target.value)} className="h-7 text-sm" autoFocus
              onKeyDown={(e) => { if (e.key === "Enter") saveName(); if (e.key === "Escape") { setEditingName(false); setName(site.name); } }} />
            <Button size="sm" className="h-7 px-2" loading={nameSaving} onClick={saveName}>บันทึก</Button>
          </div>
        ) : (
          <>
            <Link href={`/settings/sites/${site.id}`} className="tap-target min-w-0 font-manrope font-semibold text-foreground hover:text-primary hover:underline">
              <span className="block truncate">{site.name}</span>
            </Link>
            <span className="shrink-0 text-xs text-muted-foreground">รหัส {site.code}</span>
            <Link href={`/settings/sites/${site.id}`} title="แผนที่ & รูปสถานที่"
              className="tap-target ml-auto flex shrink-0 items-center gap-1 text-2xs font-medium text-primary hover:underline">
              <ImageIcon className="h-3.5 w-3.5" /> แผนที่/รูป
            </Link>
            <button type="button" onClick={() => setEditingName(true)} title="แก้ไขชื่อ"
              className="tap-target shrink-0 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded">
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>

      <div className="mb-3 flex items-center gap-3">
        <label className="text-xs text-muted-foreground">ประเภท</label>
        <Select value={site.kind} onChange={(e) => changeKind(e.target.value as SiteKind)} disabled={kindPending} className="tap-target h-7 w-auto text-xs">
          {(Object.keys(KIND_LABEL) as SiteKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </Select>
        {site.kind === "branch" && <BranchLocationManager branchId={site.id} branchName={site.name} />}
      </div>
      {kindError && <p className="mb-2 text-xs text-destructive">{kindError}</p>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          ละติจูด (Latitude)
          <input
            type="number"
            step="0.000001"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
            placeholder="13.756300"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          ลองจิจูด (Longitude)
          <input
            type="number"
            step="0.000001"
            value={lng}
            onChange={(e) => setLng(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
            placeholder="100.501800"
          />
        </label>
      </div>

      <p className="mt-2 text-xs text-muted-foreground">
        หาพิกัดได้จาก Google Maps: คลิกขวาที่ตำแหน่ง &gt; เลือกตัวเลขพิกัดที่แสดง (เช่น 13.756300, 100.501800) · เว้นว่างทั้งสองช่องแล้วบันทึก = ล้างพิกัด
      </p>

      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}

      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={isPending}
          className={cn(
            "tap-target rounded-lg border border-primary/30 bg-primary/10 px-4 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
            isPending && "opacity-60"
          )}
        >
          {isPending ? "กำลังบันทึก…" : "บันทึกพิกัด"}
        </button>

        {saved && (
          <span className="flex items-center gap-1 text-xs font-medium text-primary">
            <Check className="h-3.5 w-3.5" /> บันทึกแล้ว
          </span>
        )}

        <button type="button" onClick={() => setConfirmDel(true)}
          className="tap-target ml-auto flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40">
          <Trash2 className="h-3.5 w-3.5" /> ลบสาขา
        </button>
      </div>

      {delError && <p className="mt-2 text-xs text-destructive">{delError}</p>}

      {confirmDel && (
        <div className="mt-3 space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs">
          <p className="text-destructive">ลบสาขา &quot;{site.name}&quot;? กู้คืนไม่ได้</p>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setConfirmDel(false)} disabled={delPending}>ยกเลิก</Button>
            <Button size="sm" variant="destructive" loading={delPending} onClick={handleDelete}>ยืนยันลบ</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function AddSiteDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<SiteKind>("branch");
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const [pending, startTransition] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = open && (code !== "" || name !== "");
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (!code.trim()) next.code = "กรุณาระบุรหัสสาขา";
    if (!name.trim()) next.name = "กรุณาระบุชื่อสาขา/อาคาร";
    return next;
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    startTransition(async () => {
      const result = await createSite(code, name, kind);
      if (result.success) {
        setOpen(false);
        setCode("");
        setName("");
        setErrors({});
        router.refresh();
      } else {
        setError(result.error ?? "เพิ่มสาขาไม่สำเร็จ");
      }
    });
  };

  return (
    <>
    <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
      <DialogTrigger asChild>
        <Button type="button" size="sm"><Plus className="h-3.5 w-3.5" /> เพิ่มสาขาใหม่</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>เพิ่มสาขา/อาคารใหม่</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
        <div className="grid gap-4">
        <FormErrorSummary ref={summaryRef} errors={errors} />
        <Field label="รหัสสาขา (เช่น 111, 115, 123)" required error={errors.code} id="f-code">
          <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="111" />
        </Field>
        <Field label="ชื่อสาขา/อาคาร" required error={errors.name} id="f-name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="อาคาร 111" />
        </Field>
        <Field label="ประเภท">
          <Select value={kind} onChange={(e) => setKind(e.target.value as SiteKind)}>
            {(Object.keys(KIND_LABEL) as SiteKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </Select>
        </Field>
        {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
          <Button type="submit" variant="primary" loading={pending}>เพิ่มสาขา</Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}

export function SiteCoordsForm({ sites }: { sites: SiteRow[] }) {
  const branches = sites.filter((s) => s.kind === "branch");
  const buildings = sites.filter((s) => s.kind === "building");
  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <AddSiteDialog />
      </div>
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">สาขา ({branches.length})</h3>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {branches.map((site) => <SiteCard key={site.id} site={site} />)}
        </div>
      </div>
      {/* อาคาร — ใช้เฉพาะผังชั้น 3 มิติ/IPAM/แร็ค ไม่ใช่ตัวเลือก "สาขา" ให้อุปกรณ์เลือก (ดู SiteKind) */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">อาคาร ({buildings.length})</h3>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {buildings.map((site) => <SiteCard key={site.id} site={site} />)}
        </div>
      </div>
    </div>
  );
}
