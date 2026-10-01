"use client";

import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ExternalApiScope } from "@/lib/external-api-auth";

/**
 * รายการ endpoint ที่ระบบภายนอกเรียกได้ (AK1) — เดิมหน้านี้เขียนแค่ `/api/external/v1/*` พาร์ทเนอร์ต้องเดาเองว่ามีอะไร
 * ทุกตัวเป็น GET อ่านอย่างเดียว ตัวอย่าง curl ใช้ Base URL จริงของเว็บ และ <KEY> ให้แทนด้วย key ที่ออกไว้
 */
const ENDPOINTS: { path: string; scope: ExternalApiScope; scopeLabel: string; desc: string; query?: string }[] = [
  { path: "/api/external/v1/employees", scope: "employees", scopeLabel: "รายชื่อพนักงาน", desc: "รายชื่อพนักงานที่ไม่ถูกลบ (รหัส ชื่อ อีเมล เบอร์ ตำแหน่ง แผนก สถานะ) — ไม่มีข้อมูลอ่อนไหว", query: "?active=true  (เฉพาะที่ยังทำงานอยู่ — ไม่ใส่ = ทุกคน)" },
  { path: "/api/external/v1/departments", scope: "departments", scopeLabel: "รายชื่อแผนก", desc: "รายชื่อแผนกทั้งหมด พร้อมรหัสแผนก" },
  { path: "/api/external/v1/sites", scope: "sites", scopeLabel: "รายชื่อสาขา", desc: "รายชื่อสาขาจริงเท่านั้น (ไม่รวมอาคารภายในสาขา HOSPITAL)" },
];

export function ExternalApiEndpointsCard({ baseUrl }: { baseUrl: string }) {
  function copy(text: string) {
    navigator.clipboard.writeText(text).then(
      () => toast.success("คัดลอกแล้ว"),
      () => toast.error("คัดลอกไม่สำเร็จ — เลือกข้อความแล้วคัดลอกเอง"),
    );
  }
  return (
    <Card className="space-y-4 p-5">
      <div>
        <h2 className="font-manrope text-sm font-semibold">Endpoints ที่เรียกได้</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          ทุกตัวเป็น <code className="rounded bg-muted px-1">GET</code> อ่านอย่างเดียว · ส่ง{" "}
          <code className="rounded bg-muted px-1">Authorization: Bearer &lt;key&gt;</code> ทุกครั้ง · key ต้องมีสิทธิ์ตรงกับ endpoint นั้น
          · จำกัด 60 ครั้ง/นาทีต่อ key · Base URL: <code className="break-all rounded bg-muted px-1">{baseUrl}</code>
        </p>
      </div>
      <ul className="space-y-3">
        {ENDPOINTS.map((e) => {
          const curl = `curl -H "Authorization: Bearer <KEY>" ${baseUrl}${e.path}`;
          return (
            <li key={e.path} className="space-y-2 rounded-xl border border-border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="font-mono text-2xs">GET</Badge>
                <code className="break-all text-xs font-semibold text-foreground">{e.path}</code>
                <Badge className="text-2xs">สิทธิ์: {e.scopeLabel}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">{e.desc}</p>
              {e.query && <p className="text-2xs text-muted-foreground">พารามิเตอร์: <code className="rounded bg-muted px-1">{e.query}</code></p>}
              <div className="flex items-start gap-2">
                <pre className="min-w-0 flex-1 overflow-x-auto rounded-lg bg-muted/60 p-2 text-2xs leading-relaxed text-foreground"><code>{curl}</code></pre>
                <Button type="button" variant="outline" size="icon" className="tap-target shrink-0" aria-label={`คัดลอกคำสั่ง curl ของ ${e.path}`} onClick={() => copy(curl)}>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
