# Software Register Polish + Toner Dropdowns + Site Font — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add software-entry logos (upload, table, form, detail) to `/software/register`, fold its 3 filter dropdowns into `DataTable`'s built-in filter panel, print the register PDF landscape, make the detail page's edit button prominent with a copy-number button/QR/single-entry-print, add searchable+quick-add pickers to the printer-toner dialog's ผู้ดำเนินการ/ผู้จำหน่าย fields, and swap the whole site's font to Noto Sans Thai.

**Architecture:** Copy-and-adapt from existing, already-shipped sibling patterns everywhere possible (`SoftwareLicense.logoUrl` upload flow, `EmployeeCombobox`, `DataTable`'s built-in filter panel, `qrcode` package usage in `pm-label-picker.tsx`) rather than inventing new patterns. Two font-family CSS variables get repointed at a single new font load instead of touching the 126 files that reference `font-manrope`.

**Tech Stack:** Next.js 16 App Router (server components + server actions), Prisma/PostgreSQL, Supabase Storage, `@react-pdf/renderer`, `qrcode`, `cmdk`-based Combobox, `node:test`.

## Global Constraints

- Never run `prisma migrate dev` / `migrate reset` against this project's DB — use `prisma migrate diff --from-url ... --to-schema-datamodel ...` → hand-write `migration.sql` → `prisma migrate deploy`, per this repo's established workaround (already used for the `renewalRequested` column earlier in this module).
- Never run `npm run build` while `next dev` is running.
- Every task ends with `npx tsc --noEmit`, `npx eslint` (on touched files), and `npm test` all clean — the only acceptable failure anywhere is the pre-existing, unrelated `src/lib/ui-conventions.test.ts` check on `src/app/report-issue/report-form.tsx`. Any other new failure is a real regression.
- No `Date.now()`/`new Date()` in a client component at render time.
- Status/derived values never color-only — keep existing text labels intact wherever code is touched.
- Reuse existing components/utilities named in each task; do not re-implement them.

---

## File Map

| File | Change |
|---|---|
| `prisma/schema.prisma` | add `logoUrl String? @map("logo_url")` to `SoftwareRegisterEntry` |
| `prisma/migrations/<ts>_add_software_register_logo_url/migration.sql` | new — hand-written `ALTER TABLE` |
| `src/lib/actions/software-register.ts` | add `uploadSoftwareRegisterLogo`/`removeSoftwareRegisterLogo` |
| `src/app/(main)/software/register/page.tsx` | resolve signed logo URLs; 3 dialog additions removed from scope here (moved to detail page task) |
| `src/app/(main)/software/register/register-table.tsx` | `RegisterRow.logoUrl`; logo cell in table; drop custom filter row, fold into `DataTable` filter panel |
| `src/app/(main)/software/register/register-form-dialog.tsx` | logo dropzone UI |
| `src/app/(main)/software/register/[registrationNo]/page.tsx` | logo display, prominent edit button, copy button, QR code, single-entry print button |
| `src/app/(main)/software/register/register-print.tsx` | landscape orientation; new `buildSingleEntrySpec` |
| `src/lib/export/form-document.tsx` | add `orientation` to `FormSpec` + `<Page>` |
| `src/lib/lookups.ts` | add `searchItDeptEmployees` |
| `src/components/assets/printer-toner-history.tsx` | `EmployeeCombobox` for ผู้ดำเนินการ; quick-add popover for ผู้ดำเนินการ + ผู้จำหน่าย |
| `src/components/ui/quick-add-popover.tsx` | new — shared small "+ เพิ่ม…" popover component |
| `src/app/layout.tsx` | swap `Manrope`+`IBM_Plex_Sans_Thai` for `Noto_Sans_Thai` |
| `tailwind.config.ts` | repoint `fontFamily.sans`/`fontFamily.manrope` |

---

### Task 1: Schema migration — `logoUrl` on `SoftwareRegisterEntry`

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260818090000_add_software_register_logo_url/migration.sql`

**Interfaces:**
- Produces: `SoftwareRegisterEntry.logoUrl: string | null` (Prisma field, DB column `logo_url`).

- [ ] **Step 1: Edit the schema**

In `prisma/schema.prisma`, in `model SoftwareRegisterEntry`, add the field right after `renewalRequested`:

```prisma
  renewalRequested    Boolean                   @default(false) @map("renewal_requested")
  logoUrl             String?                   @map("logo_url")
    // path ใน Supabase Storage bucket ส่วนกลาง (MEDIA_BUCKET) เช่น "software-register/12/logo-....png" — ไม่ใช่ URL ตรง ต้องเซ็น signed URL ก่อนแสดงผล
  softwareLicenseId   Int?                      @unique @map("software_license_id")
```

- [ ] **Step 2: Generate the diff, hand-write, apply**

```bash
source .env.local
npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script > /tmp/register-logo-diff.sql
cat /tmp/register-logo-diff.sql
```

Expected: one `ALTER TABLE "software_register_entries" ADD COLUMN "logo_url" TEXT;` statement. If the diff contains anything else, copy out only this one statement for the next step.

```bash
mkdir -p prisma/migrations/20260818090000_add_software_register_logo_url
```

Create `prisma/migrations/20260818090000_add_software_register_logo_url/migration.sql`:

```sql
-- เพิ่ม logo_url สำหรับโลโก้ซอฟต์แวร์ (Supabase Storage path, ต้อง sign URL ก่อนแสดง) — mirror SoftwareLicense.logoUrl
ALTER TABLE "software_register_entries" ADD COLUMN "logo_url" TEXT;
```

- [ ] **Step 3: Apply and regenerate**

```bash
npx prisma migrate deploy
npx prisma generate
```

Expected: `1 migration found ... Applied`.

- [ ] **Step 4: Verify**

```bash
npx tsc --noEmit
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260818090000_add_software_register_logo_url
git commit -m "feat(software-register): add logoUrl column"
```

---

### Task 2: Server actions — upload/remove register logo

**Files:**
- Modify: `src/lib/actions/software-register.ts`

**Interfaces:**
- Consumes: Task 1's `SoftwareRegisterEntry.logoUrl`.
- Produces: `uploadSoftwareRegisterLogo(id: number, formData: FormData): Promise<ActionResult>`, `removeSoftwareRegisterLogo(id: number): Promise<ActionResult>` — both exported for Tasks 4 and later.

- [ ] **Step 1: Add imports and local constants**

At the top of `src/lib/actions/software-register.ts`, add to the existing imports:

```ts
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
```

After the existing imports, add:

```ts
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];
const MB = 1024 * 1024;
```

- [ ] **Step 2: Add the two actions**

Append to the end of `src/lib/actions/software-register.ts` (this file already exports `ActionResult`):

```ts
/** อัปโหลดโลโก้ทะเบียนซอฟต์แวร์ — เก็บ path ใน logoUrl (mirror uploadSoftwareLogo ใน software.ts) */
export async function uploadSoftwareRegisterLogo(id: number, formData: FormData): Promise<ActionResult> {
  try {
    await requireCap("software:write");
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!IMAGE_TYPES.includes(file.type)) return { ok: false, error: "รองรับเฉพาะรูปภาพ (PNG/JPG/WebP/SVG)" };
    if (file.size > 2 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 2MB" };

    const ext = (file.name.includes(".") ? file.name.split(".").pop()! : "png").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
    const path = `software-register/${id}/logo-${Date.now()}.${ext}`;
    const admin = createAdminClient();
    const buffer = Buffer.from(await file.arrayBuffer());
    const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, {
      contentType: file.type || "image/png", upsert: true,
    });
    if (error) throw new Error(error.message);

    const prev = await prisma.softwareRegisterEntry.findUnique({ where: { id }, select: { logoUrl: true } });
    if (prev?.logoUrl && prev.logoUrl !== path) await admin.storage.from(MEDIA_BUCKET).remove([prev.logoUrl]).catch(() => {});
    await prisma.softwareRegisterEntry.update({ where: { id }, data: { logoUrl: path } });
    revalidatePath("/software/register");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeSoftwareRegisterLogo(id: number): Promise<ActionResult> {
  try {
    await requireCap("software:write");
    const prev = await prisma.softwareRegisterEntry.findUnique({ where: { id }, select: { logoUrl: true } });
    if (prev?.logoUrl) {
      const admin = createAdminClient();
      await admin.storage.from(MEDIA_BUCKET).remove([prev.logoUrl]).catch(() => {});
    }
    await prisma.softwareRegisterEntry.update({ where: { id }, data: { logoUrl: null } });
    revalidatePath("/software/register");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
```

- [ ] **Step 3: Verify**

```bash
npx tsc --noEmit
npx eslint src/lib/actions/software-register.ts
```

Expected: both clean.

- [ ] **Step 4: Commit**

```bash
git add src/lib/actions/software-register.ts
git commit -m "feat(software-register): add logo upload/remove actions"
```

---

### Task 3: List page + table — signed URL resolution + logo cell

**Files:**
- Modify: `src/app/(main)/software/register/page.tsx`
- Modify: `src/app/(main)/software/register/register-table.tsx`

**Interfaces:**
- Consumes: `getSignedUrls` from `@/lib/media` (existing).
- Produces: `RegisterRow.logoUrl: string | null` (resolved signed URL, consumed by Tasks 4/5).

- [ ] **Step 1: `register-table.tsx` — add `logoUrl` to `RegisterRow` and render a logo cell**

Add to the `RegisterRow` type, right after `renewalRequested`:

```ts
  renewalRequested: boolean;
  logoUrl: string | null;
  softwareLicenseId: number | null;
```

Replace the `"name"` column's `render` to include a logo box before the truncated name (mirrors `sam-table.tsx` lines 239-246's logo box, `h-9 w-9`):

```ts
    {
      key: "name", label: "ชื่อโปรแกรม", sortable: true, sortValue: (r) => r.name, filterText: (r) => r.name,
      render: (r) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
            {r.logoUrl
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={r.logoUrl} alt="" className="h-full w-full object-contain" />
              : <span className="text-xs font-semibold text-muted-foreground">{r.name.slice(0, 2).toUpperCase()}</span>}
          </div>
          <span className="block min-w-0 truncate">{r.name}</span>
        </div>
      ),
    },
```

- [ ] **Step 2: `page.tsx` — resolve signed URLs**

Add to the imports:

```ts
import { getSignedUrls } from "@/lib/media";
```

After the existing `Promise.all([...])` block that fetches `entries`/`departments`/`licenses`, add (before the `rows: RegisterRow[]` mapping):

```ts
  const logoPaths = entries.map((e) => e.logoUrl).filter((v): v is string => !!v);
  const signedLogos = await getSignedUrls(logoPaths);
```

In the `rows: RegisterRow[] = entries.map((e) => ({...}))` mapping, add right after `renewalRequested: e.renewalRequested,`:

```ts
    renewalRequested: e.renewalRequested,
    logoUrl: e.logoUrl ? signedLogos[e.logoUrl] ?? null : null,
    softwareLicenseId: e.softwareLicenseId,
```

- [ ] **Step 3: Verify**

```bash
npx tsc --noEmit
```

Expected: FAIL — `register-form-dialog.tsx` and `[registrationNo]/page.tsx` construct `RegisterRow` object literals missing `logoUrl` (same transitional pattern used for `renewalRequested` earlier in this module). Confirm the only errors are about `logoUrl` missing in those two files, then continue — Task 4 and Task 5 close these.

- [ ] **Step 4: Commit**

```bash
git add "src/app/(main)/software/register/page.tsx" "src/app/(main)/software/register/register-table.tsx"
git commit -m "feat(software-register): resolve signed logo URLs, add logo cell to table"
```

---

### Task 4: Add/edit dialog — logo dropzone

**Files:**
- Modify: `src/app/(main)/software/register/register-form-dialog.tsx`

**Interfaces:**
- Consumes: `uploadSoftwareRegisterLogo`/`removeSoftwareRegisterLogo` (Task 2), `RegisterRow.logoUrl` (Task 3).
- Produces: closes the `logoUrl` gap in this file's `RegisterRow` literal construction (the `init ? {...} : EMPTY` branch).

- [ ] **Step 1: Imports**

Add to the imports:

```ts
import { useRef } from "react";
import { ImagePlus, Trash2, Loader2 } from "lucide-react";
import { uploadSoftwareRegisterLogo, removeSoftwareRegisterLogo } from "@/lib/actions/software-register";
```

(merge `useRef` into the existing `useState, useTransition` import from `"react"` rather than a separate line.)

- [ ] **Step 2: Add logo state and handlers**

After the existing `const [cancelReason, setCancelReason] = useState("");` / `const [cancelDate, ...]` lines, add:

```ts
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];

  function acceptLogo(file: File | null | undefined) {
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) { toast.error("รองรับเฉพาะ PNG / JPG / WEBP / GIF / SVG"); return; }
    if (file.size > 2 * 1024 * 1024) { toast.error("ไฟล์ต้องไม่เกิน 2MB"); return; }
    setLogoFile(file);
    setLogoPreview((prev) => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(file); });
  }
  function onPickLogo(e: React.ChangeEvent<HTMLInputElement>) { acceptLogo(e.target.files?.[0]); }
  function onDropLogo(e: React.DragEvent) { e.preventDefault(); setDragOver(false); acceptLogo(e.dataTransfer.files?.[0]); }
  function onPasteLogo(e: React.ClipboardEvent) {
    const img = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
    if (img) { e.preventDefault(); acceptLogo(img); }
  }
