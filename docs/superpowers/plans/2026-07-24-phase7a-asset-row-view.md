# Phase 7a — Asset Row View + Care Chips Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เพิ่มมุมมอง "แถว" (compact rows) ให้หน้ารายการอุปกรณ์ ขับด้วย config ต่อ variant พร้อมแถบ "ต้องดูแล" ที่กดกรองได้ โดยรอบแรกเปิดใช้เฉพาะหมวดคอมพิวเตอร์ และไม่กระทบหน้าอื่นที่ใช้ DataTable

**Architecture:** ขยาย `DataTable` ให้รับ `views` (มุมมองทางเลือกหลายแบบ แทน `cardView` ตัวเดียว) พร้อมส่ง state การเลือกออกไปทาง `ViewCtx` และจำมุมมองล่าสุดใน localStorage · ตัวเรนเดอร์ "แถว" อ่านทุกอย่างจาก config ไม่รู้จักหมวดใด ๆ · แถบ "ต้องดูแล" อยู่นอก DataTable โดย `AssetListTable` กรอง `data` ก่อนส่งเข้า แล้วสร้าง `statusFilters` จากชุดเดียวกัน ตัวเลขจึงตรงเสมอ

**Tech Stack:** Next.js 14 App Router, TypeScript, React 18, Tailwind, shadcn/ui, `tsx --test`

**Spec:** [docs/superpowers/specs/2026-07-23-phase7a-asset-row-view-design.md](../specs/2026-07-23-phase7a-asset-row-view-design.md)

## Global Constraints

- **ห้าม hardcode สีสถานะเป็น hex** — ใช้ `statusConfig` / `StatusBadge` เดิมจาก `asset-table-shared.tsx` · แถบสีเรืองแสงใช้ Tailwind class + `shadow-[0_0_8px_currentColor]`
- **ห้ามทำหน้าอื่นที่ใช้ DataTable พัง** — DataTable ถูกใช้โดย 4 component (`asset-list-table`, `logs-view`, `pm-table`, `stock-table`) · การเปลี่ยนทั้งหมดต้องเป็น optional prop ที่ค่า default = พฤติกรรมเดิมเป๊ะ
- **`cardView` เดิมต้องยังทำงาน** — แปลงเป็น `views` ภายใน DataTable โดยไม่ลบ prop `cardView` (ทำ backward-compat) หรือแก้จุดเรียกใช้เดียว (`asset-list-table`) ให้ใช้ `views` — เลือกอย่างหลัง (มีจุดเรียกเดียว)
- **`edrInstalled == null` (ยังไม่กรอกข้อมูล) ไม่นับเป็น "ไม่มี EDR"** · **`warrantyEnd == null` ไม่นับเป็น "ประกันหมดอายุ"**
- **ไม่แตะ schema · ไม่มี migration · ไม่แก้ `getCategoryAssets`** — ฟิลด์ที่ต้องใช้มีครบใน `AssetRow` แล้ว
- **ห้ามรัน `npm run build` ขณะ `next dev` ทำงาน** · ใช้ `npx tsc --noEmit` เป็นด่านตรวจ (โปรเจกต์นี้ไม่มี eslint config — `npm run lint` เด้ง prompt ใช้ไม่ได้)
- ขนาดตัวอักษรเล็กสุด `text-2xs` · แถวกับหัวตารางใช้ grid template เดียวกันเสมอ (export ค่าเดียวใช้ร่วม)
- หมวดที่ไม่มี config → ปุ่ม "แถว" ไม่โผล่และไม่มีแถบ "ต้องดูแล" (หน้าอื่นทำงานเหมือนเดิม)

---

## File Structure

| ไฟล์ | สถานะ | ความรับผิดชอบ |
|---|---|---|
| `src/components/assets/asset-row-config.ts` | สร้าง | ตรรกะบริสุทธิ์: `CARE`, `careCounts`, `ROW_CONFIG`, chips ต่อ variant |
| `src/components/assets/asset-row-config.test.ts` | สร้าง | unit test |
| `src/components/assets/asset-row-view.tsx` | สร้าง | ตัวเรนเดอร์มุมมอง "แถว" (หัวตาราง + แถว + checkbox) |
| `src/components/assets/care-chips.tsx` | สร้าง | แถบ "ต้องดูแล" — นับ + กดกรอง |
| `src/components/ui/data-table.tsx` | แก้ | `views` + `ViewCtx` + จำมุมมอง + ปุ่มเรียงสำหรับ view |
| `src/components/assets/asset-list-table.tsx` | แก้ | ส่ง `views`, ถือ state care chip, กรอง data, เพิ่ม sortable |

---

### Task 1: `asset-row-config.ts` — ตรรกะบริสุทธิ์ + test

**Files:**
- Create: `src/components/assets/asset-row-config.ts`
- Test: `src/components/assets/asset-row-config.test.ts`

**Interfaces:**
- Consumes: `AssetRow` จาก `./asset-list-table` (type-only import)
- Produces:
  - `type ChipTone = "neutral" | "good" | "bad"`
  - `type Chip = { label: string; tone: ChipTone }`
  - `type CareRule = { key: string; label: string; tone: "red" | "orange" | "slate" | "amber"; match: (r: AssetRow) => boolean }`
  - `type RowConfig = { typeBadge?: (r: AssetRow) => string | null; chips: (r: AssetRow) => Chip[]; care: CareRule[] }`
  - `type RowVariant` (= Variant ของ asset-list-table — นิยามซ้ำเป็น string union ที่นี่เพื่อเลี่ยง circular)
  - `CARE: Record<"warrantyExpired" | "unassigned" | "inRepair" | "noEdr", CareRule>`
  - `ROW_CONFIG: Partial<Record<RowVariant, RowConfig>>` (รอบแรกมีแค่ `computer`)
  - `careCounts(rows: AssetRow[], rules: CareRule[]): Record<string, number>`

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

