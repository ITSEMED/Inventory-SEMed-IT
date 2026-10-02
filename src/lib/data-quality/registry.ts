import type { Rule } from "./types";
import orphanOwner from "./rules/orphan-owner";
import departedOwner from "./rules/departed-owner";
import impossibleDates from "./rules/impossible-dates";
import duplicateSerial from "./rules/duplicate-serial";
import activeNoOwner from "./rules/active-no-owner";
import missingSerial from "./rules/missing-serial";
import missingPriceSource from "./rules/missing-price-source";
import missingDateAdded from "./rules/missing-dateadded";
import missingAssignmentActive from "./rules/missing-assignment-active";
import invalidAssetId from "./rules/invalid-asset-id";
import noImage from "./rules/no-image";
import unlinkedUps from "./rules/unlinked-ups";
import noWarrantyInfo from "./rules/no-warranty-info";
import requiredFieldsUnfilled from "./rules/required-fields-unfilled";
import openTicketStatusMismatch from "./rules/open-ticket-status-mismatch";
import accessNotRevoked from "./rules/access-not-revoked";
import missingHireDate from "./rules/missing-hiredate";
import kpiUnfilled from "./rules/kpi-unfilled";
import designMissingDueDate from "./rules/design-missing-due-date";
import projectDoneNotApproved from "./rules/project-done-not-approved";
import repairTicketStalled from "./rules/repair-ticket-stalled";
import budgetProjectOverrun from "./rules/budget-project-overrun";
import softwareLicenseOverallocated from "./rules/software-license-overallocated";
import softwareLicenseExpiring from "./rules/software-license-expiring";
import ideaRejectedStillPublished from "./rules/idea-rejected-still-published";
import rcaClosedUnsettled from "./rules/rca-closed-unsettled";
import repairReplacedWithoutSerial from "./rules/repair-replaced-without-serial";
import repairClosedWithoutOutcome from "./rules/repair-closed-without-outcome";
import repairReturnedBeforeSent from "./rules/repair-returned-before-sent";
import procurementAwaitingStale from "./rules/procurement-awaiting-stale";

/** กฎทั้งหมด เรียงตามความรุนแรง (critical → warning → info) */
export const RULES: Rule[] = [
  orphanOwner,
  departedOwner,
  accessNotRevoked,
  impossibleDates,
  duplicateSerial,
  activeNoOwner,
  openTicketStatusMismatch,
  missingSerial,
  requiredFieldsUnfilled,
  missingPriceSource,
  missingDateAdded,
  missingAssignmentActive,
  invalidAssetId,
  noImage,
  unlinkedUps,
  noWarrantyInfo,
  missingHireDate,
  kpiUnfilled,
  designMissingDueDate,
  projectDoneNotApproved,
  repairTicketStalled,
  repairReplacedWithoutSerial,
  repairClosedWithoutOutcome,
  repairReturnedBeforeSent,
  procurementAwaitingStale,
  budgetProjectOverrun,
  softwareLicenseOverallocated,
  softwareLicenseExpiring,
  ideaRejectedStillPublished,
  rcaClosedUnsettled,
];
