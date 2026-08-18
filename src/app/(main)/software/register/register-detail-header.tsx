"use client";

import { Copy } from "lucide-react";
import { toast } from "sonner";
import { RegisterStatusBadge } from "./register-status-badge";
import type { DerivedRegisterStatus } from "@/lib/utils/software-register-status";

export function RegisterDetailHeader({
  registrationNo, logoUrl, status, type, category,
}: {
  registrationNo: string;
  logoUrl: string | null;
  status: DerivedRegisterStatus;
  type: "internal" | "external";
  category: "APP" | "UTL" | "SYS";
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {logoUrl && (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoUrl} alt="" className="h-full w-full object-contain" />
        </div>
      )}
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
      <span className="text-xs text-muted-foreground">{type === "internal" ? "ภายใน" : "ภายนอก"} · {category}</span>
    </div>
  );
}