สร้าง `src/components/assets/asset-row-config.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { CARE, ROW_CONFIG, careCounts } from "./asset-row-config";
import type { AssetRow } from "./asset-list-table";

/** วันเมื่อวาน/พรุ่งนี้แบบคงที่ (relative to a fixed "today" ที่ไม่ผูกกับนาฬิกาจริง) */
const PAST = "2020-01-01";
const FUTURE = "2999-01-01";

function asset(p: Partial<AssetRow>): AssetRow {
  return {
    id: p.id ?? 1, assetId: p.assetId ?? "11001001", itemType: null, deviceName: null,
    brand: null, series: null, serialNo: null, location: null, status: p.status ?? "active",
    warrantyEnd: p.warrantyEnd ?? null, assignedDate: null, purchasePrice: null, remark: null,
    assignedEmployee: p.assignedEmployee ?? null, department: null,
    edrInstalled: p.edrInstalled, deviceType: p.deviceType ?? null,
    osLicenseType: p.osLicenseType ?? null,
  } as AssetRow;
}

test("warrantyExpired: null ไม่นับ / อดีตนับ / อนาคตไม่นับ", () => {
  assert.equal(CARE.warrantyExpired.match(asset({ warrantyEnd: null })), false);
  assert.equal(CARE.warrantyExpired.match(asset({ warrantyEnd: PAST })), true);
  assert.equal(CARE.warrantyExpired.match(asset({ warrantyEnd: FUTURE })), false);
});

test("noEdr: false นับ / true ไม่นับ / null ไม่นับ", () => {
  assert.equal(CARE.noEdr.match(asset({ edrInstalled: false })), true);
  assert.equal(CARE.noEdr.match(asset({ edrInstalled: true })), false);
  assert.equal(CARE.noEdr.match(asset({ edrInstalled: null })), false);
});

test("unassigned: ไม่มีผู้ใช้นับ / มีผู้ใช้ไม่นับ", () => {
  assert.equal(CARE.unassigned.match(asset({ assignedEmployee: null })), true);
  assert.equal(CARE.unassigned.match(asset({ assignedEmployee: { fullName: "ก" } })), false);
});

test("inRepair: status repair นับ / อื่นไม่นับ", () => {
  assert.equal(CARE.inRepair.match(asset({ status: "repair" })), true);
  assert.equal(CARE.inRepair.match(asset({ status: "active" })), false);
});

test("careCounts นับครบทุกกฎในชุดเดียว", () => {
  const rows = [
    asset({ id: 1, warrantyEnd: PAST, edrInstalled: false, assignedEmployee: null }),
    asset({ id: 2, status: "repair", edrInstalled: true, assignedEmployee: { fullName: "ข" } }),
  ];
  const c = careCounts(rows, ROW_CONFIG.computer!.care);
  assert.equal(c.warrantyExpired, 1);
  assert.equal(c.noEdr, 1);
  assert.equal(c.unassigned, 1);
  assert.equal(c.inRepair, 1);
});

test("ROW_CONFIG.computer.chips: ครบ 3 ชิปเมื่อข้อมูลครบ", () => {
  const chips = ROW_CONFIG.computer!.chips(asset({ deviceName: "PC-10-01", osLicenseType: "OEM", edrInstalled: true } as Partial<AssetRow>));
  assert.equal(chips.length, 3);
  assert.equal(chips[2].label, "EDR");
  assert.equal(chips[2].tone, "good");
});

test("ROW_CONFIG.computer.chips: ตัดชิปที่ข้อมูลว่าง + EDR null ไม่มีชิป", () => {
  const chips = ROW_CONFIG.computer!.chips(asset({ deviceName: null, osLicenseType: null, edrInstalled: null } as Partial<AssetRow>));
  assert.equal(chips.length, 0);
});

test("ROW_CONFIG.computer.chips: edr=false → ชิป 'ไม่มี EDR' tone bad", () => {
  const chips = ROW_CONFIG.computer!.chips(asset({ edrInstalled: false } as Partial<AssetRow>));
  assert.equal(chips[0].label, "ไม่มี EDR");
  assert.equal(chips[0].tone, "bad");
});
```

- [ ] **Step 2: รันเทสต์ให้เห็นว่าไม่ผ่าน**

Run: `npx tsx --test src/components/assets/asset-row-config.test.ts`
Expected: FAIL — `Cannot find module './asset-row-config'`

- [ ] **Step 3: เขียน implementation**

สร้าง `src/components/assets/asset-row-config.ts`:

