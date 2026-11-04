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

**Placement** (หมุด — legacy):
A pin locating a real Asset at a point on a Floor of the network floor plan. **Being retired**: Assets
are now shown on the floor plan as a **Placed device** (see the Floor-plan section); the few remaining
Placements are leftovers, and no new ones are created.
_Avoid_: Pin, Marker, Node — and avoid using Placement for a Placed device.

**Computer Spec field** (CPU/RAM/VGA/Storage/Motherboard/PSU/Case/Cooler/Other):
One summary attribute of a computer Asset, shown on its detail page. **BOM-tracked once, source of
truth flips permanently to BOM**: as soon as a computer has ≥1 active BOM component of that type, the
field becomes read-only, computed from the BOM (see **BOM Reconciliation Gate** below) — manual typing
only remains possible for a type with zero active BOM components. A computer is never "half BOM, half
manual" *per type*, though different types on the same machine can be in different states (e.g. CPU
manual, RAM BOM-tracked). "Monitor" is excluded — see the Floor-plan section's note distinguishing it
from `monitorInfo`.
_Avoid_: assuming this field is always freely editable — check whether BOM tracks that type first.
**Telemetry Agent auto-sync (live, not future work)**: `syncBomFromAgent`
(`src/lib/agent-computers/asset-link.ts`) already feeds BOM from the Agent's full-scan RAM/Storage/
GPU/CPU detail, additive-only (matches RAM/Storage by exact serial; creates a new BOM row on no
match, never auto-removes or auto-merges — a human always decides to retire a row). Runs on every
full scan and right after an Asset is linked to an AgentDevice. Known gotcha: `Win32_PhysicalMemory`
serials frequently don't match the serial printed on the stick's sticker, so a manually-entered BOM
row and the Agent-detected row for the same physical stick can fail to match and both stay active —
resolve by keeping the Agent-created row (its serial will keep matching future scans) and retiring
the manual one, not the other way around.

**Maintenance Visit** vs **PM (internal)** — two distinct concepts, both translate loosely to
"maintenance" in English but must not be conflated:
- **Maintenance Visit** (`MaintenanceVisit`): an on-site repair/service visit by an **external
  vendor technician** — tracks parts cost + labor cost, feeds TCO and risk-score/replacement
  recommendations. No checklist.
- **PM** (`PmSchedule` / `PmChecklistItem`, `src/app/(main)/pm/`): **internal**, IT-staff-performed
  routine preventive maintenance done on a schedule, using a per-device-type checklist (e.g.
  "ตรวจสอบพื้นที่ Disk", "อัพเดท Windows" for computers). No external vendor cost.
_Avoid_: "PM" or "maintenance" alone when either could be meant — name the specific model.

**PM Checklist Template** _(2569-10-03, ADR 0024)_: a reusable, DB-stored list of inspection items
(`PmChecklistTemplate`, code like `CL-SRV-M`) tied to a **device type + cycle** (monthly / quarterly / yearly /
ad-hoc), edited at `/pm/checklists`. Items are **copied** into `PmChecklistItem` when a PM is created — editing a
template bumps its `version` and affects only PMs created afterwards, never ones already created.

**PM Item kind**: `section` (group heading, not counted) · `passfail` (pass / fail / N/A) · `number` (a measured
value with min–max thresholds and a unit) · `text` (a free-text observation). Each item also has `required`.

**PM Item result** (`PmChecklistItem.result`: pass / fail / na / unanswered): the source of truth per item;
`checked` is kept only as a derived mirror (pass|na ⇒ true). A `number` item outside its thresholds is **fail
automatically**, decided on the server — a client-sent result for a number item is ignored. Auto-check from Agent
data may only set "pass" or clear back to unanswered; it never writes "fail".

**PM overall result**: computed from the items, never chosen by the user — no fail and every required item
answered = "ผ่าน", otherwise "ไม่ผ่าน". A failed item must carry a cause note before the PM can close; closing
with required items unanswered needs an explicit reason and records "ไม่ผ่าน". A failed item can open a repair
ticket by hand (one open ticket per asset, so other failed items in the same PM link to that same ticket).

**Next round** ("สร้างรอบถัดไป"): copies a PM batch or a single PM into a new one with a new date. It uses the latest
template version (items added by hand last round carry over) or, if the template is inactive, the previous items;
it skips retired/lost assets and assets that already have an unfinished PM. No automatic recurrence.

**Agent (`AgentDevice`)**: a continuous fleet-telemetry system, not a once-a-year PM tool — its
scheduled task heartbeats every ~20min and full-scans daily, year-round, independent of any PM
round (feeds warranty/EDR/offline alerts, BOM auto-sync, and — see **PM Auto-Check Rule** below —
PM checklists). Annual PM is one *consumer* of this ongoing telemetry, not its reason for being.

**Online** (Agent Computers): an `AgentDevice` whose last heartbeat was within `ONLINE_THRESHOLD_MINUTES`
(45 min — roughly 2x heartbeat cadence). Binary — everything else is "offline," no matter how long.
_Avoid_: treating "offline" as one severity — see **Offline Tier** below for how long-offline is
distinguished from just-powered-off.

