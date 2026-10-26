"use server";

import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireCap } from "./_session";
import { logAudit } from "./audit";
import { APPROVED_AGENT } from "@/lib/agent-computers/enrollment";
import { assertIpFreeForAsset } from "@/lib/assets/network-identity";
import { macKey, normalizeMac } from "@/lib/ip-scanner/mac";
import { SCAN_DISPATCH_TIMEOUT_MS, SCAN_VLANS } from "@/lib/ip-scanner/vlans";
import { GONE_ASSET_STATUSES, isGoneAssetStatus } from "@/lib/assets/status-guards";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { scheduleRefresh } from "@/lib/realtime/broadcast";

type Result = { ok: boolean; error?: string };

/** หน้าเป็น force-dynamic ไม่มีแคชของตัวเอง — แค่เตะหน้าที่เปิดค้างอยู่ทุกเครื่องให้โหลดใหม่ */
function done(): void {
  scheduleRefresh("ip-scanner");
}

/**
 * "สแกนตอนนี้" — เว็บอยู่บนคลาวด์สั่งเครื่องในวง LAN ตรง ๆ ไม่ได้ จึงตั้งธงไว้ให้ heartbeat รอบถัดไปของเครื่องสแกน
 * (ทุก 5 นาที) หยิบไปทำ · คำสั่งเดียวแบบ atomic: กดซ้ำ/กดพร้อมกันหลายคนได้ผลครั้งเดียว ระหว่างรอผลกดไม่ได้
 * จนกว่าผลจะเข้าหรือเกิน 10 นาที (ทั้งตอนรอเครื่องรับงาน — เครื่องสแกนอาจดับอยู่ — และตอนรอผล)
 */
