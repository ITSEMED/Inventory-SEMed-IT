import { formatDate } from "@/lib/utils";
import type { ServiceEntry } from "@/lib/pm/pm-public-view.pure";

/** เส้นประวัติงานซ่อมและบำรุงรักษาของหน้าสาธารณะ — รายการมาจาก toServiceEntries() (ตัดใบที่ยกเลิกออกแล้ว) */
export function ServiceHistory({ entries }: { entries: ServiceEntry[] }) {
  return (
    <section className="nx-card nxq-card">
      <h2>
        งานซ่อมและบำรุงรักษา
        {entries.length > 0 && <small>{entries.length} รายการ</small>}
      </h2>
      {entries.length === 0 ? (
        <p className="nxq-empty">ยังไม่มีงานซ่อมหรืองานบำรุงรักษาของเครื่องนี้</p>
      ) : (
        <ol className="nxq-tl">
          {entries.map((e) => (
            <li key={e.key} className={e.state}>
              <div className="nxq-rtop">
                <time>{formatDate(e.date)}</time>
                <span className={`nxq-st ${e.state === "done" ? "ok" : "warn"}`}>{e.statusLabel}</span>
              </div>
              <h3>{e.heading}</h3>
              {e.detail && <p>{e.detail}</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
