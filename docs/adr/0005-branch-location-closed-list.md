# Branch Location: closed, admin-curated list per Branch — independent of FloorPlan

`Asset.location` has always been free text, which produced real data-quality damage: typo variants
("คลินิกลาดกระบัง" vs "คลินิคลาดกระบัง"), near-duplicates ("หน้างาน" vs "หน้้างาน"), and values that
aren't locations at all ("N/A", a person's nickname). We introduced **Branch Location** — an
admin-curated, per-Branch list in Settings — and made the "สถานที่" field a **closed** dropdown against
it, unlike every other combobox in the system (which allows free typing). The strictness is
deliberate: this field specifically had the worst data-quality track record, and every other
free-typing field in the system hasn't shown the same problem.

We considered deriving Branch Location for the HOSPITAL branch from the existing `FloorPlan`/`Floor`
records (111/115/123 already have floors drawn for the network view) instead of a separate list. We
rejected this: FloorPlan exists solely to serve the network/IPAM visualization (device placement, rack
elevations), and coupling Asset location data to it would mean a change intended for the network view
(e.g. an admin redrawing a floor) could silently alter what Asset location options exist, or vice
versa. Branch Location is deliberately its own independently-maintained list, even for HOSPITAL where
the values happen to overlap with Floor data.

**Legacy data migration**: existing `Asset.location` values are not force-migrated into the new closed
list at rollout. Values matching the "อาคาร X ชั้น Y" convention are seeded as real Branch Locations;
everything else (status-like values such as "หน้างาน", "N/A", person names) is left as unmigrated
legacy text — still displayed, but not selectable, and not itself a valid choice next time that Asset
is edited. An admin merges a legacy value into a real Branch Location manually, same shape as
`mergeVendors` (`src/lib/actions/vendor.ts`) — this is the only way a legacy value is retired.
