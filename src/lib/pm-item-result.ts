/**
 * ตรรกะตัดสินผลรายข้อของ PM checklist (ADR 0024) — pure TS ไม่ import prisma/server
 * ใช้ทั้งฝั่ง server (actions/pm.ts คำนวณจริง) และฝั่งหน้าจอ (แสดงป้าย "นอกเกณฑ์" ทันทีก่อนบันทึก)
 * ⚠️ ฝั่ง server ต้องคำนวณซ้ำเสมอ ห้ามเชื่อค่า result ที่ client ส่งมาสำหรับข้อ number
 */

export type PmItemKindValue = "section" | "passfail" | "number" | "text";
export type PmItemResultValue = "pass" | "fail" | "na";

export type ItemSpec = {
  kind: PmItemKindValue;
  required: boolean;
  minValue: number | null;
  maxValue: number | null;
};

export type AnswerInput = {
  result?: PmItemResultValue | null;
  valueNumber?: number | null;
  valueText?: string | null;
};

export type ResolvedAnswer = {
  result: PmItemResultValue | null;
  valueNumber: number | null;
  valueText: string | null;
  /** ค่าสะท้อน PmChecklistItem.checked (pass|na ⇒ true; text = มีข้อความ) */
  checked: boolean;
  /** ข้อตัวเลข: ค่านอกช่วง [min,max] — UI ใช้โชว์ป้าย "นอกเกณฑ์ → นับเป็นไม่ผ่าน" */
  outOfRange: boolean;
};

/** "27,5" / " 27.5 " / "" → number | null; ไม่ใช่ตัวเลข → NaN (ให้ผู้เรียกแจ้ง error ใต้ช่อง) */
export function parseNumberInput(raw: string): number | null {
  const s = raw.trim().replace(/,/g, ".");
  if (s === "") return null;
  if (!/^-?\d+(\.\d+)?$/.test(s)) return Number.NaN;
  return Number(s);
}

export function isOutOfRange(spec: Pick<ItemSpec, "minValue" | "maxValue">, value: number): boolean {
  if (spec.minValue != null && value < spec.minValue) return true;
  if (spec.maxValue != null && value > spec.maxValue) return true;
  return false;
}

/** แปลงสิ่งที่ผู้ใช้กรอกเป็นผลที่จะเก็บ — ข้อ number นอกเกณฑ์ ⇒ fail เสมอ (ไม่รับ result จาก client) */
export function resolveAnswer(spec: ItemSpec, input: AnswerInput): ResolvedAnswer {
  switch (spec.kind) {
    case "section":
      return { result: null, valueNumber: null, valueText: null, checked: false, outOfRange: false };
    case "number": {
      const v = input.valueNumber;
      if (v == null || !Number.isFinite(v)) {
        return { result: null, valueNumber: null, valueText: null, checked: false, outOfRange: false };
      }
      const out = isOutOfRange(spec, v);
      return { result: out ? "fail" : "pass", valueNumber: v, valueText: null, checked: !out, outOfRange: out };
    }
    case "text": {
      const t = input.valueText?.trim() ? input.valueText.trim().slice(0, 500) : null;
      return { result: null, valueNumber: null, valueText: t, checked: t != null, outOfRange: false };
    }
    case "passfail":
    default: {
      const r = input.result ?? null;
      return { result: r, valueNumber: null, valueText: null, checked: r === "pass" || r === "na", outOfRange: false };
    }
  }
}

export type CloseItem = {
  id: number;
  label: string;
  kind: PmItemKindValue;
  required: boolean;
  result: PmItemResultValue | null;
  valueText: string | null;
  note: string | null;
};

export function isAnswered(item: Pick<CloseItem, "kind" | "result" | "valueText">): boolean {
  if (item.kind === "section") return true;
  if (item.kind === "text") return !!item.valueText?.trim();
  return item.result != null;
}

export type CloseEvaluation = {
  /** ข้อบังคับที่ยังไม่ตอบ */
  missing: CloseItem[];
  /** ข้อที่ไม่ผ่าน (รวมตัวเลขนอกเกณฑ์) */
  failed: CloseItem[];
  /** ข้อที่ไม่ผ่านแต่ยังไม่มีหมายเหตุสาเหตุ — server บังคับกรอกก่อนปิดงาน */
  failedWithoutNote: CloseItem[];
  /** ผลรวมที่ใช้บันทึกลง AssetInspection: ไม่มี fail และตอบครบ = ผ่าน */
  overall: "ผ่าน" | "ไม่ผ่าน";
};

export function evaluateClose(items: CloseItem[]): CloseEvaluation {
  const counted = items.filter((i) => i.kind !== "section");
  const missing = counted.filter((i) => i.required && !isAnswered(i));
  const failed = counted.filter((i) => i.result === "fail");
  const failedWithoutNote = failed.filter((i) => !i.note?.trim());
  return { missing, failed, failedWithoutNote, overall: failed.length === 0 && missing.length === 0 ? "ผ่าน" : "ไม่ผ่าน" };
}

