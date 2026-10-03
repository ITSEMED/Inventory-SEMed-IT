/**
 * แปลง JSON ดิบของ Synology DSM (`SYNO.Storage.CGI.Storage load_info`) → โครงที่เว็บเก็บและแสดง
 *
 * pure ไม่ import อะไรเลย (ใช้ในเทสต์/route ได้ตรง ๆ) · เขียนจากผลจริงของ RS1221RP+ DSM 7.2.1
 * (ดู __fixtures__/rs1221-load-info.json) — **ส่งข้อมูลดิบขึ้นมาแล้วแปลงที่ฝั่งเว็บเสมอ** เพื่อให้แก้ตัวแปลงได้โดยไม่ต้อง
 * แตะสคริปต์บนเครื่อง
 *
 * ⚠️ กับดักที่เจอจากข้อมูลจริง (ห้ามลืม)
 *  - `id` ของดิสก์ (`sata1`) **ไม่ตรงกับเลขช่อง** — `sata1` คือ "Drive 2" · ใช้ `slot_id` เป็นเลขช่องเท่านั้น
 *  - ขนาดทุกตัวเป็น "ไบต์" ในรูปข้อความ ตัวเลขใหญ่ถึง ~4×10^13 ยังอยู่ในช่วงที่ number เก็บได้แม่นยำ
 *  - พื้นที่เหลือต้องคิดจาก `volume.size.total − size.used` ไม่ใช่ของ pool (pool ถูกจัดสรรให้วอลุ่มหมดแล้ว
 *    ขึ้น "ว่าง 0 Bytes" ตลอด) และ DSM เรียก TiB ว่า "TB" — ที่นี่เก็บเป็น GiB (÷2^30) ให้ตรงกับที่ DSM แสดง
 *  - `/proc/mdstat` ของพาร์ทิชันระบบ (md0/md1) ขึ้น `[8/5] [UUUUU___]` ตลอดบนเครื่อง 8 ช่องที่ใส่ 5 ลูก
 *    **เป็นปกติ ไม่ใช่ degraded** — จึงไม่ใช้ mdstat ตัดสินสุขภาพเลย ใช้เฉพาะสถานะจาก load_info
 *  - ยังไม่เคยเห็นผลตอนดิสก์พังจริง: ค่า status ที่ไม่ใช่ "normal" ถือว่าผิดปกติไว้ก่อนเสมอ (เตือนเกินดีกว่าพลาด)
 *    และเก็บค่าดิบไว้แสดง เพื่อกลับมาจัดชนิดให้ละเอียดขึ้นเมื่อเจอข้อมูลจริง
 */

export const GIB = 2 ** 30;
/** เกณฑ์เตือนพื้นที่เหลือต่ำเริ่มต้น = 2 TB ตามที่ DSM แสดง (2048 GiB) */
export const DEFAULT_LOW_SPACE_GB = 2048;

export type DiskHealth = "ok" | "warn" | "fail" | "rebuild";

export type MappedDisk = {
  slot: number;
  deviceId: string | null;
  vendor: string | null;
  model: string | null;
  serial: string | null;
  sizeBytes: number;
  sizeGb: number;
  /** ขนาดตามฉลากดิสก์ (TB ทศนิยม ปัดครึ่ง) เช่น 10 */
  nominalTb: number;
  diskType: string | null;
  isSsd: boolean;
  health: DiskHealth;
  /** ค่าสถานะดิบจาก DSM (เก็บไว้แสดง/วินิจฉัย) */
  status: string;
  smartStatus: string | null;
  temperatureC: number | null;
  /** ชั่วโมงเปิดใช้งาน (SMART Power_On_Hours) — มาจากส่วน smart ที่สคริปต์บน NAS อ่านด้วย smartctl แยกจาก load_info · null = ไม่ได้ส่งมา */
  powerOnHours: number | null;
  /** อายุคงเหลือ % ตามที่ DSM ประเมิน — มีเฉพาะ SSD (HDD ส่ง -1 มา → null) */
  remainLifePct: number | null;
  poolKey: string | null;
  /** เหตุผลสั้น ๆ เมื่อไม่ปกติ */
  note: string | null;
};

export type MappedPool = {
  key: string;
  name: string;
  /** ข้อความชนิด RAID สำหรับแสดง เช่น "RAID 5" */
  raidType: string;
  deviceType: string;
  status: string;
  ok: boolean;
  rebuilding: boolean;
  /** ทนดิสก์พังได้กี่ลูก (null = ไม่ทราบชนิด) */
  faultTolerance: number | null;
  diskSlots: number[];
  sizeBytes: number;
  sizeGb: number;
  usedGb: number;
};

