# Computer Spec fields become read-only per-type once BOM tracks that type, with a one-time reconciliation gate

`syncComponentSpec` (added alongside `AssetComponent`/BOM) writes CPU/RAM/VGA/Storage/Motherboard/
PSU/Case/Cooler/Other spec fields from active BOM rows whenever BOM changes. Left as originally built,
the manual spec-edit form fields stayed freely editable at the same time — meaning a manual edit could
be silently clobbered the next time anyone touched BOM for that type, with no indication of why.

We closed this by making each Computer Spec field read-only, driven from BOM, as soon as the Asset has
≥1 active BOM component of that type — mirroring the same "pick one source of truth, make it visible
which one" principle already applied to Branch Location (ADR 0005) and the Repair Ticket → BOM link
(ADR 0006). A type with zero active BOM components keeps the field freely editable; the two states are
mutually exclusive per type, never blended, and different types on one machine can be in different
states independently.

This is safe only because BOM is treated as *complete* the moment it has any rows for a type — an
assumption that breaks the first time someone logs only a *newly added* part without also logging a
pre-existing untracked one (e.g. a machine already has one manual "16GB RAM" note; someone adds a
second, different 16GB stick to BOM; a naive sync would silently drop the untracked original from the
computed total, understating capacity). We added the **BOM Reconciliation Gate**: a one-time
confirmation shown only when the first active BOM component of a type is added to an Asset whose spec
field for that type is already non-empty, warning that anything not entered as a BOM row from this
point on won't be counted, with a shortcut to log the pre-existing part before continuing. It never
fires again for that type on that Asset afterward — later BOM edits sync silently, per the original
design.