/** ความคืบหน้า "ตอบแล้ว x/y ข้อบังคับ" + นับผลรวม — ใช้ทั้งแถบ sticky และสรุปในตาราง */
export function summarizeProgress(items: Pick<CloseItem, "kind" | "required" | "result" | "valueText">[]) {
  const counted = items.filter((i) => i.kind !== "section");
  const required = counted.filter((i) => i.required);
  return {
    requiredTotal: required.length,
    requiredAnswered: required.filter((i) => isAnswered(i)).length,
    answered: counted.filter((i) => isAnswered(i)).length,
    total: counted.length,
    pass: counted.filter((i) => i.result === "pass").length,
    fail: counted.filter((i) => i.result === "fail").length,
    na: counted.filter((i) => i.result === "na").length,
  };
}

// ───────── แม่แบบ ─────────

export type TemplateItemInput = {
  kind: PmItemKindValue;
  label: string;
  unit?: string | null;
  minValue?: number | null;
  maxValue?: number | null;
  required?: boolean;
  ruleKey?: string | null;
};

export type TemplateInput = {
  code: string;
  name: string;
  description?: string | null;
  deviceType: string;
  cycle: string;
  items: TemplateItemInput[];
};

const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{1,29}$/;

/**
 * ตรวจแม่แบบ — คืน errors เป็น map ตามกุญแจช่อง (code/name/deviceType/cycle/items/item-<i>-label/item-<i>-range)
 * ให้ UI แสดงใต้ช่องที่ผิดผ่าน <Field error> และ focusFirstError() ได้ตรง ๆ; server เรียกซ้ำเป็น guard
 */
export function validateTemplateInput(input: TemplateInput, validDeviceTypes: string[], validCycles: string[]): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!input.code?.trim()) errors.code = "ยังไม่ได้ระบุรหัสแม่แบบ — ใช้ตัวอักษร/ตัวเลข เช่น CL-SRV-M";
  else if (!CODE_RE.test(input.code.trim())) errors.code = "รหัสใช้ได้เฉพาะ A–Z, 0–9, จุด ขีด ขีดล่าง ความยาว 2–30 ตัว";
  if (!input.name?.trim()) errors.name = "ยังไม่ได้ระบุชื่อแม่แบบ";
  if (!validDeviceTypes.includes(input.deviceType)) errors.deviceType = "เลือกชนิดอุปกรณ์ที่ใช้แม่แบบนี้";
  if (!validCycles.includes(input.cycle)) errors.cycle = "เลือกรอบของแม่แบบ";

  const real = input.items.filter((i) => i.kind !== "section");
  if (real.length === 0) errors.items = "ต้องมีรายการตรวจอย่างน้อย 1 ข้อ (หัวข้อกลุ่มอย่างเดียวไม่นับ)";

  input.items.forEach((it, i) => {
    if (!it.label?.trim()) errors[`item-${i}-label`] = "ยังไม่ได้ระบุชื่อรายการตรวจ";
    if (it.kind === "number") {
      const min = it.minValue ?? null;
      const max = it.maxValue ?? null;
      if (min == null && max == null) {
        errors[`item-${i}-range`] = 'ข้อตัวเลขต้องตั้งเกณฑ์ต่ำสุดหรือสูงสุดอย่างน้อยหนึ่งด้าน — ถ้าแค่บันทึกค่า ใช้ชนิด "บันทึกข้อความ"';
      } else if (min != null && max != null && min > max) {
        errors[`item-${i}-range`] = "ค่าต่ำสุดต้องไม่มากกว่าค่าสูงสุด";
      }
    }
  });
  return errors;
}

/** แปลงข้อในแม่แบบเป็นแถว PmChecklistItem ตอนสร้างงาน — excludeIds = ข้อที่ผู้สร้างติ๊กออก, extraLabels = ข้อที่พิมพ์เพิ่มเอง */
export function templateItemsToRows<T extends TemplateItemInput & { id: number }>(
  items: T[],
  opts: { excludeIds?: number[]; extraLabels?: string[] } = {}
) {
  const exclude = new Set(opts.excludeIds ?? []);
  const kept = items.filter((i) => !exclude.has(i.id));
  // หัวข้อกลุ่มที่ข้อใต้มันถูกติ๊กออกหมด ไม่ควรลอยโดดเดี่ยว
  const cleaned = kept.filter((it, idx) => {
    if (it.kind !== "section") return true;
    const next = kept[idx + 1];
    return next != null && next.kind !== "section";
  });
  const rows = cleaned.map((it) => ({
    kind: it.kind,
    label: it.label.trim(),
    unit: it.unit ?? null,
    minValue: it.minValue ?? null,
    maxValue: it.maxValue ?? null,
    required: it.kind === "section" ? false : (it.required ?? true),
    ruleKey: it.ruleKey ?? null,
  }));
  for (const label of opts.extraLabels ?? []) {
    if (label.trim()) {
      rows.push({ kind: "passfail", label: label.trim(), unit: null, minValue: null, maxValue: null, required: true, ruleKey: null });
    }
  }
  return rows;
}