export type MappedVolume = {
  key: string;
  name: string;
  poolKey: string | null;
  fsType: string | null;
  status: string;
  ok: boolean;
  readOnly: boolean;
  sizeBytes: number;
  usedBytes: number;
  sizeGb: number;
  usedGb: number;
  freeGb: number;
  isLowSpace: boolean;
};

export type MappedNas = {
  model: string;
  name: string | null;
  bayCount: number;
  dsmVersion: string | null;
  collectedAt: string | null;
  disks: MappedDisk[];
  pools: MappedPool[];
  volumes: MappedVolume[];
  /** degraded = มี pool/วอลุ่ม/ดิสก์ผิดปกติ (พื้นที่ต่ำ ไม่นับ — มี isLowSpace แยกต่างหาก) */
  health: "ok" | "degraded";
  /** รหัสสิ่งที่ผิดปกติ เรียงแล้ว เช่น ["disk:3","pool:reuse_1"] — ใช้เป็น conditionParts ของการเตือน */
  abnormal: string[];
  /** ข้อความไทยอ่านง่ายสำหรับแจ้งเตือน */
  reasons: string[];
  /** สิ่งที่แปลงไม่ได้/ข้ามไป (ไม่ทำให้ล้มทั้งก้อน) */
  warnings: string[];
};

export type MapResult = { ok: true; value: MappedNas } | { ok: false; error: string };

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isObj) : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * ผลของ synowebapi มีบรรทัดนำหน้าก่อน JSON (`[Line 295] Exec WebAPI: …`) — ตัดทิ้งก่อน parse
 * (สคริปต์บน NAS ตัดให้อยู่แล้ว แต่ที่นี่กันไว้อีกชั้นเผื่อสคริปต์รุ่นเก่า/ข้อความหลุดมา)
 */
