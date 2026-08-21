"use client";

import Link from "next/link";
import { Phone, User, Smartphone, Calendar, Wallet, Tag, Pencil, Trash2, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TH_TIME_ZONE } from "@/lib/utils";
import type { SimRow } from "./sim-section";

const STATUS_LABEL: Record<string, string> = { active: "ใช้งานอยู่", spare: "สำรอง", inactive: "ปิดใช้งาน", lost: "สูญหาย" };
const BILLING_LABEL: Record<string, string> = { monthly: "รายเดือน", yearly: "รายปี" };

function Row({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: React.ReactNode }) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-3 rounded-xl border border-border bg-card/60 px-3.5 py-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="mt-0.5 text-sm text-foreground">{value}</p>
      </div>
    </div>
  );
}

export function SimDetailDrawer({ sim, onClose, onEdit, onDelete }: { sim: SimRow; onClose: () => void; onEdit: () => void; onDelete: () => void }) {
  return (
    <>
      <div onClick={onClose} className="fixed inset-0 z-[60] bg-background/70 backdrop-blur-[3px]" style={{ animation: "simDrawerFade .2s ease" }} />
      <div className="drawer-scroll fixed inset-y-0 right-0 z-[61] w-[420px] max-w-[92vw] overflow-y-auto overscroll-contain border-l border-primary/15 bg-card p-5 shadow-2xl" style={{ animation: "simDrawerIn .3s cubic-bezier(.2,.8,.25,1)" }}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-lg font-bold tabular-nums text-foreground">{sim.phoneNumber}</p>
            <Badge variant={sim.status === "active" ? "active" : sim.status === "lost" ? "lost" : sim.status === "spare" ? "spare" : "retired"} className="mt-1.5">
              {STATUS_LABEL[sim.status] ?? sim.status}
            </Badge>
          </div>
          <button type="button" onClick={onClose} aria-label="ปิด" className="rounded-lg p-1.5 text-muted-foreground hover:bg-foreground/5 hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          <Row icon={Tag} label="ประเภทซิม" value={sim.simType} />
          <Row icon={Phone} label="ผู้ให้บริการ" value={sim.carrier} />
          <Row icon={Wallet} label="โปรโมชั่น/แพ็กเกจ" value={[sim.packageName, sim.monthlyPrice != null ? `${sim.monthlyPrice.toLocaleString("th-TH")} บาท${sim.billingCycle ? `/${BILLING_LABEL[sim.billingCycle] ?? sim.billingCycle}` : ""}` : null].filter(Boolean).join(" — ")} />
          <Row icon={Calendar} label="วันหมดอายุ/ต่ออายุ" value={sim.expiryDate ? new Date(sim.expiryDate).toLocaleDateString("th-TH", { day: "2-digit", month: "long", year: "numeric", timeZone: TH_TIME_ZONE }) : null} />
          <Row icon={User} label="ผู้ถือครอง" value={sim.holderEmployee?.fullName} />
          <Row icon={Tag} label="เจ้าของซิม" value={sim.companyOwned ? "บริษัท" : "ส่วนตัว"} />
          <Row
            icon={Smartphone}
            label="อุปกรณ์ที่ผูกอยู่"
            value={sim.asset ? (
              <Link href={`/assets/item/${sim.asset.assetId}`} className="text-primary hover:underline">
                {sim.asset.assetId}{sim.asset.deviceName ? ` · ${sim.asset.deviceName}` : ""}
              </Link>
            ) : "เบอร์ลอย (ไม่ผูกอุปกรณ์)"}
          />
          {sim.imei && <Row icon={Tag} label="IMEI" value={sim.imei} />}
          {sim.notes && <Row icon={Tag} label="หมายเหตุ" value={sim.notes} />}
        </div>

        <div className="mt-5 flex gap-2">
          <Button variant="outline" className="flex-1 gap-1.5" onClick={onEdit}><Pencil className="h-3.5 w-3.5" /> แก้ไข</Button>
          <Button variant="destructive" className="flex-1 gap-1.5" onClick={onDelete}><Trash2 className="h-3.5 w-3.5" /> ลบ</Button>
        </div>
      </div>
      <style>{`
        @keyframes simDrawerFade { from { opacity: 0 } to { opacity: 1 } }
        @keyframes simDrawerIn { from { transform: translateX(100%) } to { transform: translateX(0) } }
        .drawer-scroll{scrollbar-width:auto;scrollbar-color:hsl(var(--primary)/0.35) transparent}
        .drawer-scroll::-webkit-scrollbar{width:14px}.drawer-scroll::-webkit-scrollbar-track{background:transparent}
        .drawer-scroll::-webkit-scrollbar-thumb{background:hsl(var(--primary)/0.35);border-radius:8px;border:4px solid transparent;background-clip:padding-box}
        .drawer-scroll::-webkit-scrollbar-thumb:hover{background:hsl(var(--primary)/0.6);background-clip:padding-box}
      `}</style>
    </>
  );
}
