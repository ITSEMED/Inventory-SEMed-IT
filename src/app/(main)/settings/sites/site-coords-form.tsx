"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { Check, ChevronRight, DoorOpen, Loader2, Plus, Trash2 } from "lucide-react";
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
import { DataPage, Tag } from "@/components/settings/nx-data-parts";
import "@/components/settings/nx-settings-sites.css";
import { BranchLocationManager } from "./branch-location-manager";
import type { SiteKind } from "@prisma/client";
import { NX_DLG } from "@/styles/nx-fonts";

interface SiteRow {
  id: number;
  code: string;
  name: string;
  kind: SiteKind;
  latitude: number | null;
  longitude: number | null;
  assetCount: number;
  floorCount: number;
  locationCount: number;
}

const KIND_LABEL: Record<SiteKind, string> = { branch: "สาขา", building: "อาคาร" };
type Filter = "all" | SiteKind | "nocoords";

const hasCoords = (s: SiteRow) => s.latitude != null && s.longitude != null;
const coordText = (n: number | null) => n?.toString() ?? "";

/** ตรวจพิกัดฝั่งหน้าจอก่อนส่ง — server ตรวจซ้ำอีกชั้น (updateSiteCoords) */
export function validateCoords(lat: string, lng: string): { lat?: string; lng?: string } {
  const a = lat.trim(), b = lng.trim();
  if (a === "" && b === "") return {};
  const out: { lat?: string; lng?: string } = {};
  if (a === "") out.lat = "กรอกละติจูดด้วย หรือเว้นว่างทั้งสองช่องเพื่อล้างพิกัด";
  else if (!Number.isFinite(Number(a)) || Math.abs(Number(a)) > 90) out.lat = "ละติจูดต้องอยู่ระหว่าง -90 ถึง 90";
  if (b === "") out.lng = "กรอกลองจิจูดด้วย หรือเว้นว่างทั้งสองช่องเพื่อล้างพิกัด";
  else if (!Number.isFinite(Number(b)) || Math.abs(Number(b)) > 180) out.lng = "ลองจิจูดต้องอยู่ระหว่าง -180 ถึง 180";
  return out;
}

