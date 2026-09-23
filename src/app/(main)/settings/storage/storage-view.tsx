"use client";

import { Card } from "@/components/ui/card";
import { HardDrive, Database, Table2 } from "lucide-react";
import type { StorageUsage } from "@/lib/storage-usage";
import type { DbUsage } from "@/lib/db-usage";
import { CHART_COLOR } from "@/lib/chart-palette";

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const u = ["B", "KB", "MB", "GB"];
  const i = Math.min(u.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${u[i]}`;
}

const BAR = [CHART_COLOR.primary, CHART_COLOR.violet, CHART_COLOR.warm, CHART_COLOR.primarySoft, CHART_COLOR.sky, CHART_COLOR.subtle];

/** การ์ดหัว "ใช้ไปเท่าไรจากโควตา" — ใช้ร่วมกันทั้งฝั่งไฟล์และฝั่งฐานข้อมูล ให้สองก้อนอ่านด้วยสายตาชุดเดียว */
function QuotaCard({
  icon: Icon, kicker, used, quota, footer,
}: {
  icon: typeof HardDrive; kicker: string; used: number; quota: number; footer: React.ReactNode;
}) {
  const pct = quota > 0 ? Math.min(100, (used / quota) * 100) : 0;
  const near = pct >= 80;
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary dark:bg-transparent dark:bg-gradient-to-br dark:from-primary/25 dark:to-violet/5 dark:shadow-[0_0_16px_-4px_hsl(var(--primary)/0.5)]">
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">{kicker}</p>
            <p className="font-manrope text-2xl font-bold tabular-nums text-foreground">
              {formatBytes(used)} <span className="text-sm font-normal text-muted-foreground">/ {formatBytes(quota)}</span>
            </p>
          </div>
        </div>
        <span className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold tabular-nums ${near ? "border-warm/40 bg-warm/10 text-warm" : "border-primary/30 bg-primary/10 text-primary"}`}>
          {pct.toFixed(1)}%
        </span>
      </div>
      <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-foreground/[0.06]">
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${pct}%`, background: near ? CHART_COLOR.warm : `linear-gradient(90deg,${CHART_COLOR.primary},${CHART_COLOR.violet})` }}
        />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {footer}
        {near && <span className="ml-1 text-warm">— ใกล้เต็ม ควรเก็บกวาด/ลดไฟล์</span>}
      </p>
    </Card>
  );
}

/** แถวสัดส่วนหนึ่งรายการ (ชื่อ · ขนาด · แถบ) — ใช้ทั้งรายหมวดไฟล์และรายตารางฐานข้อมูล */
function UsageRowBar({
  label, right, pct, color, icon,
}: { label: React.ReactNode; right: React.ReactNode; pct: number; color: string; icon?: React.ReactNode }) {
  return (
    <div className="px-5 py-3">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2 text-sm text-foreground">
          {icon ?? <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color }} />}
          <span className="min-w-0 truncate">{label}</span>
        </span>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{right}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/[0.05]">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}

export function StorageUsageView({ usage, db }: { usage: StorageUsage; db: DbUsage }) {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* โควตาไฟล์ (Supabase Storage) */}
      <QuotaCard
        icon={HardDrive}
        kicker="ไฟล์ (Storage)"
        used={usage.totalBytes}
        quota={usage.quotaBytes}
        footer={<>{usage.totalFiles.toLocaleString("th-TH")} ไฟล์ · เหลือพื้นที่ {formatBytes(Math.max(0, usage.quotaBytes - usage.totalBytes))}</>}
      />

      <Card className="hairline-top overflow-hidden">
        <div className="border-b border-border px-5 py-4">
          <p className="font-manrope text-sm font-semibold text-foreground">ไฟล์ — แยกตามหมวด</p>
          <p className="text-xs text-muted-foreground">ไล่จากโฟลเดอร์ที่มีอยู่จริงใน bucket ทุกโฟลเดอร์</p>
        </div>
        <div className="divide-y divide-border">
          {usage.rows.map((r, i) => (
            <UsageRowBar
              key={r.key}
              label={r.label}
              right={<><span className="font-semibold text-foreground">{formatBytes(r.bytes)}</span> · {r.files.toLocaleString("th-TH")} ไฟล์</>}
              pct={usage.totalBytes > 0 ? (r.bytes / usage.totalBytes) * 100 : 0}
              color={BAR[i % BAR.length]}
              icon={r.key === "backups" ? <Database className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : undefined}
            />
          ))}
        </div>
      </Card>

      {/* โควตาฐานข้อมูล (PostgreSQL) — คนละก้อนกับไฟล์ */}
      <QuotaCard
        icon={Database}
        kicker="ฐานข้อมูล (PostgreSQL)"
        used={db.totalBytes}
        quota={db.quotaBytes}
        footer={<>{db.tableCount.toLocaleString("th-TH")} ตาราง · เหลือพื้นที่ {formatBytes(Math.max(0, db.quotaBytes - db.totalBytes))}</>}
      />

      <Card className="hairline-top overflow-hidden">
        <div className="border-b border-border px-5 py-4">
          <p className="font-manrope text-sm font-semibold text-foreground">ฐานข้อมูล — ตารางที่กินที่มากสุด</p>
          <p className="text-xs text-muted-foreground">ขนาดรวม index แล้ว · แถบเทียบกับตารางที่ใหญ่ที่สุด</p>
        </div>
        <div className="divide-y divide-border">
          {db.tables.map((t, i) => (
            <UsageRowBar
              key={t.name}
              label={<span className="font-mono text-xs">{t.name}</span>}
              right={<><span className="font-semibold text-foreground">{formatBytes(t.bytes)}</span> · ≈{t.rows.toLocaleString("th-TH")} แถว</>}
              // เทียบกับตารางใหญ่สุด ไม่ใช่กับขนาด DB ทั้งก้อน — ตารางของแอปรวมกันเป็นแค่ส่วนหนึ่ง
              // ของ pg_database_size (มี system catalog / schema auth / storage ปนอยู่) ถ้าหารด้วย
              // ยอดรวมแถบจะสั้นกุดจนเทียบกันไม่ออกทุกแถว
              pct={db.tables[0]?.bytes ? (t.bytes / db.tables[0].bytes) * 100 : 0}
              color={BAR[i % BAR.length]}
              icon={<Table2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
            />
          ))}
        </div>
      </Card>

      {/* ชื่อ env เป็นคำเดียวยาว 25 ตัวอักษร เบรกเองไม่ได้ — ต้อง break-all ไม่งั้นล้นขอบขวาที่ 375px
          (วัดจริง: scrollWidth 385 > clientWidth 375) */}
      <p className="text-center text-xs text-muted-foreground">
        โควตาอ้างอิงแผน Supabase Free (ไฟล์ 1 GB · ฐานข้อมูล 500 MB) — อัปเกรดแผนแล้วให้ตั้ง env{" "}
        <code className="break-all rounded bg-foreground/[0.06] px-1 py-0.5 font-mono text-[11px]">SUPABASE_STORAGE_QUOTA_MB</code>{" / "}
        <code className="break-all rounded bg-foreground/[0.06] px-1 py-0.5 font-mono text-[11px]">SUPABASE_DB_QUOTA_MB</code>
        <br />
        รูปถูกบีบอัดอัตโนมัติ (WebP) · ระบบเก็บกวาดไฟล์กำพร้า + จำกัด backup ให้อัตโนมัติทุกสัปดาห์
      </p>
    </div>
  );
}
