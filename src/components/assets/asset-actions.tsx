"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowRightLeft, Undo2, PackageCheck, AlertTriangle, RotateCcw, Plus, MoreHorizontal, Paperclip, LogOut, Pencil, Trash2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { FormPanel } from "@/components/ui/form-panel";
import { focusFirstError } from "@/lib/focus-first-error";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { EmployeeCombobox, type Emp } from "./employee-combobox";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { planAssetActions, type AssetActionKey } from "./asset-action-rules";
import { OpenRepairDialog } from "@/components/repairs/open-repair-dialog";
import { TransferOutDialog } from "./transfer-out-dialog";
import { issueAsset, returnAsset, returnFromRepair, markAssetLost, retireAsset } from "@/lib/actions/assets";
import { uploadAssetAttachment } from "@/lib/actions/media";
import { listAssetLocations, listRepairReceiverNames } from "@/lib/actions/lookups";
import { WIPE_METHOD_LABEL } from "@/lib/wipe-method";
import { REPAIR_OUTCOME_LABEL, REPAIR_OUTCOME_OPTIONS } from "@/lib/repair-outcome";
import { CLAIM_OUTCOME_LABEL, CLAIM_OUTCOME_OPTIONS } from "@/lib/claim-outcome";
import type { WipeMethod, RepairOutcome, ClaimOutcome, RepairType } from "@prisma/client";
import { NX_DLG } from "@/styles/nx-fonts";

