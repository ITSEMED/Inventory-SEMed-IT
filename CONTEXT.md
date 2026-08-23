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

### Access requests

**ใบขอสิทธิ์ (Access Request — grant, FM-IT-01)**:
A request for a person to gain access to one or more systems, routed through a configurable approval
chain. Numbered `AR-YYYYMMDD-####`.

**ใบยกเลิกสิทธิ์ (Access Request — revoke, FM-IT-10)**:
A request to remove a person's access to one or more systems. Numbered `RV-YYYYMMDD-####`. *Not*
required to originate from a grant Access Request in this system (people may have gained access
before this system existed) — but when a matching grant exists, the revoke auto-links to it
(`revokesRequestId`) so compliance reporting can trace grant→revoke for that person.
_Avoid_: Revocation Request (use the Thai term or "revoke" for short).

**ใบขอสิทธิ์ vs ใบแก้ไขสิทธิ์ — which form applies**:
Decided by whether the person **already holds any system access**, not by whether they exist in the
Employee registry. Someone on staff for years who has never had any access still files a *grant*
(FM-IT-01) for their first access; only someone who already holds access files a *modify*
(FM-IT-09). A long-tenured employee getting their first mailbox is a grant, not a modification of
nothing.

**ใบแก้ไขสิทธิ์ (Access Request — modify, FM-IT-09)**: *(planned, not yet built)*
A request to change which systems a person has access to. Same approval chain shape as a grant
(หัวหน้า→HR→IT→MD), but the checked systems represent the **complete desired end state**, not a
delta — checking fewer boxes than before means those systems are being dropped, checking new ones
means those are being added. No account-issuing step (no new username/password — that only happens
on grant). Must select at least one system — dropping to zero means "use a revoke instead," not a
valid modify. Unlike a grant, the person **must already exist** in the Employee registry (picked
from a dropdown, never free-typed) — a modify presupposes prior access, so the person necessarily
went through a grant already.

**ระบบที่ขอได้ (Access System Option)**:
One tickable entry on an Access Request's system checklist (M365, NAS, HIS, CRM, …), maintained by
admins in settings — never hardcoded. May declare **ตัวเลือกย่อย (variants)**: a small fixed set the
requester picks exactly one of when ticking that system (e.g. M365 → basic | standard), and may
declare which Employee field the picked variant writes back to when the request completes.
_Avoid_: "system" alone when the variant matters — "M365" and "M365 standard" are different grants.

**Current granted systems (of a person)**:
The systems list from that person's most recently *completed* Access Request of kind grant-or-modify
(whichever is more recent — modify always **replaces**, never adds to, the prior list). This is the
list a revoke's checklist pre-fills from, and what "fully revoked" is measured against.
_Avoid_: "active systems" (ambiguous with system-level active/inactive), "last grant" (a modify can
be more recent than the original grant and supersedes it).

**เลขบัตรประชาชน (national ID)**:
An attribute of the **person**, held once on their Employee record (encrypted), never re-captured per
request — a person has one national ID for life. Access Requests reference the person's; only a
request for someone not yet in the registry carries its own until that Employee record exists.
The full number is never displayed or pre-filled into a form; surfaces show the last four digits, and
revealing the whole number takes a capability and is audit-logged every time.

**ผู้อนุมัติเฉพาะกิจ (magic-link approver)**:
A department head or the Managing Director approving an Access Request without ever logging into
this system — by design. Their identity is proven by possessing a single-use link or, going forward,
a linked LINE account — never a system account. This is deliberate, not a stopgap: these approvers
should never need a login to this system at all.

**ผังฟอร์ม (Form overlay layout)**:
The stored set of field placements — which value goes at which coordinate, at what size and width —
that turns a scanned ISO form into a printable record. Held as data, not code: the generator reads
it, and an admin can adjust placements without a deploy. Each layout belongs to one form template.

**แม่แบบฟอร์ม (Form template)**:
The organization's own approved PDF of a controlled form (FM-IT-01, FM-IT-09, FM-IT-10) at a
specific revision, uploaded and stored as a file. Printing overlays values onto it rather than
redrawing the form, so the printed record is the approved document itself. A new revision means
uploading a new template, never editing code.

**เลขทะเบียนเอกสาร (Access Request number)**:
An Access Request's permanent identifier, format `FM-IT-{form}-{revision}-{running}` — e.g.
`FM-IT-01-0-0001` for grant, `FM-IT-09-0-0001` for modify, `FM-IT-10-0-0001` for revoke. `{form}` and
`{revision}` come from that kind's document-control code at the moment the request is created and
never change afterward, even if the document's revision is bumped later. `{running}` is a single
sequential counter per form code that never resets (not per year, not per revision) — a revision
bump only changes the `{revision}` segment baked into *new* requests going forward; it does not
restart or affect the running counter. Replaces the earlier `AR-`/`RV-` + date-based scheme.
_Avoid_: "request number"/"เลขที่คำขอ" alone without noting it IS the ISO document-control number,
not a separate internal reference — there is only one number now.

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