```

- [ ] **Step 3: Wire the upload into `submit()`**

Replace `submit()` with:

```ts
  function submit() {
    if (!f.name.trim()) { toast.error("กรุณาระบุชื่อโปรแกรม"); return; }
    start(async () => {
      const res = editing
        ? await updateSoftwareRegisterEntry(init!.id, f)
        : await createSoftwareRegisterEntry(f);
      if (!res.ok) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return; }
      const id = editing ? init!.id : res.id;
      if (logoFile && id) {
        const fd = new FormData();
        fd.append("file", logoFile);
        const up = await uploadSoftwareRegisterLogo(id, fd);
        if (!up.ok) toast.error(up.error ?? "อัปโหลดโลโก้ไม่สำเร็จ");
      }
      toast.success(editing ? "แก้ไขทะเบียนแล้ว" : "เพิ่มทะเบียนแล้ว");
      setOpen(false);
      setLogoFile(null); setLogoPreview(null);
      router.refresh();
    });
  }
```

(Confirmed: `ActionResult = { ok: boolean; error?: string; id?: number }` in `src/lib/actions/software-register.ts:13`, and `createSoftwareRegisterEntry` already returns `{ ok: true, id: createdId }` — the deferred-upload pattern above works as written, no changes needed to that action.)

- [ ] **Step 4: Add `logoUrl: init.logoUrl ?? null` handling**

This form doesn't hold `logoUrl` in its own `f` state (logo is uploaded separately via `logoFile`/deferred flow, matching `software-form-dialog.tsx`'s pattern) — no change needed to `f`/`EMPTY`/the `init ? {...}` state initializer for this field.

- [ ] **Step 5: Add the dropzone JSX**

Insert right after the `<DialogHeader>...</DialogHeader>` block, before the `<div className="grid gap-4">`:

```tsx
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDropLogo}
          onPaste={onPasteLogo}
          tabIndex={0}
          role="group"
          aria-label="โลโก้ซอฟต์แวร์ — ลากรูปมาวาง วางจากคลิปบอร์ด หรือคลิกเลือกไฟล์"
          className={`flex w-full items-center gap-4 rounded-xl border border-dashed p-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${dragOver ? "border-primary/70 bg-primary/[0.08]" : "border-border hover:border-primary/35"}`}
        >
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
            {logoPreview || init?.logoUrl
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={logoPreview ?? init?.logoUrl ?? ""} alt="โลโก้ซอฟต์แวร์" className="h-full w-full object-contain" />
              : <ImagePlus className="h-7 w-7 text-muted-foreground" />}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <input ref={inputRef} type="file" accept={LOGO_TYPES.join(",")} className="hidden" onChange={onPickLogo} />
            <p className="text-sm font-medium text-foreground">{logoPreview || init?.logoUrl ? "เปลี่ยนโลโก้" : "ลากรูปโลโก้มาวางที่นี่"}</p>
            <p className="text-xs text-muted-foreground">
              หรือวางจากคลิปบอร์ด (Ctrl+V) · PNG / JPG / WEBP / GIF / SVG ไม่เกิน 2MB
              {!editing && " · บันทึกแล้วโลโก้จะถูกอัปโหลด"}
            </p>
            <div className="flex gap-1.5 pt-0.5">
              <Button variant="outline" size="sm" className="gap-1 text-xs" disabled={pending} onClick={() => inputRef.current?.click()}>
                {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : <ImagePlus className="h-3 w-3" />} เลือกไฟล์
              </Button>
              {(logoPreview || init?.logoUrl) && (
                <Button variant="ghost" size="sm" className="gap-1 text-xs text-destructive" disabled={pending}
                  onClick={() => {
                    if (logoPreview) { URL.revokeObjectURL(logoPreview); setLogoFile(null); setLogoPreview(null); if (inputRef.current) inputRef.current.value = ""; return; }
                    if (init?.id) start(async () => { const r = await removeSoftwareRegisterLogo(init.id!); if (r.ok) router.refresh(); });
                  }}>
                  <Trash2 className="h-3 w-3" /> ลบ
                </Button>
              )}
            </div>
          </div>
        </div>
