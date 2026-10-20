import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { levClose } from "@/lib/vendor-name";
// installedDate ของชิ้นส่วนที่ agent เพิ่มให้ — ตั้งเองด้วยวันนี้ตามเวลาไทย (default now() ของคอลัมน์ @db.Date
// บน Vercel ที่เป็น UTC ได้วันที่ของเมื่อวานถ้า sync ช่วง 00:00–06:59 น.)
import { thTodayDate } from "@/lib/utils";

type Db = typeof prisma | Prisma.TransactionClient;

/** ตัด space/ขีด/จุด แล้วลดเป็นตัวพิมพ์เล็ก — ใช้เทียบ hostname กับชื่อเครื่องในทะเบียนแบบหยาบๆ */
function normalizeLoose(s: string): string {
  return s.toLowerCase().replace(/[\s\-_.]/g, "");
}

export type AssetLinkSuggestion = {
  assetId: number;
  assetCode: string;
  deviceName: string | null;
  serialNo: string | null;
  userName: string | null;
  confidence: "high" | "medium" | "low";
  reason: string;
};

type DeviceSignal = { hostname: string; serialNo: string | null; baseboardSerial: string | null; loggedOnUser: string | null };
type AssetCandidate = {
  id: number; assetId: string; deviceName: string | null; serialNo: string | null;
  assignedEmployee: { fullName: string } | null;
};

const CANDIDATE_SELECT = {
  id: true,
  assetId: true,
  deviceName: true,
  serialNo: true,
  assignedEmployee: { select: { fullName: true } },
} as const;

/**
 * ให้คะแนนแบบ in-memory ล้วน (ไม่แตะ DB) — แยกออกมาจาก getLinkSuggestions เพื่อให้
 * getBulkLinkSuggestions เอาไปใช้ซ้ำได้โดยไม่ต้อง query candidates ใหม่ทุกเครื่อง (ดูคอมเมนต์ที่นั่น)
 *
 * เรียงตามสัญญาณที่มี ความมั่นใจมากไปน้อย:
 * - high: serial (BIOS หรือ mainboard) ตรงกันเป๊ะ
 * - medium: ผู้ใช้ที่ล็อกอินอยู่ตรงกับผู้ใช้งานที่ผูกไว้ในทะเบียน (normalize แบบเดียวกับชื่อผู้จำหน่าย)
 * - low: ชื่อเครื่อง (hostname) คล้ายกับชื่อเครื่องในทะเบียน (normalize แล้วตรง หรือพิมพ์ผิดแค่ตัวเดียว)
 *
 * คืนสูงสุด 5 รายการ
 */
function scoreCandidates(candidates: AssetCandidate[], device: DeviceSignal): AssetLinkSuggestion[] {
  const serials = [device.serialNo, device.baseboardSerial].filter((s): s is string => !!s);
  const hostKey = normalizeLoose(device.hostname);
  const userKey = device.loggedOnUser ? normalizeLoose(device.loggedOnUser.split("\\").pop() ?? device.loggedOnUser) : null;

  const suggestions: AssetLinkSuggestion[] = [];
  for (const a of candidates) {
    const userName = a.assignedEmployee?.fullName ?? null;

    if (a.serialNo && serials.includes(a.serialNo)) {
      suggestions.push({ assetId: a.id, assetCode: a.assetId, deviceName: a.deviceName, serialNo: a.serialNo, userName, confidence: "high", reason: "serial ตรงกัน" });
      continue;
    }
    if (userKey && userName) {
      const nameKey = normalizeLoose(userName);
      if (nameKey === userKey || nameKey.includes(userKey) || userKey.includes(nameKey)) {
        suggestions.push({ assetId: a.id, assetCode: a.assetId, deviceName: a.deviceName, serialNo: a.serialNo, userName, confidence: "medium", reason: `ผู้ใช้ตรงกัน: ${userName}` });
        continue;
      }
    }
    if (a.deviceName) {
      const nameKey = normalizeLoose(a.deviceName);
      if (nameKey === hostKey || levClose(nameKey, hostKey)) {
        suggestions.push({ assetId: a.id, assetCode: a.assetId, deviceName: a.deviceName, serialNo: a.serialNo, userName, confidence: "low", reason: "ชื่อเครื่องคล้ายกัน" });
      }
    }
  }

  const rank = { high: 0, medium: 1, low: 2 };
  return suggestions.sort((x, y) => rank[x.confidence] - rank[y.confidence]).slice(0, 5);
}

