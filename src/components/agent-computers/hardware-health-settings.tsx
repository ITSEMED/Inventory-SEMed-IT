"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { HeartPulse } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { saveAgentHealthThresholds } from "@/lib/actions/agent-computers";
import { AGENT_HEALTH_LIMITS, type AgentHealthThresholds } from "@/lib/agent-computers/health-thresholds";

/**
 * เกณฑ์ที่การ์ด "สุขภาพฮาร์ดแวร์" บนหน้าภาพรวมใช้ตัดสินว่าเครื่องไหนถูกนับ
 * ตั้งค่าได้เพราะเส้นนี้ขยับตามงบที่องค์กรยอมจ่ายในแต่ละปี ไม่ใช่ค่าที่ตายตัวในตัวสินค้า
 * เก็บ RAM เป็น MB ในฐานข้อมูล แต่ให้กรอกเป็น GB ตรงนี้ (คนคิดเป็น GB ไม่มีใครพูดว่า "8192")
 */
export function HardwareHealthSettings({ thresholds }: { thresholds: AgentHealthThresholds }) {
  const [battery, setBattery] = useState(String(thresholds.batteryHealthMinPercent));
  const [ramGb, setRamGb] = useState(String(Math.round(thresholds.ramMinMb / 1024)));
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const [pending, start] = useTransition();

  function validate(): Record<string, string | undefined> {
    const next: Record<string, string | undefined> = {};
    const pct = Number(battery);
    const gb = Number(ramGb);
    const pl = AGENT_HEALTH_LIMITS.batteryHealthMinPercent;
    const gl = AGENT_HEALTH_LIMITS.ramMinGb;
    if (!Number.isFinite(pct) || !Number.isInteger(pct) || pct < pl.min || pct > pl.max) {
      next.battery = `กรอกเป็นจำนวนเต็ม ${pl.min}-${pl.max} (เช่น 70 = เตือนเมื่อแบตเหลือสุขภาพต่ำกว่า 70%)`;
    }
    if (!Number.isFinite(gb) || !Number.isInteger(gb) || gb < gl.min || gb > gl.max) {
      next.ram = `กรอกเป็นจำนวนเต็ม ${gl.min}-${gl.max} GB (เช่น 8 = เตือนเมื่อ RAM น้อยกว่า 8 GB)`;
    }
    return next;
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const next = validate();
    setErrors(next);
    if (Object.values(next).some(Boolean)) {
      focusFirstError(next, { summaryRef });
      return;
    }
    start(async () => {
      const r = await saveAgentHealthThresholds({ batteryHealthMinPercent: Number(battery), ramMinGb: Number(ramGb) });
      if (!r.ok) { toast.error(r.error ?? "บันทึกเกณฑ์ไม่สำเร็จ"); return; }
      toast.success("บันทึกเกณฑ์แล้ว — การ์ดบนหน้าภาพรวมนับใหม่ตามเกณฑ์นี้ทันที");
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <HeartPulse className="h-4 w-4" /> เกณฑ์สุขภาพเครื่อง
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <p className="text-sm text-muted-foreground">
            ใช้กับการ์ด &quot;สุขภาพฮาร์ดแวร์&quot; บนหน้าภาพรวมเท่านั้น — เป็นตัวเลขให้คนอ่านและตั้งงบ
            ไม่ได้ไปติ๊กใบงาน PM หรือส่งแจ้งเตือนให้ใคร (เกณฑ์ของใบ PM ตั้งแยกที่หน้า ตั้งค่า &gt; PM Auto-Check)
          </p>
          <FormErrorSummary ref={summaryRef} errors={errors} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field
              id="f-battery"
              label="สุขภาพแบตเตอรี่ต่ำกว่า (%)"
              hint="โน้ตบุ๊กที่เหลือความจุแบตต่ำกว่าค่านี้จะถูกนับ · 70% คือเส้นที่ผู้ผลิตส่วนใหญ่ถือว่าเสื่อมผิดปกติ"
              error={errors.battery}
              required
            >
              <Input type="number" inputMode="numeric" value={battery} onChange={(e) => setBattery(e.target.value)} />
            </Field>
            <Field
              id="f-ram"
              label="RAM น้อยกว่า (GB)"
              hint="นับทุกเครื่องที่ RAM รวมต่ำกว่าค่านี้ ไม่แยกประเภทเครื่อง"
              error={errors.ram}
              required
            >
              <Input type="number" inputMode="numeric" value={ramGb} onChange={(e) => setRamGb(e.target.value)} />
            </Field>
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="default" size="sm" disabled={pending}>
              {pending ? "กำลังบันทึก..." : "บันทึกเกณฑ์"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