```ts
import type { AssetRow } from "./asset-list-table";

export type ChipTone = "neutral" | "good" | "bad";
export type Chip = { label: string; tone: ChipTone };
export type CareTone = "red" | "orange" | "slate" | "amber";
export type CareRule = { key: string; label: string; tone: CareTone; match: (r: AssetRow) => boolean };
export type RowConfig = {
  typeBadge?: (r: AssetRow) => string | null;
  chips: (r: AssetRow) => Chip[];
  care: CareRule[];
};

/** variant ของ asset-list-table — นิยามซ้ำเป็น string union ที่นี่เพื่อเลี่ยง import วน */
export type RowVariant =
  | "computer" | "monitor" | "peripheral" | "accessory" | "ups"
  | "mobile" | "phone" | "tablet" | "accesscontrol" | "network" | "ap" | "generic";

const isExpired = (d: string | Date | null | undefined): boolean => {
  if (!d) return false;
  const t = new Date(d).getTime();
  return Number.isFinite(t) && t < Date.now();
};

/** คลังกฎ "ต้องดูแล" ที่ใช้ซ้ำได้ทุกหมวด (รอบสองหยิบจากตรงนี้) */
export const CARE: Record<"warrantyExpired" | "unassigned" | "inRepair" | "noEdr", CareRule> = {
  warrantyExpired: { key: "warrantyExpired", label: "ประกันหมดอายุ", tone: "red",    match: (r) => isExpired(r.warrantyEnd) },
  noEdr:           { key: "noEdr",           label: "ไม่มี EDR",     tone: "orange", match: (r) => r.edrInstalled === false },
  unassigned:      { key: "unassigned",      label: "ยังไม่ผูกผู้ใช้", tone: "slate",  match: (r) => !r.assignedEmployee },
  inRepair:        { key: "inRepair",        label: "กำลังซ่อม",     tone: "amber",  match: (r) => r.status === "repair" },
};

export function careCounts(rows: AssetRow[], rules: CareRule[]): Record<string, number> {
  const c: Record<string, number> = Object.fromEntries(rules.map((x) => [x.key, 0]));
  for (const r of rows) for (const rule of rules) if (rule.match(r)) c[rule.key]++;
  return c;
}

export const ROW_CONFIG: Partial<Record<RowVariant, RowConfig>> = {
  computer: {
    typeBadge: (r) => r.deviceType ?? null,
    chips: (r) => {
      const out: Chip[] = [];
      if (r.deviceName) out.push({ label: r.deviceName, tone: "neutral" });
      if (r.osLicenseType) out.push({ label: `OS ${r.osLicenseType}`, tone: "neutral" });
      if (r.edrInstalled === true) out.push({ label: "EDR", tone: "good" });
      else if (r.edrInstalled === false) out.push({ label: "ไม่มี EDR", tone: "bad" });
      return out;
    },
    care: [CARE.warrantyExpired, CARE.noEdr, CARE.unassigned, CARE.inRepair],
  },
};
```

- [ ] **Step 4: รันเทสต์ให้ผ่าน**

Run: `npx tsx --test src/components/assets/asset-row-config.test.ts`
Expected: PASS 7 เทสต์

Run: `npm test`
Expected: PASS ทั้งหมด (เห็นเทสต์ใหม่รวมอยู่)

- [ ] **Step 5: Commit**

```bash
git add src/components/assets/asset-row-config.ts src/components/assets/asset-row-config.test.ts
git commit -m "feat: asset row-view config + care rules (computer variant)"
```

---

### Task 2: ขยาย DataTable — `views` + `ViewCtx` + จำมุมมอง + ปุ่มเรียง

**Files:**
- Modify: `src/components/ui/data-table.tsx`

**Interfaces:**
- Produces:
  - `export type ViewCtx<T> = { visibleKeys: Set<string>; selected: ReadonlySet<string | number>; toggle: (key: string | number) => void; toggleAll: (rows: T[]) => void; allSelected: (rows: T[]) => boolean }`
  - prop ใหม่ `views?: { key: string; label: string; icon: ReactNode; render: (rows: T[], ctx: ViewCtx<T>) => ReactNode }[]`
  - `cardView` เดิมยังอยู่ (แต่ `asset-list-table` จะเลิกใช้ หันไปใช้ `views`)
- ผู้บริโภคเดิม (`logs-view`, `pm-table`, `stock-table`) ไม่ส่ง `views` → พฤติกรรมเดิมทุกอย่าง

- [ ] **Step 1: เพิ่ม type + prop + state**

ใน `data-table.tsx` เพิ่ม export type ก่อน `interface DataTableProps`:

```ts
export type ViewCtx<T> = {
  visibleKeys: Set<string>;
  selected: ReadonlySet<string | number>;
  toggle: (key: string | number) => void;
  toggleAll: (rows: T[]) => void;
  allSelected: (rows: T[]) => boolean;
};

export type DataTableView<T> = {
  key: string;
  label: string;
  icon: ReactNode;
  render: (rows: T[], ctx: ViewCtx<T>) => ReactNode;
};
```

เพิ่มใน `interface DataTableProps<T>`:

```ts
  /** มุมมองทางเลือกนอกจากตาราง (เช่น การ์ด/แถว) — ปุ่มสลับโผล่ใน toolbar อัตโนมัติ */
  views?: DataTableView<T>[];
```

เพิ่ม `views` ในพารามิเตอร์ที่ destructure และเปลี่ยน `viewMode` state:

```ts
  views,
```

```ts
  const [viewMode, setViewMode] = useState<string>("table");
```

- [ ] **Step 2: จำมุมมองล่าสุดใน localStorage**

เพิ่ม effect ถัดจาก effect โหลด column visibility (หลังบล็อก `useEffect(... [tableId])`):

```ts
  // จำมุมมองล่าสุด (ตาราง/แถว/การ์ด) — ค่าเริ่มต้นครั้งแรก = view แรกที่ส่งมา
  useEffect(() => {
    if (typeof window === "undefined" || !views || views.length === 0) return;
    const valid = new Set(["table", ...views.map((v) => v.key)]);
    let next = views[0].key; // ครั้งแรก = view แรก (เช่น "row")
    if (tableId) {
      try {
        const raw = localStorage.getItem(`view:${tableId}`);
        if (raw && valid.has(raw)) next = raw;
      } catch {}
    }
    setViewMode(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableId]);

  const changeView = (v: string) => {
    setViewMode(v);
    if (tableId) try { localStorage.setItem(`view:${tableId}`, v); } catch {}
  };
```