**Offline Tier** _(added 2569-08-29, `/agent-computers` fleet dashboard)_: a coarser severity split
of "offline" into how *long* a device has been silent — under 24h, 24-48h, 48-72h, or over 72h —
answering "how worried should this be," not just "is it up right now." Distinct from **Stale
Offline** (`STALE_OFFLINE_DAYS` = 3 days), which is a single yes/no cutoff used only for the
daily digest/alert (a device either is or isn't worth paging someone about); Offline Tier exists
purely for the fleet dashboard's at-a-glance breakdown and has no alerting behavior of its own.
_Avoid_: conflating the two — a device can be "offline 24-48h" (Offline Tier) without yet being
"stale" (still under the 3-day alert cutoff).

**PM Auto-Check Rule** _(designed + implemented 2569-08-29; see ADR 0009)_:
A `PmChecklistItem` may carry a stable `ruleKey` (e.g. `disk_free_space`) distinct from its
Thai display label, binding it to a threshold an admin sets on a settings page — scoped per PM
device type (computer vs server can have different thresholds for the same rule) from the start.
When the Asset has current Agent data, the item auto-ticks against that threshold; a technician can
always override (tick/untick) regardless, and an auto-tick vs. a human override are logged as
distinct events for audit. No Agent data (unlinked Asset, or stale/no recent full scan) → the item
is plain manual, no special warning. Checklist items with no Agent-observable signal (e.g.
"ทำความสะอาดเครื่อง", "สำรองข้อมูล") keep `ruleKey = null` and stay manual forever.
Confirmed rule mapping for the `computer`/`server` checklists: disk free space (`disk_free_space`),
days since last Windows patch (`os_patch_age`), disk SMART/RAM/CPU-temp health (`hardware_health`),
EDR installed (`edr_installed`). "อัพเดท Software" is re-scoped to "ไม่มีซอฟต์แวร์ต้องห้าม" (no
blacklisted software installed) since Agent has no signal for "is this software up to date."

**Battery Health** vs **Battery Charge** (Agent Computers): two unrelated numbers that both read as
"a battery percentage." *Health* is how much of the pack's original design capacity it can still
hold — a slow-moving property of the pack itself, unaffected by whether it happens to be plugged in
right now. *Charge* is how full it is at this second. A laptop can sit at 100% charge with 22%
health. Only health belongs in fleet planning; charge is a live reading with no planning value.
_Avoid_: "แบต 22%" with no qualifier — always say which one.

**Unreadable Battery Health**: a device that reports a battery is physically present but returns no
health figure. Not the same as "no battery" (a desktop) and not the same as "healthy" — it is a
third, explicit state meaning *we do not know*. Roughly half the laptops in this fleet are in it,
because the vendor firmware on those models exposes nothing to read. Never folded into either the
failing count or the healthy count; surfaced as its own number so a fleet total is read as "known
results out of how many machines," not as the whole fleet.
_Avoid_: counting it as failing (sends a technician to a healthy machine) or dropping it silently
(makes a partial survey look complete).

**Resolved Device Type** (Agent Computers): the form factor a monitored machine is reported under,
settled from two imperfect sources in a fixed order — the asset registry's device type first (a
human confirmed it, and it is the only source that can tell an AIO from a Mini PC from a desktop),
then the chassis type the Agent reads off the machine itself (which collapses every non-laptop into
"desktop" or "other"), and otherwise an explicit **unknown** bucket. Unknown is a real category, not
a rounding error: a machine lands there when nobody has linked it to the registry yet, so the number
is itself the signal to go link it.
_Avoid_: defaulting unknown into "PC" — that hides the linking gap inside a plausible-looking count.

**Hardware Health Threshold**: the line below which a monitored machine is called out on the fleet
overview — currently battery health and installed RAM. Set by IT, not fixed in the product, because
the line moves with what the organisation is willing to fund this year. Distinct from **PM
Auto-Check Rule** thresholds, which decide whether a checklist item ticks itself on a work order;
these only decide what a summary card counts, and never write to anything.

**BOM Reconciliation Gate**:
A one-time confirmation shown only when adding the *first* active BOM component of a given type to an
Asset whose Computer Spec field for that type is already non-empty (manual value). Warns that BOM is
about to become the sole source for that field, and that anything not entered as a BOM row won't count
— giving the option to log a pre-existing untracked part before proceeding, or continue anyway. Exists
because BOM has no way to know it's "incomplete" for a type on its own; without this gate, adding one
new part could silently make an existing part invisible from the computed total (e.g. a machine with
a manual "16GB RAM" note gets one new 16GB stick logged, and the total silently becomes "16GB" instead
of the true 32GB). Fires once per type per Asset, never on later BOM edits to that type.

### Documents

**ใบส่งมอบอุปกรณ์ (FM-IT-19)**:
The printable/signable form that hands an *existing tracked Asset* already in inventory to an
employee. Has Asset ID, Serial No., warranty date. Generated from `assets/print/delivery/[assetId]`.
_Avoid_: "ใบเบิก" for this document — that term is already claimed (see below).

**ใบเบิก / คำขอเบิก (Procurement Request)**:
An employee's request to **withdraw items from the IT stock** (`PR-...` numbering), printed from
`procurement/[requestNo]/print`. IT decides **per line**: *issue* (issuing **is** the approval — there is
no separate approval step), *reject* (`rejected`, reason shown to the requester), or *awaiting stock*
(the item is out; see below). Colloquially called "ใบเบิก" by staff, which collides with FM-IT-19 in
casual speech — when the term comes up, confirm which one is meant.
_Avoid_: treating it as a purchase order. Despite the `PR-` prefix and the model name, the system does
not record purchasing — the `approved`/`ordered` statuses and the PO fields are legacy (see ADR 0020).

**รอของเข้า (Awaiting stock)**: a request line whose item is out of stock. It is a **line** status,
not a request status — the request shows in the "รอของเข้า" column only when every still-open line is
awaiting stock (`procColumnOf`). It ends when IT receives stock at `/stock` and issues the line.

**PR ถึงฝ่ายจัดซื้อ (Purchase requisition to purchasing)**: the paper/e-mail request IT writes to the
purchasing department (form FM-PC-01). Purchasing issues the PO and buys; the paper itself stays outside the
system. The "ต้องสั่ง" tab in `/stock` helps write it (`lib/stock-reorder.ts`), and IT then records it in the
register at `/budget/purchase-reqs`, marking each line received, waiting or rejected with a reason (ADR 0027).
Received lines (received qty × price, in the month received) feed `/budget/general-spend`. Lines bought through
a PR must not also be entered in `/budget/expenses`, or the monthly total counts them twice.
_Avoid_: calling it "ใบเบิก" or the procurement request above — a PR here refills stock for many future
requests, not one employee's request.

**เลขที่เอกสาร (Document number)**:
The number printed on a form's letterhead and footer. It is **the record's own permanent number**
(`RP-2569-0023`, `LN-…`, `PR-…`, `RQ-…`), never a second running number minted at print time — one
sheet of paper carries one number, and quoting it always leads back to exactly one record. A printed
form therefore does not repeat that number as a field inside its own detail table.
_Avoid_: `buildDocNo()` on any document that belongs to a record. It mints a date-time number and is
reserved for reports that have no record of their own (a spend summary for a chosen period, say).

**Issue event (การจ่ายหนึ่งครั้ง)**: one act of handing stock out against a requested line. A line
asking for three can be settled by several of these on different days, by different people, as stock
trickles in — so "who issued this line" has no single answer and the line's history is a list, not a
field. The line's own status only says whether anything is still outstanding.
_Avoid_: reading the most recent issue event as "the" issue — it silently erases whoever handled the
earlier ones.

**Issue actor**: the person an issue event is recorded against — and whose *role reverses with the
issue mode*. Issuing for internal use records the person **receiving** the goods; issuing to an
outside organisation records the person on our side **delivering** them. Opposite ends of the
transaction, one field. Any label put on that name must therefore be chosen per issue mode, never
fixed in a template.
_Avoid_: a generic word like "ผู้เกี่ยวข้อง" to dodge the problem — it makes every screen ambiguous
instead of one screen wrong.

