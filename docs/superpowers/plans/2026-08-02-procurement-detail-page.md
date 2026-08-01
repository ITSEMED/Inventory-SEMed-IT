# หน้าใบเต็ม `/procurement/[requestNo]` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เพิ่ม URL แชร์ได้ต่อคำขอเบิกอุปกรณ์ 1 ใบ (`/procurement/[requestNo]`) โดยไม่ทิ้ง dialog เดิม

**Architecture:** สกัดเนื้อหาใบคำขอ (การ์ดข้อมูล + สถานะ + รายการ + ปุ่ม action) ออกจาก dialog ปัจจุบันเป็น
คอมโพเนนต์ `ProcurementTicketBody` ใช้ร่วมกันทั้ง dialog เดิมและหน้าเต็มใหม่ พร้อมฟังก์ชันกลาง `toProcRow()`
กันข้อมูลดริฟท์ระหว่างหน้ารายการกับหน้าใบเต็ม

**Tech Stack:** Next.js 15 (App Router) · React 19 · Prisma · TypeScript

## Global Constraints

- **ห้ามรัน `npm run build` ขณะ `next dev` ทำงานอยู่**
- ข้อความ UI ทั้งหมดเป็นภาษาไทย
- ไม่มีการแตะ schema/migration ในแผนนี้
- `git commit` ทุก task ลงท้ายด้วย `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>`
- ตรวจ type: `npx tsc --noEmit` — มี error เดิม 1 จุดที่ไม่เกี่ยวข้อง (`src/lib/agent-computers/limits.test.ts`)
- **`STATUS_CLASS`/`PRIORITY_CLASS`/`PRIORITY_TH` ซ้ำกันได้ระหว่างไฟล์** — ตัดสินใจแล้ว: โค้ดเบสนี้มีค่าคงที่
  3 ชุดนี้ประกาศซ้ำอิสระอยู่แล้วใน `procurement-board.tsx` และ `requisition-list.tsx` (ไม่ได้ import
  จากที่เดียวกัน) — แผนนี้เดินตามแพตเทิร์นเดิมที่มีอยู่แล้ว ไม่ตั้งโมดูลกลางใหม่สำหรับ 4 จุด (ไม่ใช่ YAGNI
  violation ที่ต้องแก้ในแผนนี้)
- `router.refresh()` เรียกหลังทุก action สำเร็จใน `ProcurementTicketBody` เสมอ (ทั้งโหมด dialog และหน้าเต็ม)
  แม้ server action จะ `revalidatePath("/procurement")` อยู่แล้วก็ตาม — เพราะ path นั้น**ไม่ครอบคลุม**
  `/procurement/[requestNo]` การพึ่ง `router.refresh()` ฝั่ง client รับประกันข้อมูลสดทั้งสองหน้าโดยไม่ต้อง
  แก้ server actions หลายจุด

---

## File Structure

| ไฟล์ | หน้าที่ | Task |
|---|---|---|
| `src/lib/queries/procurement-request-row.ts` (ใหม่) | `ProcRow`/`ProcItemRow` types + `toProcRow()` mapper | 1 |
| `src/app/(main)/procurement/page.tsx` | ใช้ `toProcRow()` แทน mapping inline | 1 |
| `src/app/(main)/procurement/procurement-inbox.tsx` | re-export types จากไฟล์ใหม่, ตัด state/ฟังก์ชันที่ย้ายออก, เรียก `ProcurementTicketBody` | 1, 2 |
| `src/components/procurement/procurement-ticket-body.tsx` (ใหม่) | เนื้อหาใบคำขอ ใช้ร่วม dialog + หน้าเต็ม | 2 |
| `src/app/(main)/procurement/[requestNo]/page.tsx` (ใหม่) | หน้าใบเต็ม | 3 |

---

## Task 1: ฟังก์ชันกลาง `toProcRow()` — กันข้อมูลดริฟท์

**Files:**
- Create: `src/lib/queries/procurement-request-row.ts`
- Modify: `src/app/(main)/procurement/page.tsx`
- Modify: `src/app/(main)/procurement/procurement-inbox.tsx:38-69` (แทนที่ type definitions ด้วย re-export)

**Interfaces:**
- Consumes: ไม่มี
- Produces: `type ProcItemRow`, `type ProcRow`, `toProcRow(request, assetById): ProcRow` — Task 2/3 ใช้ทั้งหมดนี้

- [ ] **Step 1: สร้างไฟล์ mapper**

```ts
import type { ProcurementStatus, RequestPriority } from "@prisma/client";
import type { ItemStatus } from "@/lib/procurement";

export type ProcItemRow = {
  id: number; lineNo: number; itemDescription: string; quantity: number;
  stockItemId: number | null; categoryId: number | null; categoryCode: string | null; categoryLabel: string | null;
  status: ItemStatus; issueMode: string | null;
  createdAssetLabel: string | null; oldAssetLabel: string | null;
};

export type ProcRow = {
  id: number;
  requestNo: string;
  trackToken: string | null;
  source: string;
  reporterName: string;
  reporterPhone: string | null;
  requesterEmployeeId: number | null;
  departmentId: number | null;
  departmentName: string | null;
  neededByDate: string | null;
  reason: string | null;
  priority: RequestPriority;
  status: ProcurementStatus;
  poNumber: string | null;
  vendorName: string | null;
  verifiedByEmail: string | null;
  verifyNote: string | null;
  approvedByEmail: string | null;
  approveNote: string | null;
  resolutionNote: string | null;
  createdAt: string;
  closedAt: string | null;
  items: ProcItemRow[];
};

/** รูปร่างที่ toProcRow ต้องการจาก Prisma — ตรงกับ include ของทั้งหน้ารายการและหน้าใบเต็ม */
type ProcurementRequestForRow = {
  id: number; requestNo: string; trackToken: string | null; source: string;
  reporterName: string; reporterPhone: string | null; requesterEmployeeId: number | null;
  departmentId: number | null; neededByDate: Date | null; reason: string | null;
  priority: RequestPriority; status: ProcurementStatus; poNumber: string | null; vendorName: string | null;
  verifiedByEmail: string | null; verifyNote: string | null; approvedByEmail: string | null; approveNote: string | null;
  resolutionNote: string | null; createdAt: Date; closedAt: Date | null;
  department: { name: string } | null;
  items: {
    id: number; lineNo: number; itemDescription: string; quantity: number;
    stockItemId: number | null; categoryId: number | null; status: ItemStatus; issueMode: string | null;
    createdAssetId: number | null; oldAssetId: number | null;
    category: { code: string; nameTh: string } | null;
  }[];
};

/** แปลง Prisma row → ProcRow — ใช้ร่วมกันทั้งหน้ารายการ (/procurement) และหน้าใบเต็ม (/procurement/[requestNo]) */
export function toProcRow(r: ProcurementRequestForRow, assetById: Map<number, { assetId: string }>): ProcRow {
  return {
    id: r.id, requestNo: r.requestNo, trackToken: r.trackToken, source: r.source,
    reporterName: r.reporterName, reporterPhone: r.reporterPhone, requesterEmployeeId: r.requesterEmployeeId,
    departmentId: r.departmentId, departmentName: r.department?.name ?? null,
    neededByDate: r.neededByDate ? r.neededByDate.toISOString() : null,
    reason: r.reason, priority: r.priority, status: r.status,
    poNumber: r.poNumber, vendorName: r.vendorName,
    verifiedByEmail: r.verifiedByEmail, verifyNote: r.verifyNote,
    approvedByEmail: r.approvedByEmail, approveNote: r.approveNote,
    resolutionNote: r.resolutionNote,
    createdAt: r.createdAt.toISOString(), closedAt: r.closedAt ? r.closedAt.toISOString() : null,
    items: r.items.map((i) => ({
      id: i.id, lineNo: i.lineNo, itemDescription: i.itemDescription, quantity: i.quantity,
      stockItemId: i.stockItemId, categoryId: i.categoryId,
      categoryCode: i.category?.code ?? null,
      categoryLabel: i.category ? `${i.category.code} · ${i.category.nameTh}` : null,
      status: i.status, issueMode: i.issueMode,
      createdAssetLabel: i.createdAssetId ? assetById.get(i.createdAssetId)?.assetId ?? null : null,
      oldAssetLabel: i.oldAssetId ? assetById.get(i.oldAssetId)?.assetId ?? null : null,
    })),
  };
}
```

