import { ScrollText } from "lucide-react";
import { formatDateTime } from "@/lib/utils";
import type { AuditAction } from "@prisma/client";

export const AUDIT_ACTION_LABEL: Record<AuditAction, string> = {
  create: "เพิ่ม",
  update: "แก้ไข",
  delete: "ลบ",
  view: "เปิดดู",
};

export type AuditTrailRow = {
  id: number;
  action: AuditAction;
  summary: string | null;
  byEmail: string | null;
  createdAt: Date;
};

/**
 * รายการ audit log แบบอ่านอย่างเดียว — ใช้ร่วมกันทุกหน้าที่โชว์ "ประวัติการแก้ไข" ของสิ่งหนึ่ง
 * (หน้าใบซ่อม, หน้าอุปกรณ์) เดิมหน้าใบซ่อมเขียน markup นี้ไว้ในตัวเอง ส่วนหน้าอุปกรณ์ไม่มีเลย
 * ทั้งที่ `updateAsset` เขียน diff รายฟิลด์ไว้ครบ (เช่น "S/N: เก่า→ใหม่") — ประวัติจึงดูได้เฉพาะ
 * แอดมินที่เข้า /logs เป็นเท่านั้น
 */
export function AuditTrailList({ rows, emptyText = "ยังไม่มีประวัติการเปลี่ยนแปลง" }: {
  rows: AuditTrailRow[];
  emptyText?: string;
}) {
  if (rows.length === 0) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <ScrollText className="h-3.5 w-3.5" aria-hidden="true" /> {emptyText}
      </p>
    );
  }
  return (
    <ol className="space-y-2">
      {rows.map((l) => (
        <li key={l.id} className="min-w-0 rounded-lg border border-border px-3 py-2 text-xs">
          <p className="break-words text-foreground">{AUDIT_ACTION_LABEL[l.action] ?? l.action} — {l.summary ?? "-"}</p>
          <p className="mt-0.5 text-2xs text-muted-foreground">{l.byEmail ?? "ระบบ"} · {formatDateTime(l.createdAt)}</p>
        </li>
      ))}
    </ol>
  );
}