export function parseLoadInfoText(text: string): unknown {
  const i = text.search(/^\{/m);
  if (i < 0) throw new Error("ไม่พบ JSON ในข้อความ");
  return JSON.parse(text.slice(i));
}

const RAID_LABEL: Record<string, { label: string; tolerance: number | ((n: number) => number) }> = {
  basic: { label: "Basic", tolerance: 0 },
  jbod: { label: "JBOD", tolerance: 0 },
  raid_0: { label: "RAID 0", tolerance: 0 },
  raid_1: { label: "RAID 1", tolerance: (n) => Math.max(0, n - 1) },
  raid_5: { label: "RAID 5", tolerance: 1 },
  raid_6: { label: "RAID 6", tolerance: 2 },
  raid_10: { label: "RAID 10", tolerance: 1 },
  raid_f1: { label: "RAID F1", tolerance: 1 },
};

function raidInfo(deviceType: string, diskCount: number): { label: string; tolerance: number | null } {
  const known = RAID_LABEL[deviceType];
  if (!known) return { label: deviceType.toUpperCase().replace(/_/g, " "), tolerance: null };
  return { label: known.label, tolerance: typeof known.tolerance === "function" ? known.tolerance(diskCount) : known.tolerance };
}

const FAIL_STATUS = new Set(["crashed", "failing", "failed", "danger", "critical"]);

function diskHealth(d: Json): { health: DiskHealth; note: string | null } {
  const status = str(d.status) ?? "unknown";
  const smart = str(d.smart_status);
  const action = `${str(d.action_status_key) ?? ""} ${str((d.action_status as Json | undefined)?.action_name) ?? ""}`;
  if (/rebuild|resync|repair/i.test(action)) return { health: "rebuild", note: "กำลังสร้างข้อมูลใหม่ (rebuild)" };
  if (FAIL_STATUS.has(status) || (smart && FAIL_STATUS.has(smart))) return { health: "fail", note: `สถานะ ${FAIL_STATUS.has(status) ? status : `SMART ${smart}`}` };
  const unc = num(d.unc) ?? 0;
  if (status !== "normal") return { health: "warn", note: `สถานะ ${status}` };
  if (smart && smart !== "normal") return { health: "warn", note: `SMART ${smart}` };
  if (unc > 0) return { health: "warn", note: `พบ sector เสียที่แก้ไม่ได้ ${unc}` };
  if (d.below_remain_life_thr === true) return { health: "warn", note: "อายุการใช้งานเหลือน้อย" };
  return { health: "ok", note: null };
}

function unwrap(payload: unknown): { info: Json; collectedAt: string | null; dsmVersion: string | null; smart: Json } | string {
  if (!isObj(payload)) return "payload ไม่ใช่ JSON object";
  // ซองจากสคริปต์: { collectedAt, dsmVersion, loadInfo } — หรือ load_info ดิบ (มี data) ก็รับ
  let info: unknown = payload.loadInfo ?? (payload.data !== undefined ? payload : null);
  if (typeof info === "string") {
    try {
      info = parseLoadInfoText(info);
    } catch (e) {
      return `อ่าน loadInfo ไม่ได้: ${(e as Error).message}`;
    }
  }
  if (!isObj(info)) return "ไม่พบข้อมูล load_info ใน payload";
  let collectedAt: string | null = null;
  const c = str(payload.collectedAt);
  if (c && !Number.isNaN(new Date(c).getTime())) collectedAt = new Date(c).toISOString();
  // smart: { "sata1": { "powerOnHours": 18400 }, ... } (คีย์ = ชื่ออุปกรณ์ของดิสก์ เช่น sata1 หรือ /dev/sata1) — ไม่มีก็ได้
  return { info, collectedAt, dsmVersion: str(payload.dsmVersion), smart: isObj(payload.smart) ? payload.smart : {} };
}

export function mapDsmLoadInfo(payload: unknown, opts: { lowSpaceThresholdGb?: number } = {}): MapResult {
  const threshold = opts.lowSpaceThresholdGb ?? DEFAULT_LOW_SPACE_GB;
  const u = unwrap(payload);
  if (typeof u === "string") return { ok: false, error: u };
  const { info, smart } = u;
  const smartOf = (d: Json): Json | null => {
    for (const k of [str(d.id), str(d.device), str(d.device)?.replace(/^\/dev\//, "")]) {
      if (k && isObj(smart[k])) return smart[k] as Json;
    }
    return null;
  };
  if (info.success === false) {
    const code = isObj(info.error) ? num(info.error.code) : null;
    return { ok: false, error: `DSM ตอบ success=false${code != null ? ` (code ${code})` : ""}` };
  }
  if (!isObj(info.data)) return { ok: false, error: "ไม่พบ data ใน load_info" };
  const data = info.data;
  const env = isObj(data.env) ? data.env : {};
  const warnings: string[] = [];

  // ── ดิสก์ ──
  const disks: MappedDisk[] = [];
  const diskSlotById = new Map<string, number>();
  for (const d of arr(data.disks)) {
    const slot = num(d.slot_id) ?? num(d.num_id);
    const bytes = num(d.size_total);
    if (slot == null || bytes == null) {
      warnings.push(`ข้ามดิสก์ ${str(d.id) ?? "?"} (ไม่มีเลขช่องหรือขนาด)`);
      continue;
    }
    const id = str(d.id);
    if (id) diskSlotById.set(id, slot);
    const h = diskHealth(d);
    disks.push({
      slot,
      deviceId: id,
      vendor: str(d.vendor),
      model: str(d.model),
      serial: str(d.serial) ?? str(d.ui_serial),
      sizeBytes: bytes,
      sizeGb: Math.round(bytes / GIB),
      nominalTb: Math.round((bytes / 1e12) * 2) / 2,
      diskType: str(d.diskType),
      isSsd: d.isSsd === true,
      health: h.health,
      status: str(d.status) ?? "unknown",
      smartStatus: str(d.smart_status),
      temperatureC: num(d.temp),
      powerOnHours: (() => {
        const h = num(smartOf(d)?.powerOnHours);
        return h != null && h >= 0 ? Math.round(h) : null;
      })(),
      remainLifePct: (() => {
        const rl = isObj(d.remain_life) ? d.remain_life : null;
        const v = rl ? num(rl.value) : null;
        return v != null && v >= 0 && v <= 100 && rl?.trustable !== false ? v : null;
      })(),
      poolKey: str(d.used_by),
      note: h.note,
    });
  }
  disks.sort((a, b) => a.slot - b.slot);

  // ── pool ──
  const pools: MappedPool[] = [];
  for (const p of arr(data.storagePools)) {
    const key = str(p.id);
    if (!key) {
      warnings.push("ข้าม storage pool ที่ไม่มี id");
      continue;
    }
    const deviceType = str(p.device_type) ?? "unknown";
    const diskIds = Array.isArray(p.disks) ? p.disks.filter((x): x is string => typeof x === "string") : [];
    const diskSlots = diskIds.map((id) => diskSlotById.get(id)).filter((s): s is number => s != null).sort((a, b) => a - b);
    const size = isObj(p.size) ? p.size : {};
    const total = num(size.total) ?? 0;
    const used = num(size.used) ?? 0;
    const status = str(p.status) ?? "unknown";
    const raids = arr(p.raids);
    const raidShort = raids.some((r) => {
      const designed = num(r.designedDiskCount);
      const normal = num(r.normalDevCount);
      return designed != null && normal != null && normal < designed;
    });
    const space = isObj(p.space_status) ? p.space_status : {};
    const progress = isObj(p.progress) ? p.progress : {};
    const rebuilding = p.is_backgroundbuilding === true || (str(progress.step) != null && progress.step !== "none");
    const ok =
      status === "normal" &&
      (str(p.summary_status) ?? "normal") === "normal" &&
      (num(p.disk_failure_number) ?? 0) === 0 &&
      !raidShort &&
      space.show_attention !== true &&
      space.show_danger !== true &&
      !rebuilding;
    const info2 = raidInfo(deviceType, diskIds.length);
    pools.push({
      key,
      name: str(p.desc) ?? `Storage Pool ${num(p.num_id) ?? pools.length + 1}`,
      raidType: info2.label,
      deviceType,
      status,
      ok,
      rebuilding,
      faultTolerance: info2.tolerance,
      diskSlots,
      sizeBytes: total,
      sizeGb: Math.round(total / GIB),
      usedGb: Math.round(used / GIB),
    });
  }

  // ── volume ──
  const volumes: MappedVolume[] = [];
  for (const v of arr(data.volumes)) {
    const key = str(v.id);
    const size = isObj(v.size) ? v.size : {};
    const total = num(size.total);
    const used = num(size.used);
    if (!key || total == null || used == null) {
      warnings.push(`ข้ามวอลุ่ม ${key ?? "?"} (ไม่มีขนาด)`);
      continue;
    }
    const free = Math.max(0, total - used);
    const space = isObj(v.space_status) ? v.space_status : {};
    const readOnly = v.is_writable === false;
    const status = str(v.status) ?? "unknown";
    const ok =
      status === "normal" &&
      (str(v.summary_status) ?? "normal") === "normal" &&
      space.show_attention !== true &&
      space.show_danger !== true &&
      !readOnly;
    volumes.push({
      key,
      name: `Volume ${num(v.num_id) ?? volumes.length + 1}`,
      poolKey: str(v.pool_path),
      fsType: str(v.fs_type),
      status,
      ok,
      readOnly,
      sizeBytes: total,
      usedBytes: used,
      sizeGb: Math.round(total / GIB),
      usedGb: Math.round(used / GIB),
      freeGb: Math.round(free / GIB),
      // เทียบด้วยไบต์ตรง ๆ ไม่ใช่ freeGb ที่ปัดแล้ว กันเลื่อนข้ามเส้นเกณฑ์ผิดตอนเฉียดเกณฑ์
      isLowSpace: free < threshold * GIB,
    });
  }

  if (disks.length === 0 && volumes.length === 0) {
    return { ok: false, error: "ไม่พบดิสก์หรือวอลุ่มใน payload (แปลงได้ 0 รายการ)" };
  }

  // ── สรุปสุขภาพ ──
  const abnormal: string[] = [];
  const reasons: string[] = [];
  for (const d of disks) {
    if (d.health !== "ok") {
      abnormal.push(`disk:${d.slot}`);
      reasons.push(`ดิสก์ช่อง ${d.slot}: ${d.note ?? d.status}`);
    }
  }
  for (const p of pools) {
    if (!p.ok) {
      abnormal.push(`pool:${p.key}`);
      reasons.push(`${p.name} (${p.raidType}): ${p.rebuilding ? "กำลัง rebuild" : `สถานะ ${p.status}`}`);
    }
  }
  for (const v of volumes) {
    if (!v.ok) {
      abnormal.push(`volume:${v.key}`);
      reasons.push(`${v.name}: ${v.readOnly ? "อ่านได้อย่างเดียว" : `สถานะ ${v.status}`}`);
    }
  }
  const sys = isObj(env.status) ? env.status : {};
  if (sys.system_crashed === true || sys.system_need_repair === true) {
    abnormal.push("system");
    reasons.push("ระบบ DSM แจ้งว่าต้องซ่อม");
  }
  abnormal.sort();

  const machine = arr(env.storageMachineInfo)[0];
  const bay = num(env.bay_number);
  return {
    ok: true,
    value: {
      model: str(env.model_name) ?? "Synology",
      name: str(machine?.nameStr),
      bayCount: bay != null && bay > 0 ? bay : Math.max(disks.length, 1),
      dsmVersion: u.dsmVersion,
      collectedAt: u.collectedAt,
      disks,
      pools,
      volumes,
      health: abnormal.length > 0 ? "degraded" : "ok",
      abnormal,
      reasons,
      warnings,
    },
  };
}