```

- [ ] **Step 6: Verify**

```bash
npx tsc --noEmit
```

Expected: FAIL only in `[registrationNo]/page.tsx` (missing `logoUrl` on that file's `RegisterRow` construction) — Task 5 closes this. Confirm no other errors.

```bash
npx eslint "src/app/(main)/software/register/register-form-dialog.tsx"
```

Expected: clean.

- [ ] **Step 7: Commit**

```bash
git add "src/app/(main)/software/register/register-form-dialog.tsx"
git commit -m "feat(software-register): add logo dropzone to add/edit dialog"
```

---

### Task 5: Detail page — logo, prominent edit button, copy button, single-entry print, QR

**Files:**
- Modify: `src/app/(main)/software/register/[registrationNo]/page.tsx`
- Create: `src/app/(main)/software/register/register-single-print.tsx`

**Interfaces:**
- Consumes: `getSignedUrls`/`getSignedUrl` (`@/lib/media`), `qrcode` package (dynamic import, matches `pm-label-picker.tsx`'s usage), `generateFormPdf`/`FormSpec` (`@/lib/export/form-document`).
- Produces: closes the `logoUrl` gap on `RegisterRow` fully (last remaining file); `tsc --noEmit` must be fully clean project-wide after this task, same closing pattern as the earlier `renewalRequested` rollout.

- [ ] **Step 1: Resolve the signed logo URL and add `logoUrl` to the `row` object**

Add to imports:

```ts
import { getSignedUrl } from "@/lib/media";
```

Right after the `if (!entry) notFound();` line, add:

```ts
  const logoUrl = entry.logoUrl ? await getSignedUrl(entry.logoUrl) : null;
