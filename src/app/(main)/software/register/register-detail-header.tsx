"use client";

import { Copy, ImagePlus } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { RegisterStatusBadge } from "./register-status-badge";
import type { DerivedRegisterStatus } from "@/lib/utils/software-register-status";

const CATEGORY_LABEL: Record<"APP" | "UTL" | "SYS", string> = { APP: "แอพพลิเคชั่น", SYS: "SYSTEM", UTL: "Utility" };

export function RegisterDetailHeader({
  name, registrationNo, logoUrl, status, type, category,
}: {
  name: string;
  registrationNo: string;
  logoUrl: string | null;
  status: DerivedRegisterStatus;
  type: "internal" | "external";
  category: "APP" | "UTL" | "SYS";
}) {
  return (
    <Card className="flex flex-wrap items-center gap-4 p-4">
      <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
        {logoUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={logoUrl} alt="" className="h-full w-full object-contain" />
          : <ImagePlus className="h-6 w-6 text-muted-foreground/50" aria-hidden="true" />}
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="truncate font-manrope text-lg font-bold text-foreground md:text-xl">{name}</h2>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm text-primary">{registrationNo}</span>
          <button
            type="button"
            aria-label={`คัดลอกเลขทะเบียน ${registrationNo}`}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(registrationNo);
                toast.success("คัดลอกเลขทะเบียนแล้ว");
              } catch {
                toast.error("คัดลอกไม่สำเร็จ");
              }
            }}
            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <RegisterStatusBadge status={status} />
          <span className="text-xs text-muted-foreground">{type === "internal" ? "ภายใน" : "ภายนอก"} · {CATEGORY_LABEL[category]}</span>
        </div>
      </div>
    </Card>
  );
}