- [ ] **Step 3: แทนปุ่มสลับมุมมองใน toolbar**

แทนบล็อก `{cardView && ( … )}` (ปุ่ม Table2/LayoutGrid) ด้วยชุดปุ่มที่สร้างจาก `views`:

```tsx
          {views && views.length > 0 && (
            <div className="flex items-center gap-0.5 rounded-xl border border-border bg-card/50 p-0.5">
              <button onClick={() => changeView("table")} title="มุมมองตาราง"
                className={cn("flex h-8 w-8 items-center justify-center rounded-lg transition-colors",
                  viewMode === "table" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}>
                <Table2 className="h-3.5 w-3.5" />
              </button>
              {views.map((v) => (
                <button key={v.key} onClick={() => changeView(v.key)} title={v.label}
                  className={cn("flex h-8 w-8 items-center justify-center rounded-lg transition-colors",
                    viewMode === v.key ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}>
                  {v.icon}
                </button>
              ))}
            </div>
          )}
```

- [ ] **Step 4: เพิ่มปุ่ม "เรียง" สำหรับมุมมองที่ไม่ใช่ตาราง**

หัวตารางมีการเรียงอยู่แล้ว แต่มุมมอง view ไม่มีหัวคอลัมน์ให้กด — เพิ่มปุ่มเรียงใน toolbar
วางถัดจากปุ่มสลับมุมมอง (ในบล็อก `<div className="flex items-center gap-2">` ก่อน `{toolbar}`):

```tsx
          {views && viewMode !== "table" && sortableColumns.length > 0 && (
            <div className="relative">
              <button onClick={() => setShowSortMenu((s) => !s)}
                className="neb-toolbar-btn flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs transition-colors">
                <ArrowDownWideNarrow className="h-3.5 w-3.5" />
                เรียง: {sortKey ? (columns.find((c) => c.key === sortKey)?.label ?? "—") : "รหัสอุปกรณ์"}
                {sortKey && (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)}
              </button>
              {showSortMenu && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowSortMenu(false)} />
                  <div className="surface absolute right-0 z-50 mt-1 max-h-72 w-48 overflow-y-auto rounded-xl p-1.5 shadow-xl">
                    {sortableColumns.map((c) => (
                      <button key={c.key} onClick={() => { toggleSort(c.key); setShowSortMenu(false); }}
                        className={cn("flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs hover:bg-foreground/[0.05]",
                          sortKey === c.key ? "text-primary" : "text-foreground")}>
                        {c.label}
                        {sortKey === c.key && (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
```

เพิ่ม state + derived ใกล้ ๆ state อื่น:

```ts
  const [showSortMenu, setShowSortMenu] = useState(false);
```

```ts
  const sortableColumns = columns.filter((c) => c.sortable);
```

เพิ่ม `ArrowDownWideNarrow` เข้า import จาก lucide-react (บรรทัด import ด้านบนของไฟล์)

- [ ] **Step 5: เรนเดอร์ view ที่เลือก (แทน grid block)**

แทนบล็อก `{filtered.length > 0 && viewMode === "grid" && cardView && ( … )}` ด้วย:

```tsx
      {/* Custom views (row / card) */}
      {filtered.length > 0 && viewMode !== "table" && (() => {
        const view = views?.find((v) => v.key === viewMode);
        if (!view) return null;
        const ctx: ViewCtx<T> = {
          visibleKeys: new Set(visibleColumns.map((c) => c.key)),
          selected,
          toggle: (key) => setSelected((prev) => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; }),
          toggleAll: (rows) => setSelected((prev) => {
            const all = rows.length > 0 && rows.every((r) => prev.has(getRowKey(r)));
            const n = new Set(prev);
            rows.forEach((r) => all ? n.delete(getRowKey(r)) : n.add(getRowKey(r)));
            return n;
          }),
          allSelected: (rows) => rows.length > 0 && rows.every((r) => selected.has(getRowKey(r))),
        };
        return (
          <div className="space-y-4">
            {view.render(paginated, ctx)}
            {totalPages > 1 && (
              <div className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
                <p className="text-xs text-muted-foreground">
                  แสดง {Math.min((safePage - 1) * perPage + 1, filtered.length)}–{Math.min(safePage * perPage, filtered.length)} จาก {filtered.length} รายการ
                </p>
                <Pagination page={safePage} totalPages={totalPages} onPage={setPage} />
              </div>
            )}
          </div>
        );
      })()}

      {/* Legacy cardView (ยังรองรับผู้เรียกเดิมที่ส่ง cardView ไม่ใช่ views) */}
      {filtered.length > 0 && viewMode === "grid" && cardView && !views && (
        <div className="space-y-4">
          {cardView(paginated, new Set(visibleColumns.map((c) => c.key)))}
          {totalPages > 1 && (
            <div className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
              <p className="text-xs text-muted-foreground">
                แสดง {Math.min((safePage - 1) * perPage + 1, filtered.length)}–{Math.min(safePage * perPage, filtered.length)} จาก {filtered.length} รายการ
              </p>
              <Pagination page={safePage} totalPages={totalPages} onPage={setPage} />
            </div>
          )}
        </div>
      )}
```

