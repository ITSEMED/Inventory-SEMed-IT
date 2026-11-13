"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import {
  parseIpamBulk, validateIpamNetwork, validateIpamReservation,
  type IpamNetworkErrors, type IpamNetworkInput, type IpamReservationErrors, type IpamReservationInput,
} from "@/lib/ipam/ipam.pure";

/**
 * IPAM (/network/ipam) — ตั้งวงของสาขา และ IP ที่กรอกเองว่าใช้ทำอะไร
 * ตรวจค่าด้วยฟังก์ชันเดียวกับหน้าต่าง (ipam.pure.ts) · ลบจริง ไม่ soft delete · ทุก mutation ลง audit (entity "ipam")
 */

type Result<E = Record<string, string>> = { success: true; id?: number } | { success: false; error?: string; errors?: E };

const done = () => revalidatePath("/network/ipam");
const ipOf = (prefix: string, octet: number) => `${prefix}.${octet}`;

export async function saveIpamNetwork(id: number | null, input: IpamNetworkInput): Promise<Result<IpamNetworkErrors>> {
  try {
    const op = await requireCap(id === null ? "network:create" : "network:update");
    const v = validateIpamNetwork(input);
    if (!v.ok) return { success: false, errors: v.errors };
    const site = await prisma.site.findUnique({ where: { id: v.value.siteId }, select: { kind: true, name: true } });
    if (!site || site.kind !== "branch") return { success: false, errors: { siteId: "ไม่พบสาขานี้" } };
    const dup = await prisma.ipamNetwork.findFirst({ where: { siteId: v.value.siteId, prefix: v.value.prefix, ...(id !== null ? { NOT: { id } } : {}) }, select: { id: true } });
    if (dup) return { success: false, errors: { prefix: "สาขานี้มีวงนี้แล้ว" } };
    const label = `${site.name} ${v.value.prefix}.0/24`;
    if (id === null) {
      const created = await prisma.ipamNetwork.create({ data: { ...v.value, createdBy: op.email } });
      await logAudit({ entity: "ipam", entityId: created.id, entityRef: `${v.value.prefix}.0/24`, action: "create", byEmail: op.email, summary: `ตั้งวง ${label}${v.value.name ? ` (${v.value.name})` : ""}` });
      done();
      return { success: true, id: created.id };
    }
    const before = await prisma.ipamNetwork.findUnique({ where: { id }, select: { prefix: true, _count: { select: { reservations: true } } } });
    if (!before) return { success: false, error: "ไม่พบวงนี้ อาจถูกลบไปแล้ว" };
    if (before.prefix !== v.value.prefix && before._count.reservations > 0) {
      return { success: false, errors: { prefix: `เปลี่ยนวงไม่ได้ — มี IP ที่กรอกเองอยู่ ${before._count.reservations} รายการ` } };
    }
    await prisma.ipamNetwork.update({ where: { id }, data: v.value });
    await logAudit({ entity: "ipam", entityId: id, entityRef: `${v.value.prefix}.0/24`, action: "update", byEmail: op.email, summary: `แก้ข้อมูลวง ${label}` });
    done();
    return { success: true, id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function deleteIpamNetwork(id: number): Promise<Result> {
  try {
    const op = await requireCap("network:delete");
    const n = await prisma.ipamNetwork.findUnique({ where: { id }, select: { prefix: true, site: { select: { name: true } }, _count: { select: { reservations: true } } } });
    if (!n) return { success: false, error: "ไม่พบวงนี้ อาจถูกลบไปแล้ว" };
    await prisma.ipamNetwork.delete({ where: { id } });
    await logAudit({ entity: "ipam", entityId: id, entityRef: `${n.prefix}.0/24`, action: "delete", byEmail: op.email, summary: `ลบวง ${n.site.name} ${n.prefix}.0/24 (พร้อม IP ที่กรอกเอง ${n._count.reservations} รายการ)` });
    done();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** เพิ่ม/แก้ IP ที่กรอกเอง — id = null คือเพิ่ม · เลขท้ายซ้ำกับรายการอื่นในวงเดียวกันไม่ได้ */
export async function saveIpamReservation(networkId: number, id: number | null, input: IpamReservationInput): Promise<Result<IpamReservationErrors>> {
  try {
    const op = await requireCap(id === null ? "network:create" : "network:update");
    const v = validateIpamReservation(input);
    if (!v.ok) return { success: false, errors: v.errors };
    const net = await prisma.ipamNetwork.findUnique({ where: { id: networkId }, select: { prefix: true } });
    if (!net) return { success: false, error: "ไม่พบวงนี้ อาจถูกลบไปแล้ว" };
    const dup = await prisma.ipamReservation.findFirst({ where: { networkId, octet: v.value.octet, ...(id !== null ? { NOT: { id } } : {}) }, select: { purpose: true } });
    if (dup) return { success: false, errors: { octet: `${ipOf(net.prefix, v.value.octet)} กรอกไว้แล้วว่า "${dup.purpose}"` } };
    const ip = ipOf(net.prefix, v.value.octet);
    let rid = id;
    if (id === null) {
      rid = (await prisma.ipamReservation.create({ data: { networkId, ...v.value, createdBy: op.email }, select: { id: true } })).id;
    } else {
      const own = await prisma.ipamReservation.findFirst({ where: { id, networkId }, select: { id: true } });
      if (!own) return { success: false, error: "ไม่พบรายการนี้ อาจถูกลบไปแล้ว" };
      await prisma.ipamReservation.update({ where: { id }, data: v.value });
    }
    await logAudit({ entity: "ipam", entityId: rid, entityRef: ip, action: id === null ? "create" : "update", byEmail: op.email, summary: `${id === null ? "กรอก" : "แก้"} IP ${ip} ใช้สำหรับ "${v.value.purpose}"` });
    done();
    return { success: true, id: rid ?? undefined };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function deleteIpamReservation(id: number): Promise<Result> {
  try {
    const op = await requireCap("network:delete");
    const r = await prisma.ipamReservation.findUnique({ where: { id }, select: { octet: true, purpose: true, network: { select: { prefix: true } } } });
    if (!r) return { success: false, error: "ไม่พบรายการนี้ อาจถูกลบไปแล้ว" };
    await prisma.ipamReservation.delete({ where: { id } });
    const ip = ipOf(r.network.prefix, r.octet);
    await logAudit({ entity: "ipam", entityId: id, entityRef: ip, action: "delete", byEmail: op.email, summary: `ลบ IP ${ip} ที่กรอกไว้ว่า "${r.purpose}"` });
    done();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * วางหลายบรรทัด — บันทึกเฉพาะบรรทัดที่ถูกต้องและเลขท้ายยังไม่มีรายการที่กรอกไว้ (ไม่ทับของเดิม)
 * คืนจำนวนที่บันทึก + บรรทัดที่ข้าม เพื่อให้หน้าต่างบอกผู้ใช้
 */
export async function bulkAddIpamReservations(networkId: number, text: string): Promise<{ success: true; added: number; skipped: string[] } | { success: false; error: string }> {
  try {
    const op = await requireCap("network:create");
    const net = await prisma.ipamNetwork.findUnique({ where: { id: networkId }, select: { prefix: true, reservations: { select: { octet: true } } } });
    if (!net) return { success: false, error: "ไม่พบวงนี้ อาจถูกลบไปแล้ว" };
    const lines = parseIpamBulk(text, net.prefix);
    if (lines.length > 254) return { success: false, error: "วางได้ไม่เกิน 254 บรรทัดต่อครั้ง" };
    const taken = new Set(net.reservations.map((r) => r.octet));
    const ok = lines.filter((l) => !l.error && l.octet !== null && !taken.has(l.octet));
    const skipped = lines.filter((l) => !ok.includes(l)).map((l) => `${l.line} — ${l.error || "กรอกไว้แล้ว"}`);
    if (!ok.length) return { success: false, error: skipped.length ? "ไม่มีบรรทัดที่บันทึกได้" : "ยังไม่ได้วางข้อมูล" };
    await prisma.$transaction(async (tx) => {
      for (const l of ok) {
        const r = await tx.ipamReservation.create({ data: { networkId, octet: l.octet!, purpose: l.purpose, mac: l.mac || null, createdBy: op.email }, select: { id: true } });
        await tx.auditLog.create({ data: { entity: "ipam", entityId: r.id, entityRef: ipOf(net.prefix, l.octet!), action: "create", byEmail: op.email, summary: `กรอก IP ${ipOf(net.prefix, l.octet!)} ใช้สำหรับ "${l.purpose}" (วางหลายบรรทัด)` } });
      }
    }, { timeout: 60_000, maxWait: 15_000 });
    done();
    return { success: true, added: ok.length, skipped };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
