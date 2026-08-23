# Access Request numbers use ISO document-control format, not the app's usual date-based scheme

Every other numbered document in this app uses a date-based running number (`RP-<ปีงบ>-####`,
`PR-...`, `RQ-YYYYMMDD-####`, the earlier `AR-`/`RV-` scheme this replaces). Access Requests
(FM-IT-01 grant, FM-IT-09 modify, FM-IT-10 revoke) deliberately do not follow that pattern.

Instead `AccessRequest.requestNo` **is** the ISO document-control number itself:
`FM-IT-{form}-{revision}-{running}` (e.g. `FM-IT-01-0-0001`). `{form}`/`{revision}` are captured
from that kind's document-control code at creation time and frozen forever, even if the document is
revised later. `{running}` is a single counter per form code that never resets — not per year, not
per revision bump. A future revision bump is a one-line config edit (the new revision only affects
requests created after the edit); it does not touch the running counter or renumber anything.

This was a deliberate choice (2569-08-23, confirmed with the user) because these three documents are
literal ISO 9001 controlled forms that get printed and signed for audit — the number on the printed
page needed to be the same number staff and auditors already know from the paper process, not an
app-internal reference number shown alongside it. The existing `AR-`/`RV-` data in production at the
time was sample data and was discarded rather than migrated.