```

In the `row: RegisterRow = {...}` object, add right after `renewalRequested: entry.renewalRequested,`:

```ts
    renewalRequested: entry.renewalRequested,
    logoUrl,
    softwareLicenseId: entry.softwareLicenseId,
```

- [ ] **Step 2: Verify tsc is now fully clean project-wide**

```bash
npx tsc --noEmit
```

Expected: exit 0, zero output — this closes the last file that was missing `logoUrl` on `RegisterRow`.

- [ ] **Step 3: Prominent edit button**

Change:

```tsx
        <RegisterFormDialog departments={departments} licenses={licenseOptions} init={row} trigger="edit" triggerContent="แก้ไขรายการ" />
```

In `register-form-dialog.tsx`, change the trigger button's variant logic (currently `variant={trigger === "add" ? "default" : "ghost"}`) to:

```tsx
      <Button variant="default" size={trigger === "add" ? "default" : triggerContent ? "sm" : "icon"} onClick={() => setOpen(true)}>
```

(both `trigger="add"` and `trigger="edit"` now render `variant="default"` — the only two call sites in the app, confirmed in exploration; this makes "แก้ไขรายการ" primary-styled instead of `ghost`.)

- [ ] **Step 4: Logo box + copy button in the header**

Replace the `<div className="flex flex-wrap items-center gap-2">` header block:

```tsx
      <div className="flex flex-wrap items-center gap-2">
        {logoUrl && (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoUrl} alt="" className="h-full w-full object-contain" />
          </div>
        )}
        <span className="font-mono text-sm text-primary">{entry.registrationNo}</span>
        <button
          type="button"
          aria-label={`คัดลอกเลขทะเบียน ${entry.registrationNo}`}
          onClick={() => { navigator.clipboard.writeText(entry.registrationNo); toast.success("คัดลอกเลขทะเบียนแล้ว"); }}
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>
        <RegisterStatusBadge status={derivedStatus} />
        <span className="text-xs text-muted-foreground">{entry.type === "internal" ? "ภายใน" : "ภายนอก"} · {entry.category}</span>
      </div>
```

This page is a server component — `toast`/`navigator.clipboard` need a client boundary. Extract this whole header row (logo + registrationNo + copy button + status badge + type/category text) into a new small client component `src/app/(main)/software/register/register-detail-header.tsx`:

```tsx
"use client";

import { Copy } from "lucide-react";
import { toast } from "sonner";
import { RegisterStatusBadge } from "./register-status-badge";
import type { DerivedRegisterStatus } from "@/lib/utils/software-register-status";

export function RegisterDetailHeader({
  registrationNo, logoUrl, status, type, category,
}: {
  registrationNo: string;
  logoUrl: string | null;
  status: DerivedRegisterStatus;
  type: "internal" | "external";
  category: "APP" | "UTL" | "SYS";
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {logoUrl && (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoUrl} alt="" className="h-full w-full object-contain" />
        </div>
      )}
      <span className="font-mono text-sm text-primary">{registrationNo}</span>
      <button
        type="button"
        aria-label={`คัดลอกเลขทะเบียน ${registrationNo}`}
        onClick={() => { navigator.clipboard.writeText(registrationNo); toast.success("คัดลอกเลขทะเบียนแล้ว"); }}
        className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <Copy className="h-3.5 w-3.5" />
      </button>
      <RegisterStatusBadge status={status} />
      <span className="text-xs text-muted-foreground">{type === "internal" ? "ภายใน" : "ภายนอก"} · {category}</span>
    </div>
  );
}
```

Note the path import inside this new file is `./register-status-badge` (same directory) since this file lives at `src/app/(main)/software/register/register-detail-header.tsx`, a sibling of `register-status-badge.tsx`, not under `[registrationNo]/`.

In `[registrationNo]/page.tsx`, replace the header block with:

```tsx
      <RegisterDetailHeader registrationNo={entry.registrationNo} logoUrl={logoUrl} status={derivedStatus} type={entry.type} category={entry.category} />
```

and add the import:

```ts
import { RegisterDetailHeader } from "../register-detail-header";
```

- [ ] **Step 5: QR code linking to this page**

`[registrationNo]/page.tsx` is a server component — QR generation via the `qrcode` package (client-only `toDataURL`) needs a small client component. Create `src/app/(main)/software/register/register-qr.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";

export function RegisterQr({ url }: { url: string }) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    import("qrcode").then((QRCode) =>
      QRCode.default.toDataURL(url, { width: 160, margin: 1, errorCorrectionLevel: "M" })
    ).then((d) => { if (active) setDataUrl(d); }).catch(() => {});
    return () => { active = false; };
  }, [url]);

  if (!dataUrl) return null;
  return (
    <Card className="flex flex-col items-center gap-2 p-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={dataUrl} alt={`QR code ไปยัง ${url}`} className="h-32 w-32" />
      <p className="text-2xs text-muted-foreground">สแกนเพื่อเปิดหน้านี้</p>
    </Card>
  );
}
```

In `[registrationNo]/page.tsx`, compute the full URL server-side, matching `pm-label-picker.tsx:21`'s exact `SITE_URL` pattern (`process.env.NEXT_PUBLIC_SITE_URL ?? ""`, trailing-slash-stripped):

```ts
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
  const detailUrl = siteUrl ? `${siteUrl}/software/register/${encodeURIComponent(entry.registrationNo)}` : null;
