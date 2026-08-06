"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { createContract } from "@/lib/actions/contracts";
import { CONTRACT_KIND_LABEL, type ContractKind } from "@/lib/contract-kind";

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * ฟอร์มเพิ่มสัญญาแบบฝังในหน้า (ไม่ใช่ popup) — ตั้งใจแยกจาก ContractDialog โดยสิ้นเชิง
 * มีเฉพาะฟิลด์หลักที่จำเป็นตอนสร้าง ฟิลด์ที่เหลือ (ผู้ติดต่อ/ผูกทรัพย์สิน/แนบไฟล์) เติมทีหลังผ่านปุ่ม "แก้ไข" (ContractDialog เดิม)
 */
export function QuickAddContractForm({ vendorId, vendorName }: { vendorId: number; vendorName: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<ContractKind>("ma");
  const [value, setValue] = useState("");
  const [startDate, setStartDate] = useState(todayISO());
  const [endDate, setEndDate] = useState("");
  const [slaTerms, setSlaTerms] = useState("");
  const [autoRenew, setAutoRenew] = useState(false);

  function reset() {
    setTitle(""); setKind("ma"); setValue(""); setStartDate(todayISO()); setEndDate(""); setSlaTerms(""); setAutoRenew(false);
  }

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!title.trim()) { toast.error("กรุณากรอกชื่อสัญญา"); return; }
    if (!endDate) { toast.error("กรุณาเลือกวันสิ้นสุดสัญญา"); return; }
    start(async () => {
      const r = await createContract({
        title, kind, vendorId, vendorName,
        slaTerms: slaTerms || null,
        value: value.trim() === "" ? null : Number(value),
        startDate, endDate, autoRenew,
      });
      if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success("สร้างสัญญาแล้ว");
      reset();
      router.refresh();
    });
  }

  return (
    <form className="grid gap-3" onSubmit={submit}>
      <Field label="ชื่อสัญญา"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="เช่น สัญญาเช่าเครื่องพิมพ์มัลติฟังก์ชัน 14 เครื่อง" /></Field>
      <Field label="ประเภท">
        <Select value={kind} onChange={(e) => setKind(e.target.value as ContractKind)}>
          {Object.entries(CONTRACT_KIND_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </Select>
      </Field>
      <Field label="มูลค่า (บาท)" hint="ไม่บังคับ"><Input type="number" min={0} value={value} onChange={(e) => setValue(e.target.value)} /></Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="เริ่ม"><DatePicker value={startDate} onChange={setStartDate} /></Field>
        <Field label="สิ้นสุด"><DatePicker value={endDate} onChange={setEndDate} /></Field>
      </div>
      <Field label="ขอบเขตความคุ้มครอง / SLA" hint="ไม่บังคับ">
        <Textarea
          value={slaTerms}
          onChange={(e) => setSlaTerms(e.target.value)}
          onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") submit(); }}
          rows={2}
          placeholder="เช่น ตอบรับ 8 ชม. แก้ไข 48 ชม."
        />
      </Field>
      <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-foreground">
        <input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={autoRenew} onChange={(e) => setAutoRenew(e.target.checked)} />
        ต่ออายุอัตโนมัติเมื่อครบกำหนด
      </label>
      <Button type="submit" variant="primary" className="gap-1.5" loading={pending}>
        <Download className="h-3.5 w-3.5" /> บันทึกสัญญา
      </Button>
    </form>
  );
}