- [ ] **Step 2: แก้ `procurement/page.tsx` ให้ใช้ mapper** — หา:

```tsx
  const rows = requests.map((r) => ({
    id: r.id,
    requestNo: r.requestNo,
    trackToken: r.trackToken,
    source: r.source,
    reporterName: r.reporterName,
    reporterPhone: r.reporterPhone,
    requesterEmployeeId: r.requesterEmployeeId,
    departmentId: r.departmentId,
    departmentName: r.department?.name ?? null,
    neededByDate: r.neededByDate ? r.neededByDate.toISOString() : null,
    reason: r.reason,
    priority: r.priority,
    status: r.status,
    poNumber: r.poNumber,
    vendorName: r.vendorName,
    verifiedByEmail: r.verifiedByEmail,
    verifyNote: r.verifyNote,
    approvedByEmail: r.approvedByEmail,
    approveNote: r.approveNote,
    resolutionNote: r.resolutionNote,
    createdAt: r.createdAt.toISOString(),
    closedAt: r.closedAt ? r.closedAt.toISOString() : null,
    items: r.items.map((i) => ({
      id: i.id, lineNo: i.lineNo,
      itemDescription: i.itemDescription, quantity: i.quantity,
      stockItemId: i.stockItemId, categoryId: i.categoryId,
      categoryCode: i.category?.code ?? null,
      categoryLabel: i.category ? `${i.category.code} · ${i.category.nameTh}` : null,
      status: i.status, issueMode: i.issueMode,
      createdAssetLabel: i.createdAssetId ? assetById.get(i.createdAssetId)?.assetId ?? null : null,
      oldAssetLabel: i.oldAssetId ? assetById.get(i.oldAssetId)?.assetId ?? null : null,
    })),
  }));
```

  แก้เป็น:

```tsx
  const rows = requests.map((r) => toProcRow(r, assetById));
```

  เพิ่ม import ต่อจาก `import { prisma } from "@/lib/prisma";`:

```tsx
import { toProcRow } from "@/lib/queries/procurement-request-row";
```

- [ ] **Step 3: แก้ `procurement-inbox.tsx` ให้ re-export types แทนประกาศเอง** — หา (บรรทัด 38-69 ปัจจุบัน):

```tsx
export type ProcItemRow = {
  id: number; lineNo: number; itemDescription: string; quantity: number;
  stockItemId: number | null; categoryId: number | null; categoryCode: string | null; categoryLabel: string | null;
  status: ItemStatus; issueMode: string | null;
  createdAssetLabel: string | null; oldAssetLabel: string | null;
};

export type ProcRow = {
  id: number;
  requestNo: string;
  trackToken: string | null;
  source: string;
  reporterName: string;
  reporterPhone: string | null;
  requesterEmployeeId: number | null;
  departmentId: number | null;
  departmentName: string | null;
  neededByDate: string | null;
  reason: string | null;
  priority: RequestPriority;
  status: ProcurementStatus;
  poNumber: string | null;
  vendorName: string | null;
  verifiedByEmail: string | null;
  verifyNote: string | null;
  approvedByEmail: string | null;
  approveNote: string | null;
  resolutionNote: string | null;
  createdAt: string;
  closedAt: string | null;
  items: ProcItemRow[];
};
```

  แก้เป็น:

```tsx
import type { ProcRow } from "@/lib/queries/procurement-request-row";
export type { ProcItemRow, ProcRow } from "@/lib/queries/procurement-request-row";
```

  > `procurement-board.tsx` และ `requisition-list.tsx` ทั้งคู่ import `type { ProcRow } from "./procurement-inbox"`
  > อยู่แล้ว — re-export แบบนี้ทำให้สองไฟล์นั้นไม่ต้องแก้ไขอะไรเลย (`export type {X} from "Y"` ส่งออก type
  > ต่อได้โดยไม่ต้อง import แยก แต่การใช้งาน `ProcRow` เองภายในไฟล์นี้ เช่น ใน `DialogState` ต้องมี `import type`
  > แยกบรรทัดเพิ่มด้วยตามที่เขียนไว้ข้างบน)

  `type ItemStatus`/`type RequestPriority`/`type ProcurementStatus` ที่เคยใช้แค่ในสอง type ที่ลบไปนี้
  **ยังต้องเก็บไว้** ถ้ามีที่ใช้อื่นในไฟล์ (ดู Step 3 ของ Task 2 — ไฟล์นี้ยังใช้ `RequestPriority` สำหรับ
  `cPriority` state และ `ProcurementStatus` สำหรับ `statusFilter`/`STATUS_CLASS`)

