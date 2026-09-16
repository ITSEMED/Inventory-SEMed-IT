"use client";

import * as React from "react";
import Link from "next/link";
import { Plus, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DataTable, type Column } from "@/components/ui/data-table";
import { SectionCard } from "@/components/ui/section-card";
import { saveIncident } from "@/lib/actions/incidents";
import { formatDateTime } from "@/lib/utils";
import { cn } from "@/lib/utils";

export type IncidentRow = {
  id: number;
  category: "network" | "server" | "cloud";
  title: string;
  detectedAt: string;
  actionStartedAt: string | null;
  restoredAt: string | null;
  vendorId: number | null;
  vendorName: string | null;
  requestNo: string | null;
  requestId: number | null;
  cause: string | null;
  note: string | null;
};

const CATEGORY_META = {
  network: { label: "Network", className: "border-sky/30 bg-sky/10 text-sky" },
  server: { label: "Server", className: "border-violet/30 bg-violet/10 text-violet" },
  cloud: { label: "Cloud", className: "border-warm/30 bg-warm/10 text-warm" },
} as const;

/** นาที → ข้อความอ่านง่าย (ใช้ทั้งช่อง "เริ่มดำเนินการใน" และ "กู้คืนใน") */
function mins(from: string, to: string | null): { text: string; value: number | null } {
  if (!to) return { text: "—", value: null };
  const v = Math.max(0, (new Date(to).getTime() - new Date(from).getTime()) / 60000);
  if (v < 60) return { text: `${Math.round(v)} นาที`, value: v };
  if (v < 1440) return { text: `${(v / 60).toFixed(1)} ชม.`, value: v };
  return { text: `${(v / 1440).toFixed(1)} วัน`, value: v };
}

/** ISO → ค่าที่ <input type="datetime-local"> รับได้ (เวลาไทย ไม่ใช่ UTC) */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 7 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 16);
}
/** ค่าจาก datetime-local (เวลาไทย) → ISO ที่ server เข้าใจ */
function fromLocalInput(v: string): string {
  if (!v) return "";
  return new Date(new Date(`${v}:00Z`).getTime() - 7 * 60 * 60 * 1000).toISOString();
}

export function IncidentsView({
  rows,
  vendors,
  canWrite,
}: {
  rows: IncidentRow[];
  vendors: { id: number; name: string }[];
  canWrite: boolean;
}) {
  const [editing, setEditing] = React.useState<IncidentRow | "new" | null>(null);

  const columns: Column<IncidentRow>[] = [
    {
      key: "detectedAt",
      label: "เริ่มเกิดเหตุ",
      sortable: true,
      sortValue: (r) => r.detectedAt,
      filterText: (r) => formatDateTime(r.detectedAt),
      render: (r) => <span className="whitespace-nowrap tabular-nums">{formatDateTime(r.detectedAt)}</span>,
    },
    {
      key: "category",
      label: "ประเภท",
      sortable: true,
      sortValue: (r) => r.category,
      filterText: (r) => CATEGORY_META[r.category].label,
      render: (r) => (
        <span className={cn("rounded-full border px-2 py-0.5 text-2xs font-semibold", CATEGORY_META[r.category].className)}>
          {CATEGORY_META[r.category].label}
        </span>
      ),
    },
    {
      key: "title",
      label: "เรื่อง",
      sortable: true,
      sortValue: (r) => r.title,
      render: (r) => (
        <div className="min-w-0">
          <Link
            href={`/incidents/${r.id}`}
            onClick={(e) => e.stopPropagation()}
            className="truncate font-medium text-foreground underline-offset-4 hover:text-primary hover:underline"
          >
            {r.title}
          </Link>
          {r.requestNo && r.requestId && (
            <Link
              href={`/repairs/requests/${r.requestId}`}
              onClick={(e) => e.stopPropagation()}
              className="block text-2xs text-primary underline-offset-4 hover:underline"
            >
              จากคำร้อง {r.requestNo}
            </Link>
          )}
        </div>
      ),
    },
    {
      key: "response",
      label: "เริ่มดำเนินการใน",
      sortable: true,
      sortValue: (r) => mins(r.detectedAt, r.actionStartedAt).value ?? Number.MAX_SAFE_INTEGER,
      filterText: (r) => mins(r.detectedAt, r.actionStartedAt).text,
      render: (r) => {
        const m = mins(r.detectedAt, r.actionStartedAt);
        return (
          <span className={cn("tabular-nums", m.value == null && "text-warm")}>
            {m.value == null ? "ยังไม่บันทึก" : m.text}
          </span>
        );
      },
    },
    {
      key: "vendorWait",
      label: "รอผู้ให้บริการ",
      sortable: true,
      sortValue: (r) => mins(r.actionStartedAt ?? r.detectedAt, r.restoredAt).value ?? -1,
      filterText: (r) => mins(r.actionStartedAt ?? r.detectedAt, r.restoredAt).text,
      render: (r) => (
        <span className="tabular-nums text-muted-foreground">
          {mins(r.actionStartedAt ?? r.detectedAt, r.restoredAt).text}
        </span>
      ),
    },
    {
      key: "vendor",
      label: "ผู้ให้บริการ",
      sortable: true,
      sortValue: (r) => r.vendorName ?? "",
      render: (r) => <span className="truncate">{r.vendorName ?? "—"}</span>,
    },
    {
      key: "restored",
      label: "กู้คืนได้",
      defaultHidden: true,
      sortable: true,
      sortValue: (r) => r.restoredAt ?? "",
      filterText: (r) => (r.restoredAt ? formatDateTime(r.restoredAt) : "ยังไม่กู้คืน"),
      render: (r) => (
        <span className="whitespace-nowrap tabular-nums">
          {r.restoredAt ? formatDateTime(r.restoredAt) : <span className="text-destructive">ยังไม่กู้คืน</span>}
        </span>
      ),
    },
  ];

  return (
    <>
      {editing !== null && canWrite && (
        <IncidentForm
          initial={editing === "new" ? null : editing}
          vendors={vendors}
          onClose={() => setEditing(null)}
        />
      )}

      <DataTable
        data={rows}
        columns={columns}
        getRowKey={(r) => r.id}
        tableId="system-incidents"
        exportName="เหตุขัดข้องของระบบ"
        searchText={(r) => `${r.title} ${r.cause ?? ""} ${r.vendorName ?? ""} ${r.requestNo ?? ""}`}
        searchPlaceholder="ค้นหาเรื่อง / สาเหตุ / ผู้ให้บริการ"
        emptyText="ยังไม่มีเหตุขัดข้องที่บันทึกไว้"
        emptyIcon={<Radio className="h-6 w-6" />}
        onRowClick={canWrite ? (r) => setEditing(r) : undefined}
        toolbar={
          canWrite ? (
            <Button type="button" size="sm" onClick={() => setEditing("new")}>
              <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              บันทึกเหตุขัดข้อง
            </Button>
          ) : undefined
        }
      />
    </>
  );
}