```

Add `{detailUrl && <RegisterQr url={detailUrl} />}` to the right-column `<div className="space-y-4 lg:rounded-xl ...">` block, after the countdown card and before the departments card (or after departments — either position is fine, just keep it inside the existing right column so it collapses correctly below `lg`). Guard on `detailUrl` being non-null so a missing `NEXT_PUBLIC_SITE_URL` env var silently omits the QR card instead of rendering a broken one (matches how `pm-label-picker.tsx` treats the same missing-env-var case, just without its hard error since this QR is a nice-to-have addition, not the page's core function).

- [ ] **Step 6: Single-entry print button**

Create `src/app/(main)/software/register/register-single-print.tsx`:

```tsx
"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FormSpec } from "@/lib/export/form-document";
import { formatDate } from "@/lib/utils";
import { deriveRegisterStatus, REGISTER_STATUS_LABEL } from "@/lib/utils/software-register-status";
import { SOFTWARE_REGISTER_DOC_META } from "@/lib/utils/software-register-doc-meta";
import type { RegisterRow } from "./register-table";

function buildSingleEntrySpec(r: RegisterRow): FormSpec {
  const status = REGISTER_STATUS_LABEL[deriveRegisterStatus(
    { status: r.status, expiryDate: r.expiryDate ? new Date(r.expiryDate) : null, isPerpetual: r.isPerpetual, renewalRequested: r.renewalRequested },
    new Date(),
  )];
  return {
    org: "บริษัท เซเมด จำกัด",
    subOrg: "SEMed Living Care",
    title: `ทะเบียนซอฟต์แวร์ · ${r.registrationNo}`,
    formCode: SOFTWARE_REGISTER_DOC_META.formCode,
    date: formatDate(new Date()),
    logo: true,
    sections: [
      {
        type: "fields",
        heading: r.name,
        fields: [
          { label: "เลขทะเบียน", value: r.registrationNo },
          { label: "ประเภท", value: `${r.type === "internal" ? "ภายใน" : "ภายนอก"} · ${r.category}` },
          { label: "สถานะ", value: status },
          { label: "ประเภทสิทธิ์การใช้งาน", value: r.licenseType ?? "-" },
          { label: "วันหมดอายุ", value: r.isPerpetual ? "ตลอดชีพ" : formatDate(r.expiryDate) },
          { label: "แผนกที่ใช้งาน", value: r.departmentNames.join(", ") || "-" },
        ],
      },
    ],
    signatures: [
      { role: "ผู้จัดทำ", nameValue: "" },
      { role: "ผู้อนุมัติ", nameValue: "" },
    ],
  };
}

export function RegisterSinglePrintButton({ row }: { row: RegisterRow }) {
  const [busy, setBusy] = useState(false);
  async function handlePrint() {
    setBusy(true);
    try {
      const spec = buildSingleEntrySpec(row);
      const { generateFormPdf } = await import("@/lib/export/form-document");
      const { printPdfBlob } = await import("@/lib/export/csv");
      const blob = await generateFormPdf(spec);
      printPdfBlob(blob);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button variant="outline" size="sm" disabled={busy} onClick={handlePrint}>
      <Printer className="mr-1 h-3.5 w-3.5" />
      {busy ? "กำลังสร้าง…" : "พิมพ์ใบทะเบียนนี้"}
    </Button>
  );
}
```

Add `<RegisterSinglePrintButton row={row} />` next to the existing "แก้ไขรายการ" button in `[registrationNo]/page.tsx`'s top action row.

(This task depends on Task 6 having added `orientation` to `FormSpec` — if Task 6 hasn't landed yet when this runs, `FormSpec` still type-checks fine since `orientation` is optional; no ordering dependency in practice.)

- [ ] **Step 7: Verify**

```bash
npx tsc --noEmit
npx eslint "src/app/(main)/software/register/**/*.tsx"
npm test
```

Expected: all clean (same pre-existing unrelated failure only).

- [ ] **Step 8: Commit**

```bash
git add "src/app/(main)/software/register/[registrationNo]/page.tsx" "src/app/(main)/software/register/register-detail-header.tsx" "src/app/(main)/software/register/register-qr.tsx" "src/app/(main)/software/register/register-single-print.tsx" "src/app/(main)/software/register/register-form-dialog.tsx"
git commit -m "feat(software-register): detail page logo, prominent edit, copy button, QR, single-entry print"
```

---

### Task 6: Fold type/category/department into DataTable's built-in filter panel

**Files:**
- Modify: `src/app/(main)/software/register/register-table.tsx`

**Interfaces:**
- Consumes: nothing new.
- Produces: removes the custom filter row entirely; `RegisterTable` no longer needs the `type`/`category`/`dept`/`updateParams` local state.

- [ ] **Step 1: Narrow the `type` column's `filterText`, add a `category` column, add `filterText` to `departments`**

Replace the `type` column:

```ts
    {
      key: "type", label: "ประเภท", sortable: true, sortValue: (r) => `${r.type} ${r.category}`,
      filterText: (r) => r.type === "internal" ? "ภายใน" : "ภายนอก",
      render: (r) => <span className="text-xs text-muted-foreground">{r.type === "internal" ? "ภายใน" : "ภายนอก"} · {r.category}</span>,
    },
    {
      key: "category", label: "หมวด", defaultHidden: true, sortable: true, sortValue: (r) => r.category,
      filterText: (r) => r.category === "APP" ? "Application" : r.category === "UTL" ? "Utility" : "System",
      render: (r) => <span className="text-xs text-muted-foreground">{r.category}</span>,
    },
```

Add `filterText` to the existing `departments` column:

```ts
    {
      key: "departments", label: "แผนกที่ใช้", sortable: true, sortValue: (r) => r.departmentNames.length,
      filterText: (r) => r.departmentNames.join(", "),
      render: (r) => <span className="tabular-nums">{r.departmentNames.length || "—"}</span>,
    },
```

- [ ] **Step 2: Remove the custom filter state and row**

Remove the `type`/`category`/`dept` `useState` lines, the `updateParams` function, and the `filtered` `useMemo` that pre-filters by them — replace `filtered` with `rows` directly wherever it's used (`data={filtered}` → `data={rows}`, `<RegisterPrintButton rows={filtered} />` → `<RegisterPrintButton rows={rows} />`, and the `statusFilters`/`statusOf` `useMemo`/`useCallback` dependency arrays that reference `filtered` switch to `rows`).

Remove the entire `<div className="flex flex-wrap items-center justify-between gap-3">...</div>` custom filter row, keeping only `<RegisterPrintButton rows={rows} />` and `<RegisterFormDialog ... trigger="add" />` — render them directly as a small right-aligned action row above `<DataTable>` (since removing the custom row entirely with no replacement would drop the print/add buttons from the page):

```tsx
  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end gap-2">
        <RegisterPrintButton rows={rows} />
        <RegisterFormDialog departments={departments} licenses={licenses} trigger="add" />
      </div>
      <DataTable
        data={rows}
        columns={columns}
        getRowKey={(r) => r.id}
        onRowClick={(r) => router.push(`/software/register/${encodeURIComponent(r.registrationNo)}`)}
        searchText={searchText}
        searchPlaceholder="ค้นหาชื่อโปรแกรม/เลขทะเบียน…"
        statusOf={statusOf}
        statusFilters={statusFilters}
        tableId="software-register"
        urlState
        exportName="software-register"
        emptyText="ไม่พบรายการที่ตรงกับตัวกรอง"
        emptyIcon={<FileWarning className="h-10 w-10 text-primary/35" />}
      />
    </div>
  );
