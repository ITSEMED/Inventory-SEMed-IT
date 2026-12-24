"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Info } from "lucide-react";
import type { TabletCardRow, TabletCheckoutRow } from "@/lib/tablet/view-types";
import { TabletStatusGrid } from "./tablet-status-grid";
import { TabletCheckoutForm } from "./tablet-checkout-form";
import { TabletReturnForm } from "./tablet-return-form";
import { TabletHistory } from "./tablet-history";

export function TabletsView({ cards, checkouts, today, nowMs, canWrite, canCreate, isAdmin, fcmReady, visionReady }: {
  cards: TabletCardRow[]; checkouts: TabletCheckoutRow[]; today: string; nowMs: number; canWrite: boolean; canCreate: boolean; isAdmin: boolean; fcmReady: boolean; visionReady: boolean;
}) {
  const pendingReturn = checkouts.filter((c) => c.rollup === "PENDING").length;
  return (
    <div className="space-y-4">
      {!fcmReady && (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0">เบิก/คืน/ดูสถานะใช้ได้ตามปกติ — ส่งคำสั่งควบคุมไปเครื่องไม่ได้จนกว่าจะตั้ง <code className="break-all">FIREBASE_SERVICE_ACCOUNT_JSON</code></span>
        </p>
      )}
      <Tabs defaultValue="status">
        <TabsList className="flex w-full flex-wrap justify-start">
          <TabsTrigger value="status">สถานะเครื่อง</TabsTrigger>
          <TabsTrigger value="checkout">เบิก Tablet</TabsTrigger>
          <TabsTrigger value="return">คืน Tablet{pendingReturn > 0 ? ` (${pendingReturn})` : ""}</TabsTrigger>
          <TabsTrigger value="history">ประวัติเบิก-คืน</TabsTrigger>
        </TabsList>
        <TabsContent value="status"><TabletStatusGrid nowMs={nowMs} cards={cards} canWrite={canWrite} canCreate={canCreate} isAdmin={isAdmin} fcmReady={fcmReady} /></TabsContent>
        <TabsContent value="checkout"><TabletCheckoutForm cards={cards} today={today} canWrite={canWrite} visionReady={visionReady} /></TabsContent>
        <TabsContent value="return"><TabletReturnForm checkouts={checkouts} canWrite={canWrite} /></TabsContent>
        <TabsContent value="history"><TabletHistory checkouts={checkouts} isAdmin={isAdmin} /></TabsContent>
      </Tabs>
    </div>
  );
}
