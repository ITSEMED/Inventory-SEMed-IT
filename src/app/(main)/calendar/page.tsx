import { calendarWindowRange } from "@/lib/calendar-window";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import type { CalendarKindMeta } from "@/components/shared/event-calendar";
import { NxCalendar } from "@/components/calendar/nx-calendar";
import { nxFontVars } from "@/styles/nx-fonts";
import { TH_TIME_ZONE } from "@/lib/utils";
import { buildTodayCalendarEvents, type SimExpirySource } from "@/lib/today-calendar";
import { OPEN_TICKET_WHERE } from "@/lib/repair-status";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { loadCalendarChanges } from "@/lib/changes-server";

export const dynamic = "force-dynamic";

// เดิม visit/pm สีม่วงเหมือนกันเป๊ะ แยกได้แค่ไอคอน — คำอธิบายสัญลักษณ์เห็นจุดม่วง 2 จุดติดกัน
// แยกไม่ออกว่าอันไหนคืออะไรจนกว่าจะจำไอคอนได้ (ผู้ใช้แจ้ง 2569-08-20) ย้าย pm ไปฟ้า (สีเดียวที่ยังว่าง)
const KIND_META: Record<string, CalendarKindMeta> = {
  visit: { cls: "border-l-4 border-l-violet bg-violet/5 text-violet", dotCls: "bg-violet", legendLabel: "ช่างเข้าหน้างาน", icon: "visit" },
  pm: { cls: "border-l-4 border-l-sky bg-sky/5 text-sky", dotCls: "bg-sky", legendLabel: "PM ครบกำหนด", icon: "pm" },
  repair: { cls: "border-l-4 border-l-warm bg-warm/5 text-warm", dotCls: "bg-warm", legendLabel: "คาดว่าจะได้เครื่องคืน", icon: "repair" },
  loan: { cls: "border-l-4 border-l-primary bg-primary/5 text-primary", dotCls: "bg-primary", legendLabel: "กำหนดคืนอุปกรณ์ยืม", icon: "loan" },
  contract: { cls: "border-l-4 border-l-destructive bg-destructive/5 text-destructive", dotCls: "bg-destructive", legendLabel: "สัญญาหมดอายุ", icon: "contract" },
  // สีธีมใช้ครบ 5 สีแล้ว — ชนิดใหม่ซ้ำสีกับของเดิม แยกด้วยไอคอนเท่านั้น (DESIGN.md §6: ห้ามพึ่งสีอย่างเดียว)
  warranty: { cls: "border-l-4 border-l-warm bg-warm/5 text-warm", dotCls: "bg-warm", legendLabel: "ประกันอุปกรณ์หมด", icon: "warranty" },
  design: { cls: "border-l-4 border-l-violet bg-violet/5 text-violet", dotCls: "bg-violet", legendLabel: "กำหนดส่งงานกราฟิก", icon: "design" },
  project: { cls: "border-l-4 border-l-primary bg-primary/5 text-primary", dotCls: "bg-primary", legendLabel: "วันสิ้นสุดโครงการ", icon: "project" },
  sim: { cls: "border-l-4 border-l-destructive bg-destructive/5 text-destructive", dotCls: "bg-destructive", legendLabel: "SIM หมดอายุ", icon: "sim" },
  battery: { cls: "border-l-4 border-l-warm bg-warm/5 text-warm", dotCls: "bg-warm", legendLabel: "เปลี่ยนแบต UPS", icon: "battery" },
  license: { cls: "border-l-4 border-l-sky bg-sky/5 text-sky", dotCls: "bg-sky", legendLabel: "ไลเซนส์หมดอายุ", icon: "license" },
  change: { cls: "border-l-4 border-l-primary bg-primary/5 text-primary", dotCls: "bg-primary", legendLabel: "เปลี่ยนแปลงระบบ", icon: "change" },
};

/**
 * ปฏิทินงาน — ทุกอย่างที่มี "วันนัด" จริงในระบบ ไว้ที่เดียว แทนที่จะต้องเปิดหลายหน้า
 * ช่างเข้าหน้างาน + PM ครบกำหนด + วันคาดว่าจะได้เครื่องซ่อมคืน + กำหนดคืนอุปกรณ์ยืม + สัญญาหมดอายุ
 * ดึงช่วง ±2/+3 เดือนจากวันนี้พอ (เหมือน /repairs/calendar) — เลื่อนดูเดือนอื่นได้แต่ไม่โหลดทั้งประวัติ
 */
