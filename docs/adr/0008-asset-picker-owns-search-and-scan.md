# AssetPicker is the single canonical asset-search+select surface, including barcode scan; it stays lean and never grows form-specific fields

`AssetPicker` (`src/components/assets/asset-picker.tsx`) was already shared by 4 forms (report-defect,
PM scheduling, procurement old-asset pickup, repair-request→ticket conversion) after being extracted
from 4 copy-pasted fetch+list implementations. The repair-ticket creation dialog
(`open-repair-dialog.tsx`) was never migrated — it kept its own older, bespoke category-gated
button-list (no combobox ARIA/keyboard nav, no virtualization), because it also displays fields
`AssetHit` never carried: `repairCount` (badge warning about repeat repairs) and `hasComponents`
(warns to open a BOM-scoped repair instead of the whole machine).

We're adding camera barcode/QR scanning directly to `AssetPicker` (a button beside the search input,
reusing the same `html5-qrcode` scanning already proven at `/scan`) rather than bolting it onto
`open-repair-dialog` alone, and migrating `open-repair-dialog` onto `AssetPicker` at the same time —
otherwise we'd end up maintaining scan-resolution logic twice, and the 5th form would stay
inconsistent with the other 4 forever. Its "pick a category first" gate becomes an optional narrowing
filter instead of a required step, since `AssetPicker` already searches all categories at once.

The principle carried over from ADR 0006/0007 ("pick one source of truth per field, make it visible
which one") applies here to the *shape of the shared result*, not a persisted field: `AssetHit` stays
exactly `{ id, assetId, label, category, status, user, needsDisposal }` for every consumer, scan or no
scan. Repair-specific fields are the repair form's own responsibility — after any pick (typed or
scanned), `open-repair-dialog` makes its own follow-up call to fetch `repairCount`/`hasComponents`
rather than `AssetHit` growing repair-only fields that the other 4 consumers would carry for nothing.

A scanned code is resolved through the same constraints the picker was already given — `categoryId`
(used today only by `report-defect-dialog`) and `includeInactive` — rather than bypassing them. A scan
that matches an asset outside those constraints is treated the same as no match found for selection
purposes: warned and refused, not silently accepted just because scanning is "more precise" than typing.
A scan that matches exactly one in-constraint asset auto-selects immediately with no confirmation click,
since the barcode itself already encodes the exact intended asset (see label printing: `/assets/labels`
encodes `assetId` as CODE39, which is what `/scan` and this feature both decode).
