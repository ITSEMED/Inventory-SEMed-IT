import { Badge } from "@/components/ui/badge";
import { REGISTER_STATUS_LABEL, REGISTER_STATUS_BADGE_VARIANT, type DerivedRegisterStatus } from "@/lib/utils/software-register-status";

const DOT_COLOR: Record<DerivedRegisterStatus, string> = {
  active: "bg-emerald-500",
  nearExpiry: "bg-amber-500",
  pendingRenewal: "bg-sky-500",
  expired: "bg-red-500",
  cancelled: "bg-zinc-400",
};

/** ป้ายสถานะทะเบียนซอฟต์แวร์ — จุดกลม + ข้อความเสมอ (ห้ามสื่อด้วยสีอย่างเดียว) */
export function RegisterStatusBadge({ status }: { status: DerivedRegisterStatus }) {
  return (
    <Badge variant={REGISTER_STATUS_BADGE_VARIANT[status]} className="gap-1.5">
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_COLOR[status]}`} aria-hidden="true" />
      {REGISTER_STATUS_LABEL[status]}
    </Badge>
  );
}