หมายเหตุ: ปุ่มสลับ cardView เดิม (Step 3 แทนไปแล้ว) จะไม่โผล่ถ้าไม่มี `views` — แต่ผู้เรียกเดิมที่ส่ง `cardView`
มีแค่ `asset-list-table` ซึ่ง Task 6 จะเปลี่ยนไปใช้ `views` · ดังนั้น legacy block นี้เป็นตาข่ายเผื่อไว้เฉย ๆ
ถ้าตรวจแล้วไม่มีใครใช้ `cardView` โดยไม่ใช้ `views` เลย จะลบทิ้งใน Task 6

- [ ] **Step 6: เปลี่ยนเงื่อนไข table view ให้ครอบคลุม**

แก้เงื่อนไขของบล็อกตาราง จาก `viewMode === "table"` — ไม่ต้องแก้ (ยังถูกต้อง เพราะ view อื่นจับด้วย `!== "table"`)
ตรวจว่า table block ยังเป็น `{filtered.length > 0 && viewMode === "table" && ( … )}` — คงเดิม

- [ ] **Step 7: ตรวจ type**

Run: `npx tsc --noEmit`
Expected: 0 error (ผู้เรียกเดิมยังส่ง `cardView` ได้อยู่)

- [ ] **Step 8: Commit**

```bash
git add src/components/ui/data-table.tsx
git commit -m "feat(data-table): pluggable views with selection context + view persistence + sort menu"
```

---

### Task 3: `care-chips.tsx`

**Files:**
- Create: `src/components/assets/care-chips.tsx`

**Interfaces:**
- Consumes: `CareRule` (Task 1)
- Produces: `<CareChips rules counts active onToggle />` props:
  `{ rules: CareRule[]; counts: Record<string, number>; active: string | null; onToggle: (key: string | null) => void }`

- [ ] **Step 1: สร้างไฟล์**

```tsx
"use client";

import { cn } from "@/lib/utils";
import type { CareRule, CareTone } from "./asset-row-config";

const TONE: Record<CareTone, { num: string; dot: string; ring: string }> = {
  red:    { num: "text-red-600 dark:text-red-400",       dot: "bg-red-500",     ring: "border-red-500/40 bg-red-500/5" },
  orange: { num: "text-orange-600 dark:text-orange-400", dot: "bg-orange-500",  ring: "border-orange-500/40 bg-orange-500/5" },
  slate:  { num: "text-slate-600 dark:text-slate-300",   dot: "bg-slate-400",   ring: "border-slate-400/40 bg-slate-400/5" },
  amber:  { num: "text-amber-600 dark:text-amber-400",   dot: "bg-amber-500",   ring: "border-amber-500/40 bg-amber-500/5" },
};

/** แถบ "ต้องดูแล" — การ์ดตัวเลขที่กดกรองได้ (เลือกทีละอัน) */
export function CareChips({ rules, counts, active, onToggle }: {
  rules: CareRule[];
  counts: Record<string, number>;
  active: string | null;
  onToggle: (key: string | null) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {rules.map((rule) => {
        const n = counts[rule.key] ?? 0;
        const tone = TONE[rule.tone];
        const isActive = active === rule.key;
        const disabled = n === 0;
        return (
          <button key={rule.key} type="button" disabled={disabled}
            onClick={() => onToggle(isActive ? null : rule.key)}
            aria-pressed={isActive}
            aria-label={`กรองเฉพาะ${rule.label} ${n} รายการ`}
            className={cn(
              "flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors",
              isActive ? cn(tone.ring, "ring-2 ring-primary/30") : "border-border hover:border-primary/25",
              disabled && "opacity-40",
            )}>
            <span className={cn("text-2xl font-bold tabular-nums", tone.num)}>{n}</span>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={cn("h-1.5 w-1.5 rounded-full", tone.dot)} />
              {rule.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 2: ตรวจ type**

Run: `npx tsc --noEmit`
Expected: 0 error

- [ ] **Step 3: Commit**

```bash
git add src/components/assets/care-chips.tsx
git commit -m "feat: care-chips bar (clickable status counters)"
```

---

### Task 4: `asset-row-view.tsx`

**Files:**
- Create: `src/components/assets/asset-row-view.tsx`

**Interfaces:**
- Consumes: `ViewCtx` (Task 2), `RowConfig` (Task 1), `AssetRow` + `AssetActions` + `StatusBadge` เดิม
- Produces:
  - `ASSET_ROW_GRID: string`
  - `<AssetRowView rows ctx config variant departments revalidatePath />` — ตัวเรนเดอร์ที่ส่งเข้า `views[].render` โดย wrap เป็น closure ใน asset-list-table (Task 6)

- [ ] **Step 1: สร้างไฟล์**

```tsx
"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { Shield, ShieldOff } from "lucide-react";
import { StatusBadge, statusConfig } from "./asset-table-shared";
import { AssetActions } from "./asset-actions";
import type { AssetRow } from "./asset-list-table";
import type { Chip, RowConfig } from "./asset-row-config";
import type { ViewCtx } from "@/components/ui/data-table";

export const ASSET_ROW_GRID = "grid grid-cols-[32px_1.5fr_2.2fr_1.8fr_1fr_1.4fr] items-center gap-4";

const CHIP_TONE: Record<Chip["tone"], string> = {
  neutral: "border-border bg-muted text-muted-foreground",
  good: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  bad: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400",
};

/** สีแถบซ้าย = สีสถานะ (ผูกกับ statusConfig เดิม) เรืองแสงด้วย currentColor */
const STATUS_BAR: Record<string, string> = {
  active: "bg-emerald-500 text-emerald-500",
  spare: "bg-sky-500 text-sky-500",
  repair: "bg-amber-500 text-amber-500",
  retired: "bg-zinc-500 text-zinc-500",
  lost: "bg-red-500 text-red-500",
};

