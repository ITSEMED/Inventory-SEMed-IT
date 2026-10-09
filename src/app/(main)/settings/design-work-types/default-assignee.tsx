"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { SectionCard } from "@/components/ui/section-card";
import { saveDesignDefaultAssignee } from "@/lib/actions/design-work-types";

/**
 * ผู้รับเรื่องเริ่มต้นของงานกราฟิก — เลือกจากรายชื่อบัญชีที่ทำงานกราฟิกได้เท่านั้น (ไม่ให้พิมพ์อีเมลเอง
 * ดูเหตุผลใน src/lib/design/default-assignee.ts)
 */
export function DesignDefaultAssignee({ candidates, initial }: { candidates: { email: string; fullName: string }[]; initial: string | null }) {
  const router = useRouter();
  const saved = initial ?? "";
  const [email, setEmail] = React.useState(saved);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const [err, setErr] = React.useState("");

  // คนที่ตั้งไว้ถูกปิดบัญชีหรือถอดสิทธิ์ทีหลัง — งานใหม่จะไม่ถูกมอบหมายให้ใครจนกว่าจะเลือกคนใหม่
  const savedIsGone = saved !== "" && !candidates.some((c) => c.email.toLowerCase() === saved.toLowerCase());
  const dirty = email !== saved;

  async function save() {
    setBusy(true);
    setMsg("");
    setErr("");
    const res = await saveDesignDefaultAssignee(email || null);
    setBusy(false);
    if (res.ok) {
      setMsg(email ? "บันทึกแล้ว งานกราฟิกใบใหม่จะถูกมอบหมายให้คนนี้ทันที" : "บันทึกแล้ว งานกราฟิกใบใหม่จะไม่ถูกมอบหมายอัตโนมัติ");
      router.refresh();
    } else setErr(res.error ?? "บันทึกไม่สำเร็จ");
  }

  return (
    <SectionCard title="ผู้รับเรื่องเริ่มต้น" icon={<UserCheck className="h-4 w-4" />}>
      <p className="mb-3 text-sm text-muted-foreground">
        งานที่แจ้งเข้ามาทางฟอร์มจะถูกมอบหมายให้คนนี้ทันที และคนนี้ได้รับแจ้งเตือนงานกราฟิกใหม่โดยไม่ต้องเปิดเอง
        ผู้รับเรื่องยังต้องกด &ldquo;รับงาน&rdquo; เพื่อยืนยันวันส่ง และเปลี่ยนผู้รับผิดชอบรายใบได้ตามปกติ
        <br />
        <span className="text-xs">มีผลกับงานใบใหม่เท่านั้น · เลือกได้เฉพาะบัญชีที่มีสิทธิ์จัดการงานกราฟิก</span>
      </p>
      <Field
        label="ผู้รับเรื่องเริ่มต้น"
        error={savedIsGone && !dirty ? "บัญชีที่ตั้งไว้ถูกปิดใช้งานหรือไม่มีสิทธิ์งานกราฟิกแล้ว งานใหม่จึงยังไม่ถูกมอบหมายให้ใคร กรุณาเลือกคนใหม่" : undefined}
        className="max-w-md"
      >
        <Select value={email} onChange={(e) => { setEmail(e.target.value); setMsg(""); setErr(""); }}>
          <option value="">ไม่มอบหมายอัตโนมัติ</option>
          {savedIsGone && <option value={saved}>{saved} (ใช้ไม่ได้แล้ว)</option>}
          {candidates.map((c) => <option key={c.email} value={c.email}>{c.fullName} ({c.email})</option>)}
        </Select>
      </Field>

      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <Button type="button" onClick={save} disabled={busy || !dirty}>
          {busy ? "กำลังบันทึก…" : "บันทึกผู้รับเรื่อง"}
        </Button>
        {dirty && !busy && <span className="text-sm text-warm">ยังไม่ได้บันทึกการเปลี่ยนแปลง</span>}
        {msg && <span className="text-sm text-primary">{msg}</span>}
        {err && <span role="alert" className="text-sm text-destructive">{err}</span>}
      </div>
    </SectionCard>
  );
}