/**
 * แนะนำ Asset ที่ "น่าจะใช่" เครื่องนี้ ให้คนกดยืนยันเอง — ไม่ผูกอัตโนมัติแล้ว (เปลี่ยนจากเดิมตอน grill
 * 2569-08-25 เพราะพบว่าทะเบียนเดิมแทบไม่มี serial บันทึกไว้ auto-link แบบ serial ตรงเป๊ะเลยใช้งานจริงไม่ได้)
 *
 * ใช้กับหน้าเชื่อมทีละเครื่อง (device-asset-link.tsx) — เครื่องเดียว ดึง candidates ทีเดียวพอ
 * ถ้าจะให้คะแนนหลายเครื่องพร้อมกัน (หน้า bulk link) ใช้ getBulkLinkSuggestions แทน อย่าเรียกฟังก์ชันนี้
 * ในลูป — จะดึง candidates (สูงสุด 500 แถว) ซ้ำทุกเครื่องโดยไม่จำเป็น ทั้งที่ผลลัพธ์เหมือนกันทุกครั้ง
 */
export async function getLinkSuggestions(db: Db, device: DeviceSignal): Promise<AssetLinkSuggestion[]> {
  const candidates = await db.asset.findMany({
    where: { category: { code: "01" }, agentDevice: { is: null } },
    select: CANDIDATE_SELECT,
    take: 500, // ทะเบียน Computer ทั้งหมดไม่น่าเกินนี้ — เทียบใน memory เร็วกว่า query ซ้ำหลายรอบ
  });
  return scoreCandidates(candidates, device);
}

/**
 * เหมือน getLinkSuggestions แต่ให้คะแนนหลายเครื่องพร้อมกัน — ดึง candidates จาก DB "ครั้งเดียว" แล้ว
 * ให้คะแนนในหน่วยความจำต่อเครื่อง (candidates ชุดเดียวกันทุกเครื่องอยู่แล้ว เพราะกรองแค่ "asset หมวด
 * คอมพิวเตอร์ที่ยังไม่ผูก agent") ใช้กับหน้า bulk link (/agent-computers/link) ที่มีเครื่องรอผูกเป็นสิบ
 * เป็นร้อยพร้อมกัน — เดิมเรียก getLinkSuggestions ในลูปทำให้ query candidates ซ้ำเท่าจำนวนเครื่อง
 */
export async function getBulkLinkSuggestions(db: Db, devices: DeviceSignal[]): Promise<AssetLinkSuggestion[][]> {
  const candidates = await db.asset.findMany({
    where: { category: { code: "01" }, agentDevice: { is: null } },
    select: CANDIDATE_SELECT,
    take: 500,
  });
  return devices.map((device) => scoreCandidates(candidates, device));
}

// ─── BOM sync — เติมชิ้นส่วนที่ agent เห็นจริงเข้า AssetComponent (BOM) ให้อัตโนมัติ ─────────────
//
// เรียกได้เฉพาะ asset ที่ผูกกับ AgentDevice แล้วเท่านั้น (ผ่านหน้าเว็บที่คนกดยืนยันเอง — ดู getLinkSuggestions)
// ตกลงกันตอน grill 2569-08-25: "เพิ่มเท่านั้น" (additive-only) ไม่มีทางลบ/ปิด component อัตโนมัติเด็ดขาด
// เจอชิ้นที่เคยบันทึกไว้แล้วหายไปจากการสแกน แค่ขึ้นเตือนให้คนไปเช็คเอง (อาจเป็นแค่ WMI อ่านไม่เจอชั่วคราว)
// ไม่แตะ status/removedDate ให้เองเลย — คนต้องตัดสินใจปิดชิ้นส่วนเองเสมอ (มีผลเรื่องประกัน/เคลม)
//
// ครอบคลุมแค่ RAM/Storage/GPU/CPU เพราะเป็นชิ้นเดียวที่ agent อ่านจาก WMI ได้เป็นรายชิ้นจริง — PSU/เคส/
// ชุดระบายความร้อนไม่มีทางรู้ได้เลย ต้องกรอกมือต่อไป