function IncidentForm({
  initial,
  vendors,
  onClose,
}: {
  initial: IncidentRow | null;
  vendors: { id: number; name: string }[];
  onClose: () => void;
}) {
  const [category, setCategory] = React.useState<IncidentRow["category"]>(initial?.category ?? "network");
  const [title, setTitle] = React.useState(initial?.title ?? "");
  const [detectedAt, setDetectedAt] = React.useState(toLocalInput(initial?.detectedAt ?? new Date().toISOString()));
  const [actionStartedAt, setActionStartedAt] = React.useState(toLocalInput(initial?.actionStartedAt ?? null));
  const [restoredAt, setRestoredAt] = React.useState(toLocalInput(initial?.restoredAt ?? null));
  const [vendorId, setVendorId] = React.useState(initial?.vendorId ? String(initial.vendorId) : "");
  const [cause, setCause] = React.useState(initial?.cause ?? "");
  const [note, setNote] = React.useState(initial?.note ?? "");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  return (
    <SectionCard title={initial ? `แก้ไขเหตุขัดข้อง #${initial.id}` : "บันทึกเหตุขัดข้องใหม่"}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          setError("");
          const res = await saveIncident({
            id: initial?.id,
            category,
            title,
            detectedAt: fromLocalInput(detectedAt),
            actionStartedAt: actionStartedAt ? fromLocalInput(actionStartedAt) : null,
            restoredAt: restoredAt ? fromLocalInput(restoredAt) : null,
            vendorId: vendorId ? Number(vendorId) : null,
            cause,
            note,
          });
          setSaving(false);
          if (res.success) onClose();
          else setError(res.error ?? "บันทึกไม่สำเร็จ");
        }}
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Field label="ประเภทระบบที่ขัดข้อง">
            <Select value={category} onChange={(e) => setCategory(e.target.value as IncidentRow["category"])}>
              <option value="network">Network</option>
              <option value="server">Server</option>
              <option value="cloud">Cloud</option>
            </Select>
          </Field>
          <Field label="ผู้ให้บริการ (ถ้าต้องพึ่งภายนอก)" hint="ใช้สะสมสถิติเวลารอ ไว้ต่อรอง SLA">
            <Select value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
              <option value="">— ไม่ระบุ —</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field label="เรื่อง">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="เช่น อินเทอร์เน็ตหลักขาด ทั้งอาคาร 115" />
        </Field>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <Field label="เวลาที่รู้เหตุ" hint="จุดเริ่มจับเวลา">
            <Input type="datetime-local" value={detectedAt} onChange={(e) => setDetectedAt(e.target.value)} required />
          </Field>
          <Field label="เริ่มลงมือ / แจ้งผู้ให้บริการ" hint="ช่วงนี้คือค่า KPI ของคุณ">
            <Input type="datetime-local" value={actionStartedAt} onChange={(e) => setActionStartedAt(e.target.value)} />
          </Field>
          <Field label="กู้คืนได้" hint="ว่างไว้ได้ถ้ายังไม่จบ">
            <Input type="datetime-local" value={restoredAt} onChange={(e) => setRestoredAt(e.target.value)} />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Field label="สาเหตุ">
            <Textarea rows={2} value={cause} onChange={(e) => setCause(e.target.value)} />
          </Field>
          <Field label="การแก้ไข / หมายเหตุ">
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>

        {error && <p className="text-xs text-destructive">{error}</p>}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" size="sm" disabled={saving}>
            {saving ? "กำลังบันทึก…" : "บันทึก"}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onClose}>
            ยกเลิก
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}