**Price at issue** vs **current stock price**: what a unit cost at the moment it left the stock room,
versus what the same product costs in the stock room today. They drift apart because price is a
property of a purchase lot, not of a product. A line total on a closed request must be built from
price at issue; built from the current price it will quietly restate itself months later, after the
paperwork it was quoted on has already gone out.
_Avoid_: backfilling a missing price-at-issue with today's price — it does not recover the lost fact,
it just makes a guess indistinguishable from a record.

**อะไหล่ซื้อเฉพาะงาน (Job-specific part)**:
A part ordered for one repair rather than stocked (a power supply bought online the day it failed).
It still passes through Stock — received in, then issued to the ticket — because that is where a
part's **buying shop**, price and warranty live. The shop is recorded on the *receive*, never on the
ticket.
_Avoid_: putting the shop that sold the part into a Repair Ticket's vendor field. That field means
the **service provider** who performed the repair, and vendor scorecards count tickets per vendor —
a shop that only sold a part would start appearing as a repair shop.

### Repairs

**Repair Ticket**:
An opened repair or claim job, numbered `RP-<be-year>-####`. Has a status: open → in_progress →
returned (or cancelled). Has a **Route** (`type`: internal | repair | claim — who's doing the work
and who's paying) and, once returned, a **Resolution** (see below). Targets *either* the whole Asset,
*or* one specific BOM component of it (`assetComponentId` set) — never both at once; the target
determines where it's returned from (see **Component Ticket** below), but Route and Resolution use
the exact same vocabulary regardless of target.
_Avoid_: Repair Request, Job.

**Component Ticket**:
A Repair Ticket whose `assetComponentId` is set — it's about one BOM part of the Asset (e.g. the SSD),
not the whole machine. Its "return" action is `returnComponentFromRepair` (via the Asset's own BOM
card), not `closeRepair` — the ticket detail page's "รับคืน" button routes there instead of closing
the ticket directly. Opened either by the "ส่งซ่อม/เคลม" action on a BOM row (auto-linked from the
start), or linked after the fact from the ticket's edit screen once a matching component exists — the
Resolution vocabulary and the return button are identical between the two either way.

**Resolution**:
The physical outcome of a Repair Ticket once returned — orthogonal to Route (see **Repair Ticket**
above): a claim and a paid repair can both end in the same Resolution. Exactly four values, the same
for a whole-Asset ticket or a Component Ticket:
- `repaired` — the original unit came back fixed, same S/N
- `replaced` — a different physical unit was obtained (new S/N) — regardless of whether that came from
  a warranty claim or a paid purchase (Route already answers that)
- `unrepairable` — written off; nothing usable came back
- `returned_unfixed` — the original unit came back as-is, not repaired (e.g. quote declined)
_Avoid_: "claimed_replaced" (old enum value name — baked Route into the Resolution name; renamed to
`replaced`). Do not read Resolution off `claimOutcome` — see below.
Set in exactly one place: the return action itself (`closeRepair` for a whole-Asset ticket,
`returnComponentFromRepair` for a Component Ticket) — never editable from the general "แก้ไข" screen,
before or after return. (Until 2569-08-25 it was also editable pre-return from the edit screen as a
"prediction," separate from the value the return action actually wrote — the two could disagree, which
caused a real data-corruption incident on a Component Ticket. Removed rather than reconciled.)

**Claim Outcome**:
The warranty claim's own approval status — `pending | approved | rejected` — tracked only for Route
= claim, answering "did the vendor/manufacturer accept the claim," which is a different question from
Resolution ("what physically happened to the unit"). Historically this field's values also duplicated
Resolution (`replaced`/`repaired` stored here too); that overload is retired going forward, but old
tickets may still carry those legacy values — harmless, not migrated (see the same “legacy values
stay put” rule as **Branch Location**).

**Estimated Cost** vs **Actual Cost** (Repair Ticket):
Two distinct figures across a Repair Ticket's life, not one field reused. Estimated Cost is set once
at open time — a rough guess, purely informational, never counted in any spend report. Actual Cost
is set only at return time (whole-Asset via `closeRepair`, Component Ticket via
`returnComponentFromRepair`) and defaults to the sum of Parts Cost already issued against the ticket
(see below) — a technician can add labor/service on top before confirming, but the number is never
silently inherited from the estimate. A ticket that's still open has no Actual Cost at all — not
zero, *absent* — because the real cost isn't known yet.
_Avoid_: reading a ticket's cost without knowing which of the two you mean — a still-open ticket only
has the estimate; a returned one only has the actual (the estimate isn't kept once it's served its
purpose). Any report totaling repair spend counts Actual Cost only, and only for returned tickets —
an open ticket contributes nothing to a spend total yet, however large its estimate.

**Parts Cost** (Repair Ticket):
The value of stock items issued against a Repair Ticket (from the "อะไหล่" tab) — the unit price is
captured at the moment of issue, not looked up live, because stock unit prices drift lot to lot and a
ticket's parts cost must stay pinned to what was true the day it was drawn. Feeds Actual Cost's
default (see above) but never Estimated Cost, since parts aren't drawn yet when a ticket is opened.
_Avoid_: assuming a stock item's "price" is one stable number — it's a snapshot per issuance, not a
live lookup of the item's current price.

**Repair Request**:
A problem report submitted through the public intake form, numbered `RQ-YYYYMMDD-####`. It is *not* a Repair Ticket; a staff member may convert one into a Repair Ticket.
_Avoid_: Ticket, Complaint.

**Cancelled ticket**:
A Repair Ticket voided after opening. Its cost is cleared and its movements deleted, so it is excluded from repair history and cost/risk reporting everywhere.

**Returning a Component Ticket** (`ReturnComponentDialog`, `src/components/repairs/return-component-dialog.tsx`):
The one UI for recording Resolution on a Component Ticket — shared between the ticket's own "รับคืน"
button (`repair-actions.tsx`) and the BOM card's "รับคืน" button (`component-bom.tsx`), both of which
open the exact same component now instead of each carrying its own copy of the same fields (found via
`/grill-with-docs` review 2569-08-25 — the two copies had already drifted, e.g. different default
Resolution value).

**Component Ticket on an already-removed component**:
A Component Ticket can target a BOM component whose status is already `removed` (not just `active`) —
e.g. the dead part was already swapped out via a separate ticket, and this ticket exists only to track
sending *that* dead part back to a vendor for a refund/RMA. `machineGoesToo` is forced `false` (nothing
is attached to an asset anymore), and returning this kind of ticket never touches the BOM — Resolution
is recorded purely as history on the ticket, regardless of which value is picked.

**Transfer Out (โอนออกนอกองค์กร)**:
A working Asset that permanently leaves the organisation because it was given away or sold — not
because it broke. Its own status (`transferred`) and movement type (`transfer_out`), deliberately
separate from retirement: it is not counted in the defect/lost report (which counts `retire`/`lost`
movements) and not counted as an organisation asset (dashboard totals, category totals, stocktake,
alerts). Available for every category. The handover details (recipient organisation, recipient
person, handover date, document number, sale price) live on the same `AssetDisposal` row as the
**Wipe Evidence**, distinguished by `kind` (`scrap | give | sell`); computers still require a wipe
method. Only `transferOutAsset` may set the status — the edit form, bulk status change and import
cannot. Reversible: returning the asset to stock or issuing it again moves it out of `transferred`,
and the transfer stays in the history.

**Wipe Evidence**:
The record of how data was sanitized before an Asset or a BOM component permanently leaves service —
method (`clear | purge | destroy | na`, NIST 800-88 vocabulary) plus who verified it was actually
done. One concept, two attachment points using the same vocabulary: at Asset level it's
`AssetDisposal`, created when an Asset is retired (mandatory whenever the Asset is a computer); at
Component level it's fields directly on the Repair Ticket, set only when a Component Ticket's
Resolution is `unrepairable` (the component is permanently gone, nothing to reconcile in the BOM)
*and* the component's type is data-bearing (`storage` or `other` — RAM/PSU/case/cooler/etc. never
held data, so recording this for them is pure friction). Mandatory, not optional, whenever it
applies — enforced both in the UI (submit is blocked with no pre-selected method) and server-side
(mirrors the same gate `retireAsset` already applies for computer disposal), because this feeds
`/reports/compliance`'s coverage numbers and an unenforceable field makes those numbers meaningless.
Mirrors how **Resolution** is one shared vocabulary used at both levels (see above) — same
relationship, applied to a different question.
_Avoid_: treating the Asset-level and Component-level records as unrelated just because they live on
different tables — they answer the same question at a different scope. _Avoid_ also: assuming it
applies to every Component Ticket outcome or every component type — see the two gates above.