export type BomSyncNote = {
  kind: "hardware_ram" | "hardware_disk" | "hardware_gpu" | "hardware_cpu";
  severity: "info" | "warning";
  detail: string;
};

const COMPONENT_LABEL_TH: Record<"ram" | "storage" | "gpu" | "cpu", string> = {
  ram: "RAM", storage: "Storage", gpu: "การ์ดจอ", cpu: "CPU",
};
const CHANGE_KIND_BY_COMPONENT: Record<"ram" | "storage" | "gpu" | "cpu", BomSyncNote["kind"]> = {
  ram: "hardware_ram", storage: "hardware_disk", gpu: "hardware_gpu", cpu: "hardware_cpu",
};

type ComponentDraft = { serialNo: string | null; brand: string | null; model: string | null; spec: string | null };

// เดิมมี gate กันสร้างแถวแรกถ้าช่องสเปกเครื่องมีข้อความกรอกเองอยู่ก่อน (ตรงกับ "BOM Reconciliation
// Gate" ของฟอร์มแก้ไขอุปกรณ์ — docs/adr/0007-bom-owns-spec-once-tracked.md) เอาออกแล้วตามคำขอผู้ใช้
// 2569-08-26: ทะเบียนส่วนใหญ่มีแต่ข้อความสเปกจาก import Excel เดิม (ไม่มี BOM ละเอียดจริง) gate นี้เลย
// บล็อกไม่ให้ auto-sync เติม BOM ให้เกือบทุกเครื่อง ผู้ใช้ยืนยันแล้วว่ายอมให้ข้อความสเปกเดิมถูกคำนวณใหม่
// จาก BOM ทับได้เลย (ดู syncComponentSpec) เพื่อแลกกับ BOM ที่เติมให้อัตโนมัติตั้งแต่สแกนแรก

/**
 * ชิ้นส่วนที่ agent อ่าน serial จริงได้ (RAM/Disk) — จับคู่ด้วย serial เท่านั้น serial ตรง = ชิ้นเดียวกันแน่นอน
 * เจอ serial ใหม่ที่ไม่มีในทะเบียน -> สร้างแถวใหม่ (additive)
 * serial ตรงกับแถวเดิม -> รีเฟรช model/brand/spec ให้ (ไม่แตะ price/vendor/warranty/notes — เป็นข้อมูลที่คนกรอก)
 * แถวเดิมมี serial แต่รอบนี้ไม่เจอ -> แค่เตือน ไม่แตะ status
 * ชิ้นที่ agent อ่านไม่ได้ serial (บอร์ดบางรุ่นไม่รายงาน) -> เพิ่มได้เฉพาะตอนยังไม่มีแถว active ประเภทนี้เลย
 * (กันเดามั่ว/ซ้ำแถวที่คนกรอกไว้เองแบบไม่มี serial)
 */
