import { ShieldCheck } from "lucide-react";

/**
 * ท้ายหน้าสาธารณะ — บรรทัดชื่อโรงพยาบาลเหมือนกันทั้ง 10 หน้า ต่างกันแค่ข้อความหมายเหตุ
 * และลิงก์ท้ายสุด (บางหน้ามี "แจ้งปัญหาใหม่ →" / "ติดตามสถานะ →" บางหน้าไม่มี) → รับผ่าน children
 */
export function PublicFooter({
  note = "ระบบนี้ไม่ต้องเข้าสู่ระบบ",
  children,
}: {
  note?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="public-footer mt-6 flex flex-col items-center gap-1.5 text-center text-xs tracking-tight text-muted-foreground">
      <div className="flex items-center gap-1.5">
        <ShieldCheck className="h-3.5 w-3.5 text-primary/70" aria-hidden="true" />
        โรงพยาบาลซีเมดลีฟวิ่งแคร์ · IT Department
      </div>
      <p>{note}</p>
      {children}
    </div>
  );
}