const WIPE_METHOD_OPTIONS: WipeMethod[] = ["clear", "purge", "destroy"];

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
  locations = [],
  compact = false,
  nx = false,
  needsDisposal = false,
  openRepair = null,
  autoRepair = false,
  onEdit,
  onDelete,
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
  /** สถานที่ที่เคยกรอกไว้จริงในสาขาเดียวกับเครื่องนี้ — ใช้ทำ Combobox ในช่อง "สถานที่"/"คืนไปที่" (ไม่ส่ง = พิมพ์เองได้อยู่ดี) */
  locations?: string[];
  /** เป็นคอมพิวเตอร์ (มี computerSpecs) — บังคับกรอกฟอร์ม disposal ก่อนแจ้งชำรุด เหมือนหน้า /defects */
  needsDisposal?: boolean;
  /** ใบซ่อมทั้งเครื่องที่เปิดค้างอยู่ (ถ้ามี) — ไดอะล็อก "รับกลับจากซ่อม" ต้องรู้ว่าเป็นใบเคลมไหม
   *  เพื่อถามผลเคลมด้วย ไม่งั้น closeRepair จะปฏิเสธและกลายเป็นทางตันที่ไม่มีช่องให้กรอก */
  openRepair?: { ticketNo: string; type: RepairType } | null;
  /** เปิดหน้าต่างส่งซ่อมทันทีเมื่อโหลดหน้า (ลิงก์ "เปิดใบซ่อม" จากผังอาคาร ?repair=1) — ไม่เปิดถ้าเครื่องมีใบซ่อมค้างหรือสถานะส่งซ่อมไม่ได้ */
  autoRepair?: boolean;
  /**
   * โหมดกระชับ: แสดงปุ่มหลักตัวเดียว ที่เหลือยุบเข้าเมนู "…"
   *
   * ต้องมีจริง ๆ ไม่ใช่แค่ของแต่ง — ปุ่มครบชุด (คืน · โอนให้คนอื่น · สูญหาย · ส่งซ่อม/เคลม) กว้าง
   * ~300px อยู่ใน track สุดท้ายของ grid ในมุมมองแถว ซึ่งกว้างไม่พอ ปุ่มจึงล้นออกนอกขอบขวาแล้วโดน
   * `overflow-x-hidden` ที่ (main)/layout.tsx ตัดทิ้ง — วัดจริงบน prod: ล้น 84-235px ทุกหน้าอุปกรณ์
   * ตั้งแต่จอ 1280 ถึง 1920 และไม่มีแถบเลื่อนให้เลื่อนไปกดด้วย (hidden ไม่ใช่ auto)
   *
   * `"mobile"` = กระชับเฉพาะจอ <640px แล้วกลับเป็นปุ่มครบชุดที่ `sm:` ขึ้นไป — ใช้ที่หน้า
   * รายละเอียดอุปกรณ์ ซึ่งจอกว้างมีที่พอสำหรับปุ่มครบชุด แต่จอมือถือไม่มี (ดูคอมเมนต์ที่
   * `assets/item/[assetId]/page.tsx`)
   */
  compact?: boolean | "mobile";
  /**
   * ปุ่มหน้าตาธีม nx (คลาส `nxas-*` ใน nx-assets.css) — ใช้ในหน้ารายการทะเบียนอุปกรณ์ที่ย้ายเข้าธีมแล้ว
   * เปลี่ยนเฉพาะหน้าตาของปุ่ม ไดอะล็อกและกติกาว่าสถานะไหนทำอะไรได้ยังเป็นชุดเดียวกัน
   */
  nx?: boolean;
  /**
   * รายการ "แก้ไข" / "ลบ" ท้ายเมนู "…" (โหมดกระชับ) — ผู้ใช้ขอ 2569-10-17 ให้ทำจากหน้ารายการได้เลย
   * ไม่ส่งมา = ไม่มีรายการนั้น (เช่นไม่มีสิทธิ์ asset:delete) · ตัวเรียกเป็นคนทำงานจริงเอง
   */
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const [open, setOpen] = useState<null | "issue" | "return" | "receive" | "lost" | "retire">(null);
  const [repairOpen, setRepairOpen] = useState(false);
  const [transferOutOpen, setTransferOutOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  // issue form state
  const [emp, setEmp] = useState<Emp | null>(null);
  const [deptId, setDeptId] = useState("");
  // เลือกผู้เบิกแล้วดึงแผนกมาเติมให้อัตโนมัติ (ผู้ใช้แจ้ง 2569-09-03 ว่าช่องนี้ไม่เคยตามชื่อที่เลือกเลย)
  function pickEmp(e: Emp | null) {
    setEmp(e);
    const dept = e?.department ? departments.find((d) => d.name === e.department) : undefined;
    if (dept) setDeptId(String(dept.id));
  }
  const [location, setLocation] = useState("");
  // หน้ารายการ (ตาราง/การ์ด) ไม่ได้ส่งรายชื่อสถานที่ลงมา — ดึงเองครั้งแรกที่เปิดหน้าต่างเบิก/คืน
  // (ไม่ดึงตอน render เพราะหน้ารายการมี AssetActions เป็นร้อยแถว)
  const [fetchedLocations, setFetchedLocations] = useState<string[] | null>(null);
  const needLocations = (open === "issue" || open === "return") && locations.length === 0 && fetchedLocations === null;
  useEffect(() => {
    if (!needLocations) return;
    let alive = true;
    listAssetLocations(assetId).then((l) => { if (alive) setFetchedLocations(l); }).catch(() => { if (alive) setFetchedLocations([]); });
    return () => { alive = false; };
  }, [needLocations, assetId]);
  const locationOptions = locations.length > 0 ? locations : (fetchedLocations ?? []);
  // เหมือนกันกับรายชื่อ "ผู้รับคืน" ของหน้าต่างรับกลับจากซ่อม
  const [fetchedReceivers, setFetchedReceivers] = useState<string[] | null>(null);
  const needReceivers = open === "receive" && receiverNames.length === 0 && fetchedReceivers === null;
  useEffect(() => {
    if (!needReceivers) return;
    let alive = true;
    listRepairReceiverNames().then((l) => { if (alive) setFetchedReceivers(l); }).catch(() => { if (alive) setFetchedReceivers([]); });
    return () => { alive = false; };
  }, [needReceivers]);
  const receiverOptions = receiverNames.length > 0 ? receiverNames : (fetchedReceivers ?? []);
  const [documentNo, setDocumentNo] = useState("");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  // รับกลับจากซ่อม — ฟิลด์ชุดเดียวกับปุ่ม "รับคืน" ที่หน้า /repairs (ผลซ่อม/ค่าซ่อม/ผู้รับคืน/วันที่)
  // ⚠️ `resolution` = ข้อความอิสระ ("รายละเอียดเพิ่มเติม") · `outcome` = ผลการซ่อมเชิงโครงสร้าง
  // เดิมที่นี่มีแต่ `resolution` แต่ติดป้ายว่า "ผลการซ่อม" ซึ่งเป็นชื่อเดียวกับ Select ของ `outcome`
  // ที่หน้า /repairs → ปิดใบจากทางนี้แล้ว outcome ค้างเป็น NULL ตลอด (พบจริง 3 ใบบน production)
  const [resolution, setResolution] = useState("");
  const [outcome, setOutcome] = useState<RepairOutcome | "">("");
  const [newSerialNo, setNewSerialNo] = useState("");
  const [claimOutcome, setClaimOutcome] = useState<ClaimOutcome | "">("");
  const [receiveErrors, setReceiveErrors] = useState<Record<string, string>>({});
  const [finalCost, setFinalCost] = useState("");
  const [receivedBy, setReceivedBy] = useState("");
  const needsClaimOutcome = openRepair?.type === "claim";
  const receiveSummaryRef = useRef<HTMLDivElement>(null);
  // แจ้งชำรุด (retire) — เหมือนฟอร์มปลดระวางใน report-defect-dialog.tsx
  const [wipeMethod, setWipeMethod] = useState<WipeMethod | "">("");
  const [destination, setDestination] = useState("");
  const [verifiedBy, setVerifiedBy] = useState("");
  const [disposalNotes, setDisposalNotes] = useState("");
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [retireErrors, setRetireErrors] = useState<Record<string, string>>({});
  const retireSummaryRef = useRef<HTMLDivElement>(null);
  const showDisposalForm = needsDisposal;

  const { confirm, dialog: confirmDialog } = useConfirm();
  // เดต้าแต่ละไดอะล็อกใช้ state ชุดร่วมกัน (reset() เดียวกัน) — isDirty จึงต้องแยกดูตาม
  // ไดอะล็อกที่เปิดอยู่จริง (open) เท่านั้น ไม่งั้นค่าที่ไม่เกี่ยวจะปนกันข้ามฟอร์ม
  const isDirty = open !== null && (
    (open === "issue" && (emp !== null || deptId !== "" || location !== "" || documentNo !== "" || date !== "" || note !== "")) ||
    (open === "return" && (location !== "" || date !== "" || documentNo !== "" || note !== "")) ||
    (open === "receive" && (date !== "" || receivedBy !== "" || finalCost !== "" || resolution !== "" || outcome !== "" || newSerialNo !== "" || claimOutcome !== "")) ||
    (open === "lost" && (date !== "" || note !== "")) ||
    (open === "retire" && (note !== "" || wipeMethod !== "" || destination !== "" || verifiedBy !== "" || disposalNotes !== "" || evidenceFile !== null))
  );
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function reset() {
    setEmp(null); setDeptId(""); setLocation(""); setDocumentNo(""); setDate(""); setNote("");
    setResolution(""); setFinalCost(""); setReceivedBy("");
    setOutcome(""); setNewSerialNo(""); setClaimOutcome(""); setReceiveErrors({});
    setWipeMethod(""); setDestination(""); setVerifiedBy(""); setDisposalNotes(""); setEvidenceFile(null); setRetireErrors({});
  }

  function submitRetire(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (showDisposalForm && !wipeMethod) errs.wipeMethod = "อุปกรณ์นี้เป็นคอมพิวเตอร์ — กรุณาเลือกวิธีล้างข้อมูลก่อนปลดระวางเครื่อง";
    setRetireErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef: retireSummaryRef }); return; }
    startTransition(async () => {
      const r = await retireAsset({
        assetId, note: note || null, revalidatePaths,
        disposal: showDisposalForm && wipeMethod ? {
          wipeMethod, destination: destination || null, verifiedByEmail: verifiedBy || null, notes: disposalNotes || null,
        } : undefined,
      });
      if (!r.ok) { toast.error(r.error ?? "เกิดข้อผิดพลาด"); return; }
      if (evidenceFile) {
        const fd = new FormData();
        fd.append("file", evidenceFile);
        const up = await uploadAssetAttachment(assetId, fd, "disposal");
        if (!up.ok) toast.warning("บันทึกแล้ว แต่แนบหลักฐานไม่สำเร็จ");
      }
      toast.success("บันทึกอุปกรณ์ชำรุดแล้ว"); setOpen(null); reset();
    });
  }

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, successMsg: string) {
    startTransition(async () => {
      const res = await fn();
      if (res.ok) { toast.success(successMsg); setOpen(null); reset(); }
      else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  function submitIssue(e: React.FormEvent) {
    e.preventDefault();
    run(() => issueAsset({
      assetId,
      toEmployeeId: emp?.id ?? null,
      recipientName: emp && emp.id == null ? emp.fullName : null,
      toDepartmentId: deptId ? Number(deptId) : null,
      toLocation: location || null,
      documentNo: documentNo || null,
      movementDate: date || null,
      note: note || null,
      revalidatePaths,
    }), hasUser ? "โอนอุปกรณ์เรียบร้อย" : "เบิกอุปกรณ์เรียบร้อย");
  }

  function submitReturn(e: React.FormEvent) {
    e.preventDefault();
    run(() => returnAsset({
      assetId,
      toLocation: location || null,
      documentNo: documentNo || null,
      movementDate: date || null,
      note: note || null,
      revalidatePaths,
    }), "คืนอุปกรณ์เรียบร้อย");
  }

  function submitReceive(e: React.FormEvent) {
    e.preventDefault();
    // ตรวจฝั่ง client เพื่อชี้ช่องที่ผิดให้เห็นทันที — ฝั่ง server (closeRepair) บังคับซ้ำอีกชั้นเสมอ
    const errs: Record<string, string> = {};
    if (!outcome) errs.outcome = "เลือกผลการซ่อมก่อน — ระบบใช้ค่านี้สรุปรายงานและกำหนดสถานะเครื่อง";
    if (outcome === "replaced" && !newSerialNo.trim()) {
      errs.newSerialNo = "เครื่องที่ได้มาเป็นคนละตัว ต้องกรอก S/N ใหม่ — ดูที่ตัวเครื่องหรือกล่อง";
    }
    if (needsClaimOutcome && !claimOutcome) errs.claimOutcome = "ใบนี้เป็นใบเคลม ต้องระบุผลเคลมกับร้านก่อนปิดงาน";
    setReceiveErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef: receiveSummaryRef }); return; }
    run(() => returnFromRepair({
      assetId,
      resolution: resolution || null,
      outcome: outcome || null,
      claimOutcome: claimOutcome || null,
      newSerialNo: newSerialNo.trim() || null,
      cost: finalCost ? Number(finalCost) : null,
      receivedBy: receivedBy || null,
      returnedDate: date || null,
      revalidatePaths,
    }), "รับกลับจากซ่อมแล้ว");
  }

  function submitLost(e: React.FormEvent) {
    e.preventDefault();
    run(() => markAssetLost({ assetId, movementDate: date || null, note: note || null, revalidatePaths }), "บันทึกอุปกรณ์สูญหายแล้ว");
  }

  const receiverListId = `receivers-asset-${assetId}`;

  // หน้าตาของแต่ละ action — "สถานะไหนได้ action อะไร" อยู่ที่ planAssetActions (มีเทสต์คุม)
  // ที่นี่รับผิดชอบแค่การแสดงผล ทั้งโหมดเต็มและโหมดกระชับอ่านจากชุดเดียวกัน
  const META: Record<AssetActionKey, {
    label: string;
    icon: LucideIcon;
    run: () => void;
    variant: "primary" | "outline" | "ghost";
    danger?: boolean;
    /** ปุ่มรอง — ตัวอักษรจางลงเพื่อไม่แย่งสายตาปุ่มหลัก */
    muted?: boolean;
    title?: string;
  }> = {
    issue: { label: "เบิก", icon: ArrowRightLeft, run: () => setOpen("issue"), variant: "primary" },
    return: { label: "คืน", icon: Undo2, run: () => setOpen("return"), variant: "outline" },
    transfer: {
      label: "โอนให้คนอื่น", icon: ArrowRightLeft, run: () => setOpen("issue"), variant: "outline",
      title: "ย้ายอุปกรณ์ไปให้ผู้ใช้คนใหม่ในคลิกเดียว (ไม่ต้องคืนก่อน)",
    },
    // ใช้ dialog ตัวเดียวกับหน้า /repairs — เดิมที่นี่มีฟอร์มย่อของตัวเอง ที่ไม่เก็บเลขอ้างอิงเคลม/
    // ผลเคลม/S-N ที่ได้เปลี่ยนมา และไม่บังคับกรอกอาการ ทำให้ใบเคลมที่เปิดจากที่นี่ตามเรื่องต่อไม่ได้
    repair: { label: "ส่งซ่อม/เคลม", icon: Plus, run: () => setRepairOpen(true), variant: "ghost", muted: true },
    lost: { label: "สูญหาย", icon: AlertTriangle, run: () => setOpen("lost"), variant: "ghost", danger: true },
    receive: { label: "รับกลับ", icon: PackageCheck, run: () => setOpen("receive"), variant: "outline" },
    reissue: { label: "เบิกใหม่", icon: RotateCcw, run: () => setOpen("issue"), variant: "outline", title: "นำกลับมาใช้ + จ่ายให้ผู้ใช้" },
    retire: {
      label: "แจ้งชำรุด", icon: AlertTriangle, run: () => setOpen("retire"), variant: "ghost", muted: true,
      title: "ตั้งสถานะชำรุด/ปลดระวาง — เปิดได้แม้เครื่องยกเลิก/สูญหายไปแล้ว เพื่อกรอก/แก้ข้อมูล disposal ย้อนหลัง",
    },
    transferOut: {
      label: "โอนออก", icon: LogOut, run: () => setTransferOutOpen(true), variant: "ghost", muted: true,
      title: "ยกให้หรือขายเครื่องที่ยังใช้งานได้ให้หน่วยงานนอกองค์กร — ไม่นับเป็นชำรุด",
    },
    // ใช้หน้าต่าง "คืน" ตัวเดิม (returnAsset → สำรอง) — ประวัติการโอนออกยังอยู่ในไทม์ไลน์
    takeBack: { label: "รับกลับเข้าคลัง", icon: Undo2, run: () => setOpen("return"), variant: "outline", title: "เครื่องกลับมาอยู่กับเรา (คีย์ผิดเครื่อง หรือผู้รับคืนมา)" },
  };

  const plan = planAssetActions(status, hasUser);
  const assetName = assetIdStr ?? assetLabel ?? String(assetId);
  const hasRepairAction = plan.lead === "repair" || plan.rest.includes("repair");
  const hasTransferOutAction = plan.rest.includes("transferOut");
  const autoRepaired = useRef(false);
  useEffect(() => { if (autoRepair && !autoRepaired.current && hasRepairAction && !openRepair) { autoRepaired.current = true; setRepairOpen(true); } }, [autoRepair, hasRepairAction, openRepair]);

  /**
   * แถวปุ่ม 1 แถว — เขียนเป็นฟังก์ชันธรรมดา (ไม่ใช่คอมโพเนนต์ย่อย จะได้ไม่ remount ทุก render)
   * เพราะโหมด `compact="mobile"` ต้องเรนเดอร์ 2 แถวแล้วสลับกันด้วย CSS
   *
   * **เรนเดอร์ซ้ำได้ปลอดภัย** เพราะทุกอย่างที่ซ้ำไม่ได้อยู่นอกฟังก์ชันนี้หมด: state ของฟอร์ม
   * (useState ชุดเดียว), Dialog ทุกใบ + OpenRepairDialog, และ `<datalist id={receiverListId}>`
   * ซึ่งเป็น id จริงใน DOM (ซ้ำไม่ได้เด็ดขาด) — ที่นี่มีแต่ปุ่มที่ไม่มี id และเมนู "…" ที่โผล่
   * เฉพาะแถวโหมดกระชับแถวเดียว ปุ่มของแถวที่ถูกซ่อนเป็น display:none จึงไม่โผล่ให้ screen reader
   * อ่านซ้ำและกดไม่โดนด้วย
   */
  function actionRow(mode: "compact" | "full", className: string) {
    const isCompact = mode === "compact";
    const leadKey = isCompact ? plan.lead : null;
    const restKeys = isCompact ? plan.rest : [...(plan.lead ? [plan.lead] : []), ...plan.rest];
    return (
      // flex-wrap — โหมดเต็มที่นี่ไม่ได้อยู่ใน grid แคบเหมือนหน้ารายการ (ดูคอมเมนต์ compact ด้านบน)
      // แต่บนจอมือถือความกว้างจำกัดกว่าจำนวนปุ่มเต็มชุดอยู่ดี (คืน/โอนให้คนอื่น/ส่งซ่อม/แจ้งชำรุด/
      // สูญหาย) ไม่ wrap แล้วโดน overflow-x-hidden ที่ (main)/layout.tsx ตัดทิ้งเงียบๆ ปุ่มท้ายแถว
      // กดไม่ได้เลยแม้จะยังมองเห็นบางส่วน (ผู้ใช้แจ้ง 2569-08-28 ที่หน้า /assets/item/[id])
      <div className={nx ? (isCompact ? "nxas-rowact" : "nxas-pa") : cn("flex-wrap items-center gap-1.5", className)} onClick={(e) => e.stopPropagation()}>
        {leadKey && (() => {
          const a = META[leadKey];
          if (nx) return <button type="button" className="nxas-btn" onClick={a.run} title={a.title}>{a.label}</button>;
          return (
            <Button type="button" variant={a.variant} size="sm" className="gap-1 text-xs" onClick={a.run} title={a.title}>
              <a.icon className="h-3.5 w-3.5" aria-hidden="true" /> {a.label}
            </Button>
          );
        })()}
        {isCompact
          ? (restKeys.length > 0 || onEdit || onDelete) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                {/* type="button" ชัดเจน — <button> ที่ไม่ระบุ type คือ submit ถ้าวันหนึ่งปุ่มนี้ไปอยู่ในฟอร์ม */}
                {nx ? (
                  <button type="button" className="nxas-btn ico" aria-label={`การจัดการอื่นของอุปกรณ์ ${assetName}`} title={`การจัดการอื่นของอุปกรณ์ ${assetName}`}>
                    <MoreHorizontal aria-hidden="true" />
                  </button>
                ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-11 w-11 shrink-0 p-0 text-muted-foreground sm:h-8 sm:w-8"
                  aria-label={`การจัดการอื่นของอุปกรณ์ ${assetName}`}
                  title={`การจัดการอื่นของอุปกรณ์ ${assetName}`}
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                </Button>
                )}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {restKeys.map((k) => {
                  const a = META[k];
                  return (
                    <DropdownMenuItem
                      key={k}
                      onSelect={a.run}
                      className={cn(nx && "min-h-11 text-sm", a.danger && "text-muted-foreground focus:text-destructive") || undefined}
                    >
                      <a.icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {a.label}
                    </DropdownMenuItem>
                  );
                })}
                {/* แก้ไข / ลบ อยู่ท้ายเมนู คั่นด้วยเส้น — คนละกลุ่มกับการเปลี่ยนสถานะเครื่องด้านบน */}
                {onEdit && (
                  <DropdownMenuItem onSelect={onEdit} className={cn(nx && "min-h-11 text-sm", restKeys.length > 0 && "mt-1 border-t border-border pt-2")}>
                    <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> แก้ไข
                  </DropdownMenuItem>
                )}
                {onDelete && (
                  <DropdownMenuItem onSelect={onDelete} className={cn(nx && "min-h-11 text-sm", "text-muted-foreground focus:text-destructive", !onEdit && restKeys.length > 0 && "mt-1 border-t border-border pt-2")}>
                    <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> ลบ
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )
          : restKeys.map((k) => {
            const a = META[k];
            if (nx) return <button key={k} type="button" className={cn("nxas-btn", a.danger && "danger")} onClick={a.run} title={a.title}>{a.label}</button>;
            return (
              <Button
                key={k}
                type="button"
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
            );
          })}
      </div>
    );
  }

  return (
    <>
      {compact === "mobile" ? (
        <>
          {actionRow("compact", "flex sm:hidden")}
          {actionRow("full", "hidden sm:flex")}
        </>
      ) : actionRow(compact ? "compact" : "full", "flex")}

      {/* render เฉพาะแถวที่มี action ส่งซ่อมจริง — หน้ารายการมีเป็นร้อยแถว ไม่ต้องแบก dialog ที่กดไม่ได้ */}
      {hasRepairAction && (
        <OpenRepairDialog
          prefillAsset={{ id: assetId, assetId: assetIdStr ?? String(assetId), label: assetLabel ?? "" }}
          hideTrigger
          open={repairOpen}
          onOpenChange={setRepairOpen}
          departments={departments}
        />
      )}

      {/* โอนออกนอกองค์กร — วาดนอกเมนูเสมอ (หน้าต่างใต้ DropdownMenuContent เปิดแล้วหาย) และเฉพาะแถวที่มี action นี้ */}
      {hasTransferOutAction && (
        <TransferOutDialog assetId={assetId} open={transferOutOpen} onOpenChange={setTransferOutOpen} revalidatePaths={revalidatePaths} needsDisposal={needsDisposal} />
      )}

      {/* เบิก */}
      <Dialog open={open === "issue"} onOpenChange={(o) => { if (!pending) guardClose(o, (v) => setOpen(v ? "issue" : null)); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader>
            <DialogTitle>{hasUser ? "โอนอุปกรณ์ให้ผู้ใช้คนใหม่" : "เบิกอุปกรณ์"}</DialogTitle>
            <DialogDescription>{hasUser ? "ย้ายผู้ถือครองไปยังพนักงานคนใหม่ทันที (ไม่ต้องคืนเข้าคลังก่อน) — ระบบบันทึกประวัติจากคนเดิม→คนใหม่ให้อัตโนมัติ" : "จ่ายอุปกรณ์ให้พนักงาน/แผนก และบันทึกประวัติการเบิก"}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitIssue} className="contents">
          <div className="grid gap-3">
            <Field label="ผู้เบิก">
              <EmployeeCombobox value={emp} onChange={pickEmp} />
            </Field>
            <Field label="แผนก">
              <Select value={deptId} onChange={(e) => setDeptId(e.target.value)}>
                <option value="">— เลือกแผนก —</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="สถานที่">
                <Combobox value={location} onChange={setLocation} options={locationOptions} placeholder="เลือก/พิมพ์สถานที่ เช่น 115/3" />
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
            <Button type="button" variant="ghost" onClick={() => guardClose(false, () => setOpen(null))} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>
              {hasUser ? "ยืนยันโอน" : "ยืนยันเบิก"}
            </Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* คืน */}
      <Dialog open={open === "return"} onOpenChange={(o) => { if (!pending) guardClose(o, (v) => setOpen(v ? "return" : null)); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader>
            <DialogTitle>คืนอุปกรณ์เข้าคลัง</DialogTitle>
            <DialogDescription>คืนอุปกรณ์กลับเข้าคลัง สถานะจะเปลี่ยนเป็น “สำรอง”</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitReturn} className="contents">
          <div className="grid gap-3">
            <Field label="คืนไปที่">
              <Combobox value={location} onChange={setLocation} options={locationOptions} placeholder="เลือก/พิมพ์ที่คืน เช่น คลัง IT" />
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
            <Button type="button" variant="ghost" onClick={() => guardClose(false, () => setOpen(null))} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>
              ยืนยันคืน
            </Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* รับกลับจากซ่อม — ฟิลด์ต้องเท่ากับปุ่ม "รับคืน" ที่หน้า /repairs ไม่งั้นใบซ่อมที่ปิดจากทางนี้
          จะไม่มีค่าซ่อมจริง/ผลการซ่อม/ผู้รับคืน แล้วรายงานค่าซ่อมนับขาดไปเงียบ ๆ */}
      <Dialog open={open === "receive"} onOpenChange={(o) => { if (!pending) guardClose(o, (v) => setOpen(v ? "receive" : null)); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader>
            <DialogTitle>รับกลับจากซ่อม</DialogTitle>
            <DialogDescription>ปิดใบซ่อมที่ค้างอยู่และคืนอุปกรณ์เข้าคลัง</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitReceive} className="contents">
          {/* ลำดับ decision-first: "ผลการซ่อม" อยู่บนสุดเพราะเป็นตัวกำหนดว่าจะมีช่อง S/N ใหม่โผล่หรือไม่
              (เดิมอยู่ล่างสุดในรูปของ Textarea ชื่อซ้ำ — ดูคอมเมนต์ที่ state ด้านบน) */}
          <div className="grid gap-3">
            <FormErrorSummary ref={receiveSummaryRef} errors={receiveErrors} />

            <Field label="ผลการซ่อม" required error={receiveErrors.outcome} id="f-outcome">
              <Select value={outcome}
                onChange={(e) => { setOutcome(e.target.value as RepairOutcome); setReceiveErrors((p) => ({ ...p, outcome: "" })); }}>
                <option value="">— เลือกผลการซ่อม —</option>
                {REPAIR_OUTCOME_OPTIONS.map((o) => <option key={o} value={o}>{REPAIR_OUTCOME_LABEL[o]}</option>)}
              </Select>
            </Field>
            {outcome === "replaced" && (
              <FormPanel tone="primary">
                <Field label="S/N ของตัวที่ได้มาใหม่" required error={receiveErrors.newSerialNo} id="f-newSerialNo"
                  hint="จะเขียนทับ S/N เดิมในทะเบียน และบันทึกไว้ในประวัติใบซ่อมด้วย">
                  <Input value={newSerialNo} spellCheck={false} autoCapitalize="off"
                    onChange={(e) => { setNewSerialNo(e.target.value); setReceiveErrors((p) => ({ ...p, newSerialNo: "" })); }}
                    placeholder="S/N บนเครื่องที่ได้มา…" />
                </Field>
              </FormPanel>
            )}
            {needsClaimOutcome && (
              <Field label="ผลเคลม (สถานะอนุมัติกับร้าน)" required error={receiveErrors.claimOutcome} id="f-claimOutcome"
                hint={openRepair ? `ใบ ${openRepair.ticketNo} เป็นใบเคลม — ต้องระบุผลก่อนปิดงาน` : undefined}>
                <Select value={claimOutcome}
                  onChange={(e) => { setClaimOutcome(e.target.value as ClaimOutcome); setReceiveErrors((p) => ({ ...p, claimOutcome: "" })); }}>
                  <option value="">— เลือกผลเคลม —</option>
                  {CLAIM_OUTCOME_OPTIONS.map((o) => <option key={o} value={o}>{CLAIM_OUTCOME_LABEL[o]}</option>)}
                </Select>
              </Field>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="วันที่รับคืนจริง"><DatePicker value={date} onChange={setDate} /></Field>
              <Field label="ผู้รับคืน">
                <Input list={receiverListId} value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} placeholder="เลือกหรือพิมพ์ชื่อ…" />
                <datalist id={receiverListId}>
                  {receiverOptions.map((n) => <option key={n} value={n} />)}
                </datalist>
              </Field>
            </div>
            <Field label="ค่าซ่อมจริง" hint="เว้นไว้ = ใช้ค่าประมาณเดิมในใบซ่อม">
              <Input type="number" inputMode="decimal" value={finalCost} onChange={(e) => setFinalCost(e.target.value)} />
            </Field>
            <Field label="รายละเอียดเพิ่มเติม (ถ้ามี)">
              <Textarea value={resolution} onChange={(e) => setResolution(e.target.value)} />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, () => setOpen(null))} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>
              ยืนยันรับกลับ
            </Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* แจ้งสูญหาย */}
      <Dialog open={open === "lost"} onOpenChange={(o) => { if (!pending) guardClose(o, (v) => setOpen(v ? "lost" : null)); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive"><AlertTriangle className="h-4 w-4" /> แจ้งอุปกรณ์สูญหาย</DialogTitle>
            <DialogDescription>อุปกรณ์จะเปลี่ยนเป็นสถานะ “สูญหาย” และบันทึกในรายงานชำรุด/สูญหาย</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitLost} className="contents">
          <div className="grid gap-3">
            <Field label="วันที่สูญหาย">
              <DatePicker value={date} onChange={setDate} />
            </Field>
            <Field label="รายละเอียด / สาเหตุ">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น พนักงานทำหาย, หายระหว่างขนย้าย" />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, () => setOpen(null))} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="destructive" loading={pending}>
              ยืนยันสูญหาย
            </Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* แจ้งชำรุด — ฟอร์มเดียวกับ report-defect-dialog.tsx (หน้า /defects) เพื่อให้กรอกจากหน้าเครื่องได้ตรง
          ไม่ต้องอ้อมไปค้นหาเครื่องซ้ำอีกรอบ */}
      <Dialog open={open === "retire"} onOpenChange={(o) => { if (!pending) guardClose(o, (v) => setOpen(v ? "retire" : null)); }}>
        <DialogContent className={`${NX_DLG} max-h-[85dvh] overflow-y-auto`}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive"><AlertTriangle className="h-4 w-4" /> แจ้งอุปกรณ์ชำรุด / ปลดระวาง</DialogTitle>
            <DialogDescription>อุปกรณ์จะเปลี่ยนเป็นสถานะ “ชำรุด” ปลดผู้ใช้งาน และบันทึกในรายงานชำรุด/สูญหาย</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitRetire} className="contents">
          <div className="grid gap-3">
            <FormErrorSummary ref={retireSummaryRef} errors={retireErrors} />

            <Field label="สาเหตุ / รายละเอียด">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น จอเสีย เปิดไม่ติด, ตกน้ำ, ใช้งานหนักจนพัง..." />
            </Field>
            {showDisposalForm && (
              <FormPanel tone="warm" title="หลักฐานการล้างข้อมูล — เครื่องนี้เป็นคอมพิวเตอร์">
                <Field label="วิธีล้างข้อมูล" required error={retireErrors.wipeMethod} id="f-wipeMethod">
                  <Select value={wipeMethod} onChange={(e) => { setWipeMethod(e.target.value as WipeMethod); setRetireErrors((p) => ({ ...p, wipeMethod: "" })); }}>
                    <option value="">— เลือกวิธีล้างข้อมูล —</option>
                    {WIPE_METHOD_OPTIONS.map((m) => <option key={m} value={m}>{WIPE_METHOD_LABEL[m]}</option>)}
                  </Select>
                </Field>
                <Field label="ปลายทาง (ผู้รับซาก/บริษัทกำจัด/เก็บคลังภายใน)">
                  <Input value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="เช่น บริษัทรับซื้อซาก ABC, เก็บคลัง IT" />
                </Field>
                <Field label="ผู้ตรวจสอบ (ถ้ามี)">
                  <Input value={verifiedBy} onChange={(e) => setVerifiedBy(e.target.value)} placeholder="ชื่อ/อีเมลผู้ยืนยันว่าล้างข้อมูลแล้วจริง" />
                </Field>
                <Field label="หมายเหตุการปลดระวาง">
                  <Textarea value={disposalNotes} onChange={(e) => setDisposalNotes(e.target.value)} />
                </Field>
                <Field label="แนบหลักฐาน (ใบรับรองการทำลาย/รูปถ่าย — ถ้ามี)">
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground transition-colors hover:border-primary/45 hover:text-primary">
                    <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                    {evidenceFile ? evidenceFile.name : "เลือกไฟล์"}
                    <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)} />
                  </label>
                </Field>
              </FormPanel>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, () => setOpen(null))} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="destructive" loading={pending}>
              ยืนยันชำรุด
            </Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
