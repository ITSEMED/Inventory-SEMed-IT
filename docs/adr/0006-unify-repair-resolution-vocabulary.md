# One Resolution vocabulary for whole-Asset and Component repair tickets

Whole-Asset tickets closed via `closeRepair` and Component tickets closed via
`returnComponentFromRepair` used two different, hand-rolled outcome vocabularies
(`RepairOutcome`: repaired/unrepairable/claimed_replaced/returned_unfixed vs
`ComponentReturnOutcome`: repaired/replaced/failed) that didn't map cleanly onto each other. Two
concrete symptoms: `claimed_replaced` bakes "this was a warranty claim" into the resolution name, so
a paid repair that ends in a replacement part has no correct value to map to; and Component tickets
had no equivalent of `returned_unfixed` (item inspected but sent back unrepaired), so
`returnComponentFromRepair` never wrote anything into `RepairTicket.outcome` at all — every closed
Component Ticket shows up as "-" in `/repairs/report`, uncounted.

We resolved this by recognizing two independent dimensions that were being conflated: **Route** (who
did the work / who paid — already correctly modeled by `RepairTicket.type`: internal | repair | claim)
and **Resolution** (what physically happened to the unit — repaired | replaced | unrepairable |
returned_unfixed). `RepairOutcome` already had the right four Resolution values for whole-Asset
tickets; we renamed `claimed_replaced` → `replaced` to strip the Route assumption out of the name, and
made `returnComponentFromRepair` write the same enum (adding a "returned unfixed" option to the
Component return dialog, which previously only offered 3 of the 4). One canonical Resolution
vocabulary, shared by both paths, fixes the reporting gap without introducing a new enum or migrating
the Route dimension at all.

`claimOutcome` (a pre-existing string field: pending/approved/rejected, plus historically
replaced/repaired too) is narrowed to mean *only* the warranty claim's own approval status, a concern
distinct from Resolution and only meaningful when Route = claim. Its historical replaced/repaired
values are left in place as inert legacy data — not migrated — matching the precedent set for legacy
Branch Location values (ADR 0005): retiring an overload doesn't require rewriting history, only
stopping new writes of the old shape.

We also unified the *closing UI*: the ticket detail page's own "รับคืน" button now opens the same
dialog regardless of whether the ticket is a Component Ticket, swapping in the right Resolution/return
mechanics underneath (still calling `closeRepair` or `returnComponentFromRepair` as appropriate — the
merge is at the UI layer, not a rewrite of either action's business logic). Previously, a
Component-linked ticket silently lost its "รับคืน" button and pointed elsewhere, which was surprising
to anyone who hadn't hit it before.