- [ ] **Step 4: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "procurement"
```
คาดว่า: มี error ชั่วคราวที่ `procurement-inbox.tsx` เพราะยังมี `ItemStatus`/`PROC_INTERIM` import ที่ตอนนี้
อาจ unused หรือ conflict — **ยังไม่ต้องแก้ตรงนี้** Task 2 จะจัดการ import ทั้งไฟล์ใหม่ทั้งหมด ให้ยืนยันแค่ว่า
`procurement/page.tsx` และไฟล์ mapper ใหม่ compile ผ่านสะอาด (`grep -E "procurement-request-row|procurement/page"`)

- [ ] **Step 5: Commit**

```bash
git add src/lib/queries/procurement-request-row.ts "src/app/(main)/procurement/page.tsx" "src/app/(main)/procurement/procurement-inbox.tsx"
git commit -m "$(cat <<'EOF'
refactor(procurement): extract toProcRow() mapper to a shared module

The Prisma-row-to-ProcRow mapping previously lived only inline in
procurement/page.tsx. Extracting it lets the upcoming /procurement/
[requestNo] detail page (Task 3) build the same row shape from a single
findUnique query without copy-pasting the mapping logic — the exact
"formatting logic silently drifted between two call sites" pattern a
prior plan's review flagged elsewhere in this app.

procurement-inbox.tsx now re-exports ProcRow/ProcItemRow instead of
declaring them, so procurement-board.tsx and requisition-list.tsx (which
import these types from procurement-inbox.tsx) need no changes.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: สกัด `ProcurementTicketBody` — ใช้ร่วม dialog + หน้าเต็ม

**Files:**
- Create: `src/components/procurement/procurement-ticket-body.tsx`
- Modify: `src/app/(main)/procurement/procurement-inbox.tsx` (แทนที่ทั้งไฟล์)

**Interfaces:**
- Consumes: `ProcRow` (Task 1), `RequestItemsPanel`/`PanelItem`, `IssueItemDialog`/`IssueItem`,
  server actions จาก `@/lib/actions/procurement-requests`
- Produces: `ProcurementTicketBody({row, departments, sites, categories, stockPick, vendorNames?, onClose?})`
  — Task 3 ใช้ต่อ (ไม่ส่ง `onClose` เมื่อเรียกจากหน้าเต็ม)

- [ ] **Step 1: สร้าง `ProcurementTicketBody`**

