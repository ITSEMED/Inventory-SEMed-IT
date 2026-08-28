"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { TriangleAlert, Plus, Pencil, Trash2, Phone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, type Column } from "@/components/ui/data-table";
import { cn } from "@/lib/utils";
import { createPhoneDirectoryEntry, updatePhoneDirectoryEntry, deletePhoneDirectoryEntry } from "@/lib/actions/phone-directory";
import { PhoneEntryDialog, type PhoneEntryDraft } from "./phone-entry-dialog";

export type DepartmentOption = { id: number; code: string; name: string };
export type SiteOption = { id: number; name: string };

export type PhoneEntry = {
  source: "asset" | "standalone";
  /** id ที่ใช้แก้/ลบ — สำหรับแถวที่ผูก asset ไม่มีไว้แก้ตรงนี้ (พาไปหน้า asset แทน) */
  id?: number;
  assetId: number | null;
  assetCode: string | null;
  deviceName: string | null;
  category: string;
  department: string | null;
  site: string | null;
  number: string;
  kind: "โทรตั้งโต๊ะ" | "มือถือ" | "ซิมเราเตอร์" | "อื่นๆ";
  note?: string | null;
  departmentId?: number | null;
  siteId?: number | null;
};

const SOURCE_LABEL: Record<PhoneEntry["source"], string> = { asset: "จากทะเบียนอุปกรณ์", standalone: "เบอร์ลอย" };
const KIND_ORDER: PhoneEntry["kind"][] = ["โทรตั้งโต๊ะ", "มือถือ", "ซิมเราเตอร์", "อื่นๆ"];