async function syncSerialedComponents(
  db: Db,
  assetId: number,
  componentType: "ram" | "storage",
  items: ComponentDraft[]
): Promise<BomSyncNote[]> {
  const notes: BomSyncNote[] = [];
  const activeRows = await db.assetComponent.findMany({
    where: { assetId, componentType, status: "active" },
    select: { id: true, serialNo: true, model: true, brand: true, spec: true, autoSyncLocked: true },
  });
  const bySerial = new Map(activeRows.filter((r) => r.serialNo).map((r) => [r.serialNo as string, r]));
  const matchedIds = new Set<number>();
  let touchedAny = false;

  for (const item of items) {
    if (item.serialNo) {
      const existing = bySerial.get(item.serialNo);
      if (existing) {
        matchedIds.add(existing.id);
        // คนเคยแก้ brand/model/spec ของแถวนี้เองผ่านฟอร์ม BOM แล้ว (autoSyncLocked) — ห้ามเขียนทับ
        // ต่อให้สิ่งที่ agent อ่านได้รอบนี้ต่างจากที่บันทึกไว้ (เช่น WMI ให้แค่โค้ดดิบ "0x0000" ที่คน
        // แก้เป็นชื่อยี่ห้อจริงไปแล้ว) ยังนับว่า "เจอของเดิม" ปกติ ไม่ขึ้นเตือนว่าหาไม่เจอ
        if (!existing.autoSyncLocked && (existing.model !== item.model || existing.brand !== item.brand || existing.spec !== item.spec)) {
          await db.assetComponent.update({
            where: { id: existing.id },
            data: { model: item.model ?? existing.model, brand: item.brand ?? existing.brand, spec: item.spec ?? existing.spec },
          });
          touchedAny = true;
        }
        continue;
      }
      await db.assetComponent.create({
        data: {
          assetId, componentType, serialNo: item.serialNo, brand: item.brand, model: item.model, spec: item.spec,
          status: "active", source: "agent_sync", installedDate: thTodayDate(), notes: "เพิ่มอัตโนมัติจากข้อมูล Agent Computers",
        },
      });
      touchedAny = true;
      notes.push({ kind: CHANGE_KIND_BY_COMPONENT[componentType], severity: "info", detail: `พบ${COMPONENT_LABEL_TH[componentType]}ใหม่ เพิ่มลง BOM อัตโนมัติ: ${item.model ?? item.spec ?? item.serialNo}` });
    } else if (activeRows.length === 0) {
      // ไม่มี serial และยังไม่มีแถว active เลย — เพิ่มแบบ best-effort (ไม่มีอะไรให้ชนซ้ำ)
      await db.assetComponent.create({
        data: { assetId, componentType, brand: item.brand, model: item.model, spec: item.spec, status: "active", source: "agent_sync", installedDate: thTodayDate(), notes: "เพิ่มอัตโนมัติจากข้อมูล Agent Computers (ไม่มี serial จาก BIOS/WMI)" },
      });
      touchedAny = true;
    }
  }

  for (const row of activeRows) {
    if (row.serialNo && !matchedIds.has(row.id)) {
      notes.push({
        kind: CHANGE_KIND_BY_COMPONENT[componentType], severity: "warning",
        detail: `ไม่พบ${COMPONENT_LABEL_TH[componentType]}นี้ในเครื่องแล้ว (อาจถูกถอดจริง หรือ agent อ่านไม่เจอชั่วคราว) — ${row.model ?? row.spec ?? ""} (serial: ${row.serialNo})`,
      });
    }
  }

  if (touchedAny) {
    const { syncComponentSpec } = await import("@/lib/assets/component-spec-sync");
    await syncComponentSpec(db, assetId, componentType);
  }
  return notes;
}

/**
 * ชิ้นส่วนที่ agent อ่าน serial ไม่ได้เลย (GPU ไม่มี field serial ใน WMI มาตรฐาน, CPU ก็เช่นกัน) —
 * เพิ่มให้อัตโนมัติได้เฉพาะตอนยังไม่มีแถว active ประเภทนี้เลย (เติมช่องว่าง ความเสี่ยงต่ำ)
 * ถ้ามีแถวอยู่แล้วแค่เทียบชื่อรุ่นคร่าวๆ ไม่ตรงก็แค่เตือน ไม่แก้ไข/ไม่เพิ่มซ้ำ (ไม่มี key ให้จับคู่ว่าใช่ตัวเดิมไหม)
 */
