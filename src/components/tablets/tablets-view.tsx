"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { CheckCircle2, Clock, TriangleAlert } from "lucide-react";
import type { TabletCardRow, TabletCheckoutRow } from "@/lib/tablet/view-types";
import { TabletStatusGrid } from "./tablet-status-grid";
import { TabletCheckoutForm } from "./tablet-checkout-form";
import { TabletReturnForm } from "./tablet-return-form";
import { TabletHistory } from "./tablet-history";

export function TabletsView({ cards, checkouts, today, canWrite, canCreate, isAdmin, fcmReady }: {
  cards: TabletCardRow[]; checkouts: TabletCheckoutRow[]; today: string; canWrite: boolean; canCreate: boolean; isAdmin: boolean; fcmReady: boolean;
}) {
  const count = (s: TabletCardRow["status"]) => cards.filter((c) => c.status === s).length;
  const pendingReturn = checkouts.filter((c) => c.rollup === "PENDING").length;
  return (
    <div className="space-y-4">
      {!fcmReady && (
        <p role="status" className="rounded-xl border border-border-strong bg-muted/50 px-4 py-3 text-sm">
          ยังไม่ได้ตั้งค่า FCM บนเซิร์ฟเวอร์ — เบิก/คืน/ดูสถานะใช้ได้ตามปกติ แต่ยังส่งคำสั่งควบคุมไปเครื่องไม่ได้ (ต้องตั้ง <code>FIREBASE_SERVICE_ACCOUNT_JSON</code>)
        </p>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatTile label="ว่าง" value={String(count("AVAILABLE"))} sub="พร้อมเบิก" icon={CheckCircle2} accent={STAT_TILE_ACCENTS.emerald} />
        <StatTile label="ใช้งานอยู่" value={String(count("PENDING"))} sub={pendingReturn > 0 ? `${pendingReturn} รายการรอคืน` : "ไม่มีรายการรอคืน"} icon={Clock} accent={STAT_TILE_ACCENTS.amber} />
        <StatTile label="รอตรวจสอบ" value={String(count("WAIT"))} sub="ส่งซ่อม / มีปัญหา" icon={TriangleAlert} accent={STAT_TILE_ACCENTS.red} />
      </div>
      <Tabs defaultValue="status">
        <TabsList className="flex w-full flex-wrap justify-start">
          <TabsTrigger value="status">สถานะเครื่อง</TabsTrigger>
          <TabsTrigger value="checkout">เบิก Tablet</TabsTrigger>
          <TabsTrigger value="return">คืน Tablet{pendingReturn > 0 ? ` (${pendingReturn})` : ""}</TabsTrigger>
          <TabsTrigger value="history">ประวัติเบิก-คืน</TabsTrigger>
        </TabsList>
        <TabsContent value="status"><TabletStatusGrid cards={cards} canWrite={canWrite} canCreate={canCreate} isAdmin={isAdmin} fcmReady={fcmReady} /></TabsContent>
        <TabsContent value="checkout"><TabletCheckoutForm cards={cards} today={today} canWrite={canWrite} /></TabsContent>
        <TabsContent value="return"><TabletReturnForm checkouts={checkouts} canWrite={canWrite} /></TabsContent>
        <TabsContent value="history"><TabletHistory checkouts={checkouts} isAdmin={isAdmin} /></TabsContent>
      </Tabs>
    </div>
  );
}
