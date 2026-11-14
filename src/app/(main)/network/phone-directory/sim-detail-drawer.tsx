"use client";

import Link from "@/components/ui/link";
import { Pencil, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NX_DIALOG } from "@/components/design/design-actions";
import { TH_TIME_ZONE } from "@/lib/utils";
import { daysLeftLabel, formatPhoneNumber } from "@/lib/phone-directory/phone-view.pure";
import type { SimRow } from "./types";

const STATUS_LABEL: Record<string, string> = { active: "ใช้งานอยู่", spare: "สำรอง", inactive: "ปิดใช้งาน", lost: "สูญหาย" };
const STATUS_BADGE: Record<string, "active" | "spare" | "lost" | "retired"> = { active: "active", spare: "spare", lost: "lost", inactive: "retired" };
const BILLING_LABEL: Record<string, string> = { monthly: "รายเดือน", yearly: "รายปี" };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={children ? undefined : "nil"}>{children || "ยังไม่ระบุ"}</dd>
    </div>
  );
}

/**
 * แผงรายละเอียดซิม — ui/dialog side="right" (Esc ปิด ล็อกโฟกัส คืนโฟกัสให้ปุ่มที่กดเปิด)
 * อยู่นอก .nasx: สีมาจาก token กลางที่ nx-theme.css ตั้งให้ในกล่อง · คลาส .nxph-dr/.nxph-dl อยู่ใน components/network/nx-phone.css
 */
export function SimDetailDrawer({ sim, onClose, onEdit, onDelete }: { sim: SimRow | null; onClose: () => void; onEdit: () => void; onDelete: () => void }) {
  const price = sim?.monthlyPrice != null
    ? `${sim.monthlyPrice.toLocaleString("th-TH")} บาท${sim.billingCycle ? ` / ${BILLING_LABEL[sim.billingCycle] ?? sim.billingCycle}` : ""}`
    : null;
  return (
    <Dialog open={sim != null} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent side="right" className={`${NX_DIALOG} nxph-dr flex flex-col gap-4 p-6`}>
        {sim && (
          <>
            <DialogHeader>
              <DialogTitle className="sr-only">รายละเอียดซิม {formatPhoneNumber(sim.phoneNumber)}</DialogTitle>
              <DialogDescription className="sr-only">ข้อมูลของซิม อุปกรณ์ที่ผูกอยู่ และปุ่มแก้ไขหรือลบ</DialogDescription>
              <p className="nxph-drno">{formatPhoneNumber(sim.phoneNumber)}</p>
              <div><Badge variant={STATUS_BADGE[sim.status] ?? "retired"}>{STATUS_LABEL[sim.status] ?? sim.status}</Badge></div>
            </DialogHeader>

            <dl className="nxph-dl">
              <Row label="อุปกรณ์ที่ผูกอยู่">
                {sim.asset ? (
                  <Link href={`/assets/item/${sim.asset.assetId}`}>{sim.asset.assetId}{sim.asset.deviceName ? ` · ${sim.asset.deviceName}` : ""}</Link>
                ) : "เบอร์ลอย (ไม่ผูกอุปกรณ์)"}
              </Row>
              <Row label="ผู้ถือครอง">
                {sim.holderEmployee?.fullName ?? (sim.assetHolder ? <>{sim.assetHolder}<small>ผู้ใช้ของเครื่อง (ซิมยังไม่ได้ระบุผู้ถือครอง)</small></> : null)}
              </Row>
              <Row label="ผู้ให้บริการ">{sim.carrier}</Row>
              <Row label="ประเภทซิม">{sim.simType}</Row>
              <Row label="แพ็กเกจ">{sim.packageName}</Row>
              <Row label="ราคา / รอบบิล">{price}</Row>
              <Row label="วันหมดอายุ">
                {sim.expiryDate ? (
                  <>
                    {new Date(sim.expiryDate).toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric", timeZone: TH_TIME_ZONE })}
                    {sim.daysLeft != null && <small>{daysLeftLabel(sim.daysLeft)}</small>}
                  </>
                ) : null}
              </Row>
              <Row label="เจ้าของซิม">{sim.companyOwned ? "บริษัท" : "ส่วนตัว"}</Row>
              {sim.imei && <Row label="IMEI">{sim.imei}</Row>}
              {sim.notes && <Row label="หมายเหตุ">{sim.notes}</Row>}
            </dl>

            <div className="nxph-drf mt-auto">
              <Button variant="outline" className="gap-1.5" onClick={onEdit}><Pencil className="h-3.5 w-3.5" /> แก้ไข</Button>
              <Button variant="destructive" className="gap-1.5" onClick={onDelete}><Trash2 className="h-3.5 w-3.5" /> ลบซิม</Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