```

Also remove the now-unused `Select` import and the `useSearchParams` import if nothing else in the file uses `params`/`router.replace` (check — `router.push` for `onRowClick` still needs `useRouter`, but `useSearchParams` may become fully unused; remove it only if so).

- [ ] **Step 3: Verify**

```bash
npx tsc --noEmit
npx eslint "src/app/(main)/software/register/register-table.tsx"
```

Expected: both clean — in particular, no unused-import warnings for `Select`/`useSearchParams` if removed correctly.

- [ ] **Step 4: Commit**

```bash
git add "src/app/(main)/software/register/register-table.tsx"
git commit -m "refactor(software-register): fold type/category/department filters into DataTable's built-in filter panel"
```

---

### Task 7: Print PDF — landscape orientation for the register

**Files:**
- Modify: `src/lib/export/form-document.tsx`
- Modify: `src/app/(main)/software/register/register-print.tsx`

**Interfaces:**
- Produces: `FormSpec.orientation?: "portrait" | "landscape"` (optional, defaults to `"portrait"` — every other caller of `generateFormPdf` across the app is unaffected).

- [ ] **Step 1: Add `orientation` to `FormSpec` and the `<Page>` element**

In `src/lib/export/form-document.tsx`, add to the `FormSpec` type (after `accent`):

```ts
  accent?: string;
  /** ทิศทางกระดาษ — ไม่ใส่ = portrait เดิม (ค่าเริ่มต้นของฟอร์มส่วนใหญ่) */
  orientation?: "portrait" | "landscape";
};
```

Change:

```tsx
      <Page size="A4" style={st.page}>
```

to:

```tsx
      <Page size="A4" orientation={spec.orientation ?? "portrait"} style={st.page}>
