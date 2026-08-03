"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, ShieldCheck, ShieldAlert, FileSearch } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { runIntegrityCheckNow } from "@/lib/actions/backup";
import type { IntegrityCheckResult } from "@/lib/backup-integrity";

function formatDateTime(iso: string | null): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("th-TH", {
    year: "numeric", month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

/**
 * ผลตรวจสอบความสมบูรณ์ไฟล์สำรองอัตโนมัติ (integrity check) — ตรวจว่าไฟล์ backup ล่าสุดครบ/parse ได้/
 * จำนวนแถวไม่เพี้ยนจาก DB จริง/FK ไม่ขาดหาย โดยไม่แตะข้อมูลจริงเลย ไม่ใช่การกู้คืนจริง — คนละเรื่องกับ
 * RestoreDrillChip ด้านบน (ป้ายเตือนวันครบกำหนดให้มนุษย์ไปซ้อมกู้คืนจริงแบบทำลายข้อมูลรายไตรมาส)
 */
export function RestoreDrillIntegrityCard({ result }: { result: IntegrityCheckResult | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [current, setCurrent] = useState(result);

  const anomalies = current
    ? current.missingTables.length + current.truncatedTables.length + current.countDrift.length + current.fkViolations.length
    : 0;

  function runNow() {
    start(async () => {
      const res = await runIntegrityCheckNow();
      if (res.success && res.result) {
        setCurrent(res.result);
        toast[res.result.ok ? "success" : "error"](
          res.result.ok ? "ตรวจสอบผ่าน — ไฟล์สำรองสมบูรณ์" : "ตรวจสอบไม่ผ่าน — พบความผิดปกติ ดูรายละเอียดด้านล่าง"
        );
        router.refresh();
      } else {
        toast.error(res.error ?? "ตรวจสอบล้มเหลว");
      }
    });
  }

  return (
    <Card>
      {/* จอแคบ: หัวข้อ+คำอธิบายยาวเบียดกับปุ่มจนบีบเป็นคอลัมน์แคบ ๆ ดูเหมือนของเสีย
          มือถือจึงวางปุ่มไว้ใต้ข้อความเต็มความกว้าง จอกว้างค่อยกลับมาอยู่ข้างกันเหมือนเดิม */}
      <CardHeader className="flex flex-col items-start gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2 text-base">
            <FileSearch className="h-4.5 w-4.5 text-primary" /> ตรวจสอบความสมบูรณ์ไฟล์สำรอง (Integrity Check)
          </CardTitle>
          <CardDescription>
            ตรวจไฟล์สำรองล่าสุดว่า parse ได้ครบทุกตาราง จำนวนแถวใกล้เคียงฐานข้อมูลจริง และ FK ไม่ขาดหาย
            — รันอัตโนมัติทุกวันพุธ และกดตรวจเองได้ทุกเมื่อ
          </CardDescription>
        </div>
        <button
          onClick={runNow}
          disabled={pending}
          className="flex w-full shrink-0 items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2.5 text-sm font-medium text-primary transition-all hover:bg-primary/15 disabled:opacity-50 sm:w-auto"
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSearch className="h-4 w-4" />}
          ตรวจสอบตอนนี้
        </button>
      </CardHeader>
      <CardContent className="space-y-3 pt-0">
        {!current ? (
          <p className="text-xs text-muted-foreground">ยังไม่เคยตรวจสอบ — กด &quot;ตรวจสอบตอนนี้&quot; เพื่อเริ่ม</p>
        ) : (
          <>
            <div className={cn(
              "flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-xs",
              current.ok
                ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                : "border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-400"
            )}>
              {current.ok ? <ShieldCheck className="h-3.5 w-3.5 shrink-0" /> : <ShieldAlert className="h-3.5 w-3.5 shrink-0" />}
              <span className="font-medium">{current.ok ? "ผ่าน" : "ไม่ผ่าน"}</span>
              <span className="text-muted-foreground">
                · ไฟล์ {current.backupFile ?? "-"} · ตรวจเมื่อ {formatDateTime(current.checkedAt)}
                {current.backupCreatedAt && ` · สร้างเมื่อ ${formatDateTime(current.backupCreatedAt)}`}
              </span>
            </div>

            {current.error && (
              <p className="text-xs text-red-500">เหตุผล: {current.error}</p>
            )}

            {anomalies > 0 && (
              <div className="space-y-1.5 text-xs">
                {current.missingTables.length > 0 && (
                  <p className="text-red-500">❌ ตารางหายไปจากไฟล์สำรอง: {current.missingTables.join(", ")}</p>
                )}
                {current.truncatedTables.length > 0 && (
                  <p className="text-red-500">❌ ตารางที่จำนวนแถวไม่ตรงกับที่ประกาศไว้ (ไฟล์อาจถูกตัดตอน): {current.truncatedTables.join(", ")}</p>
                )}
                {current.countDrift.length > 0 && (
                  <div className="text-amber-600 dark:text-amber-400">
                    ⚠️ จำนวนแถวต่างจากฐานข้อมูลจริง:
                    <ul className="ml-4 list-disc">
                      {current.countDrift.map((d) => (
                        <li key={d.table}>{d.table}: DB จริง {d.live} / ไฟล์สำรอง {d.backup} (ต่าง {d.pct}%)</li>
                      ))}
                    </ul>
                  </div>
                )}
                {current.fkViolations.length > 0 && (
                  <div className="text-amber-600 dark:text-amber-400">
                    ⚠️ พบ FK อ้างอิงไม่ครบ:
                    <ul className="ml-4 list-disc">
                      {current.fkViolations.map((v) => (
                        <li key={v.relation}>{v.relation}: {v.count} รายการ (ตัวอย่าง: {v.sample.join(", ")})</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </>
        )}
        <p className="text-2xs text-muted-foreground">
          หมายเหตุ: นี่คือการตรวจสอบความสมบูรณ์ของไฟล์สำรองเท่านั้น ไม่ใช่การกู้คืนข้อมูลจริง
          ระบบยังต้องพึ่งการซ้อมกู้คืนจริงรายไตรมาส (ป้าย &quot;ซ้อมกู้คืนข้อมูล&quot; ด้านบน) ที่มนุษย์รันสคริปต์กู้คืนเองเพื่อยืนยัน 100%
        </p>
      </CardContent>
    </Card>
  );
}
