import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { levClose } from "@/lib/vendor-name";
import { SPEC_FIELD_BY_COMPONENT_TYPE } from "@/lib/asset-component-spec";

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

/**
 * แนะนำ Asset ที่ "น่าจะใช่" เครื่องนี้ ให้คนกดยืนยันเอง — ไม่ผูกอัตโนมัติแล้ว (เปลี่ยนจากเดิมตอน grill
 * 2569-08-25 เพราะพบว่าทะเบียนเดิมแทบไม่มี serial บันทึกไว้ auto-link แบบ serial ตรงเป๊ะเลยใช้งานจริงไม่ได้)
 *
 * เรียงตามสัญญาณที่มี ความมั่นใจมากไปน้อย:
 * - high: serial (BIOS หรือ mainboard) ตรงกันเป๊ะ
 * - medium: ผู้ใช้ที่ล็อกอินอยู่ตรงกับผู้ใช้งานที่ผูกไว้ในทะเบียน (normalize แบบเดียวกับชื่อผู้จำหน่าย)
 * - low: ชื่อเครื่อง (hostname) คล้ายกับชื่อเครื่องในทะเบียน (normalize แล้วตรง หรือพิมพ์ผิดแค่ตัวเดียว)
 *
 * ตัดเครื่องที่ Asset ถูกผูกไปแล้ว (assetId unique) ออกเสมอ — คืนสูงสุด 5 รายการ
 */
export async function getLinkSuggestions(
  db: Db,
  device: { hostname: string; serialNo: string | null; baseboardSerial: string | null; loggedOnUser: string | null }
): Promise<AssetLinkSuggestion[]> {
  const candidates = await db.asset.findMany({
    where: { category: { code: "01" }, agentDevice: { is: null } },
    select: {
      id: true,
      assetId: true,
      deviceName: true,
      serialNo: true,
      assignedEmployee: { select: { fullName: true } },
    },
    take: 500, // ทะเบียน Computer ทั้งหมดไม่น่าเกินนี้ — เทียบใน memory เร็วกว่า query ซ้ำหลายรอบ
  });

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

/**
 * ตรงกับ "BOM Reconciliation Gate" ของฟอร์มแก้ไขอุปกรณ์ (docs/adr/0007-bom-owns-spec-once-tracked.md)
 * แต่คนละช่องทาง — ที่นั่นเป็น dialog เตือนตอนคนกดเพิ่มชิ้นส่วนแรกเอง ที่นี่ไม่มีคนอยู่หน้าจอตอน full-scan
 * รันเลยแทนที่ด้วยการ "ไม่สร้างแถวแรกให้เงียบๆ" ถ้าเจอว่าช่องสเปคเครื่องมีข้อความที่คนกรอกเองอยู่ก่อนแล้ว —
 * เพราะพอมีแถว BOM แถวแรกเกิดขึ้น syncComponentSpec จะเขียนทับข้อความเดิมทันทีโดยไม่มีใครยืนยัน
 * (ตรงกับปัญหาที่ ADR 0007 อธิบายไว้พอดี) ให้ขึ้นเตือนแทนแล้วปล่อยให้คนย้ายข้อมูลเข้า BOM เองผ่านฟอร์ม
 */
async function hasConflictingManualSpec(db: Db, assetId: number, componentType: "ram" | "storage" | "gpu" | "cpu"): Promise<boolean> {
  const field = SPEC_FIELD_BY_COMPONENT_TYPE[componentType];
  if (!field) return false;
  const spec = await db.assetComputerSpec.findUnique({ where: { assetId }, select: { [field]: true } as Record<string, true> });
  const value = (spec as Record<string, string | null> | null)?.[field];
  return !!value && value.trim().length > 0;
}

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
    select: { id: true, serialNo: true, model: true, brand: true, spec: true },
  });
  const bySerial = new Map(activeRows.filter((r) => r.serialNo).map((r) => [r.serialNo as string, r]));
  const matchedIds = new Set<number>();
  let touchedAny = false;

  // แถวแรกของประเภทนี้จะทำให้ syncComponentSpec เขียนทับช่องสเปคที่คนกรอกเองทันที — เช็คก่อนเพิ่มแถวแรก
  const firstRowBlocked = activeRows.length === 0 && (await hasConflictingManualSpec(db, assetId, componentType));
  if (firstRowBlocked) {
    const found = items.filter((i) => i.model || i.spec).map((i) => i.model ?? i.spec).join(", ");
    if (found) {
      notes.push({
        kind: CHANGE_KIND_BY_COMPONENT[componentType], severity: "warning",
        detail: `พบ${COMPONENT_LABEL_TH[componentType]}จาก agent (${found}) แต่ทะเบียนมีข้อความกรอกเองอยู่ก่อนแล้ว — ยังไม่เพิ่มเข้า BOM อัตโนมัติ ต้องเพิ่มเองผ่านฟอร์ม BOM ก่อนถึงจะ sync ได้ (กันข้อมูลเดิมหาย)`,
      });
    }
    return notes;
  }

  for (const item of items) {
    if (item.serialNo) {
      const existing = bySerial.get(item.serialNo);
      if (existing) {
        matchedIds.add(existing.id);
        if (existing.model !== item.model || existing.brand !== item.brand || existing.spec !== item.spec) {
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
          status: "active", notes: "เพิ่มอัตโนมัติจากข้อมูล Agent Computers",
        },
      });
      touchedAny = true;
      notes.push({ kind: CHANGE_KIND_BY_COMPONENT[componentType], severity: "info", detail: `พบ${COMPONENT_LABEL_TH[componentType]}ใหม่ เพิ่มลง BOM อัตโนมัติ: ${item.model ?? item.spec ?? item.serialNo}` });
    } else if (activeRows.length === 0) {
      // ไม่มี serial และยังไม่มีแถว active เลย — เพิ่มแบบ best-effort (ไม่มีอะไรให้ชนซ้ำ)
      await db.assetComponent.create({
        data: { assetId, componentType, brand: item.brand, model: item.model, spec: item.spec, status: "active", notes: "เพิ่มอัตโนมัติจากข้อมูล Agent Computers (ไม่มี serial จาก BIOS/WMI)" },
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
    const { syncComponentSpec } = await import("@/lib/actions/asset-components");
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
    if (await hasConflictingManualSpec(db, assetId, componentType)) {
      notes.push({
        kind: CHANGE_KIND_BY_COMPONENT[componentType], severity: "warning",
        detail: `พบ${COMPONENT_LABEL_TH[componentType]}จาก agent (${items.map((i) => i.model).join(", ")}) แต่ทะเบียนมีข้อความกรอกเองอยู่ก่อนแล้ว — ยังไม่เพิ่มเข้า BOM อัตโนมัติ ต้องเพิ่มเองผ่านฟอร์ม BOM ก่อนถึงจะ sync ได้ (กันข้อมูลเดิมหาย)`,
      });
      return notes;
    }
    for (const item of items) {
      await db.assetComponent.create({
        data: { assetId, componentType, brand: item.brand, model: item.model, spec: item.spec, status: "active", notes: "เพิ่มอัตโนมัติจากข้อมูล Agent Computers" },
      });
      notes.push({ kind: CHANGE_KIND_BY_COMPONENT[componentType], severity: "info", detail: `พบ${COMPONENT_LABEL_TH[componentType]}ใหม่ เพิ่มลง BOM อัตโนมัติ: ${item.model}` });
    }
    const { syncComponentSpec } = await import("@/lib/actions/asset-components");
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
  const diskDrafts: ComponentDraft[] = agent.disks.map((d) => ({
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
