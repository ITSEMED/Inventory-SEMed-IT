"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Radio } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { setKbArticleStatus } from "@/lib/actions/kb";

/** สลับเผยแพร่/ร่างแบบเร็วจากหน้ารายละเอียด (อ่านอย่างเดียว) โดยไม่ต้องเข้าหน้าแก้ไขเต็ม */
export function KbStatusPanel({ id, published }: { id: number; published: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [next, setNext] = useState("");

  function save() {
    if (!next) return;
    const nextPublished = next === "published";
    start(async () => {
      const r = await setKbArticleStatus(id, nextPublished);
      if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success("อัปเดตสถานะแล้ว");
      setNext("");
      router.refresh();
    });
  }

  return (
    <Card className="space-y-3 p-5">
      <CardTitle className="flex items-center gap-1.5 text-sm"><Radio className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> สถานะการเผยแพร่</CardTitle>
      <p className="text-xs text-muted-foreground">สถานะปัจจุบัน: <span className="font-medium text-foreground">{published ? "เผยแพร่แล้ว" : "ร่าง"}</span></p>
      <Select aria-label="เลือกสถานะใหม่" value={next} onChange={(e) => setNext(e.target.value)}>
        <option value="">— เลือกสถานะใหม่ —</option>
        <option value="published">เผยแพร่แล้ว</option>
        <option value="draft">ร่าง</option>
      </Select>
      <Button type="button" variant="primary" className="w-full" disabled={!next} loading={pending} onClick={save}>บันทึก</Button>
    </Card>
  );
}
