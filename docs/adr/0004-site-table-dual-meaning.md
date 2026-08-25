# Site table carries both Building and Branch, distinguished by a `kind` column

`Site` originally meant only "building" (see `CONTEXT.md`), used by the floor plan / IPAM / rack
subsystems. When `Asset.siteId` was migrated (2569-08-24/25) to mean "Branch" instead of guessing a
building from the asset ID prefix, the new Branch rows (e.g. `HOSPITAL`, `NAWANAKORN`) were added into
the *same* `Site` table rather than a new one, because splitting into two tables would mean rewriting
every FK across `Department`, `Asset`, `Contract`, `Rack`, `FloorPlan`, `StockItem`,
`StockTransaction`, and `PhoneDirectoryEntry` — disproportionate for what's fundamentally a labeling
problem, not a relational one.

To avoid the two meanings being distinguishable only through the `BUILDING_ONLY_SITE_CODES` constant
in application code (`src/lib/sites.ts`) — invisible to anyone querying the database directly — we
added a `kind` enum column (`building | branch`) directly on `Site`, backfilled from the same code
list at migration time. Application code should prefer filtering on `kind` going forward;
`BUILDING_ONLY_SITE_CODES` remains only as already-shipped-code cleanup, not the source of truth.

A building may belong to exactly one Branch in principle, but this migration did not add a
`Site.branchOfId` self-relation to express "this building is *inside* that branch" — buildings
111/115/123/PERFECT are not currently linked to the `HOSPITAL` branch row by any FK, only by
convention (all assets physically in those buildings get `siteId = HOSPITAL`). If a future feature
needs to answer "which branch is this building part of" programmatically, that's a follow-up decision,
not covered here.

This YAGNI call was tested against a real consumer, not just theorized: the Asset detail page's room
picker (`src/app/(main)/assets/item/[assetId]/page.tsx`) used to filter available rooms to "only this
Asset's building" by comparing `Asset.siteId` against `FloorPlan.siteId` — which silently breaks once
`Asset.siteId` means Branch (they're different ID spaces; every Hospital-branch Asset would see zero
rooms). We fixed this by dropping the per-building filter entirely rather than adding the FK: each
room's label already includes its building name (e.g. "อาคาร 115 · บัญชี"), so an unfiltered list
scoped to the Branch is still unambiguous for a person picking from it. The FK would only have
mattered if we needed the *system* (not a human reading labels) to know which buildings a Branch
owns — no such consumer exists yet.