async function syncUnserialedSingleton(
  db: Db,
  assetId: number,
  componentType: "gpu" | "cpu",
  items: ComponentDraft[]
): Promise<BomSyncNote[]> {
  if (items.length === 0) return [];
  const notes: BomSyncNote[] = [];
  const activeRows = await db.assetComponent.findMany({
    where: { assetId, componentType, status: "active" },
    select: { id: true, model: true },
  });

  if (activeRows.length === 0) {
    for (const item of items) {
      await db.assetComponent.create({
        data: { assetId, componentType, brand: item.brand, model: item.model, spec: item.spec, status: "active", source: "agent_sync", installedDate: thTodayDate(), notes: "เพิ่มอัตโนมัติจากข้อมูล Agent Computers" },
      });
      notes.push({ kind: CHANGE_KIND_BY_COMPONENT[componentType], severity: "info", detail: `พบ${COMPONENT_LABEL_TH[componentType]}ใหม่ เพิ่มลง BOM อัตโนมัติ: ${item.model}` });
    }
    const { syncComponentSpec } = await import("@/lib/assets/component-spec-sync");
    await syncComponentSpec(db, assetId, componentType);
    return notes;
  }

  const recordedModels = new Set(activeRows.map((r) => normalizeLoose(r.model ?? "")));
  const seenModels = new Set(items.map((i) => normalizeLoose(i.model ?? "")));
  const mismatch = [...seenModels].some((m) => !recordedModels.has(m)) || [...recordedModels].some((m) => !seenModels.has(m));
  if (mismatch) {
    notes.push({
      kind: CHANGE_KIND_BY_COMPONENT[componentType], severity: "warning",
      detail: `ตรวจสอบ${COMPONENT_LABEL_TH[componentType]}ในทะเบียน — agent เห็น: ${items.map((i) => i.model).join(", ") || "-"} · ในทะเบียนมี: ${activeRows.map((r) => r.model).join(", ") || "-"}`,
    });
  }
  return notes;
}

export async function syncBomFromAgent(
  db: Db,
  assetId: number,
  agent: {
    ramModules: { serialNo: string | null; capacityMb: number | null; speedMhz: number | null; manufacturer: string | null; partNumber: string | null }[];
    disks: { serialNo: string | null; model: string | null; sizeGb: number | null; mediaType: string | null; interfaceType: string | null }[];
    gpus: { name: string | null; brand: string | null }[];
    cpuModel: string | null;
  }
): Promise<BomSyncNote[]> {
  const ramDrafts: ComponentDraft[] = agent.ramModules.map((r) => ({
    serialNo: r.serialNo, brand: r.manufacturer, model: r.partNumber,
    spec: [r.capacityMb ? `${Math.round(r.capacityMb / 1024)}GB` : null, r.speedMhz ? `${r.speedMhz}MHz` : null].filter(Boolean).join(" ") || null,
  }));
  // ตัด disk ที่ต่อผ่าน USB ออก (แฟลชไดร์ฟ/external HDD-SSD) - ไม่ใช่ชิ้นส่วนติดตั้งถาวรในเครื่อง แค่เสียบ
  // ทิ้งไว้ตอนสแกนพอดี ถ้าเอาเข้า BOM ไปจะกลายเป็นชิ้นส่วนค้างถาวร (ระบบไม่ลบอัตโนมัติ - ดูคอมเมนต์ด้านบน)
  // และไปปนกับยอดรวม "สเปคเครื่อง" (Storage) ให้เพี้ยนด้วย (ดู syncComponentSpec ใน actions/asset-components.ts)
  const diskDrafts: ComponentDraft[] = agent.disks
    .filter((d) => d.interfaceType !== "USB")
    .map((d) => ({
      serialNo: d.serialNo, brand: null, model: d.model,
      spec: [d.sizeGb ? `${d.sizeGb}GB` : null, d.interfaceType ?? d.mediaType].filter(Boolean).join(" ") || null,
    }));
  const gpuDrafts: ComponentDraft[] = agent.gpus.filter((g) => g.name).map((g) => ({ serialNo: null, brand: g.brand, model: g.name, spec: g.name }));
  const cpuDrafts: ComponentDraft[] = agent.cpuModel ? [{ serialNo: null, brand: null, model: agent.cpuModel, spec: agent.cpuModel }] : [];

  const notes: BomSyncNote[] = [];
  notes.push(...(await syncSerialedComponents(db, assetId, "ram", ramDrafts)));
  notes.push(...(await syncSerialedComponents(db, assetId, "storage", diskDrafts)));
  notes.push(...(await syncUnserialedSingleton(db, assetId, "gpu", gpuDrafts)));
  notes.push(...(await syncUnserialedSingleton(db, assetId, "cpu", cpuDrafts)));
  return notes;
}
