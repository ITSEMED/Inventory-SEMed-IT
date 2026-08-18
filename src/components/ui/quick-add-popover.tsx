"use client";

import { useState } from "react";
import { Plus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

/** ป็อปอัปเล็ก ๆ "+ เพิ่ม…" สำหรับสร้างรายการใหม่แบบด่วนจากในฟอร์ม (ชื่อเดียว ไม่ใช่ CRUD เต็มรูปแบบ) */
export function QuickAddPopover({
  label, placeholder, onCreate,
}: {
  label: string;
  placeholder?: string;
  onCreate: (name: string) => Promise<{ ok: boolean; error?: string; id?: number }>;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);

  async function submit() {
    if (!name.trim()) { toast.error("กรุณาระบุชื่อ"); return; }
    setPending(true);
    try {
      const res = await onCreate(name.trim());
      if (!res.ok) { toast.error(res.error ?? "เพิ่มไม่สำเร็จ"); return; }
      setName("");
      setOpen(false);
    } finally {
      setPending(false);
    }
  }

  if (!open) {
    return (
      <Button type="button" variant="ghost" size="sm" className="gap-1 text-xs text-primary" onClick={() => setOpen(true)}>
        <Plus className="h-3 w-3" /> {label}
      </Button>
    );
  }
  return (
    <div className="flex items-center gap-1.5">
      <Input
        autoFocus
        aria-label={label}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={placeholder}
        className="h-8 w-40 text-xs"
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } if (e.key === "Escape") setOpen(false); }}
      />
      <Button type="button" size="sm" className="h-8 px-2 text-xs" disabled={pending} onClick={submit}>
        {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : "เพิ่ม"}
      </Button>
      <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-xs" disabled={pending} onClick={() => setOpen(false)}>
        ยกเลิก
      </Button>
    </div>
  );
}