```tsx
"use client";

import { useState, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ThumbsDown, Trash2, Ban, Link2, Check, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { type PickItem } from "@/components/procurement/stock-item-picker";
import { PROC_CLOSED, PROC_INTERIM } from "@/lib/procurement";
import { sessionErrorToast } from "@/lib/session-error";
import { formatTrackToken } from "@/lib/track-token";
import { RequestItemsPanel, type PanelItem } from "@/app/(main)/procurement/request-items-panel";
import { IssueItemDialog, type IssueItem } from "@/app/(main)/procurement/issue-item-dialog";
import {
  rejectRequest, setProcStatus, cancelRequest, deleteRequest,
  cancelRequestItem, markItemAwaitingStock, reopenProcRequest,
} from "@/lib/actions/procurement-requests";
import type { ProcRow } from "@/lib/queries/procurement-request-row";

type Dept = { id: number; name: string };
type SiteOpt = { id: number; code: string; name: string };
type Cat = { id: number; code: string; nameTh: string };
type StockPick = PickItem & { canConvertToAsset: boolean };

const fmtDate = (iso: string | null) => (iso ? iso.slice(0, 10) : "—");

/**
 * เนื้อหาใบคำขอเบิก — ใช้ร่วมกันทั้งใน dialog (ProcurementInbox ส่ง onClose เพื่อปิด dialog เมื่อสำเร็จ)
 * และหน้าเต็ม /procurement/[requestNo] (ไม่ส่ง onClose — ไม่มี dialog ให้ปิด, แค่ router.refresh())
 * หัวข้อ/badge สถานะ-ความเร่งด่วนไม่ได้อยู่ในนี้ — แต่ละที่ที่เรียกใช้ render header ของตัวเอง
 * (dialog ใช้ DialogTitle, หน้าเต็มใช้ header band) เพราะหน้าตาต่างกัน
 */
export function ProcurementTicketBody({
  row, departments, sites, categories, stockPick, vendorNames = [], onClose,
}: {
  row: ProcRow;
  departments: Dept[];
  sites: SiteOpt[];
  categories: Cat[];
  stockPick: StockPick[];
  vendorNames?: string[];
  onClose?: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [issuing, setIssuing] = useState<IssueItem | null>(null);

  const closed = PROC_CLOSED.includes(row.status);
  const stockById = useMemo(() => new Map(stockPick.map((s) => [s.id, s])), [stockPick]);
  const panelItems: PanelItem[] = row.items.map((i) => ({ id: i.id, lineNo: i.lineNo, itemDescription: i.itemDescription, quantity: i.quantity, status: i.status, createdAssetLabel: i.createdAssetLabel }));

  async function copyProcTrackLink(token: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/track-request/${token}`);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1500);
    } catch { /* ignore */ }
  }

  // NB: ต้อง try/catch — ถ้า server action reject (เช่น action-id ไม่ตรงหลัง deploy/รีสตาร์ท,
  // เน็ตหลุด) จะเด้ง error boundary โชว์ "ref: <digest>" แทน toast ที่อ่านรู้เรื่อง
  function run(fn: () => Promise<{ success: boolean; error?: string }>, msg: string) {
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.success) {
          toast.success(msg);
          setRejectReason(""); setRejecting(false);
          router.refresh();
          onClose?.();
        } else toast.error(res.error ?? "เกิดข้อผิดพลาด");
      } catch {
        sessionErrorToast();
      }
    });
  }

  // สั่งงานระดับรายการ (ตัดออก / รอของเข้า) — ไม่ปิด dialog/ไม่ออกจากหน้า แค่รีเฟรชข้อมูล
  function runItem(fn: () => Promise<{ success: boolean; error?: string }>, msg: string) {
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.success) { toast.success(msg); router.refresh(); }
        else toast.error(res.error ?? "เกิดข้อผิดพลาด");
      } catch {
        sessionErrorToast();
      }
    });
  }

  // ยืนยันก่อนทำงานที่ย้อนกลับยาก (กันกดพลาด) — ใช้แพทเทิร์นเดียวกับที่อื่นในระบบ
  function confirmRun(message: string, fn: () => Promise<{ success: boolean; error?: string }>, msg: string, itemLevel = false) {
    if (typeof window !== "undefined" && !window.confirm(message)) return;
    (itemLevel ? runItem : run)(fn, msg);
  }

  return (
    <>
      <div className="grid max-h-[68vh] gap-4 overflow-y-auto pr-1">
        <div>
          <p className="mb-1.5 text-2xs font-medium uppercase tracking-wide text-muted-foreground">ข้อมูลคำขอ</p>
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border border-border bg-muted/20 p-3 text-xs md:grid-cols-3">
            <Detail label="ผู้ขอ / แผนก" value={`${row.reporterName}${row.departmentName ? ` · ${row.departmentName}` : ""}`} />
            <Detail label="ต้องการภายใน" value={fmtDate(row.neededByDate)} />
            <Detail label="ยื่นเมื่อ" value={fmtDate(row.createdAt)} />
            <Detail label="ที่มา" value={row.source === "public" ? "ฟอร์มออนไลน์ (พนักงาน)" : "IT คีย์เอง"} />
            {row.trackToken ? (
              <div className="space-y-0.5">
                <span className="block text-2xs text-muted-foreground">รหัสติดตาม</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-foreground">{formatTrackToken(row.trackToken)}</span>
                  <Button variant="outline" size="sm" className="h-7 gap-1" onClick={() => copyProcTrackLink(row.trackToken!)}>
                    {linkCopied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Link2 className="h-3.5 w-3.5" />}
                    {linkCopied ? "คัดลอกแล้ว" : "คัดลอกลิงก์ติดตาม"}
                  </Button>
                </div>
              </div>
            ) : (
              <Detail label="รหัสติดตาม" value="—" mono />
            )}
            {row.reason && <Detail label="เหตุผล/รายละเอียด" value={row.reason} span />}
          </div>
        </div>

        {!closed && (
          <Field label="อัปเดตสถานะ (ระหว่างดำเนินการ)">
            <Select value={["requested", "verified", "ordered"].includes(row.status) ? row.status : "requested"}
              onChange={(e) => run(() => setProcStatus(row.id, e.target.value as "requested" | "verified" | "ordered"), "อัปเดตสถานะแล้ว")}>
              {PROC_INTERIM.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </Select>
          </Field>
        )}

        <div>
          <p className="mb-1.5 text-2xs font-medium uppercase tracking-wide text-muted-foreground">รายการ ({row.items.length})</p>
          <RequestItemsPanel items={panelItems} requestClosed={closed}
            onIssue={(it) => {
              const full = row.items.find((x) => x.id === it.id);
              if (full) setIssuing({ id: full.id, lineNo: full.lineNo, itemDescription: full.itemDescription, quantity: full.quantity, stockItemId: full.stockItemId, categoryId: full.categoryId, categoryCode: full.categoryCode });
            }}
            onAwaitStock={(it) => runItem(() => markItemAwaitingStock(it.id), "ตั้งเป็นรอของเข้าแล้ว")}
            onCancelItem={(it) => confirmRun(`ตัดรายการ #${it.lineNo} (${it.itemDescription}) ออกจากคำขอ?`, () => cancelRequestItem(it.id), "ตัดรายการออกแล้ว", true)} />
        </div>
      </div>

      <DialogFooter className="flex-wrap gap-2">
        {!closed && !rejecting && (
          <Button variant="outline" size="sm" className="gap-1 border-destructive/40 text-destructive hover:bg-destructive/10" onClick={() => setRejecting(true)}><ThumbsDown className="h-3.5 w-3.5" /> ตีกลับ</Button>
        )}
        {!closed && rejecting && (
          <div className="flex flex-1 items-center gap-2">
            <Input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="เหตุผลที่ตีกลับ" className="flex-1" />
            <Button variant="primary" size="sm" loading={pending} disabled={!rejectReason.trim()}
              onClick={() => run(() => rejectRequest(row.id, rejectReason), "ตีกลับคำขอแล้ว")}>ยืนยันตีกลับ</Button>
            <Button variant="ghost" size="sm" onClick={() => { setRejecting(false); setRejectReason(""); }}>ยกเลิก</Button>
          </div>
        )}
        {!closed && !rejecting && (
          <Button variant="ghost" size="sm" className="gap-1" onClick={() => confirmRun(`ยกเลิกคำขอ ${row.requestNo}? รายการที่ยังไม่จ่ายจะถูกปิดทั้งหมด`, () => cancelRequest(row.id), "ยกเลิกคำขอแล้ว")}><Ban className="h-3.5 w-3.5" /> ยกเลิกคำขอ</Button>
        )}
        {closed && (row.status === "rejected" || row.status === "cancelled") && (
          <Button variant="outline" size="sm" className="gap-1" onClick={() => confirmRun(`เปิดเคส ${row.requestNo} ใหม่? สถานะจะกลับไป "รอดำเนินการ"`, () => reopenProcRequest(row.id), "เปิดเคสใหม่แล้ว")}><RotateCcw className="h-3.5 w-3.5" /> เปิดเคสใหม่</Button>
        )}
        {closed && (
          <Button variant="ghost" size="sm" className="gap-1 text-destructive" onClick={() => confirmRun(`ลบคำขอ ${row.requestNo}? (ย้ายไปถังขยะ กู้คืนได้)`, () => deleteRequest(row.id), "ลบคำขอแล้ว")}><Trash2 className="h-3.5 w-3.5" /> ลบ</Button>
        )}
        {onClose && !rejecting && <Button variant="ghost" size="sm" onClick={onClose}>ปิด</Button>}
      </DialogFooter>

      {issuing && (
        <IssueItemDialog item={issuing}
          stock={issuing.stockItemId != null ? (() => { const s = stockById.get(issuing.stockItemId!); return s ? { canConvertToAsset: s.canConvertToAsset, onHand: s.onHand ?? 0 } : null; })() : null}
          departments={departments} sites={sites} categories={categories.map((c) => ({ code: c.code, nameTh: c.nameTh }))} vendorNames={vendorNames}
          onClose={() => setIssuing(null)}
          onDone={() => { setIssuing(null); router.refresh(); }} />
      )}
    </>
  );
}

