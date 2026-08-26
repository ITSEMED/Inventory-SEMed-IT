import { Badge } from "@/components/ui/badge";

export function gb(mb: number | null | undefined): string {
  if (mb == null) return "-";
  return `${(mb / 1024).toFixed(1)} GB`;
}

/** เครื่องประกอบเอง/บอร์ดขายปลีกจำนวนมากไม่มี serial จาก BIOS มาแต่ต้น - บอกให้ชัดกว่าเขียนแค่ "-" */
export function SerialValue({ value }: { value: string | null }) {
  if (value) return <span className="font-mono">{value}</span>;
  return <span className="text-2xs text-muted-foreground">ไม่มี (BIOS ไม่ได้ตั้งค่าไว้)</span>;
}

export function GenuineBadge({ genuine }: { genuine: boolean | null }) {
  if (genuine === true) return <Badge variant="active">แท้</Badge>;
  if (genuine === false) return <Badge variant="destructive">ไม่แท้</Badge>;
  return <span className="text-muted-foreground">-</span>;
}

/** true/false/null (อ่านไม่ได้ เช่น legacy BIOS ไม่มี Secure Boot, Windows Home ไม่มี BitLocker module) */
export function TriStateBadge({ value, onLabel, offLabel }: { value: boolean | null; onLabel: string; offLabel: string }) {
  if (value === true) return <Badge variant="active">{onLabel}</Badge>;
  if (value === false) return <Badge variant="destructive">{offLabel}</Badge>;
  return <span className="text-xs text-muted-foreground">ไม่มีข้อมูล</span>;
}
