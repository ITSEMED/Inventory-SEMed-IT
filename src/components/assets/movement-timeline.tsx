import { formatDate, formatDateTime } from "@/lib/utils";
import { ArrowRightLeft, Undo2, Wrench, PackageCheck, PackagePlus, Trash2, HelpCircle } from "lucide-react";
import { MovementAttachments, type Attachment } from "./movement-attachments";

const MOVEMENT_META: Record<string, { label: string; icon: typeof ArrowRightLeft; color: string }> = {
  receive:    { label: "รับเข้าคลัง", icon: PackagePlus,    color: "text-sky-500" },
  assign:     { label: "เบิก / จ่าย", icon: ArrowRightLeft, color: "text-emerald-500" },
  return:     { label: "คืนเข้าคลัง", icon: Undo2,          color: "text-sky-500" },
  repair_out: { label: "ส่งซ่อม",     icon: Wrench,         color: "text-amber-500" },
  repair_in:  { label: "รับกลับจากซ่อม", icon: PackageCheck, color: "text-emerald-500" },
  retire:     { label: "จำหน่าย / ยกเลิก", icon: Trash2,    color: "text-zinc-500" },
  transfer:   { label: "โอนย้าย",     icon: ArrowRightLeft, color: "text-violet-500" },
  lost:       { label: "สูญหาย",      icon: HelpCircle,     color: "text-red-500" },
};

export type MovementItem = {
  id: number;
  movementType: string;
  movementDate: string | Date;
  createdAt?: string | Date;
  toEmployee?: { fullName: string } | null;
  fromEmployee?: { fullName: string } | null;
  toDepartment?: { name: string } | null;
  toLocation?: string | null;
  documentNo?: string | null;
  notes?: string | null;
  performedByEmail?: string | null;
  attachments?: Attachment[];
};

export function MovementTimeline({ movements }: { movements: MovementItem[] }) {
  if (movements.length === 0) {
    return <p className="text-xs text-muted-foreground">ยังไม่มีประวัติการเคลื่อนไหว</p>;
  }
  return (
    <ol className="relative space-y-4 border-l border-border pl-5">
      {movements.map((m) => {
        const meta = MOVEMENT_META[m.movementType] ?? { label: m.movementType, icon: HelpCircle, color: "text-muted-foreground" };
        const Icon = meta.icon;
        return (
          <li key={m.id} className="relative">
            <span className="absolute -left-[27px] flex h-5 w-5 items-center justify-center rounded-full border border-border bg-card">
              <Icon className={`h-3 w-3 ${meta.color}`} />
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-foreground">{meta.label}</span>
              <span className="text-[11px] text-muted-foreground">{m.createdAt ? formatDateTime(m.createdAt) : formatDate(m.movementDate)}</span>
              {m.documentNo && (
                <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{m.documentNo}</span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {m.movementType === "assign" && m.toEmployee && <>→ {m.toEmployee.fullName}</>}
              {m.movementType === "assign" && m.toDepartment && <> · {m.toDepartment.name}</>}
              {m.movementType === "return" && m.fromEmployee && <>คืนจาก {m.fromEmployee.fullName}</>}
              {m.toLocation && <> · {m.toLocation}</>}
            </p>
            {m.notes && <p className="mt-0.5 text-[11px] text-muted-foreground/80">{m.notes}</p>}
            {m.performedByEmail && (
              <p className="mt-0.5 text-[11px] text-muted-foreground/60">โดย {m.performedByEmail}</p>
            )}
            <MovementAttachments movementId={m.id} attachments={m.attachments ?? []} />
          </li>
        );
      })}
    </ol>
  );
}