**Wipe Evidence tracking start (2569-08-29)**:
The fields backing Component-level Wipe Evidence didn't exist before this date — any Component
Ticket closed `unrepairable` earlier structurally cannot have them filled in, which is not the same
thing as "incomplete." `/reports/compliance`'s coverage section counts only from this date forward
for exactly this reason; counting the full fiscal year would make every prior year look like a
compliance failure that was never actually possible to avoid.

**Loaner** *(not implemented — 2569-08-25 finding, ITAM-standard gap)*:
A spare device temporarily issued to an employee while their primary Asset is out for repair/claim, so
they aren't left without equipment. Confirmed via `/grill-with-docs` review against standard ITAM
practice that this step doesn't exist yet — neither as a system feature nor as a real front-line
procedure at SEMed today. No design decided yet; flagged for a future session if wanted.

### Service desk (request intake)

**Request Stream**:
An intake channel with its own owner, workflow stages, SLA and KPI — not a category of problem. A
Request always belongs to exactly one Stream, fixed at intake and never changed afterwards.
_Avoid_: Ticket type, Category, Department (a Stream is who *answers*, not who *reported*).

**Request**:
What a reporter submits through a public form and tracks with a token — the record of "someone is
waiting for an answer". Distinct from a **Repair Ticket**, which is work performed on a specific
Asset: only an IT support Request ever becomes one, and Requests on programmer Streams never can.
_Avoid_: Ticket (reserved for Repair Ticket), Case, Job.

**Awaiting Confirmation** (รอทดสอบ/ยืนยัน):
The stage where a programmer has delivered a fix and the *reporter* is the one who has to act next.
It is not "almost closed" — it is a hand-off out of the team's hands, and the SLA clock stops there
for the same reason it stops when a machine leaves the building for the repair shop.
_Avoid_: Testing, Pending, Waiting (all read as "the team is still working on it").

**Clock-stopped stage**:
Any stage where the waiting is no longer attributable to the team that owns the Stream — `converted`
for IT support (the machine is at the shop), `Awaiting Confirmation` for programmer Streams. A
Request in such a stage is still open, but never counts as late.
_Avoid_: Paused, On hold (`on_hold` is a retired status value and means something else).

**Operational board vs Overview**:
An **operational board** (one per Stream) is where work is claimed, moved and closed; each is scoped
to a single Stream so that one team never sees another team's queue by default. The **Overview** is a
read-only roll-up across every Stream for whoever needs the whole picture — it never changes anything.
As of 2569-09-08 the Overview has two tabs on one route (`?tab=`): "ภาพรวม" (backlog snapshot + trend
sections) and "คำร้องทั้งหมด" (a flat table of every Request + Design job *received* in the selected
time range). A time-range filter (`ReportToolbar`/`resolveRange`) controls both tabs; the backlog
snapshot numbers (open/overdue/unassigned/today) stay live regardless of the filter — see **Intake
base vs closed-in-period base** below for why.
_Avoid_: Dashboard for the operational board.

**Intake (รับเข้า)**:
A Request or Design job whose `createdAt` falls inside a given time range — "how much work arrived",
regardless of what happened to it since. This is the base every KPI (M2, P1) and every report built
after 2569-09-08 counts from. _Avoid_: "received count" as a synonym for closed/finished count — they
answer different questions and are never interchangeable.

**Finished (จบงาน)**:
`convertedTicket.createdAt ?? closedAt` for a Request (handing a machine to a repair shop counts as
"finished" the moment the ticket opens, the same rule M2's SLA clock uses — see `docs/adr/0012`), or
`deliveredAt ?? closedAt` for a Design job. A Finished item may have been created long before or after
the period being reported — "finished in period" and "created (intake) in period" are independent
filters, both legitimate, and a summary card must say which one it means.

**Intake base vs closed-in-period base** (see `docs/adr/0015`):
Two SLA percentages coexist in this system by design and are *not* meant to reconcile:
KPI (M2/P1) and every report page under `/reports/*` plus the `/service-desk-overview` "คำร้องทั้งหมด"
tab count on the **intake base** (`createdAt` in range, 3-bucket on-time/late/waiting rule) — this is
the number that must match `/kpi` exactly (modulo locked periods and `dataFrom`). The
`/service-desk-overview` "ภาพรวม" tab's monthly SLA trend chart and the equivalent chart on
`/reports/his`/`/reports/crm` count on the **closed-in-period base** (`closedAt`/`deliveredAt` in
month) instead, fixed to a trailing 6 months regardless of the page's time filter — it answers "did
work closed recently meet SLA", a trend question, not the official monthly figure. Never compute SLA
% by hand from `createdAt`/`closedAt` in a report component — always call `computeTicketSla`/
`computeRequestAckSla`/`slaPercent` (`src/lib/kpi/compute.ts`) or the `service-desk-report.ts` wrappers
around them.

**Programmer-combined SLA**:
`p1_ack_sla` is a single KPI metric scoped to `streamCodes: ["his","crm","facility"]` together — there is no
separate "P1 for HIS" metric. A per-stream report (`/reports/his`, `/reports/crm`, `/reports/facility`) therefore always
shows two numbers: its own stream's % (what that team can act on) and the combined programmer-stream % (what
actually reconciles with `/kpi/p1_ack_sla`) — never present only the per-stream number labeled "KPI
P1".