function Detail({ label, value, mono, amber, span }: { label: string; value: string; mono?: boolean; amber?: boolean; span?: boolean }) {
  return (
    <div className={cn("space-y-0.5", span && "col-span-2 md:col-span-3")}>
      <span className="block text-2xs text-muted-foreground">{label}</span>
      <span className={cn("block break-words text-sm text-foreground", mono && "font-mono text-xs", amber && "text-amber-600 dark:text-amber-400")}>{value}</span>
    </div>
  );
}
```

- [ ] **Step 2: แทนที่ `procurement-inbox.tsx` ทั้งไฟล์**

```tsx
"use client";

import { useState, useEffect, useMemo, useTransition, useOptimistic } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import type { ProcurementStatus, RequestPriority } from "@prisma/client";
import { Plus, ExternalLink, LayoutGrid, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { cn } from "@/lib/utils";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { type PickItem } from "@/components/procurement/stock-item-picker";
import { PROC_STATUS_TH, PROC_CLOSED, procColumnOf, validateItems, type ProcColumnKey } from "@/lib/procurement";
import { sessionErrorToast } from "@/lib/session-error";
import { ProcurementBoard } from "./procurement-board";
import { ItemRowsEditor, blankItemRow, type ProcItemDraft } from "./item-rows-editor";
import { RequisitionList } from "./requisition-list";
import { ProcurementTicketBody } from "@/components/procurement/procurement-ticket-body";
import { createProcurementRequest, setProcStatus } from "@/lib/actions/procurement-requests";
import type { ProcRow } from "@/lib/queries/procurement-request-row";
export type { ProcItemRow, ProcRow } from "@/lib/queries/procurement-request-row";

const VIEW_KEY = "procurement:view";

type Dept = { id: number; name: string };
type SiteOpt = { id: number; code: string; name: string };
type Cat = { id: number; code: string; nameTh: string };
type StockPick = PickItem & { canConvertToAsset: boolean };

const PRIORITY_TH: Record<RequestPriority, string> = { low: "ไม่เร่ง", medium: "ปกติ", high: "เร่งด่วน" };
const PRIORITY_CLASS: Record<RequestPriority, string> = {
  low: "bg-muted text-muted-foreground",
  medium: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  high: "bg-red-500/10 text-red-600 dark:text-red-400",
};
const STATUS_CLASS: Record<ProcurementStatus, string> = {
  requested: "bg-slate-500/10 text-slate-600 dark:text-slate-300",
  verified: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  approved: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  ordered: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  received: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
  issued: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  rejected: "bg-red-500/10 text-red-600 dark:text-red-400",
  cancelled: "bg-muted text-muted-foreground",
};

type DialogState =
  | null
  | { type: "create" }
  | { type: "ticket"; row: ProcRow };

export function ProcurementInbox({
  requests, departments, sites, categories, stockPick, vendorNames = [],
}: {
  requests: ProcRow[];
  departments: Dept[];
  sites: SiteOpt[];
  categories: Cat[];
  stockPick: StockPick[];
  vendorNames?: string[];
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [pending, startTransition] = useTransition();
  const [, startRow] = useTransition();
  const [view, setView] = useState<"board" | "list">("list");
  const [busyIds, setBusyIds] = useState<ReadonlySet<number>>(new Set());
  const [optimisticRows, applyPatch] = useOptimistic(requests, (state: ProcRow[], patch: { id: number; status: ProcurementStatus }) =>
    state.map((r) => (r.id === patch.id ? { ...r, ...patch } : r))
  );

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ProcurementStatus | "all">("all");
  const statusCounts = useMemo(() => {
    const m: Partial<Record<ProcurementStatus, number>> = {};
    for (const r of optimisticRows) m[r.status] = (m[r.status] ?? 0) + 1;
    return m;
  }, [optimisticRows]);
  const q = search.toLowerCase().trim();
  const searchedRows = useMemo(() => optimisticRows.filter((r) =>
    !q || [r.requestNo, r.reporterName, r.departmentName, ...r.items.map((i) => i.itemDescription)].some((s) => (s ?? "").toLowerCase().includes(q))
  ), [optimisticRows, q]);
  const rows = useMemo(() => (statusFilter === "all" ? searchedRows : searchedRows.filter((r) => r.status === statusFilter)), [searchedRows, statusFilter]);

  useEffect(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === "board" || saved === "list") setView(saved);
  }, []);
  const switchView = (v: "board" | "list") => { setView(v); localStorage.setItem(VIEW_KEY, v); };

  // create form — หลายรายการ
  const [cEmp, setCEmp] = useState<Emp | null>(null);
  const [cDept, setCDept] = useState("");
  const [cNeededBy, setCNeededBy] = useState("");
  const [cReason, setCReason] = useState("");
  const [cPriority, setCPriority] = useState<RequestPriority>("medium");
  const [cItems, setCItems] = useState<ProcItemDraft[]>([blankItemRow()]);
  const [cErr, setCErr] = useState<{ dept?: string; items?: string }>({});

  function reset() {
    setCEmp(null); setCDept(""); setCNeededBy(""); setCReason(""); setCPriority("medium"); setCItems([blankItemRow()]); setCErr({});
  }

  // ตรวจ inline ก่อนส่ง — โชว์ error ใต้ช่องที่ผิด แทน toast แดงอย่างเดียว
  function submitCreate() {
    const err: { dept?: string; items?: string } = {};
    if (!cDept) err.dept = "กรุณาเลือกแผนก";
    const itemErr = validateItems(cItems.map((r) => ({ itemDescription: r.pick.itemDescription, quantity: Number(r.quantity) || 0 })));
    if (itemErr) err.items = itemErr;
    setCErr(err);
    if (err.dept || err.items) return;
    run(() => createProcurementRequest({
      reporterName: cEmp!.fullName,
      requesterEmployeeId: cEmp!.id,
      departmentId: cDept ? Number(cDept) : null,
      neededByDate: cNeededBy || null,
      reason: cReason || null, priority: cPriority,
      items: cItems.map((it) => ({
        itemDescription: it.pick.itemDescription,
        stockItemId: it.pick.stockItemId,
        quantity: Number(it.quantity) || 1,
        categoryId: it.categoryId ? Number(it.categoryId) : null,
        requestKind: it.requestKind,
        oldAssetId: it.requestKind !== "new" ? (it.oldAsset?.id ?? null) : null,
      })),
    }), "สร้างคำขอเรียบร้อย");
  }

  function open(state: DialogState) {
    if (!state || state.type !== "ticket") reset();
    setDialog(state);
  }

  // NB: ต้อง try/catch — ถ้า server action reject (เช่น action-id ไม่ตรงหลัง deploy/รีสตาร์ท,
  // เน็ตหลุด) จะเด้ง error boundary โชว์ "ref: <digest>" แทน toast ที่อ่านรู้เรื่อง
  function run(fn: () => Promise<{ success: boolean; error?: string }>, msg: string) {
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.success) { toast.success(msg); setDialog(null); reset(); }
        else toast.error(res.error ?? "เกิดข้อผิดพลาด");
      } catch {
        sessionErrorToast();
      }
    });
  }

  const trow = dialog?.type === "ticket" ? dialog.row : null;

  const onDropCard = (id: number, col: ProcColumnKey) => {
    const row = rows.find((r) => r.id === id);
    if (!row) return;
    if (procColumnOf(row.status) === col) return;
    if (PROC_CLOSED.includes(row.status)) return;
    if (col === "issued") {
      open({ type: "ticket", row });
      toast.info("เปิดใบเพื่อจ่ายรายการ");
      return;
    }
    if (col === "rejected") {
      // ตีกลับ/ยกเลิกต้องมีเหตุผล — เปิดใบให้กรอก ไม่เปลี่ยนสถานะเงียบ ๆ
      open({ type: "ticket", row });
      toast.info("เปิดใบเพื่อตีกลับ/ยกเลิก (ระบุเหตุผล)");
      return;
    }
    setBusyIds((s) => new Set(s).add(id));
    startRow(async () => {
      applyPatch({ id, status: col });
      try {
        const res = await setProcStatus(id, col as "requested" | "verified" | "ordered");
        if (res.success) { toast.success("อัปเดตสถานะแล้ว"); router.refresh(); }
        else toast.error(res.error ?? "เกิดข้อผิดพลาด");
      } finally {
        setBusyIds((s) => { const n = new Set(s); n.delete(id); return n; });
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {rows.length === optimisticRows.length ? `${rows.length} คำขอ` : `${rows.length} / ${optimisticRows.length} คำขอ`}
        </p>
        <div className="flex items-center gap-2">
          <a href="/procurement-request" target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-foreground/[0.04]">
            <ExternalLink className="h-4 w-4" /> เปิดฟอร์มพนักงาน
          </a>
          <Button variant="primary" size="sm" className="gap-1.5" onClick={() => open({ type: "create" })}>
            <Plus className="h-4 w-4" /> สร้างคำขอ (IT คีย์เอง)
          </Button>
          <div className="flex items-center gap-0.5 rounded-xl border border-border p-0.5" role="group" aria-label="รูปแบบการแสดงผล">
            {([["board", LayoutGrid, "บอร์ด"], ["list", List, "รายการ"]] as const).map(([v, Icon, label]) => (
              <button key={v} onClick={() => switchView(v)} aria-pressed={view === v}
                className={cn("flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                  view === v ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}>
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหา เลขที่/ผู้ขอ/แผนก/อุปกรณ์…"
          className="h-8 w-56 rounded-lg border border-border bg-card/60 px-2.5 text-xs focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15" />
        {view === "board" && (<>
          <button onClick={() => setStatusFilter("all")} className={cn("rounded-full px-2.5 py-1 text-xs", statusFilter === "all" ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>ทั้งหมด ({optimisticRows.length})</button>
          {(Object.keys(statusCounts) as ProcurementStatus[]).map((s) => (
            <button key={s} onClick={() => setStatusFilter((cur) => (cur === s ? "all" : s))}
              className={cn("rounded-full px-2.5 py-1 text-xs", statusFilter === s ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
              {PROC_STATUS_TH[s]} ({statusCounts[s]})
            </button>
          ))}
        </>)}
      </div>

      {view === "board" ? (
        <ProcurementBoard rows={rows} busyIds={busyIds} onDropCard={onDropCard} onOpen={(row) => open({ type: "ticket", row })} />
      ) : (
        <RequisitionList rows={searchedRows} onOpen={(row) => open({ type: "ticket", row })} />
      )}

      {/* ── สร้างคำร้อง (IT คีย์เอง) — หลายรายการ ── */}
      <Dialog open={dialog?.type === "create"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>สร้างคำขอเบิกอุปกรณ์</DialogTitle>
            <DialogDescription>IT คีย์คำขอแทนพนักงาน — ขอหลายอย่างในใบเดียวได้</DialogDescription>
          </DialogHeader>
          <div className="grid max-h-[70vh] gap-3 overflow-y-auto pr-1">
            <div className="grid grid-cols-2 gap-3">
              <Field label="ชื่อผู้ขอ *">
                <EmployeeCombobox value={cEmp} onChange={(e) => { setCEmp(e); if (e?.department) { const d = departments.find((x) => x.name === e.department); if (d) setCDept(String(d.id)); } }} allowCustom={false} />
              </Field>
              <Field label="แผนก" error={cErr.dept}>
                <Select value={cDept} onChange={(e) => { setCDept(e.target.value); if (cErr.dept) setCErr((p) => ({ ...p, dept: undefined })); }}>
                  <option value="">— เลือกแผนก —</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
            </div>
            <div>
              <ItemRowsEditor value={cItems} onChange={(v) => { setCItems(v); if (cErr.items) setCErr((p) => ({ ...p, items: undefined })); }} stockItems={stockPick}
                categories={categories.map((c) => ({ id: c.id, label: `${c.code} · ${c.nameTh}` }))} showCategory showOnHand maxRows={20} />
              {cErr.items && <p className="mt-1 text-xs text-destructive">{cErr.items}</p>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="ความเร่งด่วน">
                <Select value={cPriority} onChange={(e) => setCPriority(e.target.value as RequestPriority)}>
                  <option value="low">ไม่เร่ง</option>
                  <option value="medium">ปกติ</option>
                  <option value="high">เร่งด่วน</option>
                </Select>
              </Field>
              <Field label="ต้องการภายใน"><DatePicker value={cNeededBy} onChange={setCNeededBy} placeholder="วันที่" /></Field>
            </div>
            <Field label="เหตุผล / รายละเอียด"><Textarea value={cReason} onChange={(e) => setCReason(e.target.value)} placeholder="เช่น ตัวเดิมเสีย" /></Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDialog(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" loading={pending} disabled={!cEmp?.fullName?.trim()} onClick={submitCreate}>
              บันทึกคำขอ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── ใบคำขอ (ticket) — รายละเอียด + สถานะ + รายการ ── */}
      <Dialog open={dialog?.type === "ticket"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-2xl">
          {trow && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-base">{trow.requestNo}</span>
                  <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", STATUS_CLASS[trow.status])}>{PROC_STATUS_TH[trow.status]}</span>
                  <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", PRIORITY_CLASS[trow.priority])}>{PRIORITY_TH[trow.priority]}</span>
                  <Link href={`/procurement/${trow.requestNo}`} className="ml-auto inline-flex items-center gap-1 text-2xs font-normal text-muted-foreground hover:text-primary">
                    <ExternalLink className="h-3 w-3" aria-hidden="true" /> เปิดเต็มหน้า
                  </Link>
                </DialogTitle>
                <DialogDescription>ผู้ขอ: {trow.reporterName} · {trow.items.length} รายการ</DialogDescription>
              </DialogHeader>

              <ProcurementTicketBody
                row={trow} departments={departments} sites={sites} categories={categories} stockPick={stockPick} vendorNames={vendorNames}
                onClose={() => setDialog(null)}
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
```

  **สรุปสิ่งที่เปลี่ยนจากไฟล์เดิม:** ลบ `ProcItemRow`/`ProcRow` type ในไฟล์ (ย้ายไป Task 1), ลบ state/ฟังก์ชัน
  ที่ใช้แค่ในใบคำขอ (`rejectReason`, `rejecting`, `linkCopied`, `issuing`, `runItem`, `confirmRun`,
  `copyProcTrackLink`, `trowClosed`, `panelItems`, `stockById`), ลบ import ที่ไม่ใช้แล้ว (`Input`,
  `ThumbsDown, Trash2, Ban, Link2, Check, RotateCcw`, `formatTrackToken`, `RequestItemsPanel/PanelItem`,
  `IssueItemDialog/IssueItem`, `PROC_INTERIM`, `type ItemStatus`, server actions ที่ย้ายออกทั้งหมดยกเว้น
  `setProcStatus` ที่ `onDropCard` ยังใช้), เพิ่ม `import Link from "next/link"` และ `ProcurementTicketBody`
  `run()` ในไฟล์นี้เก็บไว้เหมือนเดิมเพราะ `submitCreate` ยังใช้ (ปิด create dialog + reset create form)
  — เป็นฟังก์ชันคนละตัวกับ `run()` ใน `ProcurementTicketBody` โดยเจตนา (reset เป้าหมายคนละอัน)

- [ ] **Step 3: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "procurement"
```
คาดว่า: ไม่มี output

- [ ] **Step 4: ตรวจด้วยตา**

`npm run dev` → `/procurement` → เปิดใบจากบอร์ด/รายการ → dialog แสดงเหมือนเดิมทุกอย่าง (ข้อมูลคำขอ,
อัปเดตสถานะ, รายการ, ปุ่ม action, จ่ายรายการ) → ปุ่ม "เปิดเต็มหน้า" มุมขวาบนของ dialog title กด (จะ 404
ชั่วคราวจนกว่า Task 3 เสร็จ ปกติ) → ทดสอบ flow เดิมทั้งหมดยังทำงาน: ตีกลับ, ยกเลิกคำขอ, เปิดเคสใหม่, ลบ,
จ่ายรายการ, ตัดรายการ, ตั้งรอของเข้า, สร้างคำขอใหม่ (IT คีย์เอง), บอร์ด drag-and-drop

- [ ] **Step 5: Commit**

```bash
git add src/components/procurement/procurement-ticket-body.tsx "src/app/(main)/procurement/procurement-inbox.tsx"
git commit -m "$(cat <<'EOF'
refactor(procurement): extract ticket dialog content into ProcurementTicketBody

Pulls the "ข้อมูลคำขอ / อัปเดตสถานะ / รายการ / ปุ่ม action" block out of
ProcurementInbox's ticket Dialog into a standalone component that owns its
own custody-adjacent local state (reject flow, track-link copy feedback,
issue-item dialog). The dialog now renders it with onClose to close
itself on success; Task 3's full-page route will render the same
component without onClose. Adds a "เปิดเต็มหน้า" link in the dialog title
pointing at the new route (404s until Task 3 lands, expected).

run()/runItem() moved into the extracted component call router.refresh()
unconditionally, since the server actions' revalidatePath("/procurement")
doesn't cover the upcoming /procurement/[requestNo] route.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: `/procurement/[requestNo]` — หน้าใบเต็ม

**Files:**
- Create: `src/app/(main)/procurement/[requestNo]/page.tsx`

**Interfaces:**
- Consumes: `toProcRow` (Task 1), `ProcurementTicketBody` (Task 2)
- Produces: route `/procurement/[requestNo]` — ปลายทางของปุ่ม "เปิดเต็มหน้า" จาก Task 2

- [ ] **Step 1: สร้างหน้าใบเต็ม**

```tsx
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { BackLink } from "@/components/ui/back-link";
import { cn } from "@/lib/utils";
import { PROC_STATUS_TH } from "@/lib/procurement";
import { toProcRow } from "@/lib/queries/procurement-request-row";
import { ProcurementTicketBody } from "@/components/procurement/procurement-ticket-body";
import type { ProcurementStatus, RequestPriority } from "@prisma/client";

export const dynamic = "force-dynamic";

const PRIORITY_TH: Record<RequestPriority, string> = { low: "ไม่เร่ง", medium: "ปกติ", high: "เร่งด่วน" };
const PRIORITY_CLASS: Record<RequestPriority, string> = {
  low: "bg-muted text-muted-foreground",
  medium: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  high: "bg-red-500/10 text-red-600 dark:text-red-400",
};
const STATUS_CLASS: Record<ProcurementStatus, string> = {
  requested: "bg-slate-500/10 text-slate-600 dark:text-slate-300",
  verified: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  approved: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  ordered: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  received: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
  issued: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  rejected: "bg-red-500/10 text-red-600 dark:text-red-400",
  cancelled: "bg-muted text-muted-foreground",
};

export default async function ProcurementDetailPage({ params }: { params: Promise<{ requestNo: string }> }) {
  const { requestNo } = await params;

  const request = await prisma.procurementRequest.findUnique({
    where: { requestNo },
    include: {
      department: { select: { name: true } },
      items: { orderBy: { lineNo: "asc" }, include: { category: { select: { code: true, nameTh: true } } } },
    },
  });
  if (!request || request.deletedAt) notFound();

  const [departments, sites, stockItems, vendors, categories] = await Promise.all([
    prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.site.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.stockItem.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, onHand: true, unit: true, canConvertToAsset: true, category: { select: { nameTh: true } } } }),
    prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    prisma.assetCategory.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, nameTh: true } }),
  ]);
  const stockPick = stockItems.map((s) => ({ id: s.id, name: s.name, category: s.category?.nameTh ?? null, inStock: s.onHand > 0, onHand: s.onHand, canConvertToAsset: s.canConvertToAsset }));

  const assetIds = [
    ...request.items.map((i) => i.createdAssetId),
    ...request.items.map((i) => i.oldAssetId),
  ].filter((x): x is number => x != null);
  const assets = assetIds.length
    ? await prisma.asset.findMany({ where: { id: { in: assetIds } }, select: { id: true, assetId: true, deviceName: true } })
    : [];
  const assetById = new Map(assets.map((a) => [a.id, a]));

  const row = toProcRow(request, assetById);

  return (
    <div className="flex flex-col">
      <TopBar title={`คำขอเบิก ${row.requestNo}`} subtitle={`ผู้ขอ: ${row.reporterName}${row.departmentName ? ` · ${row.departmentName}` : ""}`} />
      <div className="flex-1 space-y-4 p-6">
        <BackLink href="/procurement" label="กลับหน้าคำขอเบิกอุปกรณ์" />

        <div className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-primary/12 via-card to-card p-5">
          <div className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-primary/10 blur-3xl" />
          <div className="relative flex flex-wrap items-center gap-2">
            <span className="font-mono text-lg tracking-tight text-primary">{row.requestNo}</span>
            <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", STATUS_CLASS[row.status])}>{PROC_STATUS_TH[row.status]}</span>
            <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", PRIORITY_CLASS[row.priority])}>{PRIORITY_TH[row.priority]}</span>
          </div>
        </div>

        <ProcurementTicketBody row={row} departments={departments} sites={sites} categories={categories} stockPick={stockPick} vendorNames={vendors.map((v) => v.name)} />
      </div>
    </div>
  );
}
```

  > `STATUS_CLASS`/`PRIORITY_CLASS`/`PRIORITY_TH` ซ้ำกับที่อยู่ใน `procurement-inbox.tsx` โดยตั้งใจ — ดู
  > Global Constraints ด้านบน (แพตเทิร์นเดิมของโค้ดเบสนี้ที่ประกาศค่าคงที่ชุดนี้แยกกันในหลายไฟล์อยู่แล้ว)
  >
  > ไม่ส่ง `onClose` ให้ `ProcurementTicketBody` — ปุ่ม "ปิด" ท้าย footer จะไม่แสดง (ตรงตาม logic
  > `{onClose && !rejecting && <Button ...>ปิด</Button>}` ใน Task 2) เพราะหน้านี้ไม่มีอะไรให้ปิด

- [ ] **Step 2: ตรวจ type**

```bash
npx tsc --noEmit 2>&1 | grep -E "procurement"
```
คาดว่า: ไม่มี output

- [ ] **Step 3: ตรวจด้วยตา**

เปิด `/procurement/{requestNo}` ของคำขอที่มีอยู่จริง (ทุกสถานะถ้ามีครบ: `requested`/`verified`/`approved`/
`ordered`/`received`/`issued`/`rejected`/`cancelled`) → หัวข้อ+badge ถูกต้อง → เนื้อหาเหมือนที่เห็นใน dialog
ทุกอย่าง (ไม่มีปุ่ม "ปิด" เพราะไม่มี dialog ให้ปิด) → ทดสอบ action จากหน้านี้ (ตีกลับ/ยกเลิก/จ่ายรายการ)
ทำงานได้ → กด "เปิดเต็มหน้า" จาก dialog ใน `/procurement` แล้วมาถึงหน้านี้จริง → `/procurement/PR-9999-9999`
(เลขที่ไม่มีจริง) → 404

- [ ] **Step 4: Commit**

```bash
git add "src/app/(main)/procurement/[requestNo]/page.tsx"
git commit -m "$(cat <<'EOF'
feat(procurement): add a full-page, shareable /procurement/[requestNo] detail route

Reuses ProcurementTicketBody (Task 2) and toProcRow() (Task 1) — no new
layout components, no duplicated data-mapping logic. Same pattern already
used for /maintenance/[visitNo] and /loans/[loanNo].

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: ตรวจรวม

**Files:** ไม่แก้ไฟล์ — ตรวจอย่างเดียว

- [ ] **Step 1: รันเทสทั้งชุด**

```bash
npm test
```
คาดว่า: PASS ทั้งหมด — ไม่มีเทสใหม่ในแผนนี้ (UI wiring + data-mapping ตรงไปตรงมา ไม่มี branching ที่ควรค่า
แก่การเขียนเทสแยก เหมือนที่ `procurement/page.tsx`'s row-mapping เดิมไม่มีเทสมาตั้งแต่ต้น)

- [ ] **Step 2: ตรวจ type ทั้งโปรเจกต์**

```bash
npx tsc --noEmit 2>&1 | grep -iE "procurement" || echo "ไม่มี error ในไฟล์ของแผนนี้"
```
คาดว่า: `ไม่มี error ในไฟล์ของแผนนี้`

- [ ] **Step 3: ทดสอบ flow เต็มด้วยตา**

| # | สิ่งที่ต้องเห็น |
|---|---|
| 1 | `/procurement` ทุกอย่างทำงานเหมือนก่อนแก้ (บอร์ด/รายการ/ค้นหา/สร้างคำขอ/dialog ใบคำขอ) |
| 2 | ปุ่ม "เปิดเต็มหน้า" ใน dialog พาไปหน้าใบเต็มถูกใบ |
| 3 | หน้าใบเต็มทำ action ได้ครบเหมือน dialog (ตีกลับ/ยกเลิก/เปิดเคสใหม่/ลบ/จ่ายรายการ/ตัดรายการ/ตั้งรอของเข้า/อัปเดตสถานะ) และรีเฟรชข้อมูลถูกต้องหลัง action สำเร็จ |
| 4 | ตรวจทั้ง **light และ dark mode** |
| 5 | มือถือ 375px — dialog และหน้าเต็มใช้งานได้ปกติ |
| 6 | Regression: `procurement-board.tsx`/`requisition-list.tsx` ยัง import `ProcRow` จาก `./procurement-inbox` ได้ปกติ ไม่มี type error |