```

- [ ] **Step 2: Set landscape in the bulk register print**

In `register-print.tsx`'s `buildSpec()` return object, add:

```ts
    logo: true,
    orientation: "landscape",
    sections: [
```

- [ ] **Step 3: Verify**

```bash
npx tsc --noEmit
npx eslint src/lib/export/form-document.tsx "src/app/(main)/software/register/register-print.tsx"
```

Expected: both clean. Also grep for other `generateFormPdf`/`FormSpec` callers to confirm none of them break from the new optional field (they shouldn't — it's optional and additive):

```bash
grep -rl "FormSpec" src/ --include="*.tsx" --include="*.ts" | grep -v register-print
```

Spot-check 1-2 results still compile fine (already covered by the `tsc --noEmit` run above, but confirm the grep list doesn't reveal anything surprising).

- [ ] **Step 4: Commit**

```bash
git add src/lib/export/form-document.tsx "src/app/(main)/software/register/register-print.tsx"
git commit -m "feat(software-register): print register PDF in landscape"
```

---

### Task 8: Printer toner — searchable IT-staff picker + quick-add employee

**Files:**
- Modify: `src/lib/lookups.ts`
- Create: `src/components/ui/quick-add-popover.tsx`
- Modify: `src/components/assets/printer-toner-history.tsx`

**Interfaces:**
- Consumes: `EmployeeCombobox`/`Emp` (`@/components/assets/employee-combobox`), `createEmployee` (`@/lib/actions/masterdata.ts`).
- Produces: `searchItDeptEmployees(query: string): Promise<{id,fullName,department}[]>`; `QuickAddPopover` reusable component (also consumed by Task 9).

- [ ] **Step 1: Add `searchItDeptEmployees` to `src/lib/actions/lookups.ts`**

`EmployeeCombobox`'s `search` prop is called from a client component, so this must be a proper `"use server"` action — add it to `src/lib/actions/lookups.ts` (not `src/lib/lookups.ts`, which is cache-oriented/server-component-only), placed right after the existing `searchItStaff` function (lines 41-67), matching that function's exact structure (`deletedAt: null` + `include: { department: true }` + `take: 25`) but filtering by department code instead of `appUser.isActive`:

```ts
/**
 * เจ้าหน้าที่ IT ตามแผนก (10xx/50xx) แบบค้นหาได้ — ต่างจาก searchItStaff ที่กรองด้วย appUser.isActive
 * (คนละนิยาม "IT staff": อันนี้กรองแผนกในทะเบียนพนักงานเหมือน getItEmployees ใน src/lib/lookups.ts)
 */
export async function searchItDeptEmployees(query: string): Promise<
  { id: number; fullName: string; department: string | null }[]
> {
  await requireAuth();
  const rows = await prisma.employee.findMany({
    where: {
      deletedAt: null,
      department: { OR: [{ code: { startsWith: "10" } }, { code: { startsWith: "50" } }] },
      ...(query
        ? {
            OR: [
              { fullName: { contains: query, mode: "insensitive" } },
              { employeeCode: { contains: query, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: { department: true },
    orderBy: { fullName: "asc" },
    take: 25,
  });
  return rows.map((e) => ({
    id: e.id,
    fullName: e.fullName,
    department: e.department?.name ?? null,
  }));
}
```

- [ ] **Step 2: Create `QuickAddPopover`**

New file `src/components/ui/quick-add-popover.tsx` — a small reusable "+ เพิ่ม…" trigger that opens a name-only input inline, used by both the employee and vendor quick-add (Task 8 and Task 9):

```tsx
"use client";

import { useState } from "react";
import { Plus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

/** ป็อปอัปเล็ก ๆ "+ เพิ่ม…" สำหรับสร้างรายการใหม่แบบด่วนจากในฟอร์ม (ชื่อเดียว ไม่ใช่ CRUD เต็มรูปแบบ) */
export function QuickAddPopover({
  label, placeholder, onCreate,
}: {
  label: string;
  placeholder?: string;
  onCreate: (name: string) => Promise<{ ok: boolean; error?: string; id?: number }>;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);

  async function submit() {
    if (!name.trim()) { toast.error("กรุณาระบุชื่อ"); return; }
    setPending(true);
    try {
      const res = await onCreate(name.trim());
      if (!res.ok) { toast.error(res.error ?? "เพิ่มไม่สำเร็จ"); return; }
      setName("");
      setOpen(false);
    } finally {
      setPending(false);
    }
  }

  if (!open) {
    return (
      <Button type="button" variant="ghost" size="sm" className="gap-1 text-xs text-primary" onClick={() => setOpen(true)}>
        <Plus className="h-3 w-3" /> {label}
      </Button>
    );
  }
  return (
    <div className="flex items-center gap-1.5">
      <Input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={placeholder}
        className="h-8 w-40 text-xs"
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } if (e.key === "Escape") setOpen(false); }}
      />
      <Button type="button" size="sm" className="h-8 px-2 text-xs" disabled={pending} onClick={submit}>
        {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : "เพิ่ม"}
      </Button>
      <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-xs" disabled={pending} onClick={() => setOpen(false)}>
        ยกเลิก
      </Button>
    </div>
  );
}
```

- [ ] **Step 3: Replace the ผู้ดำเนินการ `<Select>` with `EmployeeCombobox` + `QuickAddPopover`**

In `printer-toner-history.tsx`, add imports:

```ts
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { QuickAddPopover } from "@/components/ui/quick-add-popover";
import { searchItDeptEmployees } from "@/lib/actions/lookups";
import { createEmployee } from "@/lib/actions/masterdata";
```

Change `emptyForm.performedBy: ""` to remove that field from `emptyForm` (it's becoming a separate piece of state, not a string in the flat form object) — remove the `performedBy: ""` line from `emptyForm`.

Add new state near the existing `const [form, setForm] = useState(emptyForm);`:

```ts
  const [performedByEmp, setPerformedByEmp] = useState<Emp | null>(null);
```

In `submit()`, change:

```ts
        performedBy: form.performedBy ? Number(form.performedBy) : null,
```

to:

```ts
        performedBy: performedByEmp?.id ?? null,
```

And in the success branch of `submit()`, after `setForm(emptyForm);`, add `setPerformedByEmp(null);`.

Replace the ผู้ดำเนินการ form field block:

```tsx
            <div className="space-y-1">
              <Label>ผู้ดำเนินการ</Label>
              <Select value={form.performedBy} onChange={(e) => update("performedBy", e.target.value)}>
                <option value="">-</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </Select>
            </div>
```

with:

```tsx
            <div className="space-y-1">
              <Label>ผู้ดำเนินการ</Label>
              <EmployeeCombobox value={performedByEmp} onChange={setPerformedByEmp} search={searchItDeptEmployees} allowCustom={false} placeholder="เลือกเจ้าหน้าที่ IT..." />
              <QuickAddPopover
                label="เพิ่มพนักงานใหม่"
                placeholder="ชื่อ-นามสกุล"
                onCreate={async (name) => {
                  const res = await createEmployee({ fullName: name });
                  if (res.ok && res.id) setPerformedByEmp({ id: res.id, fullName: name, department: null });
                  return res;
                }}
              />
            </div>
```

The `employees: Option[]` prop is now unused inside this component if nothing else references it — check the rest of the file before removing the prop from the component's signature (removing a prop the parent still passes is harmless — TypeScript just won't require it to be used — so leaving the prop in the signature but unused is fine and lower-risk than also editing the parent page's prop-passing in this task; a follow-up cleanup can remove it later if desired. Do not remove `employees` from the component's props signature in this task — out of scope, avoid unrelated churn).

- [ ] **Step 4: Verify**

```bash
npx tsc --noEmit
npx eslint src/lib/actions/lookups.ts src/components/ui/quick-add-popover.tsx src/components/assets/printer-toner-history.tsx
npm test
```

Expected: all clean.

- [ ] **Step 5: Commit**

```bash
git add src/lib/actions/lookups.ts src/components/ui/quick-add-popover.tsx src/components/assets/printer-toner-history.tsx
git commit -m "feat(printer-toner): searchable IT-staff picker + quick-add employee for ผู้ดำเนินการ"
```

---

### Task 9: Printer toner — quick-add vendor

**Files:**
- Modify: `src/components/assets/printer-toner-history.tsx`

**Interfaces:**
- Consumes: `QuickAddPopover` (Task 8), `createVendor` (`@/lib/actions/masterdata.ts`, already exists).

- [ ] **Step 1: Add local vendor list state and the quick-add popover**

Add import: `createVendor` alongside the existing `createEmployee` import from `@/lib/actions/masterdata`.

Add local state near `performedByEmp`:

```ts
  const [vendorOptions, setVendorOptions] = useState<Option[]>(vendors);
```

Replace the ผู้จำหน่าย block:

```tsx
            <div className="space-y-1">
              <Label>ผู้จำหน่าย</Label>
              <Select value={form.vendorId} onChange={(e) => update("vendorId", e.target.value)}>
                <option value="">-</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </Select>
            </div>
```

with:

```tsx
            <div className="space-y-1">
              <Label>ผู้จำหน่าย</Label>
              <Select value={form.vendorId} onChange={(e) => update("vendorId", e.target.value)}>
                <option value="">-</option>
                {vendorOptions.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </Select>
              <QuickAddPopover
                label="เพิ่มผู้จำหน่ายใหม่"
                placeholder="ชื่อผู้จำหน่าย"
                onCreate={async (name) => {
                  const res = await createVendor({ name });
                  if (res.ok && res.id) { setVendorOptions((prev) => [...prev, { id: res.id!, name }]); update("vendorId", String(res.id)); }
                  return res;
                }}
              />
            </div>
```

- [ ] **Step 2: Verify**

```bash
npx tsc --noEmit
npx eslint src/components/assets/printer-toner-history.tsx
npm test
```

Expected: all clean.

- [ ] **Step 3: Commit**

```bash
git add src/components/assets/printer-toner-history.tsx
git commit -m "feat(printer-toner): quick-add vendor for ผู้จำหน่าย"
```

---

### Task 10: Site-wide font swap — Noto Sans Thai

**Files:**
- Modify: `src/app/layout.tsx`
- Modify: `tailwind.config.ts`

**Interfaces:**
- Produces: `--font-noto-thai` CSS variable; `fontFamily.sans` and `fontFamily.manrope` in Tailwind both resolve to it. No component file changes — the 126 files using `font-manrope` keep working unchanged.

- [ ] **Step 1: `src/app/layout.tsx`**

Replace:

```ts
import { Manrope, Orbitron, Chakra_Petch, IBM_Plex_Sans_Thai, IBM_Plex_Mono } from "next/font/google";
```

with:

```ts
import { Noto_Sans_Thai, Orbitron, Chakra_Petch, IBM_Plex_Mono } from "next/font/google";
```

Replace:

```ts
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });
// ฟอนต์ไทยหลักของทั้งระบบ (Thai + Latin) — อ่านง่าย คงที่ทุกเครื่อง
const plexThai = IBM_Plex_Sans_Thai({ variable: "--font-plex-thai", subsets: ["thai", "latin"], weight: ["300", "400", "500", "600", "700"] });
```

with:

```ts
// ฟอนต์หลักของทั้งระบบ (Thai + Latin) — ใช้ทั้ง body และหัวข้อ ต่างกันแค่ weight/ขนาด
const notoThai = Noto_Sans_Thai({ variable: "--font-noto-thai", subsets: ["thai", "latin"], weight: ["300", "400", "500", "600", "700"] });
```

Change the `body` className:

```tsx
      <body className={`${manrope.variable} ${plexThai.variable} ${plexMono.variable} ${orbitron.variable} ${chakra.variable} antialiased`}>
```

to:

```tsx
      <body className={`${notoThai.variable} ${plexMono.variable} ${orbitron.variable} ${chakra.variable} antialiased`}>
```

- [ ] **Step 2: `tailwind.config.ts`**

Replace:

```ts
        sans:    ["var(--font-plex-thai)", "system-ui", "sans-serif"],
        mono:    ["var(--font-plex-mono)", "var(--font-plex-thai)", "monospace"],
        manrope: ["var(--font-manrope)", "var(--font-plex-thai)", "sans-serif"],
```

with:

```ts
        sans:    ["var(--font-noto-thai)", "system-ui", "sans-serif"],
        mono:    ["var(--font-plex-mono)", "var(--font-noto-thai)", "monospace"],
        manrope: ["var(--font-noto-thai)", "system-ui", "sans-serif"],
```

- [ ] **Step 3: Verify**

```bash
npx tsc --noEmit
npx eslint src/app/layout.tsx tailwind.config.ts
npm test
```

Expected: all clean (font/CSS changes shouldn't affect any test, but confirm nothing references the removed `plexThai`/`manrope` variable names anywhere else in the codebase):

```bash
grep -rn "font-plex-thai\|font-manrope\b" src/app/layout.tsx tailwind.config.ts
grep -rln "plexThai\|const manrope" src/
```

Expected: no remaining references to the old variable/const names outside what was just edited.

- [ ] **Step 4: Commit**

```bash
git add src/app/layout.tsx tailwind.config.ts
git commit -m "feat(theme): switch site font to Noto Sans Thai for body and headings"
```

---

### Task 11: Manual verification

**Files:** none.

- [ ] **Step 1: Start dev server, log in (temporary `.auth/state.json`, delete after), and walk through:**
  - `/software/register` — upload a logo on an entry, confirm it renders in the table and the edit dialog; confirm ตัวกรอง panel now shows ประเภท/หมวด/แผนก Comboboxes and filtering works; confirm the print button downloads a landscape PDF.
  - `/software/register/<id>` — confirm logo shows in the header, "แก้ไขรายการ" is now primary-styled, copy button works (clipboard + toast), QR code renders and scans/links correctly, "พิมพ์ใบทะเบียนนี้" produces a correct single-entry PDF.
  - `/assets/item/<id>` printer toner dialog — confirm ผู้ดำเนินการ is searchable and IT-only, "+ เพิ่มพนักงานใหม่" creates and selects a new employee, "+ เพิ่มผู้จำหน่ายใหม่" creates and selects a new vendor, both existing-selection paths still work.
  - Any 2-3 other pages (dashboard, a DataTable-heavy list, a form dialog) — confirm Noto Sans Thai renders correctly for both body and headings, no layout regressions, dark and light theme both look right.
  - All of the above at 375/768/1024/1440px — zero horizontal overflow, zero console errors (reuse the `scrollWidth - clientWidth` Playwright check pattern from prior passes on this module).
- [ ] **Step 2: Final full check**

```bash
npx tsc --noEmit
npm run lint
npm test
```

Expected: all clean (same known pre-existing unrelated failure only).

- [ ] **Step 3: Report results to the user**, noting anything that couldn't be verified.