export default async function CalendarPage() {
  // เดิมหน้านี้ไม่มี auth guard เลย พึ่ง middleware อย่างเดียว (bypassable — CVE-2025-29927)
  await requireAuth();
  const now = new Date();
  const { from, to } = calendarWindowRange(now);

  // ประกัน/ไลเซนส์: เอาเฉพาะที่ "ยังไม่หมด" — ที่หมดไปแล้วมีเป็นร้อย (หน้า /alerts รวมไว้แล้ว) ท่วมปฏิทินโดยไม่มีอะไรให้ลงมือ
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const futureFrom = startOfToday > from ? startOfToday : from;

  const [visits, pmSchedules, tickets, loans, contracts, warranties, licenses, holidays, designs, projects, simRegister, mobileSims, networkSims, upsBatteries] = await Promise.all([
    // NB: select กว้างขึ้นกว่าเดิมเพราะ popup ต้องตอบ "งานนี้คืออะไร" ให้ครบโดยไม่ต้องเปิดหน้าเต็ม
    // ยังเป็น select เจาะจง (ไม่ใช่ include ทั้งก้อน) และจำกัดช่วง ±2/+3 เดือนเหมือนเดิม
    prisma.maintenanceVisit.findMany({
      where: { deletedAt: null, status: { not: "cancelled" }, visitDate: { gte: from, lte: to } },
      select: {
        id: true, visitNo: true, visitDate: true, kind: true, status: true,
        technicianName: true, vendorName: true, workSummary: true, completedDate: true,
        // เบอร์ผู้ให้บริการ = เบอร์ผู้ติดต่อหลัก (VendorContact) — Vendor.phone เดิม deprecated แล้ว
        vendor: { select: { contacts: { orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1, select: { phone: true } } } },
        asset: { select: { id: true, assetId: true, deviceName: true, brand: true } },
        // 1 ใบงาน = หลายรอบ ปฏิทินโชว์ทีละรอบตามวันจริง
        rounds: {
          select: { id: true, roundNo: true, visitDate: true, scheduledTime: true, startTime: true, endTime: true, technicianName: true, outcome: true, holdReason: true, holdNote: true },
          orderBy: { roundNo: "asc" },
        },
        _count: { select: { attachments: true } },
      },
    }),
    prisma.pmSchedule.findMany({
      where: { status: { not: "done" }, dueDate: { gte: from, lte: to }, deletedAt: null },
      select: {
        id: true, pmNo: true, dueDate: true, deviceName: true, status: true, location: true, notes: true,
        // PM ผูกกับ asset แบบ optional (บางรายการเป็นเครื่องนอกทะเบียน) — ดึงเลขครุภัณฑ์มาทำลิงก์
        asset: { select: { assetId: true } },
        assignedTo: { select: { fullName: true } },
      },
    }),
    prisma.repairTicket.findMany({
      where: { ...OPEN_TICKET_WHERE, expectedReturn: { gte: from, lte: to } },
      select: {
        id: true, ticketNo: true, expectedReturn: true, type: true, status: true,
        vendorName: true, technicianName: true, symptom: true, sentDate: true,
        vendor: { select: { contacts: { orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1, select: { phone: true } } } },
        asset: { select: { id: true, assetId: true, deviceName: true, brand: true } },
        _count: { select: { attachments: true } },
      },
    }),
    prisma.assetLoan.findMany({
      where: { status: { in: ["approved", "picked_up"] }, startDate: { lte: to }, endDate: { gte: from } },
      select: {
        id: true, loanNo: true, startDate: true, endDate: true, status: true, purpose: true,
        borrowerName: true, borrowerSurname: true, borrowerPhone: true,
        department: { select: { name: true } },
        asset: { select: { id: true, assetId: true, deviceName: true, brand: true } },
      },
    }),
    prisma.contract.findMany({
      where: { deletedAt: null, endDate: { gte: from, lte: to } },
      select: {
        id: true, contractNo: true, title: true, endDate: true, vendorId: true, kind: true,
        slaTerms: true, contactName: true, contactPhone: true, autoRenew: true,
        vendor: { select: { name: true } },
        _count: { select: { attachments: true } },
      },
    }),
    prisma.asset.findMany({
      where: { status: { in: ["active", "spare"] }, warrantyEnd: { gte: futureFrom, lte: to } },
      select: { id: true, assetId: true, deviceName: true, brand: true, warrantyEnd: true },
    }),
    prisma.softwareLicense.findMany({
      where: { deletedAt: null, cancelledAt: null, expiryDate: { gte: futureFrom, lte: to } },
      select: { id: true, softwareName: true, publisher: true, expiryDate: true },
    }),
    // วันหยุดองค์กร (/settings/service-desk) — ระบายพื้นช่องวัน ไม่ใช่ event · ดึงทั้งช่วงรวมวันที่ผ่านมาแล้ว
    prisma.orgHoliday.findMany({ where: { date: { gte: from, lte: to } }, select: { date: true, name: true }, orderBy: { date: "asc" } }),
    prisma.designRequest.findMany({
      where: { deletedAt: null, status: { notIn: ["delivered", "cancelled"] }, committedDueDate: { gte: from, lte: to } },
      select: { id: true, requestNo: true, title: true, requesterName: true, committedDueDate: true, status: true },
    }),
    prisma.budgetProject.findMany({
      where: { deletedAt: null, status: { not: "done" }, endDate: { gte: from, lte: to } },
      select: { id: true, name: true, endDate: true, status: true, department: { select: { name: true } } },
    }),
    // SIM มี 3 แหล่ง: ทะเบียนซิม (ใหม่) + ฟิลด์เดิมของมือถือ/อุปกรณ์เครือข่าย — ทะเบียนซิมที่ผูกกับเครื่องจะ mirror ไปฟิลด์เดิมอยู่แล้ว
    // จึงต้องตัดฟิลด์เดิมของเครื่องที่มีแถวในทะเบียนซิมออก ไม่งั้นซิมเดียวขึ้นปฏิทินสองครั้ง
    prisma.sim.findMany({
      where: { deletedAt: null, status: { in: ["active", "spare"] }, expiryDate: { gte: futureFrom, lte: to } },
      select: { id: true, phoneNumber: true, carrier: true, expiryDate: true, assetId: true, holderEmployee: { select: { fullName: true } }, asset: { select: { assetId: true } } },
    }),
    prisma.assetMobileDetail.findMany({
      where: { simExpiry: { gte: futureFrom, lte: to }, asset: { status: { notIn: ["retired", "transferred"] } } },
      select: { assetId: true, phoneNumber: true, simExpiry: true, asset: { select: { assetId: true, deviceName: true, brand: true } } },
    }),
    prisma.assetNetworkDetail.findMany({
      where: { simRenewalDate: { gte: futureFrom, lte: to }, asset: { status: { notIn: ["retired", "transferred"] } } },
      select: { assetId: true, simNumber: true, simRenewalDate: true, asset: { select: { assetId: true, deviceName: true, brand: true } } },
    }),
    prisma.assetUpsDetail.findMany({
      where: { nextBatteryChangeDate: { gte: from, lte: to }, asset: { status: { notIn: ["retired", "transferred"] } } },
      select: { batterySerialNo: true, nextBatteryChangeDate: true, asset: { select: { assetId: true, deviceName: true, brand: true } } },
    }),
  ]);

  // ใบขอเปลี่ยนแปลงระบบ — เห็นเฉพาะคนที่มีสิทธิ์ดูโมดูลนี้
  const changes = (await hasCap("change:view")) ? await loadCalendarChanges(from, to) : [];

  const registeredSimAssets = new Set(simRegister.map((m) => m.assetId).filter((id): id is number => id != null));
  const sims: SimExpirySource[] = [
    ...simRegister.map((m) => ({
      key: `reg${m.id}`, label: m.asset ? `${m.phoneNumber} (${m.asset.assetId})` : m.phoneNumber, expiryDate: m.expiryDate!.toISOString(),
      href: "/network/phone-directory", holder: m.holderEmployee?.fullName ?? null, carrier: m.carrier, source: "ทะเบียนซิม",
    })),
    ...mobileSims.filter((m) => !registeredSimAssets.has(m.assetId)).map((m) => ({
      key: `mob${m.assetId}`, label: `${m.phoneNumber ?? m.asset.deviceName ?? m.asset.brand ?? "มือถือ"} (${m.asset.assetId})`,
      expiryDate: m.simExpiry!.toISOString(), href: `/assets/item/${m.asset.assetId}`, source: "ข้อมูลมือถือ",
    })),
    ...networkSims.filter((m) => !registeredSimAssets.has(m.assetId)).map((m) => ({
      key: `net${m.assetId}`, label: `${m.simNumber ?? m.asset.deviceName ?? m.asset.brand ?? "อุปกรณ์เครือข่าย"} (${m.asset.assetId})`,
      expiryDate: m.simRenewalDate!.toISOString(), href: `/assets/item/${m.asset.assetId}`, source: "ข้อมูลอุปกรณ์เครือข่าย",
    })),
  ];

  const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TH_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

  const events = buildTodayCalendarEvents({
    visits: visits.map((v) => ({
      id: v.id, visitNo: v.visitNo, visitDate: v.visitDate.toISOString(),
      assetId: v.asset.assetId, assetKey: v.asset.assetId,
      assetLabel: v.asset.deviceName ?? v.asset.brand ?? v.asset.assetId,
      kind: v.kind, status: v.status,
      technicianName: v.technicianName, vendorName: v.vendorName, vendorPhone: v.vendor?.contacts[0]?.phone ?? null,
      workSummary: v.workSummary,
      completedDate: v.completedDate ? v.completedDate.toISOString() : null,
      attachmentCount: v._count.attachments,
      rounds: v.rounds.map((r) => ({ ...r, visitDate: r.visitDate.toISOString() })),
    })),
    pm: pmSchedules.map((p) => ({
      id: p.id, pmNo: p.pmNo, dueDate: p.dueDate.toISOString(), deviceName: p.deviceName,
      status: p.status, location: p.location, notes: p.notes,
      assignedToName: p.assignedTo?.fullName ?? null,
      assetKey: p.asset?.assetId,
    })),
    repairs: tickets.map((t) => ({
      id: t.id, ticketNo: t.ticketNo, expectedReturn: t.expectedReturn!.toISOString(),
      assetId: t.asset.assetId, assetKey: t.asset.assetId,
      assetLabel: t.asset.deviceName ?? t.asset.brand ?? t.asset.assetId,
      type: t.type, status: t.status,
      vendorName: t.vendorName, vendorPhone: t.vendor?.contacts[0]?.phone ?? null, technicianName: t.technicianName,
      symptom: t.symptom,
      sentDate: t.sentDate ? t.sentDate.toISOString() : null,
      attachmentCount: t._count.attachments,
    })),
    loans: loans.map((l) => ({
      id: l.id, loanNo: l.loanNo, startDate: l.startDate.toISOString(), endDate: l.endDate.toISOString(),
      borrowerLabel: [l.borrowerName, l.borrowerSurname].filter(Boolean).join(" "),
      borrowerPhone: l.borrowerPhone, purpose: l.purpose, status: l.status,
      departmentName: l.department?.name ?? null,
      assetId: l.asset.assetId, assetKey: l.asset.assetId,
      assetLabel: l.asset.deviceName ?? l.asset.brand ?? null,
    })),
    contracts: contracts.map((c) => ({
      id: c.id, contractNo: c.contractNo, title: c.title, endDate: c.endDate.toISOString(),
      vendorId: c.vendorId, vendorName: c.vendor?.name ?? null, kind: c.kind,
      slaTerms: c.slaTerms, contactName: c.contactName, contactPhone: c.contactPhone,
      autoRenew: c.autoRenew, attachmentCount: c._count.attachments,
    })),
    warranties: warranties.map((a) => ({
      id: a.id, assetId: a.assetId, assetLabel: a.deviceName ?? a.brand ?? a.assetId, warrantyEnd: a.warrantyEnd!.toISOString(),
    })),
    designs: designs.map((d) => ({ ...d, committedDueDate: d.committedDueDate!.toISOString() })),
    projects: projects.map((p) => ({ id: p.id, name: p.name, endDate: p.endDate.toISOString(), status: p.status, departmentName: p.department?.name ?? null })),
    sims,
    batteries: upsBatteries.map((u) => ({
      assetKey: u.asset.assetId, assetId: u.asset.assetId, assetLabel: u.asset.deviceName ?? u.asset.brand ?? u.asset.assetId,
      nextBatteryChangeDate: u.nextBatteryChangeDate!.toISOString(), batterySerialNo: u.batterySerialNo,
    })),
    changes,
    licenses: licenses.map((l) => ({ id: l.id, name: l.softwareName ?? "ไม่ระบุชื่อ", publisher: l.publisher, expiryDate: l.expiryDate!.toISOString() })),
  }, now);

  return (
    <PageShell title="ปฏิทินงาน" subtitle="งานช่าง · PM · ซ่อม · ยืม · สัญญา · ประกัน · ไลเซนส์ · SIM · กราฟิก · โครงการ · แบต UPS · เปลี่ยนแปลงระบบ">
      {/* ธีม nx (ADR 0025) — /loans/calendar, PM ยังใช้ EventCalendar เดิม
          todayKey คิดฝั่ง server ตามเวลาไทย (Vercel เป็น UTC) ให้ server/client วาด "วันนี้" ตรงกัน */}
      <div className={nxFontVars}>
        <NxCalendar events={events} kindMeta={KIND_META} todayKey={todayKey} holidays={holidays.map((h) => ({ date: h.date.toISOString(), name: h.name }))} />
      </div>
    </PageShell>
  );
}
