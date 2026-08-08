import "server-only";
import { prisma } from "@/lib/prisma";
import type { SeatConsumer } from "./seat-source";

/**
 * ใครกำลังใช้ seat ของลิขสิทธิ์นี้อยู่
 *
 * `seatSource` บอกว่าให้นับจากไหน (ตั้งค่าที่ฟอร์มซอฟต์แวร์):
 *   null            → นับจาก LicenseInstallation ที่บันทึกมือ
 *   "edr"           → เครื่องที่ติดตั้ง EDR (ไม่นับเครื่องชำรุด/สูญหาย)
 *   "m365_basic"    → พนักงานที่ใช้ M365 Basic
 *   "m365_standard" → พนักงานที่ใช้ M365 Standard
 *
 * แยกออกมาเป็นโมดูลกลางเพราะเดิม /software กับ /software/compliance คิดคนละสูตร
 * (หน้าหลักใช้ seatSource ส่วน compliance ใช้ installations.length อย่างเดียว) แล้วรายงานไม่ตรงกัน
 */
export type SeatConsumerIndex = (seatSource: string | null) => SeatConsumer[];

/** ดึงรายชื่อผู้ใช้ seat ทุกแหล่งครั้งเดียว แล้วคืนตัวช่วยหยิบตาม seatSource */
export async function loadSeatConsumers(): Promise<SeatConsumerIndex> {
  const [edrComputers, m365Emps] = await Promise.all([
    prisma.asset.findMany({
      where: { computerSpecs: { edrInstalled: true }, status: { notIn: ["retired", "lost"] } },
      select: { assetId: true, deviceName: true, assignedEmployee: { select: { fullName: true } } },
      orderBy: { assetId: "asc" },
    }),
    prisma.employee.findMany({
      where: { m365Plan: { in: ["basic", "standard"] }, deletedAt: null },
      select: { id: true, fullName: true, nickname: true, m365Plan: true, department: { select: { name: true } } },
      orderBy: { fullName: "asc" },
    }),
  ]);

  const edr: SeatConsumer[] = edrComputers.map((c) => ({
    kind: "computer",
    label: `${c.assetId}${c.deviceName ? ` · ${c.deviceName}` : ""}`,
    sub: c.assignedEmployee?.fullName ?? null,
  }));
  const emp = (e: (typeof m365Emps)[number]): SeatConsumer => ({
    kind: "employee",
    label: `${e.fullName}${e.nickname ? ` (${e.nickname})` : ""}`,
    sub: e.department?.name ?? null,
  });
  const basic = m365Emps.filter((e) => e.m365Plan === "basic").map(emp);
  const standard = m365Emps.filter((e) => e.m365Plan === "standard").map(emp);

  return (seatSource) =>
    seatSource === "edr" ? edr
      : seatSource === "m365_basic" ? basic
        : seatSource === "m365_standard" ? standard
          : [];
}