**Impact (ผลกระทบ)**:
How much the reporter's own work is blocked right now. It is the only priority-shaped question a
public form can ask the reporter and get a reliable answer to, because it is a fact about their own
situation rather than a judgement about a queue they cannot see. Held as the reporter's testimony:
IT may correct it, but only with a recorded reason.
_Avoid_: Urgency, Severity, Priority (Impact says nothing about how fast anyone should react).

**Spread risk (โอกาสลาม)**:
IT's professional read of what happens if nobody touches this request now — whether it spreads to
more people, has a hard external deadline, or risks data loss. Only someone who has actually looked
at the request can answer it. `null` means "nobody in IT has assessed this yet" and is never the
same thing as "assessed, and the answer was medium", even though both compute the same priority.
_Avoid_: Urgency (reads as a verdict on speed rather than on spread), Likelihood, Severity.

**Computed priority**:
`priority` is no longer chosen by anybody: it is the cell where Impact crosses Spread risk in a fixed
3×3 table — the arithmetic mean of the two axes, rounded up when either axis is high and down when
neither is. It is stored rather than derived on read, because both the board's deadlines and the KPI
formulas depend on it.
_Avoid_: reading `priority` as "what the reporter asked for" — that is Impact, and the two differ the
moment IT assesses.

**Assessment (การประเมิน)**:
An IT member giving a Spread risk to a request. It is also acknowledgment by definition:
`respondedAt` is stamped by whichever happens first, a status change or an Assessment, because both
are merely evidence of the same underlying fact — a human in IT has looked at this request.
_Avoid_: timing Assessment and acknowledgment as two separate events.

**Deadline re-basing**:
When a priority change shortens a deadline that has already passed, the new deadline is measured from
the moment of the change instead of from intake. An honest late escalation must never make a request
retroactively late, or nobody will ever escalate.
_Avoid_: recomputing every deadline from `createdAt` unconditionally — that is the behaviour this
rule replaces, not a simplification of it.

**Service Desk Settings (ตั้งค่า Service Desk)**:
The one admin-only page (`/settings/service-desk`, four tabs) that holds everything which moves a request's
deadline: central SLA, business hours, per-Request-Stream SLA overrides, org holidays, plus attachment/retention/
label settings. It replaced three separate pages because changing any of them silently changes every board flag
and every KPI figure at once, so they must be edited and reasoned about together (docs/adr/0023).
_Avoid_: adding a new place that stores or edits SLA/business-hours outside this page.

**SLA unit — minutes, always**:
Every SLA value (central and per-stream) is stored and passed around in **business minutes**. The central values
used to be whole hours (minimum 1), which made a 30-minute first-response target impossible and forced
`mergeStreamSla` to multiply by 60. Central values live in AppSetting keys ending `_min`; the legacy hour keys are
still read as a fallback (×60) so previously saved values survive.
_Avoid_: reintroducing hour-based fields on `TicketConfig`, or converting units anywhere but at the legacy-key fallback.

### Improvement ideas

**Improvement Idea (ไอเดียปรับปรุงพัฒนาระบบ)**:
What an employee submits through a public form to say "I wish a system did X" or "we should build
Y" — a suggestion for IT to evaluate on its own schedule, not a report of something broken. Numbered
`II-YYYYMMDD-####`. Distinct from a **Request** (`docs/adr/0016`): nobody is waiting on a deadline
for an Idea, so it carries no SLA clock and feeds no KPI. Any development request for HIS or CRM
(not just Nexus) also comes through here, not through `/report-issue?stream=his|crm` — that intake
is for defects with a working-hours SLA, not "add a feature."
_Avoid_: Request, Ticket, คำร้อง, Feature request (as a synonym mixing English/Thai casually).

**Idea status**:
Five values: `new` → `reviewing` → one of `parked` / `rejected` / `promoted`. `parked` is *not*
terminal — it means "IT agrees this is worth doing, no capacity right now," and stays open
indefinitely for reconsideration. `rejected` and `promoted` are terminal. A rejection may carry a
reason, visible to the reporter, but a reason is never required to reject.
_Avoid_: Cancelled, Closed (both read as terminal — `parked` deliberately is not), On hold (that
term is retired elsewhere in this codebase for `RequestStatus.on_hold`, which means something else).

**Published** (เผยแพร่):
A separate flag from status — an Idea defaults to hidden from the public listing no matter its
status, and IT opts each one in explicitly. Only `new`/`reviewing`/`parked`/`promoted` Ideas are
ever eligible; `rejected` is never publishable and disappears from the public listing outright, no
badge, no reason shown there (the reporter still sees the reason on their own tracking page — that's
a different audience). The public listing also shows Department, never the reporter's name.
_Avoid_: Approved, Visible (says nothing about who decided).

**Promoted**:
An Idea's terminal status once IT turns it into a real `BudgetProject` — the moment of hand-off, not
the moment the resulting project finishes. A promoted Idea keeps a link back to the project it
became so the origin is never lost.
_Avoid_: Approved (an Idea is never "approved" as a document — only a `BudgetProject`'s `docStatus`
is).

