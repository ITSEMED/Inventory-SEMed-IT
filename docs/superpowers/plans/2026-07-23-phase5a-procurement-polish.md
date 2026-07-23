# เฟส 5a — Procurement polish — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** procurement — เพิ่มปุ่มคัดลอกลิงก์ติดตาม + ค้นหา/chip นับสถานะใน toolbar + แถวรายละเอียดมากขึ้น (board+drag มีอยู่แล้ว ไม่แตะ)

**Architecture:** แก้เฉพาะ `procurement-inbox.tsx` (client). reuse RQ patterns (copyTrackLink, count-chips). ไม่มี schema change

**Tech Stack:** Next.js 14, TS, server actions (ไม่แตะ)

## Global Constraints
- **ไม่แตะ** board drag logic / status actions / create form (ทำงานแล้ว)
- procurement public track route = **`/track-request/${token}`** (ไม่ใช่ `/track/`)
- filter ต้องส่งเข้า **ทั้ง list table และ board** (ไม่งั้น board แสดงไม่ตรง filter)
- **Test:** ไม่มี harness → gate = `npx tsc --noEmit` + manual. ไม่มี unit test ใหม่
- branch `feat/phase5a-procurement-quickwins`; commit ทีละ task

---

### Task 1: Copy tracking link + richer list rows

**Files:** Modify `src/app/(main)/procurement/procurement-inbox.tsx`

- [ ] **Step 1: อ่าน RQ copyTrackLink ที่จะ mirror**

อ่าน `src/app/(main)/repairs/requests/request-detail-dialog.tsx` lines ~22-40, 111-120 (copyTrackLink + UI + `formatTrackToken` import จาก `@/lib/track-token` + icon Link2/Check).

- [ ] **Step 2: เพิ่มปุ่มคัดลอกลิงก์ใน ticket dialog**

ใน `procurement-inbox.tsx`:
- import `formatTrackToken` จาก `@/lib/track-token`; import `Link2, Check` จาก `lucide-react`
- ใน component เพิ่ม state `const [linkCopied, setLinkCopied] = useState(false)`
- helper:
```ts
async function copyProcTrackLink(token: string) {
  try { await navigator.clipboard.writeText(`${window.location.origin}/track-request/${token}`); setLinkCopied(true); setTimeout(() => setLinkCopied(false), 1500); } catch {}
}
```
- ที่ `<Detail label="รหัสติดตาม" value={trow.trackToken ?? "—"} mono />` (~line 388): แทน/เสริมด้วยบล็อกที่มี token (formatTrackToken) + ปุ่ม เมื่อ `trow.trackToken`:
```tsx
{trow.trackToken ? (
  <div className="grid gap-1">
    <span className="text-xs text-muted-foreground">รหัสติดตาม</span>
    <div className="flex items-center gap-2">
      <span className="font-mono text-sm">{formatTrackToken(trow.trackToken)}</span>
      <Button variant="outline" size="sm" className="gap-1" onClick={() => copyProcTrackLink(trow.trackToken!)}>
        {linkCopied ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
        {linkCopied ? "คัดลอกแล้ว" : "คัดลอกลิงก์ติดตาม"}
      </Button>
    </div>
  </div>
) : (<Detail label="รหัสติดตาม" value="—" mono />)}
```
(ปรับ markup ให้เข้ากับ layout Detail เดิมของ dialog)

- [ ] **Step 3: แถวรายการรายละเอียดเพิ่ม (list table)**

ในแถวตาราง (~lines 265-290):
- col อุปกรณ์ (277-281): ใต้ `itemDescription × quantity` เพิ่ม `{r.categoryLabel && <div className="text-2xs text-muted-foreground">{r.categoryLabel}</div>}` และ `{r.reason && <div className="text-2xs text-muted-foreground truncate max-w-[220px]">เหตุผล: {r.reason}</div>}`
- ถ้า `["ordered","received"].includes(r.status)` และมี `r.poNumber`/`r.vendorName` → เพิ่ม `<div className="text-2xs text-muted-foreground">PO: {r.poNumber ?? "-"}{r.vendorName ? ` · ${r.vendorName}` : ""}</div>`
- col ผู้ขอ (273-276): `{r.reporterPhone && <div className="text-2xs text-muted-foreground">{r.reporterPhone}</div>}`
> ใช้ text-2xs muted กันแถวสูงเกิน

