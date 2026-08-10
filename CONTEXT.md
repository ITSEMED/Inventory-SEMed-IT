# Inventory SEMed IT

Glossary (ubiquitous language) for the SEMed IT asset & stock system. Definitions only — no implementation details.

## Language

### Assets & movement

**Asset**:
A tracked IT item with a unique Asset ID (format `SSCCNNNN`). Belongs to one category, site, and department.
_Avoid_: Device (reserve "device" for the sub-type of a computer), Item (reserve for stock).

**Movement**:
A recorded event in an Asset's lifecycle — assign, return, repair-out, repair-in, retire, transfer, lost.
_Avoid_: Transaction (that word belongs to consumable stock).

**Placement**:
A pin locating a real Asset at a point on a Floor of the network floor plan.
_Avoid_: Pin, Marker, Node.

### Documents

**ใบส่งมอบอุปกรณ์ (FM-IT-19)**:
The printable/signable form that hands an *existing tracked Asset* already in inventory to an
employee. Has Asset ID, Serial No., warranty date. Generated from `assets/print/delivery/[assetId]`.
_Avoid_: "ใบเบิก" for this document — that term is already claimed (see below).

**ใบเบิก (Procurement Request)**:
The printable request form for a purchase/requisition of new items **not yet** in inventory
(`PR-...` numbering). Generated from `procurement/[requestNo]/print`. Colloquially called "ใบเบิก"
by staff, which collides with FM-IT-19 in casual speech — when the term comes up, confirm which one
is meant.

### Repairs

**Repair Ticket**:
An opened repair or claim job against an Asset, numbered `RP-<be-year>-####`. Has a status: open → in_progress → returned (or cancelled).
_Avoid_: Repair Request, Job.

**Repair Request**:
A problem report submitted through the public intake form, numbered `RQ-YYYYMMDD-####`. It is *not* a Repair Ticket; a staff member may convert one into a Repair Ticket.
_Avoid_: Ticket, Complaint.

**Cancelled ticket**:
A Repair Ticket voided after opening. Its cost is cleared and its movements deleted, so it is excluded from repair history and cost/risk reporting everywhere.

### Floor plan

**Site**:
A physical building on campus, identified by a numeric code (111, 115, 123).
_Avoid_: Building (say Site).

**Floor**:
One level of a Site — a floor number, a name, and its drawn layout. Persisted as the `FloorPlan` record.
_Avoid_: Level, Storey.

**Room**:
A rectangular area drawn on a Floor (office, stair, lift, open space, void, or text label).
_Avoid_: Zone, Space, Area.

**Outline**:
The wall-boundary polygon of a Floor. Absent = the Floor is a full rectangle.

**Shape** (building preset):
A named 3D massing model for a Site — `tower | block | long | L | U | T | house` — that generates the building's footprint in the campus view. Scaled by the Site's width×depth.
_Avoid_: Model, Type (those are overloaded elsewhere).