interface Props {
  rows: AssetRow[];
  ctx: ViewCtx<AssetRow>;
  config: RowConfig;
  departments: { id: number; name: string }[];
  revalidatePath: string;
}

const HEAD = ["ASSET ID", "อุปกรณ์", "ผู้ใช้งาน / แผนก", "สถานะ", "ประกัน · จัดการ"];

export function AssetRowView({ rows, ctx, config, departments, revalidatePath }: Props) {
  return (
    <div className="hidden min-[1000px]:block">
      <div className={cn(ASSET_ROW_GRID, "px-3 pb-2 text-2xs font-semibold uppercase tracking-wide text-muted-foreground/70")}>
        <span className="flex items-center">
          <input type="checkbox" checked={ctx.allSelected(rows)} onChange={() => ctx.toggleAll(rows)}
            aria-label="เลือกทุกอุปกรณ์ในหน้านี้"
            className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
        </span>
        {HEAD.map((h) => <span key={h}>{h}</span>)}
      </div>
      <div>
        {rows.map((r) => (
          <AssetRow key={r.id} r={r} ctx={ctx} config={config} departments={departments} revalidatePath={revalidatePath} />
        ))}
      </div>
    </div>
  );
}

function AssetRow({ r, ctx, config, departments, revalidatePath }: { r: AssetRow; ctx: ViewCtx<AssetRow>; config: RowConfig; departments: { id: number; name: string }[]; revalidatePath: string }) {
  const selected = ctx.selected.has(r.id);
  const brandSeries = [r.brand, r.series].filter(Boolean).join(" ");
  const badge = config.typeBadge?.(r) ?? null;
  const chips = config.chips(r);
  const warExpired = r.warrantyEnd && new Date(r.warrantyEnd).getTime() < Date.now();

  return (
    <div className={cn(ASSET_ROW_GRID, "relative rounded-xl border-b border-border/50 px-3 py-3 transition-colors",
      selected ? "bg-primary/[0.06]" : "hover:bg-muted/40")}>
      {/* ปุ่มโปร่งใสทับทั้งแถว = คลิกที่ไหนก็เปิดหน้ารายละเอียด, Tab เข้าถึงได้ */}
      <Link href={`/assets/item/${r.assetId}`} aria-label={`เปิดรายละเอียด ${r.assetId}`}
        className="absolute inset-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/45" />

      <span className="relative z-10 flex items-center">
        <input type="checkbox" checked={selected} onChange={() => ctx.toggle(r.id)}
          aria-label={`เลือก ${r.assetId}`}
          className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
      </span>

      {/* ASSET ID + badge ชนิด */}
      <div className="pointer-events-none relative flex min-w-0 items-stretch gap-3">
        <span className={cn("w-[3px] shrink-0 rounded-full shadow-[0_0_8px_currentColor]", STATUS_BAR[r.status] ?? STATUS_BAR.spare)} />
        <div className="min-w-0">
          <div className="font-mono text-xs font-medium text-primary">{r.assetId}</div>
          {badge && <span className="mt-0.5 inline-block rounded-md border border-border bg-muted px-1.5 text-2xs text-muted-foreground">{badge}</span>}
        </div>
      </div>

      {/* อุปกรณ์ */}
      <div className="pointer-events-none relative min-w-0">
        <div className="truncate text-xs font-semibold text-foreground">{r.brand ?? "—"} <span className="font-normal text-muted-foreground">{r.series ?? ""}</span></div>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {chips.map((c, i) => (
            <span key={i} className={cn("inline-flex items-center gap-0.5 rounded-md border px-1.5 text-2xs", CHIP_TONE[c.tone])}>
              {c.label === "EDR" && <Shield className="h-2.5 w-2.5" />}
              {c.label === "ไม่มี EDR" && <ShieldOff className="h-2.5 w-2.5" />}
              {c.label}
            </span>
          ))}
        </div>
      </div>

      {/* ผู้ใช้งาน / แผนก */}
      <div className="pointer-events-none relative min-w-0">
        {r.assignedEmployee ? (
          <div className="truncate text-xs text-foreground">{r.assignedEmployee.fullName}</div>
        ) : (
          <div className="truncate text-xs text-muted-foreground/70">— ยังไม่ผูกผู้ใช้</div>
        )}
        <div className="truncate text-2xs text-muted-foreground">{r.department?.name ?? ""}</div>
      </div>

      {/* สถานะ */}
      <div className="pointer-events-none relative"><StatusBadge status={r.status} /></div>

      {/* ประกัน · จัดการ */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className={cn("text-2xs tabular-nums", warExpired ? "font-semibold text-red-600 dark:text-red-400" : r.warrantyEnd ? "text-muted-foreground" : "text-muted-foreground/50")}>
          {r.warrantyEnd ? fmtDate(r.warrantyEnd) : "ไม่มีข้อมูล"}
        </span>
        <AssetActions assetId={r.id} status={r.status} hasUser={!!r.assignedEmployee} departments={departments} revalidatePaths={[revalidatePath]} compact />
      </div>
    </div>
  );
}

function fmtDate(d: string | Date): string {
  try { return new Date(d).toLocaleDateString("th-TH", { year: "2-digit", month: "short", day: "numeric" }); }
  catch { return String(d); }
}
```

หมายเหตุ: `statusConfig` import ไว้เผื่อใช้ตรวจคีย์ — ถ้า tsc เตือน unused ให้เอาออกจาก import (เหลือ `StatusBadge` อย่างเดียว)

- [ ] **Step 2: ตรวจ type**

Run: `npx tsc --noEmit`
Expected: 0 error (ถ้าเตือน unused `statusConfig` → ลบออกจาก import)

- [ ] **Step 3: Commit**

```bash
git add src/components/assets/asset-row-view.tsx
git commit -m "feat: config-driven asset row view renderer"
```

---

### Task 5: ต่อทุกอย่างเข้า `asset-list-table.tsx`

**Files:**
- Modify: `src/components/assets/asset-list-table.tsx`

**Interfaces:**
- Consumes: `ROW_CONFIG` / `careCounts` (Task 1), `CareChips` (Task 3), `AssetRowView` (Task 4), `views`/`ViewCtx` (Task 2)

- [ ] **Step 1: เพิ่ม import + state + กรองด้วย care chip**

เพิ่ม import ที่หัวไฟล์:

```ts
import { useState, useMemo } from "react";
import { Rows3 } from "lucide-react";
import { ROW_CONFIG, careCounts, type RowVariant } from "./asset-row-config";
import { CareChips } from "./care-chips";
import { AssetRowView } from "./asset-row-view";
```

ในตัว component `AssetListTable` เพิ่ม state + derived (ก่อน `const raw:` columns):

```ts
  const [careFilter, setCareFilter] = useState<string | null>(null);
  const rowConfig = ROW_CONFIG[variant as RowVariant];

  // นับ "ต้องดูแล" จากข้อมูลทั้งหมดของหมวด (ก่อนกรอง) — ตัวเลขจึงไม่ยุบเวลากดกรอง
  const care = useMemo(() => (rowConfig ? careCounts(data, rowConfig.care) : {}), [data, rowConfig]);

  // กรองตาม care chip ก่อนส่งเข้า DataTable → statusFilters + ตารางเห็นชุดเดียวกัน
  const rule = rowConfig?.care.find((c) => c.key === careFilter) ?? null;
  const shownData = useMemo(() => (rule ? data.filter((r) => rule.match(r)) : data), [data, rule]);
```

- [ ] **Step 2: เปลี่ยน `data`/`statusFilters` ที่ส่งเข้า DataTable ให้ใช้ `shownData`**

หา `<DataTable ... data={data} ...>` แล้วเปลี่ยนเป็น `data={shownData}` และ
`statusFilters={buildStatusFilters(data)}` → `statusFilters={buildStatusFilters(shownData)}`

- [ ] **Step 3: เพิ่ม sortable ให้ brand / department / status**

ใน array `raw` แก้ 3 คอลัมน์ให้เพิ่ม `sortable: true` + `sortValue`:

```ts
    { key: "brand", label: "ยี่ห้อ / รุ่น", sortable: true, sortValue: (r) => [r.brand, r.series].filter(Boolean).join(" "), filterText: (r) => [r.brand, r.series].filter(Boolean).join(" "),
      render: (r) => (<div><p className="text-xs font-medium text-foreground">{r.brand ?? "-"}</p><p className="max-w-[160px] truncate text-xs text-muted-foreground">{r.series ?? "-"}</p></div>) },
```

```ts
    { key: "department", label: "แผนก", sortable: true, sortValue: (r) => r.department?.name ?? "", filterText: (r) => r.department?.name ?? "",
      render: (r) => <span className="text-xs text-foreground">{r.department?.name ?? "-"}</span> },
```

```ts
    { key: "status", label: "สถานะ", sortable: true, sortValue: (r) => statusConfig[r.status]?.label ?? r.status, filterText: (r) => statusConfig[r.status]?.label ?? r.status,
      render: (r) => <StatusBadge status={r.status} /> },
```

- [ ] **Step 4: แทน `cardView` prop ด้วย `views` + ครอบ CareChips**

แก้บรรทัด `cardView={(rows, keys) => <AssetCardGrid ... />}` เป็น `views` (การ์ด + แถว ถ้าหมวดมี config):

```tsx
      views={[
        ...(rowConfig ? [{
          key: "row", label: "แถว", icon: <Rows3 className="h-3.5 w-3.5" />,
          render: (rows: AssetRow[], ctx: import("@/components/ui/data-table").ViewCtx<AssetRow>) => (
            <AssetRowView rows={rows} ctx={ctx} config={rowConfig} departments={departments} revalidatePath={revalidatePath} />
          ),
        }] : []),
        {
          key: "grid", label: "การ์ด", icon: <LayoutGrid className="h-3.5 w-3.5" />,
          render: (rows: AssetRow[], ctx: import("@/components/ui/data-table").ViewCtx<AssetRow>) => (
            <AssetCardGrid data={rows} variant={variant} fields={ctx.visibleKeys} />
          ),
        },
      ]}
```

เพิ่ม `LayoutGrid` เข้า import lucide (ถ้ายังไม่มี) — ตรวจว่ามี `Rows3, LayoutGrid` ครบ

ครอบ DataTable ด้วยแถบ CareChips (แสดงเฉพาะหมวดที่มี config):

หา `return (` ของ component (ที่คืน `<DataTable ...>`) แล้วเปลี่ยนเป็น fragment:

```tsx
  return (
    <div className="space-y-4">
      {rowConfig && (
        <CareChips rules={rowConfig.care} counts={care} active={careFilter} onToggle={setCareFilter} />
      )}
      <DataTable
        ...props เดิม...
      />
    </div>
  );
```

- [ ] **Step 5: ตรวจ type**

Run: `npx tsc --noEmit`
Expected: 0 error

- [ ] **Step 6: ลบ legacy `cardView` block ใน DataTable ถ้าไม่มีใครใช้แล้ว**

Run: `grep -rn "cardView" src/ --include=*.tsx | grep -v "data-table.tsx"`
Expected: ไม่มีผลลัพธ์ (asset-list-table เลิกใช้แล้ว)

ถ้าไม่มีผลลัพธ์: ลบ prop `cardView` + legacy block ออกจาก `data-table.tsx` แล้ว `npx tsc --noEmit` ต้อง 0 error
ถ้ายังมี (logs/pm/stock ใช้): คงไว้

- [ ] **Step 7: Commit**

```bash
git add src/components/assets/asset-list-table.tsx src/components/ui/data-table.tsx
git commit -m "feat: computer asset page gets row view + care chips"
```

---

### Task 6: ตรวจรับงาน

**Files:** (เท่าที่จำเป็นจากผลตรวจ)

- [ ] **Step 1: ชุดตรวจอัตโนมัติ**

Run: `npm test`
Expected: PASS ทุกไฟล์

Run: `npx tsc --noEmit`
Expected: 0 error

- [ ] **Step 2: ตรวจด้วยตา — หน้าคอมพิวเตอร์**

รัน `npm run dev` เปิด `http://localhost:3000/assets/computers`
Expected:
1. มีปุ่มสลับ 3 มุมมอง: ตาราง / แถว / การ์ด · ครั้งแรกเข้ามาอยู่ที่ "แถว"
2. แถบ "ต้องดูแล" 4 การ์ด ตัวเลขถูกต้อง · กดแล้วกรอง · กดซ้ำยกเลิก · การ์ดที่เป็น 0 กดไม่ได้
3. กด care chip แล้วปุ่มกรองสถานะ + ตัวเลขข้างล่างอัปเดตตาม
4. แถวแสดง: แถบสีสถานะเรืองแสง · Asset ID + badge ชนิด · ยี่ห้อ/รุ่น + ชิป OS/EDR · ผู้ใช้/แผนก · สถานะ · ประกัน + ปุ่มจัดการ
5. คลิกแถว (ไม่ใช่ปุ่ม) → เปิดหน้ารายละเอียด · กด checkbox/ปุ่มจัดการ → ไม่เด้งไปหน้ารายละเอียด
6. เลือกหลายแถว → แถบ bulk เดิมโผล่
7. ปุ่ม "เรียง" ในมุมมองแถวเรียงได้ทุกตัวเลือก สลับขึ้น/ลง
8. สลับมุมมองแล้วรีเฟรช → ยังอยู่มุมมองเดิม
9. สลับ light/dark อ่านออกทั้งคู่ · ย่อจอต่ำกว่า 1000px → กลายเป็นการ์ด

- [ ] **Step 3: ตรวจด้วยตา — หน้าอื่นไม่พัง**

เปิด `http://localhost:3000/assets/monitors` (หมวดไม่มี config)
Expected: ไม่มีปุ่ม "แถว" (มีแค่ ตาราง/การ์ด) · ไม่มีแถบ "ต้องดูแล" · ทำงานเหมือนเดิม

เปิด `http://localhost:3000/stock` และหน้า logs, PM (ใช้ DataTable แต่ไม่มี views)
Expected: ทำงานเหมือนเดิมทุกอย่าง

- [ ] **Step 4: Commit ถ้ามีแก้เพิ่ม**

```bash
git status
git add -A
git commit -m "fix: polish asset row view after verification"
```

- [ ] **Step 5: รวมงาน**

ใช้ skill `superpowers:finishing-a-development-branch`

---

## Self-Review

**Spec coverage:**

| ข้อกำหนดใน spec | Task |
|---|---|
| DataTable รับ `views` แทน cardView | 2 |
| `ViewCtx` ส่ง selection | 2 |
| จำมุมมองล่าสุด + ค่าเริ่มต้น = แถว | 2 |
| ปุ่มเรียงสำหรับ view (จาก `sortable` cols) | 2, 5 |
| แถบ "ต้องดูแล" 4 ชิป กดกรอง เลือกทีละอัน 0 กดไม่ได้ | 1, 3, 5 |
| ตัวเลข care นับจากทั้งหมด + กรองก่อนเข้า DataTable | 5 |
| `edrInstalled==null`/`warrantyEnd==null` ไม่นับ | 1 |
| แถว: แถบสีเรืองแสง, Asset ID + badge, chips, ผู้ใช้, สถานะ, ประกัน + AssetActions | 4 |
| คลิกแถวเปิดรายละเอียดด้วย overlay | 4 |
| จอเล็ก fallback การ์ด | 4 |
| config ต่อ variant, หมวดคอมพิวเตอร์ | 1 |
| หมวดไม่มี config → ไม่มีปุ่มแถว/care | 5 |
| ไม่แตะ 3 ผู้ใช้ DataTable อื่น | 2 (constraint) |
| unit tests | 1 |
| เกณฑ์ว่าเสร็จ 10 ข้อ | 6 |

ครบทุกข้อ

**Placeholder scan:** ไม่มี TBD/TODO · ทุก step มีโค้ดจริง

**Type consistency:** `ViewCtx<T>` (Task 2) ใช้ใน 4, 5 · `RowConfig`/`Chip`/`CareRule` (Task 1) ใช้ใน 3, 4, 5 · `RowVariant` (Task 1) ใช้ใน 5 · `AssetRow` เป็น type กลางจาก asset-list-table · `careFilter`/`shownData` (Task 5) สอดคล้องภายในไฟล์เดียว · `ASSET_ROW_GRID` (Task 4) ใช้ในไฟล์เดียว