**Supporter**:
An employee, picked by name from the employee directory (not free-text, not anonymous), who backs
an Idea someone else submitted. Identity is required precisely so one person can't back the same
Idea twice under different names. The count shown publicly reads "เจอปัญหาเดียวกัน N คน" ("N people
have hit this too") — framed as evidence of need, not as a popularity score.
_Avoid_: Vote, Like, Upvote (all read as popularity contests; a Supporter count is a headcount of
people affected, which is what IT actually prioritizes on).

**Idea fiscal year**:
An Idea belongs to the fiscal year (Oct–Sep, Buddhist Era) in which it was *submitted*, for every
figure in the Idea report — its current status is shown against that year, never re-bucketed by
when it was rejected or promoted.
_Avoid_: counting a decision in the year it was made (splits one Idea across two years).

**Promotion rate** (อัตรายกเป็นโครงการ):
Promoted Ideas ÷ decided Ideas (`promoted` + `rejected`) in one Idea fiscal year. Open and `parked`
Ideas are left out of both sides — they have no outcome yet. Zero decided → no rate ("—"), not 0%.
_Avoid_: Approval rate, Success rate (an Idea is never "approved"; see Promoted).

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

### Assets & movement (continued)

**Branch**:
The organizational unit an Asset belongs to (e.g. โรงพยาบาลซีเมดลีฟวิ่งแคร์, คลินิกสาขานวนคร) —
what `Asset.siteId` conceptually points to. Every hospital-campus Asset belongs to the *same* Branch
(`HOSPITAL`) regardless of which building it physically sits in; the building is recorded separately
in `Asset.location` as free text (e.g. "อาคาร 115 ชั้น 3"), not via a Branch-per-building split.
_Avoid_: Site (that term is reserved for the building concept below) — even though the underlying
Prisma field/table is still literally named `Site`/`siteId` for now (see the "Site vs Branch" note
below); when writing or talking about the domain, say Branch.

### Floor plan

**Site**:
A physical building on campus, identified by a numeric code (111, 115, 123) — used only by the floor
plan / IPAM / rack subsystems (`FloorPlan.siteId`, `Rack.siteId`). No longer what `Asset.siteId`
means (see **Branch** above) even though both still read from the same `Site` Prisma model/table.
_Avoid_: Building (say Site) — and avoid using a Site as if it were a Branch; a Branch may span
multiple Sites (buildings), as โรงพยาบาลซีเมดลีฟวิ่งแคร์ spans buildings 111/115/123/PERFECT.

**Site vs Branch (naming debt)**:
Both concepts are currently backed by the same `Site` database table/Prisma model — there is no
`kind`/`isBranch` column distinguishing them; code tells them apart via the `BUILDING_ONLY_SITE_CODES`
constant (`src/lib/sites.ts`). This is acknowledged debt, not an oversight — see
`docs/adr/0004-site-table-dual-meaning.md` for why it wasn't split into two tables/models right away.

**Floor**:
One level of a Site — a floor number, a name, and its drawn layout. Persisted as the `FloorPlan` record.
_Avoid_: Level, Storey. _Avoid_ also: treating `FloorPlan`/`Floor`/`Room` as a general-purpose source
of "what locations exist at this Site/Branch" — this subsystem was built solely for network/IPAM
visualization (device placement, rack elevations, subnet-per-building views). A Branch's list of
places assets can be recorded at (see **Branch Location** below) is deliberately a separate,
independently-maintained list, even for the one Branch (HOSPITAL) whose buildings happen to also have
Floors drawn for the network view. Do not derive one from the other.

**Branch Location**:
One entry in the admin-curated, per-Branch list of places an Asset can be recorded at (e.g. "อาคาร 115
ชั้น 3" for โรงพยาบาลซีเมดลีฟวิ่งแคร์, "ห้องตรวจ 1" for คลินิกสาขานวนคร) — populates the "สถานที่"
dropdown when adding/editing an Asset, filtered to the Asset's selected Branch. Maintained in Settings,
independently of `FloorPlan`/`Floor` (see the _Avoid_ note on **Floor** above) — a Branch Location is
just a label an admin typed in, not a drawn area. **Closed list** — unlike every other combobox in
this system, `Asset.location` may only be set to an existing Branch Location; free typing is not
allowed here going forward. **Legacy values** (an Asset's `location` text predating this feature,
that doesn't match any seeded Branch Location) are left alone and stay readable/printable as-is, but
*editing* that Asset requires picking a real Branch Location — the legacy text isn't itself an
option. An admin can later **merge** a legacy value into a real Branch Location (same shape as
`mergeVendors` in `src/lib/actions/vendor.ts` — reassign every Asset currently on that raw text to the
chosen Branch Location); merging is the only sanctioned way a legacy value goes away.

**Room**:
A rectangular area drawn on a Floor (office, stair, lift, open space, void, or text label).
_Avoid_: Zone, Space, Area.

**Outline**:
The wall-boundary polygon of a Floor. Absent = the Floor is a full rectangle.

**Prop** (ของวาง):
Any object put on the 3D floor plan from the catalog — furniture, a tree, a fence, a car, a forest, or
a device model. Either on a Floor (inside a building) or around the campus (outside). Every object on
the map that a person added can be moved, resized, locked or removed from the page; the only fixed
scenery is the drawn buildings, roads and neighbouring houses.
_Avoid_: Object, Item (Item belongs to stock), Decoration.

**Placed device** (อุปกรณ์บนผัง):
A Prop that is linked to one Asset in the register — the way an Asset is shown on the floor plan. It
is what "placed / not yet placed" counts and what carries the Asset's status on the map. A Prop of a
device type that is not linked to any Asset is just a Prop.
_Avoid_: Placement or Pin (the legacy form), "device" on its own (reserved for the computer sub-type).

**Shape** (building preset):
A named 3D massing model for a Site — `tower | block | long | L | U | T | house` — that generates the building's footprint in the campus view. Scaled by the Site's width×depth.
_Avoid_: Model, Type (those are overloaded elsewhere).

### System Portal

**System Portal**:
The public landing screen at `/` whose only job is to let a person choose which of two separate
systems to enter for the day. Not a dashboard, not a menu, and not part of either system's
navigation — nothing can be read or done here except choose.
_Avoid_: Home, Landing page, Dashboard (the Inventory system has its own dashboard behind login).

**Daily Check** (ตรวจระบบ IT ประจำวัน):
The daily-inspection system — server room, database, backup, approval rounds. **A separate
application, deployed separately, that this codebase does not contain.** The System Portal reaches it
by URL only (`NEXT_PUBLIC_INSPECTION_URL`); it shares no database, no login session, and no code with
this system. Nothing here can read its data or know whether it is actually up.
_Avoid_: treating it as a module, route, or future feature of this system — it is a sibling product.

**SEMed Nexus** (แพลตฟอร์มศูนย์รวมโครงสร้างพื้นฐานและการจัดการสินทรัพย์):
The name used outside the app for *this* system — assets, stock, repairs, budget and the rest. The
System Portal uses it; everywhere inside, the system is just "the system". The Daily Check is presented
beside it as **SEMed Checkpoint**.
_Avoid_: Central Hub (the earlier name), Hub, Inventory (too easily confused with the stock module).

**System Portal visual identity**:
The portal is always dark, whatever mode the app is in, and gives each of the two systems its own pane
with its own preview, so the two can be told apart at a glance. It is built on the app's nx tokens; the
always-dark rule is the deliberate exception.
_Avoid_: making the portal follow the app's light/dark mode.

### KPI

**Contributing record** (รายการที่ประกอบเป็นตัวเลข):
One real underlying item (a repair request, an incident, a design job, a project) that an automatic
KPI's formula picked up while computing one period. Only KPI metrics with an automatic source
(`autoSourceKey`) have these — a manually-typed KPI has no underlying records at all, just the number
someone entered.

**Counted / Missed / Excluded** (นับเข้า / ไม่นับเข้า / ตัดออก):
The three ways a contributing record can relate to a period's number — counted (added to the
numerator), missed (in the denominator but not the numerator), or excluded (dropped from both,
because the record hasn't reached a decidable point yet — e.g. still waiting and not yet past
deadline). Some metrics (M3, G1) need a record's exact input key (`countsToward`) rather than this
label alone, because one metric can have more than one kind of "excluded".
_Avoid_: treating this the same as `KpiStatus` (`pass`/`fail`/...) — that's the verdict for a whole
period; this is the verdict for one record inside it.

**Certified value vs live value**:
The certified value is the number a locked period's snapshot holds — the one already signed and sent
to QMR, which must never change no matter what happens to the underlying data afterward. The live
value is what the same formula computes right now from current data. A locked period always shows its
certified value as the number of record, but its drill-down list is computed live, so the two can
disagree — the UI must show both when they do, never just one.
_Avoid_: recomputing a locked period's certified inputs/value from live data — only the live value and
its record list are allowed to be live.

**Trend number vs KPI number**:
A trend number (e.g. the service-desk overview's monthly on-time %) exists to show how work is going
right now — wide scope, recomputed live, no target, no lock, no QMR submission. A KPI number is the
official one — has a target, gets locked per period, and is the number reported to QMR. The two can
look identical and still measure different things (different scope, different clock); never treat one
as a stand-in for the other.
_Avoid_: assuming a dashboard's percentage is "the KPI" just because it resembles one.

### System incidents

**System Incident (เหตุขัดข้อง)**:
An outage of shared infrastructure lasting 10 business minutes or more — not one person's broken
machine, which is a Request. Registered once per root cause, no matter how many systems it took down
with it. Outages shorter than that are deliberately not registered: they leave no room for anyone to
respond, so recording them would inflate every count while teaching the team the register is busywork.
_Avoid_: Downtime, Outage ticket, Problem.

**One incident, one root cause**:
Consequences never get a record of their own. If the cloud is unreachable because the ISP link is
down, that is a single `network` incident attributed to the provider, with the cloud named in its
note — a second `cloud` incident would double every statistic later used to hold that provider to
account, and one challenge to those numbers discredits the whole set.
_Avoid_: registering the symptom users reported alongside the cause IT found, as two incidents.

**Category vs Responsibility**:
Category answers *what stopped working* (network / server / cloud) and is known the minute the outage
starts. Responsibility answers *whose fault it turned out to be* (internal / external provider /
undetermined) and is only known once someone has investigated. An internal core-switch failure is
`network` + internal; a cut ISP line is `network` + external, linked to that Vendor.
_Avoid_: folding the provider into the category (a separate "ISP" category) — the category would then
be unanswerable until the investigation ends, and correcting a guess later would silently rewrite
past per-category counts.

**Mitigated vs Restored**:
**Mitigated** is the moment users can work again by any means, including a temporary workaround such
as a standby router — the end of IT's own recovery work. **Restored** is the moment the real system is
healthy again, which for an external fault is decided entirely by the provider. Keeping them apart is
the whole point: the span between them is waiting that belongs to somebody else.
_Avoid_: a single "resolved" timestamp covering both — it answers to two different audiences at once
and therefore to neither.

**User-impacting time vs Provider-waiting time**:
User-impacting time is detected → mitigated: what the organisation actually suffered, and the only
part IT can shorten. Provider-waiting time is mitigated → restored. A figure that adds the two
together can be used neither to judge the team nor to negotiate with a vendor.
_Avoid_: MTTR as one number per incident — this system deliberately never computes one.

### Budget

**Fiscal year (`fiscalYearBE`)**:
Despite the field name, every budget table (`BudgetPlan`, `BudgetProject`, `Expense`) keys on the
**calendar year** (Jan–Dec, in Thai Buddhist Era), not the government fiscal year (Oct–Sep) that
`currentFiscalYearBE()` elsewhere in the system computes. This was a deliberate choice confirmed
against Thai law — the Oct–Sep fiscal year is a legal requirement only for government agencies (พ.ร.บ.
วิธีการงบประมาณ 2561 มาตรา 4); a private hospital picks its own accounting period. See
`docs/adr/0014-budget-module-calendar-year.md` and `currentBudgetYearBE()`.
_Avoid_: reusing `currentFiscalYearBE()` (Oct-cutover) as a default anywhere under `/budget/**` —
that was the exact bug ADR 0014 fixed.

**Committed vs Paid vs Obligated** (จองแล้ว / จ่ายจริง / ยอดใช้จ่ายรวม):
An `Expense` is either `committed` (encumbered — a PO or contract signed, cash not yet out the door)
or `paid` (cash already sent). **Committed never includes paid** — the two are mutually exclusive
buckets by `Expense.status`, following standard encumbrance accounting. **Obligated** is the sum of
both (`committed + paid`) and is the number that actually belongs on the other side of a budget
ceiling comparison ("remaining", "% used", "over budget") — committed alone understates real spend.
_Avoid_: comparing a category's `plan` against `committed` alone; always use `obligated`. See
`src/lib/budget-expense-totals.ts` for the one place these are computed.

**Budget (ceiling) vs Plan (document) vs Committed (encumbered)**:
Three different numbers that all sound like "the budget". The **plan** is the `BudgetPlan` document
for a year — an approval workflow wrapper around a set of `BudgetLine` rows. Each line's 12-month
total, summed, is the **budget ceiling** for that category/year. A `BudgetProject.budget` is a
narrower ceiling for one project, unrelated to the annual plan's line items (nothing enforces that
project budgets sum to a plan line). **Committed** (above) is actual encumbered spend, not a ceiling.
_Avoid_: saying "the budget" without specifying which of the three; they can and do disagree.

**`docStatus` vs `status`** (สถานะเอกสาร / สถานะความคืบหน้า):
`BudgetProject` carries two independent state machines that both get called "status" in conversation.
`docStatus` (`draft → submitted → reviewing → approved`, `BudgetDocStatus`) tracks the approval
document — who signed off, and whether the numbers are locked. `status` (`pending/in_progress/done/
delayed`) tracks whether the work itself is progressing. A project can be `docStatus=approved` (locked,
fully signed) while `status=delayed` (behind schedule) — that's normal, not a contradiction.
`BudgetPlan` has only the document axis (`status: BudgetDocStatus` — same enum, no separate progress
axis since a plan isn't "work").
_Avoid_: assuming "อนุมัติแล้ว" (approved) means the project is finished — that's `status=done`, a
completely separate field.

**Locked document** (เอกสารที่ล็อกแล้ว):
A `BudgetPlan` or `BudgetProject` whose `docStatus`/`status` is `approved`. Direct edits are blocked
for everyone except `budget:approve` holders; anyone else must go through a **change request**
(`BudgetPlanChangeRequest` / `BudgetProjectChangeRequest`) — a reason submitted for approval, which
when approved unlocks the document back to `reviewing` (not all the way to `draft`) so the numbers can
be revised without losing the fact that it was once approved.
_Avoid_: assuming a change request "edits" anything itself — it only unlocks; the actual edit still
goes through the normal update path afterward.

**Requested vs approved amount** (ยอดที่ขอ / ยอดที่อนุมัติ):
Each `BudgetLine` carries two sets of monthly figures. `m01..m12` is always "the current numbers" —
what's being asked for while the plan is in `draft`, and what's been approved once `docStatus` reaches
`approved`. `requestedM01..M12` is a **frozen snapshot** of `m01..m12`, taken automatically the moment
the plan transitions into `submitted` (any direction — including re-submission after being bounced back
to `draft`), overwriting the previous snapshot each time. A line added *after* a plan has already been
submitted never gets a snapshot — its `requested*` stays `null` forever, which is itself meaningful:
it shows the board something was added that was never part of the original ask, rather than being
silently folded into a made-up "requested" figure. See
`docs/adr/0015-budget-line-requested-vs-approved.md`.
_Avoid_: confusing this with `BudgetPlanChangeRequest` — that table records *why* someone wants to
reopen an approved plan (a reason string), not what the numbers were before or after.

### Vendors & contracts

**สัญญา (Contract)**:
An agreement with an outside party for a service, maintenance, lease, ISP line or software
subscription, with a start and end date (`CT-…` numbering). The contract number is its document
number on every printout.
_Avoid_: "สัญญา" for a purchase — buying goods is recorded on the Asset/Stock receive, not as a contract.

**ขอบเขตของสัญญา (Contract coverage)**:
What a contract covers, which takes exactly one of three shapes depending on what is linked to it:
**equipment** (specific Assets, identified by Serial No.), **software licences** (licence records with
a purchased seat count), or **service only** (nothing linked — cloud/VPS rental, an ISP line — described
in the contract's SLA terms and notes).
_Avoid_: reading "no linked equipment" as "covers nothing" — most current contracts are licence or
service-only, and none of them cover equipment.

**ผู้ติดต่อของสัญญา vs ผู้ติดต่อหลักของร้าน (Contract contact vs vendor primary contact)**:
A contract may name its own contact person (e.g. the account manager for that one agreement). The
vendor's primary contact is the default person for everything with that vendor. When the contract
names none, the vendor's primary contact stands in — and anything shown must say it came from the
vendor, not from the contract.
_Avoid_: silently showing the vendor contact as if the contract specified it.

**ใบสรุปสัญญา (Contract summary sheet)**:
The printed cover sheet filed with the physical contract as ISO evidence: who the counterparty legally
is, the term and value, what the contract covers, which documents exist in the system, and two
signatures — the IT officer who prepared it and the reviewer who certifies it matches the signed
original. It certifies the record; it does not approve the contract (approval lives on the contract
itself). Has no ISO form code; its document number is the contract number.
_Avoid_: using it to ask management to renew — that is a different decision with different signers.

### Price comparison

**ใบเปรียบเทียบราคา (Price comparison sheet)**:
A standalone IT tool record (`QC-…` numbering) that lines up quotations from several shops for the same
list of things to buy, scores them, ranks them, and prints a landscape sheet attached to the purchase
request for management. It is not tied to a stock-withdrawal request or a budget project, and it does not
create, approve or track a purchase order — buying happens outside the system (see ADR 0020, 0022).
_Avoid_: calling it a purchase request or PO; "เปรียบเทียบราคา" for the historical average-price card on a stock item.

**ใบเสนอราคา (Quotation)**:
One shop's offer inside a comparison: a unit price per item plus discount, other charges, VAT basis,
delivery days, warranty months, payment terms and a valid-until date, with the shop's own document
attached. The shop name is free text — a shop that only quoted is not added to the vendor register.
The name field suggests names from the vendor register and from earlier quotations; picking one only fills in
the text.
_Avoid_: treating the shop name as a Vendor link; the register is only read to suggest names and to warn about a blacklisted shop.

**ประวัติราคาของร้าน (Shop price history)**:
The unit prices a shop offered in other comparison sheets (sheets in the trash excluded), matched by shop name
after normalising. Under a price field it appears only when the item name is the same after collapsing case and
whitespace; anything looser is left for the person to look up in the shop's full history list.
_Avoid_: calling it ราคาที่เคยซื้อ — that is the reference price copied from stock receipts or the asset register, not a quotation.

**ยอดสุทธิ (Net payable)**:
(sum of line totals − discount + other charges), then VAT added when the quoted prices exclude it. Always
the VAT-inclusive amount actually paid, because ranking assumes the organisation cannot reclaim input VAT.
_Avoid_: ranking on pre-VAT totals — a shop quoting ex-VAT would always look cheaper than one quoting inc-VAT.

**ไม่เสนอ vs ยังไม่กรอก (Not offered vs not entered)**:
A price line a shop declined to quote is "not offered"; a line nobody has typed yet is "not entered". Both
leave the quote incomplete and unranked, but they mean different things — adding an item later makes every
existing quote "not entered" for it, never "not offered".
_Avoid_: storing either as 0 — a zero would win every price comparison.

**คะแนนถ่วงน้ำหนัก (Weighted score)**:
Per quotation, four 0–100 criteria — price, delivery, warranty, quality — multiplied by per-sheet weights
that sum to 100 (default 50/15/15/20). Only complete quotations count toward the best/worst values of any
criterion. Quality is typed by the preparer, not computed. The rank is advice; a person selects the winner.
_Avoid_: a composite "vendor rating" — this score belongs to one comparison and is never written to the vendor.

**ผู้ชนะ (Selected winner)**:
The quotation a person chose on a sheet. Choosing it locks the sheet (no price, item, weight or file edits)
until the choice is cancelled, records who and when, and freezes the scores and ranks shown at that moment.
A reason is mandatory when the choice is not rank 1, the quotation is incomplete, the shop is blacklisted or
the quoted price validity has expired.
_Avoid_: "approved" — approval is the signature on the printed sheet, outside the system.
