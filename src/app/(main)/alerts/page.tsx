import Link from "next/link";
import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getAlerts, type AlertItem } from "@/lib/alerts";
import { ShieldAlert, BatteryWarning, Signal, Boxes, ClipboardCheck, AppWindow } from "lucide-react";

export const dynamic = "force-dynamic";

function Section({ icon: Icon, title, items, color, empty }: { icon: typeof ShieldAlert; title: string; items: AlertItem[]; color: string; empty: string }) {
  return (
    <Card className="p-5">
      <h2 className="mb-3 flex items-center gap-2 font-manrope text-sm font-semibold">
        <Icon className={`h-4 w-4 ${color}`} /> {title} <Badge variant="secondary">{items.length}</Badge>
      </h2>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">{empty}</p>
      ) : (
        <div className="divide-y divide-border">
          {items.map((it, i) => (
            <Link key={i} href={it.href} className="flex items-center justify-between py-2 hover:bg-foreground/[0.02]">
              <span className="text-xs text-foreground">{it.name}</span>
              <span className={`shrink-0 text-[11px] ${it.days != null && it.days <= 30 ? "text-amber-500" : "text-muted-foreground"}`}>{it.sub}</span>
            </Link>
          ))}
        </div>
      )}
    </Card>
  );
}

export default async function AlertsPage() {
  const a = await getAlerts();
  return (
    <div className="flex flex-col">
      <TopBar title="การแจ้งเตือน" subtitle={`${a.urgentCount} รายการเร่งด่วน · ยังไม่ตรวจ PM ปีนี้ ${a.notInspected} เครื่อง`} />
      <div className="flex-1 space-y-5 p-6">
        <div className="grid gap-5 lg:grid-cols-2">
          <Section icon={ShieldAlert} title="ประกันใกล้หมด (90 วัน)" items={a.warranty} color="text-amber-500" empty="ไม่มีอุปกรณ์ประกันใกล้หมด" />
          <Section icon={BatteryWarning} title="UPS ต้องเปลี่ยนแบต (30 วัน)" items={a.upsBattery} color="text-red-500" empty="ยังไม่มี UPS ที่ต้องเปลี่ยนแบต" />
          <Section icon={Signal} title="SIM ใกล้หมดอายุ (30 วัน)" items={a.sim} color="text-sky-500" empty="ไม่มี SIM ใกล้หมด" />
          <Section icon={AppWindow} title="ลิขสิทธิ์ซอฟต์แวร์ใกล้หมด (90 วัน)" items={a.software} color="text-fuchsia-500" empty="ไม่มีซอฟต์แวร์ใกล้หมดอายุ" />
          <Section icon={Boxes} title="ของสิ้นเปลืองใกล้หมด" items={a.lowStock} color="text-violet-500" empty="สต๊อกเพียงพอ" />
        </div>
        <Card className="flex items-center justify-between p-5">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-emerald-500" />
            <span className="text-sm text-foreground">ยังไม่ตรวจ PM ปีนี้</span>
          </div>
          <Link href="/pm" className="text-xs text-primary hover:underline">{a.notInspected} เครื่อง — ไปหน้าตรวจ PM →</Link>
        </Card>
      </div>
    </div>
  );
}
