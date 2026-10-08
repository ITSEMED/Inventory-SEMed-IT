import "server-only";
import { prisma } from "@/lib/prisma";
import type { SeatConsumer } from "./seat-source";

/**
 * ใครกำลังใช้ seat ของลิขสิทธิ์นี้อยู่
 *
 * `seatSource` บอกว่าให้นับจากไหน (ตั้งค่าที่ฟอร์มซอฟต์แวร์):
 *   null            → นับเฉพาะ LicenseManualSeat ที่บันทึกมือ (ไม่มีแหล่งอัตโนมัติ)
 *   "edr"           → เครื่องที่ติดตั้ง EDR (ไม่นับเครื่องชำรุด/สูญหาย)
 *   "m365_basic"    → พนักงานที่ใช้ M365 Basic
 *   "m365_standard" → พนักงานที่ใช้ M365 Standard
 *
 * บวกด้วย LicenseManualSeat ของลิขสิทธิ์นั้นเสมอ (ทุก seatSource รวมทั้ง null) — ที่นั่งที่ไม่ใช่
 * พนักงานและไม่ใช่เครื่องคอม เช่น mailbox ส่วนกลางของแผนกใน M365 ซึ่งกิน license จริงแต่ไม่มีวัน
 * เป็นแถวใน Employee/Asset จึงนับจาก seatSource ไม่ได้เลย (ไฟล์ export 2569-09-01: 138 บัญชีที่กิน
 * seat เป็นเมลกลาง/เมลแผนกถึง 18 บัญชี — ตัวเลขบนหน้าเว็บเลยต่ำกว่าความจริงถาวรถ้าไม่นับส่วนนี้)
 *
 * แยกออกมาเป็นโมดูลกลางเพราะเดิม /software กับ /software/compliance คิดคนละสูตร
 * (หน้าหลักใช้ seatSource ส่วน compliance ใช้ installations.length อย่างเดียว) แล้วรายงานไม่ตรงกัน
 * (2569-09-17: ถอด LicenseInstallation model ทิ้งแล้ว — ไม่เคยมีที่เขียนเลยตั้งแต่ต้น ดู
 * vectorized-marinating-thimble.md กลุ่ม C)
 */
export type SeatConsumerIndex = (licenseId: number, seatSource: string | null) => SeatConsumer[];

/** ดึงรายชื่อผู้ใช้ seat ทุกแหล่งครั้งเดียว แล้วคืนตัวช่วยหยิบตามลิขสิทธิ์ */
export async function loadSeatConsumers(): Promise<SeatConsumerIndex> {
  const [edrComputers, m365Emps, manualSeats] = await Promise.all([
    prisma.asset.findMany({
      where: { computerSpecs: { edrInstalled: true }, status: { notIn: ["retired", "lost", "transferred"] } },
      select: { assetId: true, deviceName: true, location: true, department: { select: { name: true } }, assignedEmployee: { select: { fullName: true } } },
      orderBy: { assetId: "asc" },
    }),
    prisma.employee.findMany({
      where: { m365Plan: { in: ["basic", "standard"] }, deletedAt: null },
      select: { id: true, fullName: true, nickname: true, m365Plan: true, department: { select: { name: true } } },
      orderBy: { fullName: "asc" },
    }),
    prisma.licenseManualSeat.findMany({ orderBy: { label: "asc" } }),
  ]);

  const edr: SeatConsumer[] = edrComputers.map((c) => ({
    kind: "computer",
    label: `${c.assetId}${c.deviceName ? ` · ${c.deviceName}` : ""}`,
    sub: c.assignedEmployee?.fullName ?? null,
    dept: c.department?.name ?? null,
    place: c.location,
  }));
  const emp = (e: (typeof m365Emps)[number]): SeatConsumer => ({
    kind: "employee",
    label: `${e.fullName}${e.nickname ? ` (${e.nickname})` : ""}`,
    sub: e.department?.name ?? null,
    dept: e.department?.name ?? null,
  });
  const basic = m365Emps.filter((e) => e.m365Plan === "basic").map(emp);
  const standard = m365Emps.filter((e) => e.m365Plan === "standard").map(emp);

  const manualByLicense = new Map<number, SeatConsumer[]>();
  for (const s of manualSeats) {
    const list = manualByLicense.get(s.licenseId) ?? [];
    list.push({ kind: "manual", label: s.label, sub: s.note, manualId: s.id });
    manualByLicense.set(s.licenseId, list);
  }

  return (licenseId, seatSource) => {
    const fromSource =
      seatSource === "edr" ? edr
        : seatSource === "m365_basic" ? basic
          : seatSource === "m365_standard" ? standard
            : [];
    return [...fromSource, ...(manualByLicense.get(licenseId) ?? [])];
  };
}