/** ตัวแก้ไขของสาขา/อาคารหนึ่งแห่ง — ปุ่มบันทึกเดียวเก็บทุกช่องที่เปลี่ยน (ชื่อ ประเภท พิกัด) */
function SiteEditor({ site }: { site: SiteRow }) {
  const router = useRouter();
  const [name, setName] = useState(site.name);
  const [kind, setKind] = useState<SiteKind>(site.kind);
  const [lat, setLat] = useState(coordText(site.latitude));
  const [lng, setLng] = useState(coordText(site.longitude));
  const [errors, setErrors] = useState<{ name?: string; lat?: string; lng?: string; form?: string }>({});
  const [saving, startSave] = useTransition();
  const [saved, setSaved] = useState(false);
  const [deleting, startDelete] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();

  const nameChanged = name.trim() !== site.name;
  const kindChanged = kind !== site.kind;
  const coordsChanged = lat.trim() !== coordText(site.latitude) || lng.trim() !== coordText(site.longitude);
  const dirty = nameChanged || kindChanged || coordsChanged;

  function save(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    const errs: typeof errors = { ...validateCoords(lat, lng) };
    if (!name.trim()) errs.name = "กรุณาระบุชื่อ";
    setErrors(errs);
    if (Object.keys(errs).length > 0 || !dirty) return;
    startSave(async () => {
      // ทีละอย่าง หยุดที่ข้อแรกที่ไม่ผ่าน — ช่องที่บันทึกไปแล้วไม่ย้อน ผู้ใช้เห็นข้อความของข้อที่ติดแล้วกดบันทึกซ้ำได้
      if (nameChanged) {
        const r = await renameSite(site.id, name);
        if (!r.success) { setErrors({ name: r.error ?? "แก้ชื่อไม่สำเร็จ" }); router.refresh(); return; }
      }
      if (kindChanged) {
        const r = await setSiteKind(site.id, kind);
        if (!r.success) { setErrors({ form: r.error ?? "เปลี่ยนประเภทไม่สำเร็จ" }); router.refresh(); return; }
      }
      if (coordsChanged) {
        const r = await updateSiteCoords(site.id, lat.trim() === "" ? null : parseFloat(lat), lng.trim() === "" ? null : parseFloat(lng));
        if (!r.success) { setErrors({ form: r.error ?? "บันทึกพิกัดไม่สำเร็จ" }); router.refresh(); return; }
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      router.refresh();
    });
  }

  async function remove() {
    const ok = await confirm({
      title: `ลบ${KIND_LABEL[site.kind]} "${site.name}"?`,
      description: "ลบแล้วกู้คืนไม่ได้ · ลบไม่ได้ถ้ายังมีอุปกรณ์หรือข้อมูลอื่นอ้างถึงอยู่",
      confirmLabel: "ลบ",
      tone: "destructive",
    });
    if (!ok) return;
    startDelete(async () => {
      const r = await deleteSite(site.id);
      if (r.success) { toast.success(`ลบ "${site.name}" แล้ว`); router.refresh(); }
      else setErrors({ form: r.error ?? "ลบไม่สำเร็จ" });
    });
  }

  const fid = `site-${site.id}`;
  return (
    <form className="nxloc-edit" onSubmit={save} noValidate>
      <div className="nxloc-grid">
        <label className="nxdm-fld" htmlFor={`${fid}-name`}>ชื่อ
          <input id={`${fid}-name`} className="nxdm-in" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} aria-describedby={errors.name ? `${fid}-name-e` : undefined} />
          {errors.name && <span className="nxdm-err" id={`${fid}-name-e`}>{errors.name}</span>}
        </label>
        <label className="nxdm-fld" htmlFor={`${fid}-kind`}>ประเภท
          <Select aria-label="ประเภท" id={`${fid}-kind`} className="nxdm-in" value={kind} onChange={(e) => setKind(e.target.value as SiteKind)}>
            {(Object.keys(KIND_LABEL) as SiteKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </Select>
        </label>
        <label className="nxdm-fld" htmlFor={`${fid}-lat`}>ละติจูด
          <input id={`${fid}-lat`} className="nxdm-in" type="number" step="0.000001" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="13.756300" aria-invalid={!!errors.lat} aria-describedby={errors.lat ? `${fid}-lat-e` : undefined} />
          {errors.lat && <span className="nxdm-err" id={`${fid}-lat-e`}>{errors.lat}</span>}
        </label>
        <label className="nxdm-fld" htmlFor={`${fid}-lng`}>ลองจิจูด
          <input id={`${fid}-lng`} className="nxdm-in" type="number" step="0.000001" inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} placeholder="100.501800" aria-invalid={!!errors.lng} aria-describedby={errors.lng ? `${fid}-lng-e` : undefined} />
          {errors.lng && <span className="nxdm-err" id={`${fid}-lng-e`}>{errors.lng}</span>}
        </label>
      </div>
      <p className="nxdm-note">
        หาพิกัดจาก Google Maps: คลิกขวาที่ตำแหน่ง แล้วเลือกตัวเลขพิกัดที่แสดง · เว้นว่างทั้งสองช่องแล้วบันทึก = ล้างพิกัด
        {kind === "building" && " · อาคารใช้เฉพาะผังชั้น IPAM และแร็ค ไม่เป็นตัวเลือกสาขาของอุปกรณ์"}
      </p>
      {errors.form && <p className="nxdm-err" role="alert">{errors.form}</p>}
      <div className="nxloc-acts">
        <button type="submit" className="nxr-btn" disabled={saving || deleting}>
          {saving ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}{saving ? "กำลังบันทึก…" : "บันทึก"}
        </button>
        {saved && <span className="nxloc-saved" role="status"><Check aria-hidden="true" />บันทึกแล้ว</span>}
        {!saved && !dirty && <span className="nxdm-note">ยังไม่มีการแก้ไข</span>}
        {site.kind === "branch" && <BranchLocationManager branchId={site.id} branchName={site.name} triggerClassName="nxr-btn" />}
        <button type="button" className="nxr-btn dng sp" disabled={saving || deleting} onClick={remove}>
          {deleting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}ลบ
        </button>
      </div>
      {confirmDialog}
    </form>
  );
}

function SiteGroup({ site, open, onToggle }: { site: SiteRow; open: boolean; onToggle: () => void }) {
  const parts = [
    site.floorCount > 0 ? `${site.floorCount} ชั้น` : null,
    site.kind === "branch" ? `${site.assetCount.toLocaleString()} อุปกรณ์` : null,
    site.kind === "branch" && site.locationCount > 0 ? `${site.locationCount} สถานที่` : null,
  ].filter(Boolean);
  return (
    <div className="nxdm-grp">
      <div className="nxloc-head">
        <button type="button" className="nxdm-grph" aria-expanded={open} aria-controls={`site-body-${site.id}`} onClick={onToggle}>
          <ChevronRight aria-hidden="true" />
          <b>{site.name}<small>รหัส {site.code}</small></b>
          <span className="nxloc-meta">
            {parts.map((p) => <span key={p}>{p}</span>)}
            <Tag tone={hasCoords(site) ? "ok" : "warn"}>{hasCoords(site) ? "มีพิกัด" : "ยังไม่มีพิกัด"}</Tag>
          </span>
        </button>
        <Link className="nxr-btn" href={`/settings/sites/${site.id}`}><DoorOpen aria-hidden="true" />ห้อง แผนที่ รูป</Link>
      </div>
      {open && <div id={`site-body-${site.id}`}><SiteEditor site={site} /></div>}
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
    if (!code.trim()) next.code = "กรุณาระบุรหัส";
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
        setError(result.error ?? "เพิ่มไม่สำเร็จ");
      }
    });
  };

  return (
    <>
    <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
      <DialogTrigger asChild>
        <button type="button" className="nxr-btn pri"><Plus aria-hidden="true" />เพิ่มสาขา/อาคาร</button>
      </DialogTrigger>
      <DialogContent className={NX_DLG}>
        <DialogHeader>
          <DialogTitle>เพิ่มสาขา/อาคารใหม่</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
        <div className="grid gap-4">
        <FormErrorSummary ref={summaryRef} errors={errors} />
        <Field label="รหัส (เช่น 111, RJN)" required error={errors.code} id="f-code">
          <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="111" />
        </Field>
        <Field label="ชื่อสาขา/อาคาร" required error={errors.name} id="f-name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="อาคาร 111" />
        </Field>
        <Field label="ประเภท" hint="สาขา = เลือกเป็นที่ตั้งของอุปกรณ์ได้ · อาคาร = ใช้เฉพาะผังชั้น IPAM และแร็ค">
          <Select value={kind} onChange={(e) => setKind(e.target.value as SiteKind)}>
            {(Object.keys(KIND_LABEL) as SiteKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </Select>
        </Field>
        {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
          <Button type="submit" variant="primary" loading={pending}>เพิ่ม</Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}

export function SitesView({ sites }: { sites: SiteRow[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<number | null>(null);

  const branches = sites.filter((s) => s.kind === "branch");
  const buildings = sites.filter((s) => s.kind === "building");
  const noCoords = sites.filter((s) => !hasCoords(s));
  const match = (s: SiteRow) => filter === "all" || (filter === "nocoords" ? !hasCoords(s) : s.kind === filter);

  const chips: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "ทั้งหมด", count: sites.length },
    { key: "branch", label: "สาขา", count: branches.length },
    { key: "building", label: "อาคาร", count: buildings.length },
    { key: "nocoords", label: "ยังไม่มีพิกัด", count: noCoords.length },
  ];
  const groups: { key: SiteKind; title: string; rows: SiteRow[] }[] = [
    { key: "branch", title: "สาขา · เลือกเป็นที่ตั้งของอุปกรณ์ได้", rows: branches.filter(match) },
    { key: "building", title: "อาคาร · ใช้เฉพาะผังชั้น IPAM และแร็ค", rows: buildings.filter(match) },
  ];
  const shown = groups.reduce((n, g) => n + g.rows.length, 0);

  return (
    <DataPage className="nxloc" title="สาขา อาคาร และห้อง" sub="กดแถวเพื่อแก้ชื่อ ประเภท และพิกัด · เปิดหน้าของแต่ละแห่งเพื่อจัดการห้อง แผนที่ และรูป" actions={<AddSiteDialog />}>
      <div className="nxdm-sum" role="group" aria-label="กรองรายการ">
        {chips.map((c) => (
          <button key={c.key} type="button" className="nxdm-chip" aria-pressed={filter === c.key} onClick={() => setFilter(c.key)}>
            <b>{c.count}</b>{c.label}
          </button>
        ))}
      </div>
      {shown === 0 && (
        <section className="nx-card nx-still nxdm-card">
          <div className="nxdm-empty"><b>ไม่มีรายการในตัวกรองนี้</b>{filter === "nocoords" ? "ทุกแห่งตั้งพิกัดแล้ว" : "กด “เพิ่มสาขา/อาคาร” เพื่อเริ่ม"}</div>
        </section>
      )}
      {groups.filter((g) => g.rows.length > 0).map((g) => (
        <section key={g.key} className="nxdm-sec">
          <h2>{g.title}<span>{g.rows.length} แห่ง</span></h2>
          <div className="nx-card nx-still nxdm-card">
            {g.rows.map((s) => (
              <SiteGroup key={s.id} site={s} open={openId === s.id} onToggle={() => setOpenId(openId === s.id ? null : s.id)} />
            ))}
          </div>
        </section>
      ))}
    </DataPage>
  );
}
