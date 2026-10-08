"use client";

import { useRef, useState, useTransition, useMemo, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Pencil, ArrowDownToLine, ArrowUpFromLine, Undo2, SlidersHorizontal, Trash2, EyeOff, MoreVertical, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { Textarea } from "@/components/ui/textarea";
import { buildIssuePayload, emptyIssueExtras } from "@/components/procurement/issue-asset-extras";
import { IssueStockForm, EMPTY_ISSUE_FORM, validateIssueForm, type IssueFormValue } from "./issue-stock-form";
import { ReceiveStockDialog } from "./receive-stock-dialog";
import { ReturnStockDialog } from "./return-stock-dialog";
import { EditStockItem, type EditStockItemData } from "./edit-stock-item";
import { adjustStock, issueStockToCustomer, issueStockToInternal, deactivateStockItem, deleteStockItemPermanently } from "@/lib/actions/stock";

type Dept = { id: number; name: string };
type SiteOpt = { id: number; code: string; name: string };

export function StockRowActions({
  stockItemId,
  unit,
  onHand,
  departments,
  canConvertToAsset = false,
  employees = [],
  sites = [],
  vendorNames = [],
  itemName,
  /** วันหมดประกันล่าสุดที่รับเข้า (yyyy-mm-dd) — เติมค่าเริ่มต้นให้ช่อง "วันหมดประกัน" ตอนเบิกแปลงเป็น Asset
   *  แก้ไขในฟอร์มได้ตามปกติ ไม่ใช่ read-only (docs/superpowers/specs/2026-08-31-stock-warranty-tracking-design.md) */
  warrantyEnd = null,
  variant = "compact",
  extraMenuItems,
  edit,
}: {
  stockItemId: number;
  unit: string;
  onHand: number;
  departments: Dept[];
  canConvertToAsset?: boolean;
  employees?: { id: number; fullName: string; department: string | null }[];
  sites?: SiteOpt[];
  vendorNames?: string[];
  /** ชื่อรายการ — ใส่เมื่ออยากให้มีเมนู "ลบ" (ต้องเอ่ยชื่อในกล่องยืนยัน ไม่งั้นผู้ใช้ไม่รู้ว่ากำลังลบแถวไหน) */
  itemName?: string;
  warrantyEnd?: string | null;
  /** compact = แถวปุ่มเล็กในตาราง/แถบล่างมือถือ (ของเดิม) · grid = การ์ดปุ่มใหญ่ 2x2 สำหรับ "การจัดการด่วน" หน้ารายละเอียด */
  /** nx / nx-head = ปุ่มของธีม nx (หน้าคลังแบบ C): แถวรายการ / หัวหน้าบัตรของรายการ — คืนของและปรับยอดอยู่ในเมนู */
  variant?: "compact" | "grid" | "nx" | "nx-head";
  /** ข้อมูลของหน้าต่างแก้ไข — ส่งมาแล้วเมนูของ variant nx จะมี "แก้ไข" และหน้าต่างถูกวาดนอกเมนู (เป็นข้อมูลล้วน ส่งจาก server component ได้) */
  edit?: EditStockItemData;
  /**
   * รายการเมนูเพิ่มเติม (เช่นปุ่ม "แก้ไข") ที่อยากรวมเข้าเมนู "⋮ เพิ่มเติม" เดียวกัน — ใช้ในตาราง /stock
   * ที่เดิมปุ่ม "แก้ไข" แยกอยู่นอกกลุ่มเป็นไอคอนที่ 6 ท้ายแถว ทำให้แถวปุ่มยาวและแยกไอคอนยากขึ้นไปอีก
   * (ผู้ใช้แจ้งว่าปุ่มท้ายแถวเยอะเกินไปจนสับสน โดยเฉพาะ "รับเข้า"/"คืนของ" ที่หน้าตาคล้ายกัน)
   */
  extraMenuItems?: ReactNode;
}) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [open, setOpen] = useState<null | "receive" | "return" | "issue" | "adjust">(null);
  const [editOpen, setEditOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [newOnHand, setNewOnHand] = useState("");
  const [note, setNote] = useState("");
  // ฟอร์มเบิก (ใช้ร่วมกับ procurement) — เติมวันหมดประกันล่าสุดที่รับเข้าให้ตั้งแต่แรก แทนช่องว่างเปล่าเดิม
  const emptyIssueForm = useMemo<IssueFormValue>(
    () => ({ ...EMPTY_ISSUE_FORM, extras: emptyIssueExtras("new", warrantyEnd ?? "") }),
    [warrantyEnd]
  );
  const [issueForm, setIssueForm] = useState<IssueFormValue>(emptyIssueForm);
  const [issueErrors, setIssueErrors] = useState<Record<string, string>>({});
  const issueSummaryRef = useRef<HTMLDivElement>(null);

  function reset() {
    setNewOnHand(""); setNote("");
    setIssueForm(emptyIssueForm); setIssueErrors({});
  }

  function run(fn: () => Promise<{ ok: boolean; error?: string; createdAssetId?: string }>, msg: string) {
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(res.createdAssetId ? `${msg} — Asset ID: ${res.createdAssetId}` : msg);
        setOpen(null); reset();
      }
      else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  const isDirtyIssue = open === "issue" && JSON.stringify(issueForm) !== JSON.stringify(emptyIssueForm);
  const guardCloseIssue = useUnsavedChangesGuard(isDirtyIssue, confirm);
  const isDirtyAdjust = open === "adjust" && (newOnHand !== String(onHand) || note !== "");
  const guardCloseAdjust = useUnsavedChangesGuard(isDirtyAdjust, confirm);

  function submitIssue(e: React.FormEvent) {
    e.preventDefault();
    const errs = validateIssueForm(issueForm);
    setIssueErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef: issueSummaryRef }); return; }
    if (issueForm.mode === "customer") {
      run(() => issueStockToCustomer({
        stockItemId, quantity: Number(issueForm.qty) || 1, recipientOrg: issueForm.recipientOrg,
        dataCategory: issueForm.dataCategory || null,
        employeeId: issueForm.emp?.id ?? null,
        departmentId: issueForm.deptId ? Number(issueForm.deptId) : null,
        approvedById: issueForm.approverEmp?.id ?? null,
        approverName: issueForm.approverEmp?.fullName ?? null,
        documentNo: issueForm.documentNo || null, note: issueForm.note || null,
      }), "บันทึกการส่งมอบให้ลูกค้าเรียบร้อย");
    } else {
      const p = buildIssuePayload(issueForm.extras);
      run(() => issueStockToInternal({
        stockItemId, employeeId: issueForm.emp!.id!,
        departmentId: issueForm.deptId ? Number(issueForm.deptId) : null,
        siteId: issueForm.siteId ? Number(issueForm.siteId) : null,
        approvedById: issueForm.approverEmp?.id ?? null,
        approverName: issueForm.approverEmp?.fullName ?? null,
        documentNo: issueForm.documentNo || null, note: issueForm.note || null,
        vendorName: p.vendorName, warrantyEnd: p.warrantyEnd, pieces: p.pieces,
        returnedOldAssetId: p.returnedOldAssetId,
        returnedOldDisposition: p.returnedOldDisposition,
      }), issueForm.extras.mode !== "new" && issueForm.extras.oldAsset
        ? `สร้าง Asset ใหม่ + ตั้งของเก่า ${issueForm.extras.oldAsset.assetId} เป็น${issueForm.extras.mode === "lost" ? "สูญหาย" : "ชำรุด"}`
        : "สร้าง Asset จากสต๊อกเรียบร้อย");
    }
  }

  function submitAdjust(e: React.FormEvent) {
    e.preventDefault();
    run(() => adjustStock({
      stockItemId, newOnHand: Number(newOnHand), note: note || null,
    }), "ปรับยอดเรียบร้อย");
  }

  async function onDeactivate() {
    const ok = await confirm({
      title: `ปิดใช้งาน “${itemName}”?`,
      description: "รายการจะหายไปจากคลัง แต่ประวัติการเบิก/รับเข้าทั้งหมดยังอยู่ครบ และเปิดใช้งานกลับมาได้ภายหลัง",
      confirmLabel: "ปิดใช้งาน", tone: "default",
    });
    if (!ok) return;
    startTransition(async () => {
      const res = await deactivateStockItem(stockItemId);
      if (res.ok) { toast.success("ปิดใช้งานรายการแล้ว"); router.refresh(); }
      else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  async function onDeleteForever() {
    // 2 ชั้น: ชั้นแรกบอกผลกระทบ (ประวัติหายด้วยเพราะ StockTransaction cascade) ชั้นสองกันมือลั่น
    if (!(await confirm({
      title: `ลบ “${itemName}” ถาวร?`,
      description: "จะลบประวัติการเบิกจ่าย/รับเข้าของรายการนี้ทั้งหมดไปด้วย ย้อนกลับไม่ได้ — ถ้าแค่อยากซ่อนออกจากคลัง ให้ใช้ “ปิดใช้งาน” แทน",
      confirmLabel: "เข้าใจแล้ว ลบต่อ",
    }))) return;
    if (!(await confirm({
      title: "ยืนยันอีกครั้ง",
      description: `ลบรายการและประวัติทั้งหมดของ “${itemName}” อย่างถาวร`,
      confirmLabel: "ลบถาวร",
    }))) return;
    startTransition(async () => {
      const res = await deleteStockItemPermanently(stockItemId);
      if (res.ok) { toast.success("ลบรายการถาวรแล้ว"); router.refresh(); }
      else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  const moreMenu = (itemName || extraMenuItems) && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {variant === "grid" ? (
          <button type="button" className="flex flex-col items-start gap-0.5 rounded-xl border border-border bg-foreground/[0.03] p-3 text-left transition-colors hover:bg-foreground/[0.06]">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><MoreHorizontal className="h-4 w-4" aria-hidden="true" /> เพิ่มเติม</span>
            <span className="text-2xs text-muted-foreground">ปิดใช้งาน/ลบ</span>
          </button>
        ) : (
          <Button variant="ghost" size="icon" aria-label={itemName ? `เพิ่มเติม ${itemName}` : "เพิ่มเติม"} className="h-11 w-11 sm:h-8 sm:w-8" title="เพิ่มเติม">
            <MoreVertical className="h-3.5 w-3.5" />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {extraMenuItems}
        {itemName && (
          <>
            <DropdownMenuItem onSelect={() => { void onDeactivate(); }}>
              <EyeOff className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" /> ปิดใช้งาน
            </DropdownMenuItem>
            <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => { void onDeleteForever(); }}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> ลบถาวร
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div onClick={(e) => e.stopPropagation()}>
      {variant === "nx" || variant === "nx-head" ? (
        <div className={variant === "nx-head" ? "nxsk-acts" : "nxsk-rowacts"}>
          <button type="button" className={variant === "nx-head" ? "nxsk-btn solid" : "nxsk-btn sm"} disabled={onHand <= 0}
            title={onHand <= 0 ? "ของหมด จ่ายออกไม่ได้" : undefined} aria-label={itemName ? `จ่ายออก ${itemName}` : "จ่ายออก"}
            onClick={() => { setIssueForm(emptyIssueForm); setOpen("issue"); }}>
            <ArrowUp aria-hidden="true" />{variant === "nx-head" ? "จ่ายออก" : "จ่าย"}
          </button>
          <button type="button" className={variant === "nx-head" ? "nxsk-btn" : "nxsk-btn sm"} aria-label={itemName ? `รับเข้า ${itemName}` : "รับเข้า"} onClick={() => setOpen("receive")}>
            <ArrowDown aria-hidden="true" />{variant === "nx-head" ? "รับเข้า" : "รับ"}
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="nxsk-btn ic" aria-label={itemName ? `เพิ่มเติม ${itemName}` : "เพิ่มเติม"}><MoreHorizontal aria-hidden="true" /></button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setOpen("return")}>
                <Undo2 className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" /> คืนของเข้าคลัง
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => { setNewOnHand(String(onHand)); setOpen("adjust"); }}>
                <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" /> ปรับยอดให้ตรงของจริง
              </DropdownMenuItem>
              {edit && (
                <DropdownMenuItem onSelect={() => setEditOpen(true)}>
                  <Pencil className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" /> แก้ไข
                </DropdownMenuItem>
              )}
              {extraMenuItems}
              {itemName && (
                <>
                  <DropdownMenuItem onSelect={() => { void onDeactivate(); }}>
                    <EyeOff className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" /> เลิกใช้รายการนี้
                  </DropdownMenuItem>
                  <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => { void onDeleteForever(); }}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> ลบถาวร
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : variant === "grid" ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => { setIssueForm(emptyIssueForm); setOpen("issue"); }}
            className="flex flex-col items-start gap-0.5 rounded-xl bg-gradient-to-br from-primary to-violet p-3 text-left text-primary-foreground shadow-sm">
            <span className="flex items-center gap-1.5 text-sm font-semibold"><ArrowUpFromLine className="h-4 w-4" aria-hidden="true" /> เบิก</span>
            <span className="text-2xs opacity-85">จ่ายออกจากคลัง</span>
          </button>
          <button type="button" onClick={() => setOpen("receive")}
            className="flex flex-col items-start gap-0.5 rounded-xl border border-primary/30 bg-primary/[0.1] p-3 text-left text-primary">
            <span className="flex items-center gap-1.5 text-sm font-semibold"><ArrowDownToLine className="h-4 w-4" aria-hidden="true" /> รับเข้า</span>
            <span className="text-2xs opacity-80">รับของเข้าคลัง</span>
          </button>
          <button type="button" onClick={() => setOpen("return")}
            className="flex flex-col items-start gap-0.5 rounded-xl border border-border bg-foreground/[0.03] p-3 text-left transition-colors hover:bg-foreground/[0.06]">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><Undo2 className="h-4 w-4" aria-hidden="true" /> คืนของ</span>
            <span className="text-2xs text-muted-foreground">คืนของเข้าคลัง</span>
          </button>
          <button type="button" onClick={() => { setNewOnHand(String(onHand)); setOpen("adjust"); }}
            className="flex flex-col items-start gap-0.5 rounded-xl border border-border bg-foreground/[0.03] p-3 text-left transition-colors hover:bg-foreground/[0.06]">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><SlidersHorizontal className="h-4 w-4" aria-hidden="true" /> ปรับยอด</span>
            <span className="text-2xs text-muted-foreground">หลังตรวจนับ</span>
          </button>
          {moreMenu}
        </div>
      ) : (
        <div className="flex items-center justify-end gap-1.5">
          <Button variant="primary" size="sm" className="gap-1 text-xs" onClick={() => { setIssueForm(emptyIssueForm); setOpen("issue"); }}>
            <ArrowUpFromLine className="h-3.5 w-3.5" /> เบิก
          </Button>
          {/* รับเข้า/คืนของ เดิมเป็นไอคอนล้วน (ลูกศรลง vs ลูกศรย้อน) วางติดกันแยกยากด้วยสายตาไวๆ —
              ผิดพลาดตรงนี้แปลว่ายอดสต็อกเพี้ยนจริง (คนละทิศทางเข้า-ออก) จึงใส่ข้อความกำกับสั้นๆ
              ต่างจากปุ่มอื่นที่เป็นไอคอนเดี่ยวไม่ค่อยสับสน (ปรับยอด/เพิ่มเติม) ที่ยังปล่อยเป็นไอคอนล้วนได้ */}
          <Button variant="outline" size="sm" className="gap-1 text-xs" title="รับของเข้าคลัง" onClick={() => setOpen("receive")}>
            <ArrowDownToLine className="h-3.5 w-3.5" /> รับเข้า
          </Button>
          <Button variant="ghost" size="sm" className="gap-1 text-xs" title="คืนของเข้าคลัง" onClick={() => setOpen("return")}>
            <Undo2 className="h-3.5 w-3.5" /> คืนของ
          </Button>
          <Button variant="ghost" size="icon" aria-label="ปรับยอด" className="h-11 w-11 sm:h-8 sm:w-8" title="ปรับยอด" onClick={() => { setNewOnHand(String(onHand)); setOpen("adjust"); }}>
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </Button>
          {moreMenu}
        </div>
      )}
      {edit && <EditStockItem {...edit} open={editOpen} onOpenChange={setEditOpen} />}
      {confirmDialog}

      {/* เบิก */}
      <Dialog open={open === "issue"} onOpenChange={(o) => { if (!pending) guardCloseIssue(o, (v) => setOpen(v ? "issue" : null)); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>เบิกของออกจากคลัง</DialogTitle>
            <DialogDescription>คงเหลือ {onHand} {unit}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitIssue} className="contents">
            <FormErrorSummary ref={issueSummaryRef} errors={issueErrors} />
            <IssueStockForm value={issueForm} onChange={setIssueForm} departments={departments} sites={sites}
              vendorNames={vendorNames} onHand={onHand} unit={unit} canConvertToAsset={canConvertToAsset} errors={issueErrors} />

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardCloseIssue(false, (v) => setOpen(v ? "issue" : null))} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>
                {issueForm.mode === "customer" ? "ยืนยันส่งมอบ" : "ยืนยันเบิก + สร้าง Asset"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* รับเข้า */}
      <ReceiveStockDialog
        open={open === "receive"}
        onOpenChange={(o) => setOpen(o ? "receive" : null)}
        stockItemId={stockItemId} unit={unit} onHand={onHand} vendorNames={vendorNames}
      />

      {/* คืนของ */}
      <ReturnStockDialog
        open={open === "return"}
        onOpenChange={(o) => setOpen(o ? "return" : null)}
        stockItemId={stockItemId} unit={unit} onHand={onHand}
      />

      {/* ปรับยอด */}
      <Dialog open={open === "adjust"} onOpenChange={(o) => { if (!pending) guardCloseAdjust(o, (v) => setOpen(v ? "adjust" : null)); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>ปรับยอดคงเหลือ</DialogTitle>
            <DialogDescription>ตั้งค่ายอดคงเหลือใหม่ (เช่น หลังตรวจนับสต๊อก)</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitAdjust} className="contents">
            <div className="grid gap-3">
              <Field label={`ยอดคงเหลือใหม่ (${unit})`}>
                <Input type="number" min={0} value={newOnHand} onChange={(e) => setNewOnHand(e.target.value)} />
              </Field>
              <Field label="เหตุผล">
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardCloseAdjust(false, (v) => setOpen(v ? "adjust" : null))} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>
                ยืนยันปรับยอด
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
