/**
 * focusFirstError — กดส่งฟอร์มแล้วพาผู้ใช้ไปยังช่องแรกที่ผิด
 *
 * กติกา MUST ของ web-interface-guidelines ("on submit, focus first error") — บนมือถือการเลื่อนจอ
 * อย่างเดียวไม่พอ ต้องโฟกัสด้วย ไม่งั้นผู้ใช้ไม่รู้ว่าช่องไหนผิดและ screen reader ไม่อ่านอะไรเลย
 *
 * เดิมโค้ดก้อนนี้ถูกก๊อปไว้ 6 ที่ (ฟอร์มสาธารณะ 5 ใบ + wizard ไอเดีย 2 จุด) แล้วหลุดจากกัน —
 * `improvement-ideas-client` มีแต่ scrollIntoView ไม่มี focus() เลย ส่วน `access-request-form`
 * มีเงื่อนไขพิเศษของช่องลายเซ็น ตัวนี้จึงเป็นแหล่งเดียว **ห้ามเขียน getElementById(`f-…`) เองอีก**
 *
 * ลำดับที่ใช้ตัดสินว่า "ช่องแรก" คือลำดับคีย์ใน object ที่ validate() ใส่เข้ามา (insertion order ของ
 * JS object ที่เป็น string key) — ฟอร์มทุกใบเขียน validate() เรียงตามลำดับช่องบนจออยู่แล้ว
 */
export function focusFirstError(
  errors: Record<string, string | undefined> | readonly string[],
  opts?: {
    /** คำนำหน้า id ของ element ที่ครอบช่องนั้น (ค่าเริ่มต้นตรงกับที่ฟอร์มสาธารณะใช้อยู่) */
    prefix?: string;
    /**
     * ref ของกล่องสรุป error ด้านบนฟอร์ม (ถ้ามี) — เมื่อผิดตั้งแต่ 2 ช่องขึ้นไปให้โฟกัสกล่องสรุปแทน
     * ช่องแรก ตามกติกา focus-management ผู้ใช้จะได้เห็นภาพรวมว่าต้องแก้อะไรบ้างก่อนไล่ทีละช่อง
     *
     * ต้องเป็น ref ไม่ใช่ element ตรงๆ — ผู้เรียกเพิ่งสั่ง setErrors() บรรทัดก่อนหน้า React ยังไม่
     * เรนเดอร์กล่องสรุปออกมา ค่า .current ณ วินาทีนี้จึงยังเป็น null เสมอ ต้องรอเฟรมถัดไปค่อยอ่าน
     */
    summaryRef?: { current: HTMLElement | null };
  }
): boolean {
  const keys = Array.isArray(errors)
    ? (errors as readonly string[])
    : Object.keys(errors as Record<string, string | undefined>).filter(
        (k) => (errors as Record<string, string | undefined>)[k] != null
      );
  if (keys.length === 0) return false;

  if (opts?.summaryRef && keys.length >= 2) {
    const ref = opts.summaryRef;
    const prefix = opts.prefix;
    requestAnimationFrame(() => {
      // กล่องสรุปไม่โผล่ (เช่นฟอร์มนั้นไม่ได้วางไว้) → ถอยไปโฟกัสช่องแรกแทน ไม่ปล่อยให้หน้านิ่ง
      if (ref.current) reveal(ref.current);
      else focusFieldByKey(keys[0], prefix);
    });
    return true;
  }
  return focusFieldByKey(keys[0], opts?.prefix);
}

/** โฟกัสช่องเดียวจากคีย์ของมัน — ใช้จากกล่องสรุป error ตอนผู้ใช้กดรายการในกล่อง */
export function focusFieldByKey(key: string, prefix = "f-"): boolean {
  const el = document.getElementById(`${prefix}${key}`);
  if (!el) return false;
  reveal(el);
  return true;
}

function reveal(el: HTMLElement) {
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  // preventScroll: ปล่อยให้ scrollIntoView แบบ smooth ทำงานจนจบ ไม่ให้ focus กระชากจอไปอีกที
  // focus?.() — element อาจเป็น <div> ห่อ (เช่น ช่องลายเซ็นที่ไม่มี input จริง) ที่โฟกัสไม่ได้
  el.focus?.({ preventScroll: true });
}
