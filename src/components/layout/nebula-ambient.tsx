/**
 * ฉากพื้นหลังของหน้าสาธารณะ (report-issue / track / kb / pm) ที่อยู่นอก (main) layout
 * จึงไม่ได้ ambient ส่วนกลาง — เดิมเป็น Nebula galaxy (orbs + starfields + band + vignette)
 * ตอนนี้ Verdant Console เป็นธีมพื้นเรียบ เหลือแค่แสงเรืองมุมจาง ๆ โทนเขียวแทน
 * ชื่อคอมโพเนนต์คงไว้เดิมเพื่อไม่ต้องแก้ 4 จุดที่ import อยู่ (kb/[token], kb/category/[code],
 * pm/[token], public-shell) — เป็น server component (ไม่มี hook)
 */
export function NebulaAmbient() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0"
      style={{
        background:
          "radial-gradient(1100px 780px at 12% -6%, hsl(var(--primary) / 0.10), transparent 56%), " +
          "radial-gradient(900px 1000px at 100% 108%, hsl(var(--violet) / 0.08), transparent 54%)",
      }}
    />
  );
}