export async function requestIpScanNow(): Promise<Result> {
  try {
    const { email } = await requireCap("network:update");
    const { count } = await prisma.agentDevice.updateMany({
      where: {
        isNetworkScanner: true,
        AND: [
          { OR: [{ scanRequestedAt: null }, { scanRequestedAt: { lt: new Date(Date.now() - SCAN_DISPATCH_TIMEOUT_MS) } }] },
          { OR: [{ scanDispatchedAt: null }, { scanDispatchedAt: { lt: new Date(Date.now() - SCAN_DISPATCH_TIMEOUT_MS) } }] },
        ],
      },
      data: { scanRequestedAt: new Date() },
    });
    if (count === 0) {
      const hasScanner = await prisma.agentDevice.count({ where: { isNetworkScanner: true } });
      return { ok: false, error: hasScanner ? "มีคำสั่งสแกนรออยู่แล้ว หรือกำลังสแกนอยู่" : "ยังไม่ได้ตั้งเครื่องสแกน" };
    }
    await logAudit({ entity: "ip_scanner", action: "update", byEmail: email, summary: "สั่งสแกน IP ทันที" });
    done();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** เครื่อง Agent ที่ตั้งเป็นเครื่องสแกนได้ — อนุมัติแล้ว และติดต่อมาภายใน 7 วัน */
export async function listScannerCandidates(): Promise<{ ok: boolean; error?: string; devices: { id: number; hostname: string; ipAddress: string | null }[] }> {
  try {
    await requireAdmin();
    const devices = await prisma.agentDevice.findMany({
      where: { ...APPROVED_AGENT, lastHeartbeatAt: { gte: new Date(Date.now() - 7 * 86_400_000) } },
      select: { id: true, hostname: true, ipAddress: true },
      orderBy: { hostname: "asc" },
    });
    return { ok: true, devices };
  } catch (e) {
    return { ok: false, error: (e as Error).message, devices: [] };
  }
}

/**
 * ตั้ง/ย้าย/ยกเลิกเครื่องสแกน (ผู้ดูแลระบบ) — ต้องต่อสายอยู่วง VLAN 1 เพราะสแกนวงนั้นเอง
 * เครื่องลงงานตั้งเวลาสแกนเองตอน heartbeat รอบถัดไป (heartbeat ตอบ scanner:true) เครื่องเดิมถอนงานเองเช่นกัน
 */
export async function setNetworkScanner(deviceId: number | null): Promise<Result> {
  try {
    const { email } = await requireAdmin();
    let hostname: string | null = null;
    await prisma.$transaction(async (tx) => {
      await tx.agentDevice.updateMany({ where: { isNetworkScanner: true }, data: { isNetworkScanner: false, scanRequestedAt: null, scanDispatchedAt: null } });
      if (deviceId == null) return;
      const d = await tx.agentDevice.findFirst({ where: { id: deviceId, ...APPROVED_AGENT }, select: { hostname: true } });
      if (!d) throw new Error("ไม่พบเครื่องนี้ หรือเครื่องยังไม่ได้รับอนุมัติ");
      hostname = d.hostname;
      await tx.agentDevice.update({ where: { id: deviceId }, data: { isNetworkScanner: true } });
    });
    await logAudit({ entity: "ip_scanner", entityId: deviceId, entityRef: hostname, action: "update", byEmail: email, summary: hostname ? `ตั้งเครื่องสแกน IP เป็น ${hostname}` : "ยกเลิกเครื่องสแกน IP" });
    done();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export type BindableAsset = { pk: number; code: string; name: string; categoryCode: string; ip: string | null; mac: string | null; phoneExt: string | null };

/** ค้นทรัพย์สินให้หน้าต่าง "ผูกกับทรัพย์สิน" — วง IP Phone แสดงเฉพาะโทรศัพท์ตั้งโต๊ะ (หมวด 06) */
export async function searchBindableAssets(input: { q: string; vlanId: number }): Promise<{ ok: boolean; error?: string; items: BindableAsset[] }> {
  try {
    // คืนรหัส/ชื่อ/IP/MAC ของทรัพย์สิน — ต้องมีสิทธิ์ดูทะเบียนอุปกรณ์ด้วย ไม่ใช่แค่หมวดเครือข่าย
    await requireCap("network:view");
    await requireCap("asset:view");
    const q = input.q.trim().slice(0, 60);
    const rows = await prisma.asset.findMany({
      where: {
        status: { notIn: [...GONE_ASSET_STATUSES] },
        ...(input.vlanId === 100 ? { category: { code: "06" } } : {}),
        ...(q ? { OR: [{ assetId: { contains: q, mode: "insensitive" } }, { deviceName: { contains: q, mode: "insensitive" } }, { series: { contains: q, mode: "insensitive" } }, { phoneDetails: { phoneNumber: { contains: q } } }] } : {}),
      },
      select: { id: true, assetId: true, deviceName: true, brand: true, series: true, category: { select: { code: true } }, networkDetails: { select: { ipAddress: true, macAddress: true } }, phoneDetails: { select: { phoneNumber: true } } },
      orderBy: { assetId: "asc" },
      take: 20,
    });
    return {
      ok: true,
      items: rows.map((r) => ({
        pk: r.id, code: r.assetId, name: r.deviceName?.trim() || [r.brand, r.series].filter(Boolean).join(" "), categoryCode: r.category.code,
        ip: r.networkDetails?.ipAddress ?? null, mac: r.networkDetails?.macAddress ?? null, phoneExt: r.phoneDetails?.phoneNumber ?? null,
      })),
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message, items: [] };
  }
}

/**
 * ผูกเครื่องที่สแกนเจอเข้ากับทรัพย์สิน — เขียน MAC (และ IP ถ้าเลือก) ลง AssetNetworkDetail ของทรัพย์สินนั้น
 * mode "mac" = เครื่องที่รับ IP จาก DHCP (IP เปลี่ยนได้ ไม่ควรตรึงลงทะเบียน) · "ip+mac" = อุปกรณ์ IP ตายตัว/โทรศัพท์
 * แก้ทะเบียนอุปกรณ์จึงต้องมีทั้งสิทธิ์เครือข่ายและสิทธิ์แก้อุปกรณ์ · ใช้กติกา IP ห้ามชนจุดเดียวกับฟอร์มอุปกรณ์
 */
export async function bindScanHost(input: { hostId: number; assetPk: number; mode: "mac" | "ip+mac"; expectedIp: string | null }): Promise<Result> {
  try {
    const { email } = await requireCap("network:update");
    await requireCap("asset:update");
    const host = await prisma.ipScanHost.findUnique({ where: { id: input.hostId }, select: { vlanId: true, mac: true, ip: true } });
    if (!host) return { ok: false, error: "ไม่พบเครื่องนี้ในผลสแกน" };
    if (SCAN_VLANS.find((v) => v.id === host.vlanId)?.guest) return { ok: false, error: "วงแขกไม่ผูกกับทรัพย์สิน" };
    if (host.ip !== input.expectedIp) return { ok: false, error: "IP ของเครื่องนี้เปลี่ยนไปแล้ว กรุณารีเฟรชหน้า" };
    if (input.mode === "ip+mac" && !host.ip) return { ok: false, error: "เครื่องนี้ไม่มี IP ล่าสุด" };

    const asset = await prisma.asset.findUnique({ where: { id: input.assetPk }, select: { assetId: true, status: true, category: { select: { code: true } } } });
    if (!asset) return { ok: false, error: "ไม่พบทรัพย์สิน" };
    if (isGoneAssetStatus(asset.status)) return { ok: false, error: `${asset.assetId} เลิกใช้งานแล้ว` };
    if (host.vlanId === 100 && asset.category.code !== "06") return { ok: false, error: "วง IP Phone ผูกได้เฉพาะโทรศัพท์ตั้งโต๊ะ (หมวด 06)" };

    const key = macKey(host.mac);
    const mac = normalizeMac(host.mac);
    const data = input.mode === "ip+mac" ? { macAddress: mac, ipAddress: host.ip } : { macAddress: mac };
    let before: { ipAddress: string | null; macAddress: string | null } | null = null;
    try {
      before = await prisma.$transaction(async (tx) => {
        // MAC เดียวกันห้ามอยู่ในทะเบียน 2 เครื่อง (ทะเบียนเก็บ MAC เป็นข้อความอิสระ จึงเทียบหลังแปลงรูปแล้ว)
        // อยู่ใน transaction เดียวกับการเขียน กันสองคนผูก MAC เดียวกันกับคนละเครื่องพร้อมกัน
        const withMac = await tx.assetNetworkDetail.findMany({ where: { macAddress: { not: null }, assetId: { not: input.assetPk } }, select: { macAddress: true, asset: { select: { assetId: true } } } });
        const clash = withMac.find((r) => macKey(r.macAddress) === key);
        if (clash) throw new Error(`MAC นี้อยู่ในทะเบียนของ ${clash.asset.assetId} แล้ว`);
        if (input.mode === "ip+mac") await assertIpFreeForAsset(tx, host.ip, input.assetPk);
        const prev = await tx.assetNetworkDetail.findUnique({ where: { assetId: input.assetPk }, select: { ipAddress: true, macAddress: true } });
        await tx.assetNetworkDetail.upsert({ where: { assetId: input.assetPk }, create: { assetId: input.assetPk, ...data }, update: data });
        return prev;
      }, { isolationLevel: "Serializable" });
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    const was = (v: string | null | undefined) => v || "ว่าง";
    await logAudit({
      entity: "asset", entityId: input.assetPk, entityRef: asset.assetId, action: "update", byEmail: email,
      summary: `ผูกจากหน้าสแกน IP: MAC ${was(before?.macAddress)} → ${mac}${input.mode === "ip+mac" ? ` · IP ${was(before?.ipAddress)} → ${host.ip}` : ""}`,
    });
    revalidatePath("/assets/item/[assetId]", "page");
    // ตารางหมวดอุปกรณ์อยู่ใน unstable_cache — revalidatePath ไม่ล้าง ต้องล้าง tag คู่กัน (เหมือน revalidate() ใน actions/assets.ts)
    updateTag(PAGE_CACHE_TAGS.assets);
    done();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ตั้งชื่อ "รู้จักแล้ว ไม่ใช่ทรัพย์สิน" (label = null คือย้ายกลับเป็นไม่รู้จัก) */
export async function labelScanHost(input: { hostId: number; label: string | null }): Promise<Result> {
  try {
    const { email } = await requireCap("network:update");
    const label = input.label?.trim().slice(0, 100) || null;
    const host = await prisma.ipScanHost.update({
      where: { id: input.hostId },
      data: { label, labelBy: label ? email : null, labelAt: label ? new Date() : null },
      select: { id: true, mac: true },
    });
    await logAudit({ entity: "ip_scan_host", entityId: host.id, entityRef: host.mac, action: "update", byEmail: email, summary: label ? `ตั้งชื่อเครื่องที่รู้จัก: ${label}` : "ย้ายกลับเป็นไม่รู้จัก" });
    done();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