export function PhoneDirectoryTable({ entries, departments, sites }: { entries: PhoneEntry[]; departments: DepartmentOption[]; sites: SiteOption[] }) {
  const [dupesOnly, setDupesOnly] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PhoneEntry | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PhoneEntry | null>(null);

  const dupeNumbers = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of entries) counts.set(e.number, (counts.get(e.number) ?? 0) + 1);
    return new Set([...counts.entries()].filter(([, n]) => n > 1).map(([num]) => num));
  }, [entries]);

  // dupesOnly เป็นตัวกรองพิเศษแยกจาก statusFilters ของ <DataTable> (เลือกได้ทีละหมวดเดียว) — คนละมิติกัน
  // จึงกรองล่วงหน้าก่อนส่งเข้าตาราง แทนที่จะฝืนยัดเป็น status ตัวหนึ่ง
  const rows = useMemo(() => (dupesOnly ? entries.filter((e) => dupeNumbers.has(e.number)) : entries), [entries, dupesOnly, dupeNumbers]);

  const stats = useMemo(() => [
    { label: "ทั้งหมด", value: entries.length, accent: "text-foreground" },
    { label: "โทรตั้งโต๊ะ", value: entries.filter((e) => e.kind === "โทรตั้งโต๊ะ").length, accent: "text-primary" },
    { label: "มือถือ", value: entries.filter((e) => e.kind === "มือถือ").length, accent: "text-primary" },
    { label: "ซิมเราเตอร์", value: entries.filter((e) => e.kind === "ซิมเราเตอร์").length, accent: "text-primary" },
    { label: "เบอร์ซ้ำ", value: dupeNumbers.size, accent: dupeNumbers.size > 0 ? "text-warm" : "text-muted-foreground" },
  ], [entries, dupeNumbers]);

  const openCreate = useCallback(() => { setEditing(null); setDialogOpen(true); }, []);
  const openEdit = useCallback((e: PhoneEntry) => { setEditing(e); setDialogOpen(true); }, []);

  async function submit(draft: PhoneEntryDraft) {
    const input = { number: draft.number, kind: draft.kind, label: draft.label, departmentId: draft.departmentId, siteId: draft.siteId, note: draft.note || null };
    const res = editing?.id != null ? await updatePhoneDirectoryEntry(editing.id, input) : await createPhoneDirectoryEntry(input);
    if (!res.success) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return; }
    toast.success(editing ? "แก้ไขเบอร์แล้ว" : "เพิ่มเบอร์แล้ว");
    setDialogOpen(false); setEditing(null);
  }

  async function confirmDelete() {
    const e = deleteTarget;
    if (!e || e.id == null) return;
    setBusyId(e.id);
    const res = await deletePhoneDirectoryEntry(e.id);
    setBusyId(null);
    if (!res.success) { toast.error(res.error ?? "ลบไม่สำเร็จ"); return; }
    toast.success("ลบเบอร์แล้ว");
    setDeleteTarget(null);
  }

  const searchText = useCallback(
    (e: PhoneEntry) => [e.number, e.assetCode, e.kind, e.deviceName, e.department, e.site, e.category, e.note].filter(Boolean).join(" "),
    []
  );
  const statusOf = useCallback((e: PhoneEntry) => e.kind as string, []);
  const statusFilters = useMemo(
    () => KIND_ORDER.filter((k) => entries.some((e) => e.kind === k)).map((k) => ({ key: k, label: k, count: entries.filter((e) => e.kind === k).length })),
    [entries]
  );

  const columns: Column<PhoneEntry>[] = useMemo(() => [
    {
      key: "number", label: "เบอร์", fixed: true, sortable: true, sortValue: (e) => e.number, filterText: (e) => e.number,
      render: (e) => (
        <div className="flex items-center gap-1.5 font-mono tabular-nums">
          {e.number}
          {dupeNumbers.has(e.number) && <Badge variant="duplicate" className="gap-1"><TriangleAlert className="h-3 w-3" /> ซ้ำ</Badge>}
        </div>
      ),
    },
    {
      key: "kind", label: "ประเภท", fixed: true, sortable: true, sortValue: (e) => e.kind, filterText: (e) => e.kind,
      render: (e) => <span className="text-muted-foreground">{e.kind}</span>,
    },
    {
      key: "device", label: "อุปกรณ์ / ชื่อ", fixed: true,
      filterText: (e) => `${e.assetCode ?? ""} ${e.deviceName ?? ""}`,
      render: (e) => (
        <div className="min-w-0 max-w-[16rem]">
          {e.source === "asset" ? (
            <Link href={`/assets/item/${e.assetCode}`} className="text-primary hover:underline">
              <span className="block truncate" title={`${e.assetCode}${e.deviceName ? ` · ${e.deviceName}` : ""}`}>
                {e.assetCode}{e.deviceName ? ` · ${e.deviceName}` : ""}
              </span>
            </Link>
          ) : (
            <span className="block truncate text-foreground" title={e.deviceName ?? ""}>{e.deviceName}</span>
          )}
        </div>
      ),
    },
    {
      key: "category", label: "หมวดหมู่", defaultHidden: true, sortable: true, sortValue: (e) => e.category, filterText: (e) => e.category,
      render: (e) => <span className="whitespace-nowrap text-muted-foreground">{e.category}</span>,
    },
    {
      key: "department", label: "แผนก", sortable: true, sortValue: (e) => e.department ?? "", filterText: (e) => e.department ?? "",
      render: (e) => <span className="text-muted-foreground">{e.department ?? "-"}</span>,
    },
    {
      key: "site", label: "สาขา", defaultHidden: true, sortable: true, sortValue: (e) => e.site ?? "", filterText: (e) => e.site ?? "",
      render: (e) => <span className="text-muted-foreground">{e.site ?? "-"}</span>,
    },
    {
      key: "source", label: "แหล่งที่มา", defaultHidden: true, sortable: true, sortValue: (e) => SOURCE_LABEL[e.source], filterText: (e) => SOURCE_LABEL[e.source],
      render: (e) => <span className="whitespace-nowrap text-muted-foreground">{SOURCE_LABEL[e.source]}</span>,
    },
    {
      // เดิมไม่เคยโชว์เลยทั้งที่ "เบอร์ลอย" กรอกหมายเหตุไว้ได้ (PhoneEntryDialog มีช่องนี้) — ข้อมูลมีอยู่จริง
      // ในฐานข้อมูลแต่ตารางไม่เคยดึงมาแสดง
      key: "note", label: "หมายเหตุ", defaultHidden: true, filterText: (e) => e.note ?? "",
      render: (e) => <span className="block max-w-[14rem] truncate text-muted-foreground" title={e.note ?? ""}>{e.note || "-"}</span>,
    },
    {
      key: "actions", label: "", fixed: true, thClassName: "text-right", className: "text-right",
      render: (e) => (
        <div className="flex items-center justify-end gap-1">
          {e.source === "standalone" ? (
            <>
              <button type="button" onClick={() => openEdit(e)} aria-label={`แก้ไขเบอร์ ${e.number}`}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => setDeleteTarget(e)} disabled={busyId === e.id} aria-label={`ลบเบอร์ ${e.number}`}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/50 disabled:opacity-40">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <Link href={`/assets/item/${e.assetCode}`} className="text-xs text-muted-foreground underline-offset-2 hover:text-primary hover:underline">
              แก้ไขที่อุปกรณ์
            </Link>
          )}
        </div>
      ),
    },
  ], [dupeNumbers, busyId, openEdit]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-border bg-card px-4 py-3">
            <p className="text-xs text-muted-foreground">{s.label}</p>
            <p className={cn("mt-0.5 font-manrope text-lg font-bold tabular-nums", s.accent)}>{s.value}</p>
          </div>
        ))}
      </div>

      {dupeNumbers.size > 0 && (
        <button
          type="button"
          onClick={() => setDupesOnly((v) => !v)}
          aria-pressed={dupesOnly}
          className={cn(
            "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors",
            dupesOnly
              ? "border-warm/40 bg-warm/10 text-warm"
              : "border-border text-warm hover:bg-warm/5"
          )}
        >
          <TriangleAlert className="h-3.5 w-3.5" />
          พบเบอร์ที่ใช้ซ้ำกัน {dupeNumbers.size} เบอร์ — {dupesOnly ? "กำลังแสดงเฉพาะเบอร์ซ้ำ (กดเพื่อดูทั้งหมด)" : "กดเพื่อดูเฉพาะเบอร์ซ้ำ"}
        </button>
      )}

      <DataTable
        data={rows}
        columns={columns}
        getRowKey={(e) => `${e.source}-${e.id ?? e.assetCode}-${e.kind}`}
        searchText={searchText}
        searchPlaceholder="ค้นหาเบอร์ / รหัสอุปกรณ์ / ชื่อ / ประเภท / แผนก..."
        statusOf={statusOf}
        statusFilters={statusFilters}
        emptyText={entries.length === 0 ? "ยังไม่มีเบอร์โทรบันทึกไว้ในระบบ" : "ไม่พบเบอร์ที่ค้นหา — ลองคำอื่น หรือล้างตัวกรอง"}
        emptyIcon={<Phone className="h-8 w-8" />}
        tableId="network-phone-directory"
        toolbar={
          <Button type="button" variant="primary" size="sm" className="gap-1.5" onClick={openCreate}>
            <Plus className="h-4 w-4" /> เพิ่มเบอร์
          </Button>
        }
      />

      <PhoneEntryDialog
        open={dialogOpen}
        onOpenChange={(o) => { setDialogOpen(o); if (!o) setEditing(null); }}
        initial={editing}
        departments={departments}
        sites={sites}
        onSubmit={submit}
      />

      <ConfirmDialog
        open={deleteTarget != null}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        title="ลบเบอร์นี้?"
        description={deleteTarget ? <>ลบเบอร์ <b className="text-foreground">{deleteTarget.number}</b> ({deleteTarget.deviceName}) — กู้คืนไม่ได้</> : null}
        confirmLabel="ลบเบอร์"
        pending={busyId === deleteTarget?.id}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
