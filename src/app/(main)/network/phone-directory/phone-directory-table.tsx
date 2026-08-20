"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Search, TriangleAlert, X, Plus, Pencil, Trash2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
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

export function PhoneDirectoryTable({ entries, departments, sites }: { entries: PhoneEntry[]; departments: DepartmentOption[]; sites: SiteOption[] }) {
  const [search, setSearch] = useState("");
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (dupesOnly && !dupeNumbers.has(e.number)) return false;
      if (!q) return true;
      return (
        e.number.toLowerCase().includes(q) ||
        (e.assetCode ?? "").toLowerCase().includes(q) ||
        e.kind.toLowerCase().includes(q) ||
        (e.deviceName ?? "").toLowerCase().includes(q) ||
        (e.department ?? "").toLowerCase().includes(q)
      );
    });
  }, [entries, search, dupesOnly, dupeNumbers]);

  const stats = useMemo(() => [
    { label: "ทั้งหมด", value: entries.length, accent: "text-foreground" },
    { label: "โทรตั้งโต๊ะ", value: entries.filter((e) => e.kind === "โทรตั้งโต๊ะ").length, accent: "text-primary" },
    { label: "มือถือ", value: entries.filter((e) => e.kind === "มือถือ").length, accent: "text-primary" },
    { label: "ซิมเราเตอร์", value: entries.filter((e) => e.kind === "ซิมเราเตอร์").length, accent: "text-primary" },
    { label: "เบอร์ซ้ำ", value: dupeNumbers.size, accent: dupeNumbers.size > 0 ? "text-warm" : "text-muted-foreground" },
  ], [entries, dupeNumbers]);

  function openCreate() { setEditing(null); setDialogOpen(true); }
  function openEdit(e: PhoneEntry) { setEditing(e); setDialogOpen(true); }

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

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative max-w-sm flex-1 min-w-[16rem]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาเบอร์ / รหัสอุปกรณ์ / ชื่อ / ประเภท / แผนก..."
            aria-label="ค้นหาทะเบียนเบอร์โทร"
            className="pl-9 pr-9"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="ล้างคำค้นหา"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <p aria-live="polite" className="text-xs text-muted-foreground">
          {filtered.length} จาก {entries.length} รายการ
        </p>
        <Button type="button" variant="primary" size="sm" className="ml-auto gap-1.5" onClick={openCreate}>
          <Plus className="h-4 w-4" /> เพิ่มเบอร์
        </Button>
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

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th scope="col" className="px-4 py-2.5 font-medium">เบอร์</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">ประเภท</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">อุปกรณ์ / ชื่อ</th>
                  <th scope="col" className="hidden px-4 py-2.5 font-medium sm:table-cell">แผนก</th>
                  <th scope="col" className="hidden px-4 py-2.5 font-medium md:table-cell">สาขา</th>
                  <th scope="col" className="px-4 py-2.5 font-medium text-right">แก้ไข</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((e, i) => (
                  <tr key={`${e.source}-${e.id ?? e.assetCode}-${e.kind}-${i}`} className="border-b border-border/60 last:border-0 hover:bg-foreground/[0.02]">
                    <td className="px-4 py-2.5 font-mono tabular-nums">
                      <div className="flex items-center gap-1.5">
                        {e.number}
                        {dupeNumbers.has(e.number) && (
                          <Badge variant="duplicate" className="gap-1"><TriangleAlert className="h-3 w-3" /> ซ้ำ</Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">{e.kind}</td>
                    <td className="max-w-[16rem] px-4 py-2.5">
                      <div className="min-w-0">
                        {e.source === "asset" ? (
                          <Link href={`/assets/item/${e.assetCode}`} className="text-primary hover:underline">
                            <span className="block truncate" title={`${e.assetCode}${e.deviceName ? ` · ${e.deviceName}` : ""}`}>
                              {e.assetCode}{e.deviceName ? ` · ${e.deviceName}` : ""}
                            </span>
                          </Link>
                        ) : (
                          <span className="block truncate text-foreground" title={e.deviceName ?? ""}>{e.deviceName}</span>
                        )}
                        <span className="block truncate text-xs text-muted-foreground">
                          {e.category}
                          <span className="sm:hidden">{e.department ? ` · ${e.department}` : ""}</span>
                          <span className="md:hidden">{e.site ? ` · ${e.site}` : ""}</span>
                        </span>
                      </div>
                    </td>
                    <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">{e.department ?? "-"}</td>
                    <td className="hidden px-4 py-2.5 text-muted-foreground md:table-cell">{e.site ?? "-"}</td>
                    <td className="px-4 py-2.5">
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
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                      {entries.length === 0 ? "ยังไม่มีเบอร์โทรบันทึกไว้ในระบบ" : "ไม่พบเบอร์ที่ค้นหา — ลองคำอื่น หรือล้างตัวกรอง"}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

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
