"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { todayISOInThailand } from "@/lib/utils";
import { NX_DLG } from "@/styles/nx-fonts";

export type BulkKind = "create" | "off" | "del";
export type BulkItem = { key: string; name: string; mail: string; assetCount: number };

/**
 * หน้าต่างยืนยันของปุ่มทำหลายรายการที่ /settings/m365-sync — แสดงรายชื่อ+อีเมลทุกคนที่จะโดน
 * ให้เห็นก่อนกดจริง (อีเมลกลางปนอยู่ได้ใน "สร้างโปรไฟล์", ลบผิดคนแก้ยาก)
 *
 * - create: ถามยืนยันอย่างเดียว
 * - off: เลือกวันที่พ้นสภาพ (ดีฟอลต์วันนี้ตามเวลาไทย) ใช้วันเดียวกันทั้งชุด
 * - del: ต้องติ๊กรับรองว่าบัญชีถูกลบจาก M365 จริงก่อนปุ่มลบจะกดได้ และบอกจำนวนอุปกรณ์ที่จะถูกคืนเข้าคลัง
 */
export function M365BulkDialog({ kind, items, syncedLabel, busy, onClose, onConfirm }: {
  kind: BulkKind;
  items: BulkItem[];
  /** ข้อความบอกเวลา sync ล่าสุด ใช้ในข้อความรับรองของปุ่มลบ */
  syncedLabel: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: (resignDate: string) => void;
}) {
  const [date, setDate] = useState(todayISOInThailand());
  const [ack, setAck] = useState(false);
  const n = items.length;
  const assets = items.reduce((a, x) => a + x.assetCount, 0);
  const title = kind === "create" ? `สร้างโปรไฟล์พนักงาน ${n} คน?` : kind === "off" ? `ปิดใช้งานพนักงาน ${n} คน?` : `ลบพนักงาน ${n} คนลงถังขยะ?`;

  return (
    <Dialog open onOpenChange={(v) => { if (!v && !busy) onClose(); }}>
      <DialogContent className={`${NX_DLG} max-w-[520px]`}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription asChild>
            <div className="pt-1 text-sm leading-relaxed text-muted-foreground">
              {kind === "create" && "จะเพิ่มบัญชีเหล่านี้เข้าทะเบียนพนักงานพร้อมรหัสพนักงานใหม่ ถ้ามีอีเมลกลางหรืออีเมลของระบบปนอยู่ ให้ยกเลิกแล้วเอาออกจากที่ติ๊กก่อน"}
              {kind === "off" && "ตั้งสถานะเป็นพ้นสภาพ ข้อมูลและประวัติเบิก-จ่ายอยู่ครบ เปิดใช้งานคืนได้ที่ทะเบียนพนักงาน วันที่พ้นสภาพใช้วันเดียวกันทั้งชุด แก้รายคนทีหลังได้"}
              {kind === "del" && (
                <>
                  ย้ายไปถังขยะ และ<b className="font-medium text-destructive">คืนอุปกรณ์ที่ถืออยู่เข้าคลังทั้งหมด</b>
                  {assets > 0 ? ` (รวม ${assets} ชิ้น)` : ""} กู้คืนพนักงานได้จากถังขยะ ถ้าแค่พ้นสภาพ แนะนำ “ปิดใช้งาน” แทน
                </>
              )}
            </div>
          </DialogDescription>
        </DialogHeader>

        <ul className="m-0 grid max-h-[190px] list-none gap-1.5 overflow-auto rounded-xl border border-border p-3 text-sm">
          {items.map((x) => (
            <li key={x.key} className="min-w-0">
              <b className="font-medium">{x.name}</b>{" "}
              <small className="text-[13px] text-muted-foreground [overflow-wrap:anywhere]">
                {x.mail}{kind !== "create" && x.assetCount > 0 ? ` · ถืออุปกรณ์ ${x.assetCount} ชิ้น` : ""}
              </small>
            </li>
          ))}
        </ul>

        {kind === "off" && (
          <div className="grid gap-1.5 text-sm">
            <span>วันที่พ้นสภาพ</span>
            <DatePicker value={date} onChange={setDate} clearable={false} />
          </div>
        )}
        {kind === "del" && (
          <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 text-sm leading-relaxed">
            <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={ack} onChange={(e) => setAck(e.target.checked)} />
            <span>ฉันตรวจแล้วว่าบัญชีทั้ง {n} คนถูกลบจาก Microsoft 365 จริง ไม่ใช่ sync พลาด ({syncedLabel})</span>
          </label>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={busy}>ยกเลิก</Button>
          <Button
            variant={kind === "del" ? "destructive" : "default"}
            loading={busy}
            disabled={kind === "del" && !ack}
            onClick={() => onConfirm(date)}
          >
            {kind === "create" ? `สร้างโปรไฟล์ ${n} คน` : kind === "off" ? `ปิดใช้งาน ${n} คน` : `ลบ ${n} คน`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
