"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowRightLeft, Undo2, PackageCheck, AlertTriangle, RotateCcw, Plus, MoreHorizontal, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { EmployeeCombobox, type Emp } from "./employee-combobox";
import { OpenRepairDialog } from "@/components/repairs/open-repair-dialog";
import { issueAsset, returnAsset, returnFromRepair, markAssetLost } from "@/lib/actions/assets";

type Dept = { id: number; name: string };

export function AssetActions({
  assetId,
  assetIdStr,
  assetLabel,
  status,
  hasUser = false,
  departments,
  revalidatePaths,
  receiverNames = [],
  compact = false,
}: {
  assetId: number;
  /** Asset.assetId (รหัสที่คนอ่าน) — ใช้แสดงในฟอร์มส่งซ่อม/เคลม */
  assetIdStr?: string;
  assetLabel?: string;
  status: string;
  /** อุปกรณ์ยังมีผู้ใช้งานอยู่ (assignedTo != null) — ใช้ล็อกปุ่ม "เบิกใหม่" จนกว่าจะคืน */
  hasUser?: boolean;
  departments: Dept[];
  revalidatePaths: string[];
  /** รายชื่อสำหรับช่อง "ผู้รับคืน" ตอนรับกลับจากซ่อม (ไม่ส่ง = พิมพ์เองได้อยู่ดี) */
  receiverNames?: string[];
  /**
   * โหมดกระชับ: แสดงปุ่มหลักตัวเดียว ที่เหลือยุบเข้าเมนู "…"
   *
   * ต้องมีจริง ๆ ไม่ใช่แค่ของแต่ง — ปุ่มครบชุด (คืน · โอนให้คนอื่น · สูญหาย · ส่งซ่อม/เคลม) กว้าง
   * ~300px อยู่ใน track สุดท้ายของ grid ในมุมมองแถว ซึ่งกว้างไม่พอ ปุ่มจึงล้นออกนอกขอบขวาแล้วโดน
   * `overflow-x-hidden` ที่ (main)/layout.tsx ตัดทิ้ง — วัดจริงบน prod: ล้น 84-235px ทุกหน้าอุปกรณ์
   * ตั้งแต่จอ 1280 ถึง 1920 และไม่มีแถบเลื่อนให้เลื่อนไปกดด้วย (hidden ไม่ใช่ auto)
   */
  compact?: boolean;
}) {
  const [open, setOpen] = useState<null | "issue" | "return" | "receive" | "lost">(null);
  const [repairOpen, setRepairOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  // issue form state
  const [emp, setEmp] = useState<Emp | null>(null);
  const [deptId, setDeptId] = useState("");
  const [location, setLocation] = useState("");
  const [documentNo, setDocumentNo] = useState("");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  // รับกลับจากซ่อม — ฟิลด์ชุดเดียวกับปุ่ม "รับคืน" ที่หน้า /repairs (ผลซ่อม/ค่าซ่อม/ผู้รับคืน/วันที่)
  const [resolution, setResolution] = useState("");
  const [finalCost, setFinalCost] = useState("");
  const [receivedBy, setReceivedBy] = useState("");

  function reset() {
    setEmp(null); setDeptId(""); setLocation(""); setDocumentNo(""); setDate(""); setNote("");
    setResolution(""); setFinalCost(""); setReceivedBy("");
  }

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, successMsg: string) {
    startTransition(async () => {
      const res = await fn();
      if (res.ok) { toast.success(successMsg); setOpen(null); reset(); }
      else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  const receiverListId = `receivers-asset-${assetId}`;

  // อิง "มีผู้ถือครองจริงไหม" ไม่ใช่ status ล้วน — กันเคสข้อมูล import ที่ spare แต่มี assignedTo
  // (Business Rule 2: spare/retired/lost ต้องไม่มีเจ้าของ) เพื่อไม่ให้ขึ้น "เบิก" ทั้งที่มีคนใช้อยู่
  const inStock = status === "spare" && !hasUser; // ว่างจริงในคลัง → เบิกได้
  const inUse = status === "active" || (status === "spare" && hasUser); // มีคนถือครอง → คืน/โอน

  // แหล่งเดียวของ "อุปกรณ์สถานะนี้ทำอะไรได้บ้าง" — โหมดเต็มกับโหมดกระชับ render จากลิสต์นี้ทั้งคู่
  // เดิมเขียนปุ่มซ้ำสองที่ไม่ได้ พอเพิ่ม action ใหม่จะหลุดไปที่ใดที่หนึ่งเสมอ
  type Act = {
    key: string;
    label: string;
    icon: LucideIcon;
    run: () => void;
    variant: "primary" | "outline" | "ghost";
    /** ปุ่มหลัก — โหมดกระชับแสดงตัวนี้เป็นปุ่มจริง ที่เหลือเข้าเมนู "…" */
    lead?: boolean;
    danger?: boolean;
    /** ปุ่มรอง — ตัวอักษรจางลงเพื่อไม่แย่งสายตาปุ่มหลัก (โหมดเต็มเท่านั้น) */
    muted?: boolean;
    title?: string;
  };
  const acts: Act[] = [];
  if (inStock) {
    acts.push({ key: "issue", label: "เบิก", icon: ArrowRightLeft, run: () => setOpen("issue"), variant: "primary", lead: true });
    acts.push({ key: "lost", label: "สูญหาย", icon: AlertTriangle, run: () => setOpen("lost"), variant: "ghost", danger: true });
  }
  if (inUse) {
    acts.push({ key: "return", label: "คืน", icon: Undo2, run: () => setOpen("return"), variant: "outline", lead: true });
    acts.push({
      key: "transfer", label: "โอนให้คนอื่น", icon: ArrowRightLeft, run: () => setOpen("issue"), variant: "outline",
      title: "ย้ายอุปกรณ์ไปให้ผู้ใช้คนใหม่ในคลิกเดียว (ไม่ต้องคืนก่อน)",
    });
    // ใช้ dialog ตัวเดียวกับหน้า /repairs — เดิมที่นี่มีฟอร์มย่อของตัวเอง ที่ไม่เก็บเลขอ้างอิงเคลม/
    // ผลเคลม/S-N ที่ได้เปลี่ยนมา และไม่บังคับกรอกอาการ ทำให้ใบเคลมที่เปิดจากหน้ารายการตามเรื่องต่อไม่ได้
    acts.push({ key: "repair", label: "ส่งซ่อม/เคลม", icon: Plus, run: () => setRepairOpen(true), variant: "ghost", muted: true });
    acts.push({ key: "lost", label: "สูญหาย", icon: AlertTriangle, run: () => setOpen("lost"), variant: "ghost", danger: true });
  }
  if (status === "repair") {
    acts.push({ key: "receive", label: "รับกลับ", icon: PackageCheck, run: () => setOpen("receive"), variant: "outline", lead: true });
  }
  if (status === "lost" || status === "retired") {
    acts.push({ key: "reissue", label: "เบิกใหม่", icon: RotateCcw, run: () => setOpen("issue"), variant: "outline", lead: true, title: "นำกลับมาใช้ + จ่ายให้ผู้ใช้" });
  }

  const lead = compact ? acts.find((a) => a.lead) ?? acts[0] : null;
  const rest = compact ? acts.filter((a) => a !== lead) : acts;
  const assetName = assetIdStr ?? assetLabel ?? String(assetId);

  return (
    <>
      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
        {compact && lead && (
          <Button variant={lead.variant} size="sm" className="gap-1 text-xs" onClick={lead.run} title={lead.title}>
            <lead.icon className="h-3.5 w-3.5" aria-hidden="true" /> {lead.label}
          </Button>
        )}
        {compact
          ? rest.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 shrink-0 p-0 text-muted-foreground"
                  aria-label={`การจัดการอื่นของอุปกรณ์ ${assetName}`}
                  title={`การจัดการอื่นของอุปกรณ์ ${assetName}`}
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {rest.map((a) => (
                  <DropdownMenuItem
                    key={a.key}
                    onSelect={a.run}
                    className={a.danger ? "text-muted-foreground focus:text-destructive" : undefined}
                  >
                    <a.icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {a.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )
          : acts.map((a) => (
            <Button
              key={a.key}
              variant={a.variant}
              size="sm"
              className={
                a.danger ? "gap-1 text-xs text-muted-foreground hover:text-destructive"
                  : a.muted ? "gap-1 text-xs text-muted-foreground"
                    : "gap-1 text-xs"
              }
              onClick={a.run}
              title={a.title}
            >
              <a.icon className="h-3.5 w-3.5" aria-hidden="true" /> {a.label}
            </Button>
          ))}
      </div>

      {/* render เฉพาะแถวที่มี action ส่งซ่อมจริง — หน้ารายการมีเป็นร้อยแถว ไม่ต้องแบก dialog ที่กดไม่ได้ */}
      {acts.some((a) => a.key === "repair") && (
        <OpenRepairDialog
          prefillAsset={{ id: assetId, assetId: assetIdStr ?? String(assetId), label: assetLabel ?? "" }}
          hideTrigger
          open={repairOpen}
          onOpenChange={setRepairOpen}
        />
      )}

      {/* เบิก */}
      <Dialog open={open === "issue"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{hasUser ? "โอนอุปกรณ์ให้ผู้ใช้คนใหม่" : "เบิกอุปกรณ์"}</DialogTitle>
            <DialogDescription>{hasUser ? "ย้ายผู้ถือครองไปยังพนักงานคนใหม่ทันที (ไม่ต้องคืนเข้าคลังก่อน) — ระบบบันทึกประวัติจากคนเดิม→คนใหม่ให้อัตโนมัติ" : "จ่ายอุปกรณ์ให้พนักงาน/แผนก และบันทึกประวัติการเบิก"}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <Field label="ผู้เบิก">
              <EmployeeCombobox value={emp} onChange={setEmp} />
            </Field>
            <Field label="แผนก">
              <Select value={deptId} onChange={(e) => setDeptId(e.target.value)}>
                <option value="">— เลือกแผนก —</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="สถานที่">
                <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="เช่น 115/3" />
              </Field>
              <Field label="วันที่เบิก">
                <DatePicker value={date} onChange={setDate} />
              </Field>
            </div>
            <Field label="เลขที่เอกสาร">
              <Input value={documentNo} onChange={(e) => setDocumentNo(e.target.value)} placeholder="เช่น IT-2568-001" />
            </Field>
            <Field label="หมายเหตุ">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(null)} disabled={pending}>ยกเลิก</Button>
            <Button
              variant="primary"
              loading={pending}
              onClick={() => run(() => issueAsset({
                assetId,
                toEmployeeId: emp?.id ?? null,
                recipientName: emp && emp.id == null ? emp.fullName : null,
                toDepartmentId: deptId ? Number(deptId) : null,
                toLocation: location || null,
                documentNo: documentNo || null,
                movementDate: date || null,
                note: note || null,
                revalidatePaths,
              }), hasUser ? "โอนอุปกรณ์เรียบร้อย" : "เบิกอุปกรณ์เรียบร้อย")}
            >
              {hasUser ? "ยืนยันโอน" : "ยืนยันเบิก"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* คืน */}
      <Dialog open={open === "return"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>คืนอุปกรณ์เข้าคลัง</DialogTitle>
            <DialogDescription>คืนอุปกรณ์กลับเข้าคลัง สถานะจะเปลี่ยนเป็น “สำรอง”</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <Field label="คืนไปที่">
              <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="คลัง IT" />
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="วันที่คืน">
                <DatePicker value={date} onChange={setDate} />
              </Field>
              <Field label="เลขที่เอกสาร">
                <Input value={documentNo} onChange={(e) => setDocumentNo(e.target.value)} />
              </Field>
            </div>
            <Field label="หมายเหตุ">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(null)} disabled={pending}>ยกเลิก</Button>
            <Button
              variant="primary"
              loading={pending}
              onClick={() => run(() => returnAsset({
                assetId,
                toLocation: location || null,
                documentNo: documentNo || null,
                movementDate: date || null,
                note: note || null,
                revalidatePaths,
              }), "คืนอุปกรณ์เรียบร้อย")}
            >
              ยืนยันคืน
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* รับกลับจากซ่อม — ฟิลด์ต้องเท่ากับปุ่ม "รับคืน" ที่หน้า /repairs ไม่งั้นใบซ่อมที่ปิดจากทางนี้
          จะไม่มีค่าซ่อมจริง/ผลการซ่อม/ผู้รับคืน แล้วรายงานค่าซ่อมนับขาดไปเงียบ ๆ */}
      <Dialog open={open === "receive"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>รับกลับจากซ่อม</DialogTitle>
            <DialogDescription>ปิดใบซ่อมที่ค้างอยู่และคืนอุปกรณ์เข้าคลัง</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="วันที่รับคืนจริง"><DatePicker value={date} onChange={setDate} /></Field>
              <Field label="ผู้รับคืน">
                <Input list={receiverListId} value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} placeholder="เลือกหรือพิมพ์ชื่อ" />
                <datalist id={receiverListId}>
                  {receiverNames.map((n) => <option key={n} value={n} />)}
                </datalist>
              </Field>
            </div>
            <Field label="ค่าซ่อมจริง" hint="เว้นไว้ = ใช้ค่าประมาณเดิมในใบซ่อม">
              <Input type="number" value={finalCost} onChange={(e) => setFinalCost(e.target.value)} />
            </Field>
            <Field label="ผลการซ่อม">
              <Textarea value={resolution} onChange={(e) => setResolution(e.target.value)} />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(null)} disabled={pending}>ยกเลิก</Button>
            <Button
              variant="primary"
              loading={pending}
              onClick={() => run(() => returnFromRepair({
                assetId,
                resolution: resolution || null,
                cost: finalCost ? Number(finalCost) : null,
                receivedBy: receivedBy || null,
                returnedDate: date || null,
                revalidatePaths,
              }), "รับกลับจากซ่อมแล้ว")}
            >
              ยืนยันรับกลับ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* แจ้งสูญหาย */}
      <Dialog open={open === "lost"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive"><AlertTriangle className="h-4 w-4" /> แจ้งอุปกรณ์สูญหาย</DialogTitle>
            <DialogDescription>อุปกรณ์จะเปลี่ยนเป็นสถานะ “สูญหาย” และบันทึกในรายงานชำรุด/สูญหาย</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <Field label="วันที่สูญหาย">
              <DatePicker value={date} onChange={setDate} />
            </Field>
            <Field label="รายละเอียด / สาเหตุ">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น พนักงานทำหาย, หายระหว่างขนย้าย" />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="destructive" loading={pending}
              onClick={() => run(() => markAssetLost({ assetId, movementDate: date || null, note: note || null, revalidatePaths }), "บันทึกอุปกรณ์สูญหายแล้ว")}>
              ยืนยันสูญหาย
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
