import { BatteryWarning, MemoryStick } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { StatDetailDialog, type StatItem } from "@/components/dashboard/stat-detail-dialog";
import { RESOLVED_DEVICE_TYPE_LABEL } from "@/lib/agent-computers/device-type";
import { formatMbAsGb } from "@/lib/agent-computers/health-thresholds";
import type { AgentHardwareHealth, HardwareHealthDevice, HardwareHealthGroup } from "@/lib/agent-computers-query";

/**
 * บล็อก "สุขภาพฮาร์ดแวร์" ของหน้าภาพรวม — แยกจากบล็อก "ต้องดำเนินการ" โดยเจตนา:
 * การ์ดในบล็อกนั้นกดแล้ว **ลิงก์ออก** ไปหน้ารายการเครื่อง (ซึ่งไม่มีตัวกรอง) ส่วน 2 ใบนี้เปิด popup
 * รายชื่อพร้อมค่าจริง — เอาไปปนกันจะกลายเป็นการ์ดหน้าตาเดียวกันที่กดแล้วเกิดคนละเรื่อง · อีกอย่าง
 * "ไม่มี EDR / ค้างแพตช์" คืองานวันนี้ ส่วน "แบตเสื่อม / RAM น้อย" คือข้อมูลตั้งงบรอบหน้า
 */

function deviceItems(devices: HardwareHealthDevice[], format: (value: number) => string): StatItem[] {
  return devices.map((d) => {
    const parts = [RESOLVED_DEVICE_TYPE_LABEL[d.deviceType]];
    // ข้อมูลเก่ายังนับตามปกติ (ฮาร์ดแวร์เปลี่ยนช้า) แต่ต้องบอกให้รู้ก่อนเอาไปสั่งซื้อของ
    if (d.neverScanned) parts.push("ยังไม่เคยสแกนเต็ม");
    else if (d.staleDays != null) parts.push(`ข้อมูล ${d.staleDays} วันที่แล้ว`);
    return {
      id: d.id,
      primary: d.hostname,
      secondary: parts.join(" · "),
      meta: format(d.value),
      href: `/agent-computers/${d.id}`,
    };
  });
}

function TypeBreakdown({ byType }: { byType: HardwareHealthGroup["byType"] }) {
  if (byType.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {byType.map((b) => (
        <span key={b.type} className="rounded-full bg-muted px-2 py-0.5 text-2xs font-medium text-muted-foreground">
          {b.label} <span className="tabular-nums text-foreground">{b.count}</span>
        </span>
      ))}
    </div>
  );
}

function HealthCard({
  icon: Icon, label, hint, group, format, footnote,
}: {
  icon: typeof BatteryWarning;
  label: string;
  hint: string;
  group: HardwareHealthGroup;
  format: (value: number) => string;
  footnote?: string | null;
}) {
  const bad = group.count > 0;
  return (
    <StatDetailDialog
      title={label}
      items={deviceItems(group.devices, format)}
      empty="ไม่มีเครื่องที่เข้าเกณฑ์นี้ตอนนี้"
      footerHref="/agent-computers/devices"
      footerLabel="ดูรายการเครื่องทั้งหมด"
    >
      <Card className="h-full">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${bad ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground"}`}>
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-sm font-medium text-foreground">{label}</p>
                <span className={`kpi-value tabular-nums ${bad ? "text-destructive" : "text-muted-foreground"}`}>{group.count}</span>
              </div>
              <p className="text-xs text-muted-foreground">{hint}</p>
              <TypeBreakdown byType={group.byType} />
              {footnote && <p className="mt-2 text-2xs text-muted-foreground">{footnote}</p>}
            </div>
          </div>
        </CardContent>
      </Card>
    </StatDetailDialog>
  );
}

export function HardwareHealthSection({ health }: { health: AgentHardwareHealth }) {
  const { thresholds, battery, ram } = health;
  return (
    <div>
      <h2 className="mb-3 text-sm font-semibold text-muted-foreground">สุขภาพฮาร์ดแวร์</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <HealthCard
          icon={BatteryWarning}
          label="แบตเตอรี่เสื่อม"
          hint={`สุขภาพแบตต่ำกว่า ${thresholds.batteryHealthMinPercent}%`}
          group={battery}
          format={(v) => `${v}%`}
          // ไม่นับเข้าตัวเลขหลักและไม่นับเป็น "ปกติ" — ถ้าไม่บอก ตัวเลขจะถูกอ่านว่าสำรวจครบทั้งฝูงแล้ว
          footnote={
            battery.unreadableCount > 0
              ? `อีก ${battery.unreadableCount} เครื่องอ่านสุขภาพแบตไม่ได้ (จาก ${battery.withBatteryCount} เครื่องที่มีแบต) — รุ่นที่เฟิร์มแวร์ไม่รายงานค่ามาให้`
              : null
          }
        />
        <HealthCard
          icon={MemoryStick}
          label="RAM น้อยกว่าเกณฑ์"
          hint={`RAM รวมต่ำกว่า ${formatMbAsGb(thresholds.ramMinMb)} (นับทุกประเภทเครื่อง)`}
          group={ram}
          format={formatMbAsGb}
        />
      </div>
    </div>
  );
}