- [ ] **Step 4: typecheck + commit**
```bash
npx tsc --noEmit
git add src/app/\(main\)/procurement/procurement-inbox.tsx
git commit -m "feat: procurement copy-tracking-link button + richer list rows"
```

---

### Task 2: Toolbar search + status count-chips (filter list + board)

**Files:** Modify `src/app/(main)/procurement/procurement-inbox.tsx`

- [ ] **Step 1: อ่าน RQ count-chips ที่จะ mirror**

อ่าน `src/app/(main)/repairs/requests/requests-inbox.tsx` lines ~105-124, 147-169 (baseFiltered/colCounts, search input, status chips, columnFilter toggle).

- [ ] **Step 2: เพิ่ม search + statusFilter state + filteredRows**

ใน `ProcurementInbox`:
- import `PROC_STATUS_TH` (มี import อยู่แล้ว) + `ProcurementStatus` type
- state: `const [search, setSearch] = useState("")` + `const [statusFilter, setStatusFilter] = useState<ProcurementStatus | "all">("all")`
- นับต่อสถานะ (base = `requests`):
```ts
const statusCounts = useMemo(() => {
  const m: Partial<Record<ProcurementStatus, number>> = {};
  for (const r of requests) m[r.status] = (m[r.status] ?? 0) + 1;
  return m;
}, [requests]);
```
- `filteredRows`:
```ts
const q = search.toLowerCase().trim();
const filteredRows = useMemo(() => requests.filter((r) => {
  if (statusFilter !== "all" && r.status !== statusFilter) return false;
  if (q && ![r.requestNo, r.reporterName, r.departmentName, r.itemDescription].some((s) => (s ?? "").toLowerCase().includes(q))) return false;
  return true;
}), [requests, statusFilter, q]);
```
- **แทน `rows` ที่ส่งเข้า table และ board ด้วย `filteredRows`** (จุด render list rows + `<ProcurementBoard rows={...}>`). ปรับ count "{rows.length} คำขอ" ให้แสดง filtered/total ถ้าเหมาะ

- [ ] **Step 3: UI — search box + status chips ใน toolbar**

ใน toolbar (~lines 224-243) เพิ่มแถวใต้ปุ่ม:
```tsx
<div className="flex flex-wrap items-center gap-2">
  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหา เลขที่/ผู้ขอ/แผนก/อุปกรณ์…"
    className="h-8 w-56 rounded-lg border border-border bg-card/60 px-2.5 text-xs focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15" />
  <button onClick={() => setStatusFilter("all")} className={cn("rounded-full px-2.5 py-1 text-xs", statusFilter === "all" ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>ทั้งหมด ({requests.length})</button>
  {(Object.keys(statusCounts) as ProcurementStatus[]).map((s) => (
    <button key={s} onClick={() => setStatusFilter((cur) => (cur === s ? "all" : s))}
      className={cn("rounded-full px-2.5 py-1 text-xs", statusFilter === s ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
      {PROC_STATUS_TH[s]} ({statusCounts[s]})
    </button>
  ))}
</div>
```
(`cn` import อยู่แล้ว)

- [ ] **Step 4: typecheck + commit**
```bash
npx tsc --noEmit
git add src/app/\(main\)/procurement/procurement-inbox.tsx
git commit -m "feat: procurement toolbar search + status count-chips (filters list + board)"
```
> **Manual check:** พิมพ์ค้นหา → กรอง; คลิก chip → เหลือสถานะนั้น (ทั้ง list + board); board ยังลากได้

---

## Self-Review Notes
- **Spec coverage:** copy-link (§4.1) → Task1.2; richer rows (§4.3) → Task1.3; toolbar filter (§4.2) → Task2. ครบ
- **ความเสี่ยง:** ต้องส่ง `filteredRows` เข้า board ด้วย (ไม่งั้น board ไม่ตรง filter); ไม่แตะ drag logic; route `/track-request/` ให้ถูก
- **Manual verify:** copy-link URL ถูก, filter ทำงาน list+board, board drag ไม่ regression
