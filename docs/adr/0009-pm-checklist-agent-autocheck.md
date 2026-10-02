# PM checklist items auto-check from Agent telemetry, always overridable, bound by a stable rule key

`PmChecklistItem` rows (internal PM rounds, `src/app/(main)/pm/`) are pure manual checkboxes today,
even though several computer/server checklist items — disk free space, Windows patch age, disk/RAM/
CPU health, EDR presence — are already answerable from `AgentDevice` telemetry that the Agent
collects continuously (heartbeat every ~20min, full-scan daily), independent of any PM round.

We decided: an item can auto-tick against an admin-configured threshold (set on a settings page,
scoped per PM device type — computer vs server can differ) when the Asset has current Agent data,
but a technician can always tick/untick it regardless, with auto-tick vs. human-override logged as
distinct events. No/stale Agent data silently falls back to plain manual — no warning banner.

We rejected two easier alternatives:
- **Hint only, never auto-tick** — keeps the human as sole authority, but throws away the point of
  having the data (a technician still has to manually verify what the system already knows).
- **Match the rule to the item's Thai label text** — avoids a schema change, but silently breaks the
  binding the next time anyone rewords the checklist for clarity, with no error to catch it.

Instead each Agent-backed item gets a stable `ruleKey` (e.g. `disk_free_space`) separate from its
display label — items with no Agent-observable signal (e.g. "ทำความสะอาดเครื่อง") keep
`ruleKey = null` and stay manual forever. This mirrors the additive-only, human-decides-removal
philosophy already established for Agent → BOM auto-sync (`syncBomFromAgent`, decided 2569-08-25):
Agent telemetry augments a human process, it never silently overrides it.

Implemented 2569-08-29 (migration `20260829140000_pm_checklist_auto_check`, engine `src/lib/pm-auto-check*.ts`,
settings page `/settings/pm-auto-check`) — decided in a `/grill-with-docs` session the same day (see `CONTEXT.md` →
**PM Auto-Check Rule**). Extended by ADR 0024: auto-check now writes the per-item `result` (only "pass" or cleared) and
leaves non-pass/fail items alone.
