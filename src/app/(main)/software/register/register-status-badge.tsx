import { Badge } from "@/components/ui/badge";
import { REGISTER_STATUS_LABEL, REGISTER_STATUS_BADGE_VARIANT, type DerivedRegisterStatus } from "@/lib/utils/software-register-status";

const DOT_COLOR: Record<DerivedRegisterStatus, string> = {
  active: "bg-primary",
  nearExpiry: "bg-warm",
  pendingRenewal: "bg-violet",
  expired: "bg-destructive",
  cancelled: "bg-muted-foreground",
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
