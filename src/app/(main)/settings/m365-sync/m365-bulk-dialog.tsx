"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { todayISOInThailand } from "@/lib/utils";
import { NX_DLG } from "@/styles/nx-fonts";

export type BulkKind = "create" | "off" | "del";
export type BulkItem = { key: string; name: string; mail: string; assetCount: number };
/** แผนก+ตำแหน่งที่เลือกให้แต่ละคนตอนสร้างโปรไฟล์ — departmentId เป็นข้อความจาก <Select> ("" = ยังไม่เลือก) */
export type CreatePlacement = { departmentId: string; jobTitle: string };

/**
 * หน้าต่างยืนยันของปุ่มสร้างโปรไฟล์/ทำหลายรายการที่ /settings/m365-sync — แสดงรายชื่อ+อีเมลทุกคนที่จะโดน
 * ให้เห็นก่อนกดจริง (อีเมลกลางปนอยู่ได้ใน "สร้างโปรไฟล์", ลบผิดคนแก้ยาก)
 *
 * - create: เลือกแผนกและตำแหน่งงานรายคน (บังคับทั้งสองช่อง — ผู้ใช้สั่ง 2569-10-17 ไม่ต้องไปแก้ซ้ำที่ทะเบียน)
 *   มีปุ่ม "ใช้กับทุกคน" คัดลอกค่าของคนนั้นไปให้ทั้งชุด · ใช้ทั้งปุ่มทีละคนและปุ่มติ๊กหลายคน
 * - off: เลือกวันที่พ้นสภาพ (ดีฟอลต์วันนี้ตามเวลาไทย) ใช้วันเดียวกันทั้งชุด
 * - del: ต้องติ๊กรับรองว่าบัญชีถูกลบจาก M365 จริงก่อนปุ่มลบจะกดได้ และบอกจำนวนอุปกรณ์ที่จะถูกคืนเข้าคลัง
 */
export function M365BulkDialog({ kind, items, syncedLabel, busy, departments, jobTitles, onClose, onConfirm }: {
  kind: BulkKind;
  items: BulkItem[];
  /** ข้อความบอกเวลา sync ล่าสุด ใช้ในข้อความรับรองของปุ่มลบ */
  syncedLabel: string;
  busy: boolean;
  departments: { id: number; name: string }[];
  jobTitles: string[];
  onClose: () => void;
  onConfirm: (resignDate: string, placements: Record<string, CreatePlacement>) => void;
}) {
  const [date, setDate] = useState(todayISOInThailand());
  const [ack, setAck] = useState(false);
  const [place, setPlace] = useState<Record<string, CreatePlacement>>(() => Object.fromEntries(items.map((x) => [x.key, { departmentId: "", jobTitle: "" }])));
  const [tried, setTried] = useState(false);
  const n = items.length;
  const assets = items.reduce((a, x) => a + x.assetCount, 0);
  const title = kind === "create" ? (n === 1 ? "สร้างโปรไฟล์พนักงานจากบัญชีนี้?" : `สร้างโปรไฟล์พนักงาน ${n} คน?`) : kind === "off" ? `ปิดใช้งานพนักงาน ${n} คน?` : `ลบพนักงาน ${n} คนลงถังขยะ?`;

  const setOne = (key: string, patch: Partial<CreatePlacement>) => setPlace((p) => ({ ...p, [key]: { ...p[key], ...patch } }));
  const copyToAll = (key: string) => setPlace((p) => Object.fromEntries(items.map((x) => [x.key, { ...p[key] }])));
  const missing = kind === "create" ? items.filter((x) => !place[x.key]?.departmentId || !place[x.key]?.jobTitle).length : 0;

  function submit() {
    if (kind === "create" && missing > 0) { setTried(true); return; }
    onConfirm(date, place);
  }

  return (
    <Dialog open onOpenChange={(v) => { if (!v && !busy) onClose(); }}>
      <DialogContent className={`${NX_DLG} ${kind === "create" ? "max-w-[600px]" : "max-w-[520px]"}`}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription asChild>
            <div className="pt-1 text-sm leading-relaxed text-muted-foreground">
              {kind === "create" && "เลือกแผนกและตำแหน่งงานให้ทุกคนก่อนสร้าง ระบบออกรหัสพนักงานใหม่ให้ ถ้ามีอีเมลกลางหรืออีเมลของระบบปนอยู่ ให้ยกเลิกแล้วเอาออกจากที่ติ๊กก่อน"}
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

        {kind === "create" ? (
          <ul className="m-0 grid max-h-[min(52vh,460px)] list-none gap-0 overflow-auto rounded-xl border border-border text-sm">
            {items.map((x, i) => {
              const p = place[x.key];
              return (
                <li key={x.key} className={`grid min-w-0 gap-2.5 p-3 ${i > 0 ? "border-t border-border" : ""}`}>
                  <div className="min-w-0">
                    <b className="font-medium">{x.name}</b>{" "}
                    <small className="text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{x.mail}</small>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <Field label="แผนก" required error={tried && !p.departmentId ? "เลือกแผนก" : undefined}>
                      <Select aria-label="แผนก" value={p.departmentId} onChange={(e) => setOne(x.key, { departmentId: e.target.value })}>
                        <option value="">— เลือกแผนก —</option>
                        {departments.map((d) => <option key={d.id} value={String(d.id)}>{d.name}</option>)}
                      </Select>
                    </Field>
                    <Field label="ตำแหน่งงาน" required error={tried && !p.jobTitle ? "เลือกตำแหน่งงาน" : undefined}>
                      <Combobox value={p.jobTitle} onChange={(v) => setOne(x.key, { jobTitle: v })} options={jobTitles} allowCreate={false} placeholder="เลือกตำแหน่งงาน" />
                    </Field>
                  </div>
                  {n > 1 && (
                    <button type="button" className="min-h-[44px] justify-self-start text-[13px] text-primary underline-offset-2 hover:underline disabled:text-muted-foreground disabled:no-underline"
                      disabled={!p.departmentId && !p.jobTitle} onClick={() => copyToAll(x.key)}>
                      ใช้แผนกและตำแหน่งนี้กับทุกคน
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <ul className="m-0 grid max-h-[190px] list-none gap-1.5 overflow-auto rounded-xl border border-border p-3 text-sm">
            {items.map((x) => (
              <li key={x.key} className="min-w-0">
                <b className="font-medium">{x.name}</b>{" "}
                <small className="text-[13px] text-muted-foreground [overflow-wrap:anywhere]">
                  {x.mail}{x.assetCount > 0 ? ` · ถืออุปกรณ์ ${x.assetCount} ชิ้น` : ""}
                </small>
              </li>
            ))}
          </ul>
        )}

        {kind === "create" && tried && missing > 0 && (
          <p className="m-0 text-sm text-destructive" role="alert">ยังเลือกไม่ครบ {missing} คน</p>
        )}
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
            onClick={submit}
          >
            {kind === "create" ? (n === 1 ? "สร้างโปรไฟล์" : `สร้างโปรไฟล์ ${n} คน`) : kind === "off" ? `ปิดใช้งาน ${n} คน` : `ลบ ${n} คน`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
