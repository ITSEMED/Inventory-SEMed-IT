/**
 * โครงร่างระหว่างรอข้อมูล — ใช้ใน `loading.tsx` ของ route ที่โหลดหนัก
 *
 * ทำไมไม่ใช่สปินเนอร์: หน้าพวกนี้เปลี่ยนความสูงมากตอนข้อมูลมาถึง สปินเนอร์กลางจอ
 * จะทำให้เนื้อหากระโดด ส่วนโครงร่างจองที่ไว้ล่วงหน้าและบอกได้ด้วยว่า "กำลังจะมาเป็นตาราง"
 *
 * ไม่ใช่ทุก route ที่ต้องมี — ใส่เฉพาะที่ query หนักจริง (ดู DESIGN.md §12)
 */
export function TableSkeleton({ rows = 8, cols = 5, title = true }: { rows?: number; cols?: number; title?: boolean }) {
  return (
    <div className="space-y-4" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">กำลังโหลดข้อมูล</span>

      {title && (
        <div className="flex items-center justify-between gap-3">
          <span className="skeleton h-7 w-48 rounded-lg" />
          <span className="skeleton h-8 w-32 rounded-xl" />
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex gap-4 border-b border-border px-4 py-3">
          {Array.from({ length: cols }, (_, i) => (
            <span key={i} className="skeleton h-3.5 flex-1 rounded" />
          ))}
        </div>
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="flex gap-4 border-b border-border/50 px-4 py-3 last:border-0">
            {Array.from({ length: cols }, (_, c) => (
              /* คอลัมน์แรกกว้างกว่า (ปกติเป็นชื่อ/รหัส) เพื่อให้โครงร่างใกล้ของจริง ไม่ใช่แถบเท่ากันหมด */
              <span key={c} className={`skeleton h-4 rounded ${c === 0 ? "flex-[1.6]" : "flex-1"}`} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** โครงร่างการ์ด KPI แถวบนของหน้ารายงาน/แดชบอร์ด */
export function StatRowSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="skeleton h-[6.5rem] rounded-2xl" />
      ))}
    </div>
  );
}
