"use client";

import { useState } from "react";
import { Link2, Check, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";

/** ปุ่มคัดลอก/เปิดลิงก์ฟอร์มขอยืมสาธารณะ (ไม่ต้องล็อกอิน) — ส่งให้พนักงานแผนกอื่นกรอกเอง */
export function LoanRequestLink({ publicUrl }: { publicUrl: string }) {
  const [copied, setCopied] = useState(false);

  function copy() {
    navigator.clipboard.writeText(publicUrl)
      .then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })
      .catch(() => {});
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs" onClick={copy}>
        {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Link2 className="h-3.5 w-3.5" />}
        {copied ? "คัดลอกแล้ว" : "คัดลอกลิงก์ฟอร์มขอยืม"}
      </Button>
      <Button asChild type="button" variant="outline" size="sm" className="gap-1.5 text-xs">
        <a href={publicUrl} target="_blank" rel="noreferrer">
          เปิดฟอร์ม <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </Button>
    </div>
  );
}
